import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { MongoClient, ObjectId } from 'mongodb';
import { seedCategories } from '../src/lib/category-store.ts';
import {
  applyClassification, authoritativeTaxonomy, confirmAssignment, listReceipts, rollbackClassification, snapshot, verifySnapshot,
} from '../src/lib/categorization/store.ts';
import { canonicalHash, classificationHash, digest, existingSlugs, idKey } from '../src/lib/categorization/model.ts';

const uri = process.env.MONGODB_URI;
assert.ok(uri, 'Set MONGODB_URI to a disposable, loopback MongoDB replica set.');
const endpoint = new URL(uri);
assert.equal(endpoint.protocol, 'mongodb:');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname), 'This fixture runs against loopback only.');

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
const db = client.db('categorization_test_' + randomUUID().replaceAll('-', ''));
const runId = randomUUID();
const poems = db.collection('poems');
let server;
let logs = '';
const runFile = promisify(execFile);
const tempParent = await realpath(tmpdir());
const cliWorkspace = await mkdtemp(join(tempParent, 'berman-categorization-'));
const cli = resolve('scripts/categorize-poems.mjs');

async function categorize(args) {
  const { stdout } = await runFile(process.execPath, [cli, ...args], {
    cwd: cliWorkspace,
    env: { ...process.env, MONGODB_DB: db.databaseName },
    windowsHide: true,
  });
  return JSON.parse(stdout.trim().slice(stdout.trim().lastIndexOf('\n{') + 1));
}

try {
  await seedCategories(db, true);
  const taxonomy = await authoritativeTaxonomy(db);
  const taxonomyHash = digest(taxonomy);
  const fixtures = ['A Guitar Fixture', 'An Approved Fixture', 'An Edited Fixture', 'A Conflicted Fixture'].map((title, index) => ({
    _id: new ObjectId(), title, content: 'A guitar study with a remembered melody.', excerpt: 'A fixture.',
    date: '2020-08-21', poemNumber: index + 1, ...(index === 0 ? { categories: ['gardens'] } : {}),
  }));
  await poems.insertMany(fixtures);
  const suggestions = [
    { slug: 'musical-life-and-instruments', confidence: 0.96, rationale: 'A guitar study is the central subject.' },
    { slug: 'italy', confidence: 0.65, rationale: 'An example requiring editorial review.' },
  ];
  const report = fixtures.map((poem) => ({
    poemId: String(poem._id), title: poem.title, contentHash: classificationHash(poem), canonicalHash: canonicalHash(poem),
    classifiedAt: new Date().toISOString(), classifierVersion: 'fixture', existing: existingSlugs(poem, taxonomy),
    suggestions, duplicateSuggestions: 0, cacheHit: false,
    usage: { requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, unreportedUsage: 0 },
  }));

  await poems.updateOne({ _id: fixtures[2]._id }, { $set: { content: 'A changed fixture.' } });
  const original = await snapshot(db);
  const results = [];
  for (let i = 0; i < fixtures.length; i++) {
    results.push(await applyClassification(client, db, runId, idKey(fixtures[i]._id), report[i], taxonomy, taxonomyHash, 'fixture', 0.9));
  }
  assert.deepEqual(results.map(({ status }) => status), ['applied', 'applied', 'stale', 'applied']);
  verifySnapshot(original, await snapshot(db), results);
  assert.deepEqual((await poems.findOne({ _id: fixtures[0]._id })).categories, ['gardens', 'musical-life-and-instruments']);
  assert.equal((await poems.findOne({ _id: fixtures[2]._id })).categories, undefined);
  assert.equal((await applyClassification(client, db, runId, idKey(fixtures[0]._id), report[0], taxonomy, taxonomyHash, 'fixture', 0.9)).status, 'already-processed');
  assert.equal((await listReceipts(db, runId)).length, 3);

  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: { ...process.env, MONGODB_DB: db.databaseName, ENABLE_LEGACY_AUTHOR_WORKSPACE: 'false' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (data) => { logs += data; });
  server.stderr.on('data', (data) => { logs += data; });
  let ready = false;
  for (let attempt = 0; attempt < 75 && server.exitCode === null; attempt++) {
    try { ready = (await fetch(origin + '/about')).ok; } catch {}
    if (ready) break;
    await delay(100);
  }
  assert.ok(ready, 'Production preview did not start: ' + logs);

  async function html(path) {
    const result = await fetch(origin + path);
    assert.equal(result.status, 200, path);
    return (await result.text()).replaceAll('<!-- -->', '');
  }
  assert.match(await html('/categories'), /3 poems/);
  assert.match(await html('/categories/topics'), /1 poem/);
  const music = await html('/categories/musical-life-and-instruments');
  assert.match(music, /A Guitar Fixture/);
  assert.doesNotMatch(music, /An Edited Fixture/);
  const reader = await html('/poems/' + fixtures[0]._id);
  assert.match(reader, /Explore related subjects/);
  assert.match(reader, /Musical Life and Instruments/);
  assert.doesNotMatch(reader, /Travels \/ Italy/);
  assert.match(await html('/search?category=musical-life-and-instruments'), /A Guitar Fixture/);
  assert.match(await html('/poems?category=musical-life-and-instruments'), /A Guitar Fixture/);
  assert.match(await html('/'), /Musical Life and Instruments/);

  await confirmAssignment(client, db, runId, idKey(fixtures[1]._id), 'musical-life-and-instruments');
  await poems.updateOne({ _id: fixtures[3]._id }, { $addToSet: { categories: 'nature' } });
  const beforeRollback = await snapshot(db);
  const rolledBack = [];
  for (const { poemKey } of await listReceipts(db, runId)) rolledBack.push(await rollbackClassification(client, db, runId, poemKey));
  verifySnapshot(beforeRollback, await snapshot(db), rolledBack);
  assert.deepEqual((await poems.findOne({ _id: fixtures[0]._id })).categories, ['gardens']);
  assert.deepEqual((await poems.findOne({ _id: fixtures[1]._id })).categories, ['musical-life-and-instruments']);
  assert.deepEqual((await poems.findOne({ _id: fixtures[3]._id })).categories, ['musical-life-and-instruments', 'nature']);
  assert.ok(rolledBack.some(({ status }) => status === 'conflict'));
  assert.doesNotMatch(await html('/categories/musical-life-and-instruments'), /A Guitar Fixture/);

  const generated = await categorize(['--dry-run', '--poem-id', String(fixtures[0]._id), '--provider', 'keywords']);
  assert.equal(generated.poems, 1);
  assert.deepEqual((await poems.findOne({ _id: fixtures[0]._id })).categories, ['gardens']);
  const applied = await categorize(['--apply', '--run-id', generated.runId]);
  assert.equal(applied.changed, 1);
  assert.ok(applied.verified);
  const replayed = await categorize(['--apply', '--run-id', generated.runId]);
  assert.equal(replayed.changed, 0);
  const reverted = await categorize(['--rollback', '--run-id', generated.runId]);
  assert.equal(reverted.changed, 1);
  assert.ok(reverted.verified);
  assert.deepEqual((await poems.findOne({ _id: fixtures[0]._id })).categories, ['gardens']);

  console.log('Categorization verified: stale detection, atomic receipts, additive slug assignments, public rendering, rollback and editorial preservation.');
} finally {
  server?.kill();
  try {
    await db.dropDatabase();
    const scratch = await realpath(cliWorkspace);
    if (dirname(scratch) === tempParent && basename(scratch).startsWith('berman-categorization-')) {
      await rm(scratch, { recursive: true });
    }
  } finally {
    await client.close();
  }
}
