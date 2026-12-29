import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import { assignCategories, removeCategories, seedCategories, uncategorizedPoems } from '../src/lib/category-store.ts';

const uri = process.env.MONGODB_URI;
assert.ok(uri, 'Set MONGODB_URI to a disposable local MongoDB server.');
const endpoint = new URL(uri);
assert.equal(endpoint.protocol, 'mongodb:');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname), 'This test runs against loopback only.');

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
const db = client.db('thematic_test_' + randomUUID().replaceAll('-', ''));
const subjects = db.collection('categories');
const poems = db.collection('poems');
let server;
let logs = '';

try {
  assert.deepEqual(await seedCategories(db), { existing: 0, planned: 40, inserted: 0 });
  assert.equal(await subjects.countDocuments(), 0);
  assert.equal((await seedCategories(db, true)).inserted, 40);
  await subjects.updateOne({ _id: 'theme:ghosts-and-dreams' }, { $set: { hideWhenEmpty: true } });
  await subjects.updateOne({ _id: 'theme:places' }, { $set: { description: 'Fixture editorial introduction' } });
  assert.equal((await seedCategories(db, true)).inserted, 0);
  assert.equal(await subjects.countDocuments(), 40);
  assert.equal((await subjects.findOne({ _id: 'theme:places' })).description, 'Fixture editorial introduction');
  await subjects.insertMany([
    { _id: 'archived-volume-subject', slug: 'archived-subject', name: 'Archived Subject', status: 'archived', parentId: null },
    { _id: 'child-of-archived', slug: 'child-of-archived', name: 'Child of Archived', status: 'active', parentId: 'archived-volume-subject' },
    { _id: 'dream-figures', slug: 'dream-figures', name: 'Dream Figures', status: 'active', parentId: 'theme:ghosts-and-dreams' },
  ]);
  await poems.insertMany([
    { _id: 'alpha', title: 'A Garden Note', content: 'A paper path.', date: '2020-08-21', poemNumber: 1, categories: ['nature'] },
    { _id: 'beta', title: 'A River Note', content: 'A water path.', date: '2020-08-22', poemNumber: 2 },
    { _id: 'gamma', title: 'Unassigned Fixture', body: 'Blank map.', status: 'published' },
    { _id: 'draft', title: 'Unpublished Fixture', body: 'Hidden.', status: 'draft' },
  ]);

  const set = [
    { poemId: 'alpha', categoryId: 'theme:gardens' },
    { poemId: 'alpha', categoryId: 'theme:italy' },
    { poemId: 'beta', categoryId: 'theme:rivers-and-mountains' },
    { poemId: 'draft', categoryId: 'theme:gardens' },
  ];
  await assert.rejects(assignCategories(db, [set[0], { poemId: 'missing', categoryId: 'theme:gardens' }], true), /Unknown poem/);
  await assert.rejects(assignCategories(db, [{ poemId: 'alpha', categoryId: 'child-of-archived' }], true), /Category is inactive/);
  assert.equal((await assignCategories(db, set)).modified, 0);
  assert.equal((await poems.findOne({ _id: 'alpha' })).categoryIds, undefined);
  assert.equal((await assignCategories(db, [...set, set[0]], true)).modified, 3);
  assert.equal((await assignCategories(db, set, true)).modified, 0);
  assert.deepEqual((await poems.findOne({ _id: 'alpha' })).categoryIds.toSorted(), ['theme:gardens', 'theme:italy']);
  assert.deepEqual((await uncategorizedPoems(db)).map(({ id }) => id), ['gamma']);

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
  assert.ok(ready, 'Production preview failed to start: ' + logs);

  const request = async (path, status = 200) => {
    const response = await fetch(origin + path, { redirect: 'manual' });
    assert.equal(response.status, status, path);
    return response;
  };
  const html = async (path) => (await (await request(path)).text()).replaceAll('<!-- -->', '');

  const categoryIndex = await html('/categories');
  assert.match(categoryIndex, /Themes &amp; Subjects/);
  assert.match(categoryIndex, /Fixture editorial introduction/);
  assert.doesNotMatch(categoryIndex, /Ghosts and Dreams|Archived Subject/);
  const topics = await html('/categories/topics');
  assert.match(topics, /2 poems/);
  assert.match(topics, /A Garden Note/);
  assert.match(topics, /A River Note/);
  assert.doesNotMatch(topics, /Unpublished Fixture|Unassigned Fixture/);
  assert.match(await html('/categories/topics/nature/gardens'), /1 poem/);
  assert.match(await html('/categories/native-american'), /No published poems have been assigned/);
  await request('/categories/ghosts-and-dreams', 404);
  await request('/categories/ghosts-and-dreams/dream-figures', 404);
  await request('/categories/archived-subject/child-of-archived', 404);
  assert.equal((await request('/categories/gardens', 308)).headers.get('location'), '/categories/topics/nature/gardens');

  const search = await html('/search?q=path&category=italy');
  assert.match(search, /A Garden Note/);
  assert.doesNotMatch(search, /A River Note/);
  const archive = await html('/poems?category=nature&collection=poem-a-day');
  assert.match(archive, /2 poems found/);
  const reader = await html('/poems/alpha?category=nature');
  assert.match(reader, /Explore related subjects/);
  assert.match(reader, /Travels \/ Italy/);
  assert.match(reader, /\/poems\/beta\?category=nature/);
  assert.match(reader, /Back to Nature/);
  assert.match(await html('/poems/alpha'), /Table of contents/);
  assert.match(await html('/collections/poem-a-day'), /\/poems\?collection=poem-a-day&amp;category=italy/);
  const sitemap = await html('/sitemap.xml');
  assert.match(sitemap, /\/categories\/topics\/nature\/gardens<\/loc>/);
  assert.doesNotMatch(sitemap, /\/categories\/native-american<\/loc>/);

  assert.equal((await removeCategories(db, [
    { poemId: 'alpha', categoryId: 'theme:nature' }, set[0], set[1],
  ], true)).modified, 1);
  assert.equal((await removeCategories(db, [set[0]], true)).modified, 0);
  assert.deepEqual((await poems.findOne({ _id: 'alpha' })).categories, []);
  assert.deepEqual((await poems.findOne({ _id: 'alpha' })).categoryIds, []);
  assert.deepEqual((await uncategorizedPoems(db)).map(({ id }) => id), ['alpha', 'gamma']);

  console.log('Thematic categories verified: MongoDB seed replay, reviewed imports and removal, deduplicated counts, published visibility, search, and sequential reading.');
} finally {
  server?.kill();
  try { await db.dropDatabase(); } finally { await client.close(); }
}
