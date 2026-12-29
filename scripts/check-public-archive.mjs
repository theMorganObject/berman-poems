import assert from 'node:assert/strict';

const origin = process.argv[2] ?? 'http://127.0.0.1:3000';
const expectedCount = process.argv[3] ? Number(process.argv[3]) : undefined;
const duplicateIds = ['6761c5989548e20a22eee4fc', '6761c5989548e20a22eee4fd'];
const septemberId = '6761c5999548e20a22eee503';

async function request(path, status, method = 'GET') {
  const result = await fetch(new URL(path, origin), { redirect: 'manual', method });
  assert.equal(result.status, status, method + ' ' + path);
  return result;
}

async function html(path) {
  return (await request(path, 200)).text();
}

const home = await html('/');
assert.match(home, /<h1>Collected\s*<br\/>Poems<\/h1>/);
const collection = await html('/collections/poem-a-day');
assert.match(collection, /Table of contents/);
assert.match(collection, /poem-a-day\?page=2#contents/);
assert.match(await html('/collections/poem-a-day?page=2'), /Page (?:<!-- -->)?2(?:<!-- -->)? of /);
const search = await html('/search?number=6');
for (const id of duplicateIds) assert.ok(search.includes('/poems/' + id), 'Both poems numbered 6 are searchable');
assert.equal(new Set((await (await request('/api/get-poem-id?number=6', 200)).json()).ids).size, 2);

const [august, september] = await Promise.all([
  html('/poems?year=2020&month=08&sort=oldest'),
  html('/poems?year=2020&month=09&sort=oldest'),
]);
assert.ok(!august.includes('/poems/' + septemberId));
assert.ok(september.includes('/poems/' + septemberId));

const id = duplicateIds[0];
const poem = await html('/poems/' + id);
assert.match(poem, /<article class="reading-document">/);
assert.match(poem, /<div class="verse-line">/);
assert.match(poem, /"@type":"CreativeWork"/);
assert.match(poem, new RegExp('rel="canonical" href="[^"]+/poems/' + id + '"'));
assert.match(poem, /Table of contents/);
const source = await (await request('/api/poems/' + id, 200)).json();
const phrase = [...source.content.matchAll(/\p{L}{3,}\s+\p{L}{3,}/gu)]
  .map(([match]) => match.replace(/\s+/g, ' '))
  .find((match) => !(source.title + ' ' + source.excerpt).toLowerCase().includes(match.toLowerCase()));
assert.ok(phrase, 'The fixture should provide at least one body-only phrase');
assert.ok((await html('/search?' + new URLSearchParams({ q: '"' + phrase + '"', number: '6' }))).includes('/poems/' + id));
assert.match(await html('/search?number=999999999999999'), /No poems match these filters/);

assert.equal((await request('/info', 308)).headers.get('location'), '/about');
assert.equal((await request('/poems/search?number=6', 308)).headers.get('location'), '/search?number=6');
assert.match((await request('/discover', 307)).headers.get('location'), /^\/poems\/[^/]+$/);
await request('/poems/000000000000000000000000', 404);
await request('/collections/unknown-volume', 404);
await request('/admin', 404);
await request('/admin/login', 404);
await request('/api/auth/providers', 404);
await request('/api/poems/add', 404, 'POST');
await request('/api/poems/' + id, 404, 'PUT');

const sitemap = await (await request('/sitemap.xml', 200)).text();
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
const poemUrls = urls.filter((path) => /^\/poems\/[^/]+$/.test(path));
if (expectedCount !== undefined) assert.equal(poemUrls.length, expectedCount);
assert.ok(poemUrls.includes('/poems/' + septemberId));
assert.ok(urls.includes('/collections/poem-a-day'));
assert.ok(!urls.some((path) => path.startsWith('/admin')));
console.log('Public archive verified: ' + poemUrls.length + ' poem URLs, duplicate numbers, month boundaries, exact phrase search, server-rendered verse, redirects, and editorial boundaries.');
