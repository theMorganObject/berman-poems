import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoClient, ObjectId } from 'mongodb';
import { seedCategories } from '../src/lib/category-store.ts';
import { editVersion } from '../src/lib/poem-edit.ts';
import { selectSources } from '../src/lib/categorization/store.ts';

const uri = process.env.STUDIO_TEST_MONGODB_URI;
assert.ok(uri, 'Set STUDIO_TEST_MONGODB_URI to a disposable loopback MongoDB instance.');
const endpoint = new URL(uri);
assert.equal(endpoint.protocol, 'mongodb:');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname));
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
const db = client.db('writing_desk_test_' + randomUUID().replaceAll('-', ''));
const records = db.collection('poems');
const require = createRequire(import.meta.url);
const { encode } = require('next-auth/jwt');
const secret = randomBytes(32).toString('base64');
const author = 'author@example.com';
let app;
let logs = '';

try {
  await seedCategories(db, true);
  await db.collection('categories').insertOne({ _id: 'retired-id', slug: 'retired-subject',
    name: 'Retired subject', status: 'archived', parentId: null });
  const fixtureId = new ObjectId();
  await records.insertMany([
    { _id: fixtureId, title: 'Fixture in the Garden', writtenOn: '2023-03-15', poemNumber: 8, status: 'published',
      body: '\tOriginal modern line\r\n\r\n  next line', content: 'Older shadow copy', bodyFormat: 'plain',
      categories: ['retired-subject'], categoryIds: ['theme:gardens', 'retired-id'], dedication: 'Keep initially',
      annotations: 'Fixture notes stay on the record', location: 'A custom town', collectionSlugs: ['poem-a-day'] },
    { _id: 'legacy-fixture', title: 'An Undated Fixture', date: 'Unknown', poemNumber: 8,
      content: 'A legacy searchable line\n', categories: ['art'] },
  ]);
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  app = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, SITE_URL: origin, MONGODB_URI: uri, MONGODB_DB: db.databaseName,
      ENABLE_LEGACY_AUTHOR_WORKSPACE: 'true', NEXTAUTH_URL: origin, NEXTAUTH_SECRET: secret,
      GOOGLE_CLIENT_ID: 'fixture-client', GOOGLE_CLIENT_SECRET: 'fixture-secret', ADMIN_EMAILS: author },
  });
  app.stdout.on('data', (data) => { logs += data; });
  app.stderr.on('data', (data) => { logs += data; });
  const request = (path, init) => fetch(origin + path, { redirect: 'manual', ...init });
  let ready = false;
  for (let attempt = 0; attempt < 80 && app.exitCode === null; attempt++) {
    try { ready = (await request('/admin/login')).status === 200; } catch { /* Wait for Next to listen. */ }
    if (ready) break;
    await delay(125);
  }
  assert.ok(ready, 'The test application did not start.');
  const cookieName = 'next-auth.session-token';
  const session = await encode({ secret, token: { email: author, name: 'Fixture Author' }, maxAge: 3600 });
  const cookie = cookieName + '=' + session;
  async function read(path, expect = 200, signedIn = true) {
    const response = await request(path, signedIn ? { headers: { cookie } } : undefined);
    assert.equal(response.status, expect, path);
    return response.text();
  }
  async function write(path, method, payload, sessionCookie = cookie, requestOrigin = origin) {
    return request(path, { method, headers: { cookie: sessionCookie, origin: requestOrigin,
      'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  }
  for (const path of ['/admin', '/admin/poems', '/admin/poems/new', '/admin/poems/' + fixtureId + '/edit']) {
    await read(path, 307, false);
  }
  assert.match(await read('/admin'), /The Writing Desk/);
  const newPage = await request('/admin/poems/new', { headers: { cookie } });
  assert.match(newPage.headers.get('cache-control') ?? '', /no-store/);
  assert.match(await newPage.text(), /noindex/);
  assert.equal((await request('/admin/poems/' + fixtureId, { headers: { cookie } })).headers.get('location'),
    '/admin/poems/' + fixtureId + '/edit');
  assert.match(await read('/admin/poems/' + fixtureId + '/edit'), /Original modern line/);
  assert.match(await read('/admin/poems/legacy-fixture/edit'), /A legacy searchable line/);
  assert.match(await read('/admin/poems?q=legacy+searchable'), /An Undated Fixture/);
  assert.match(await read('/admin/poems?q=8&sort=number'), /Fixture in the Garden/);
  const filtered = await read('/admin/poems?from=2023-03-15&to=2023-03-15&category=nature');
  assert.match(filtered, /Fixture in the Garden/);
  assert.doesNotMatch(filtered, /An Undated Fixture/);

  const addPath = '/api/poems/add';
  const editPath = '/api/poems/' + fixtureId;
  const payload = { title: 'Printed Studio Fixture', content: '\t雪 and café  \r\n\r\n    In the garden\r\n',
    date: '2023-03-15', poemNumber: 8, bodyFormat: 'plain', categories: ['gardens'],
    location: 'A place outside the suggestions', dedication: 'For the garden', isFeatured: true, requestId: randomUUID() };
  const expired = cookieName + '=' + await encode({ secret, token: { email: author }, maxAge: -3600 });
  for (const [path, method] of [[addPath, 'POST'], [editPath, 'PUT'], [editPath, 'DELETE'], [editPath, 'PATCH']]) {
    assert.equal((await write(path, method, payload, '')).status, 401);
    assert.equal((await write(path, method, payload, expired)).status, 401);
    assert.equal((await write(path, method, payload, cookie, 'https://another.example')).status, 403);
  }
  for (const invalid of [{ title: '' }, { date: '2023-02-29' }, { content: '   ' },
    { categories: ['unrecognized'] }, { categories: ['retired-subject'] }]) {
    assert.equal((await write(addPath, 'POST', { ...payload, ...invalid })).status, 400);
  }
  assert.equal(await records.countDocuments(), 2);
  const simultaneous = await Promise.all([write(addPath, 'POST', payload), write(addPath, 'POST', payload)]);
  assert.deepEqual(simultaneous.map(({ status }) => status).sort(), [200, 201]);
  const [first, retry] = await Promise.all(simultaneous.map((response) => response.json()));
  assert.equal(first.id, retry.id);
  assert.equal((await write(addPath, 'POST', { ...payload, title: 'Changed request' })).status, 409);
  assert.equal(await records.countDocuments({ poemNumber: 8 }), 3);
  const published = await records.findOne({ _id: new ObjectId(first.id) });
  assert.equal(published.body, payload.content);
  assert.equal(published.location, payload.location);
  assert.equal(published.dedication, payload.dedication);
  assert.deepEqual(published.categories, payload.categories);
  assert.match(await read(first.url, 200, false), /Printed Studio Fixture/);
  assert.match(await read('/search?q=Printed+Studio+Fixture', 200, false), /Printed Studio Fixture/);
  assert.match(await read('/categories/topics/nature/gardens', 200, false), /2 poems/);
  assert.match(await read('/collections/poem-a-day', 200, false), /Printed Studio Fixture/);
  assert.match(await read('/', 200, false), /Printed Studio Fixture/);
  assert.ok((await read('/sitemap.xml', 200, false)).includes(first.url));

  const baseline = await records.findOne({ _id: fixtureId });
  const update = { ...payload, title: 'Retitled Fixture', categories: ['animals'], location: '', dedication: '',
    content: '\tA changed ñ line\n\n    next\n', revision: 0, version: editVersion(baseline) };
  // Categorization jobs can change category fields independently of the author revision.
  await records.updateOne({ _id: fixtureId }, { $addToSet: { categories: 'art' } });
  assert.equal((await write(editPath, 'PUT', update)).status, 409);
  update.version = editVersion(await records.findOne({ _id: fixtureId }));
  const edited = await write(editPath, 'PUT', update);
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).revision, 1);
  assert.equal((await write(editPath, 'PUT', update)).status, 409);
  const after = await records.findOne({ _id: fixtureId });
  assert.equal(after.body, update.content);
  assert.equal(after.content, update.content);
  assert.equal(after.location, undefined);
  assert.equal(after.dedication, undefined);
  assert.equal(after.annotations, baseline.annotations);
  assert.deepEqual(after.collectionSlugs, baseline.collectionSlugs);
  assert.deepEqual(after.categories, ['animals', 'retired-subject']);
  assert.deepEqual(after.categoryIds, ['retired-id']);
  assert.match(await read('/poems/' + fixtureId, 200, false), /Retitled Fixture/);
  assert.match(await read('/categories/topics/nature/gardens', 200, false), /1 poem/);
  assert.match(await read('/categories/topics/nature/animals', 200, false), /Retitled Fixture/);
  assert.match(await read('/search?q=Retitled+Fixture', 200, false), /Retitled Fixture/);

  const publishedId = new ObjectId(first.id);
  const publishedApi = '/api/poems/' + first.id;
  const deletion = { revision: 0, version: editVersion(published) };
  assert.equal((await write(publishedApi, 'DELETE', { revision: 0 })).status, 400);
  assert.equal((await write(publishedApi, 'DELETE', { ...deletion, revision: 1 })).status, 409);
  assert.equal((await write(publishedApi, 'DELETE', deletion)).status, 200);
  assert.equal((await write(publishedApi, 'DELETE', deletion)).status, 200);
  const { trashedAt, trashedBy, _revision: trashRevision, ...trashed } = await records.findOne({ _id: publishedId });
  const { _revision: originalRevision, ...beforeTrash } = published;
  assert.ok(trashedAt instanceof Date);
  assert.equal(trashedBy, author);
  assert.equal(trashRevision, originalRevision + 1);
  assert.deepEqual(trashed, beforeTrash);
  assert.equal((await write(publishedApi, 'PUT', { ...payload, revision: trashRevision })).status, 404);
  assert.equal((await write(addPath, 'POST', payload)).status, 409);
  await read('/admin/poems/' + first.id + '/edit', 404);
  await read(first.url, 404, false);
  await read(publishedApi, 404, false);
  assert.doesNotMatch(await read('/admin/poems'), /Printed Studio Fixture/);
  assert.match(await read('/admin/poems?view=trash'), /Printed Studio Fixture/);
  for (const path of ['/', '/poems', '/collections/poem-a-day', '/categories/topics/nature/gardens']) {
    assert.doesNotMatch(await read(path, 200, false), /Printed Studio Fixture/);
  }
  assert.ok(!(await read('/search?q=Printed+Studio+Fixture', 200, false)).includes(first.url));
  assert.ok(!(await read('/sitemap.xml', 200, false)).includes(first.url));
  assert.ok(!(await read('/api/get-poem-id?number=8', 200, false)).includes(first.id));
  assert.ok(!(await selectSources(db, {})).some(({ _id }) => String(_id) === first.id));
  assert.equal((await write(publishedApi, 'PATCH', { revision: 0, action: 'restore' })).status, 409);
  const restoration = { revision: trashRevision, action: 'restore' };
  assert.equal((await write(publishedApi, 'PATCH', restoration)).status, 200);
  assert.equal((await write(publishedApi, 'PATCH', restoration)).status, 200);
  assert.equal((await write(publishedApi, 'DELETE', deletion)).status, 409);
  const { _revision: restoredRevision, ...restored } = await records.findOne({ _id: publishedId });
  assert.equal(restoredRevision, trashRevision + 1);
  assert.deepEqual(restored, beforeTrash);
  assert.match(await read(first.url, 200, false), /Printed Studio Fixture/);
  assert.match(await read('/categories/topics/nature/gardens', 200, false), /1 poem/);
  assert.ok((await read('/sitemap.xml', 200, false)).includes(first.url));
  assert.doesNotMatch(await read('/admin/poems?view=trash'), /Printed Studio Fixture/);

  const legacy = await records.findOne({ _id: 'legacy-fixture' });
  const legacyApi = '/api/poems/legacy-fixture';
  assert.equal((await write(legacyApi, 'DELETE', { revision: 0, version: editVersion(legacy) })).status, 200);
  await read('/poems/legacy-fixture', 404, false);
  assert.equal((await write(legacyApi, 'PATCH', { revision: 1, action: 'restore' })).status, 200);
  assert.match(await read('/poems/legacy-fixture', 200, false), /An Undated Fixture/);

  const csrf = await request('/api/auth/csrf', { headers: { cookie } });
  const csrfCookie = csrf.headers.getSetCookie().find((value) => value.startsWith('next-auth.csrf-token='));
  assert.match(csrfCookie, /HttpOnly/i);
  assert.match(csrfCookie, /SameSite=Lax/i);
  const { csrfToken } = await csrf.json();
  const logout = await request('/api/auth/signout', { method: 'POST', headers: {
    cookie: cookie + '; ' + csrfCookie.split(';')[0], 'Content-Type': 'application/x-www-form-urlencoded',
  }, body: new URLSearchParams({ csrfToken, callbackUrl: origin + '/admin/login', json: 'true' }) });
  assert.equal(logout.status, 200);
  assert.ok(logout.headers.getSetCookie().some((value) => value.startsWith(cookieName + '=;') && /Max-Age=0/i.test(value)));

  if (process.env.STUDIO_TEST_CHROME) {
    const { checkStudioBrowser } = await import('./check-author-studio-browser.mjs');
    await checkStudioBrowser({ origin, cookieName, session, fixtureId: String(fixtureId) });
  }
  console.log('PASS: Writing Desk access, publishing and retries, editing, Trash and restoration, category counts, search, collections, sitemap, and sign-out.');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  app?.kill();
  await db.dropDatabase();
  await client.close();
}
