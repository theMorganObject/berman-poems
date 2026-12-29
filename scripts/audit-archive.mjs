import { loadEnvFile } from 'node:process';
import { createHash } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { readPoem } from '../src/lib/archive-model.ts';
import assert from 'node:assert/strict';

try {
  loadEnvFile('.env.local');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
try {
  loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const { MONGODB_URI, MONGODB_DB = 'poetry_db' } = process.env;
if (!MONGODB_URI) throw new Error('Set MONGODB_URI before running the archive audit.');
const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 6000 });
try {
  const database = client.db(MONGODB_DB);
  const collections = await database.listCollections({}, { nameOnly: true }).toArray();
  const poems = await database.collection('poems').find().sort({ _id: 1 }).toArray();
  const hash = createHash('sha256');
  const fields = {};
  const numbers = new Map();
  const dates = new Map();
  const statuses = new Map();
  const dateFormats = new Map();
  const lengths = [];
  const whitespace = { tabs: 0, repeatedSpaces: 0, hardBreaks: 0, softBreaks: 0, leadingWhitespace: 0, html: 0 };
  const increment = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const poem of poems) {
    // Include exact source strings, including whitespace, without printing any poem text.
    hash.update(JSON.stringify(poem) + '\n');
    for (const field of Object.keys(poem)) fields[field] = (fields[field] ?? 0) + 1;
    if (poem.poemNumber != null) increment(numbers, poem.poemNumber);
    if (poem.date) increment(dates, String(poem.date));
    increment(statuses, poem.status ?? 'legacy');
    const date = poem.date;
    increment(dateFormats, typeof date !== 'string' ? typeof date
      : /^\d{4}-\d{2}-\d{2}$/.test(date) ? 'YYYY-MM-DD'
      : /^unknown$/i.test(date.trim()) ? 'Unknown' : 'Other text');
    const body = poem.content ?? poem.body ?? '';
    const publicSource = readPoem(poem);
    if (typeof poem.title === 'string' && poem.title.trim()) assert.equal(publicSource.title, poem.title);
    assert.equal(publicSource.body, typeof poem.body === 'string' ? poem.body : poem.content ?? '');
    assert.equal(publicSource.id, String(poem._id));
    if (typeof body === 'string') {
      lengths.push({ id: String(poem._id), lines: body.split(/\r\n|\r|\n/).length });
      if (/\t/.test(body)) whitespace.tabs++;
      if (/\S {2,}\S/.test(body)) whitespace.repeatedSpaces++;
      if (/(?: {2,}|\\)\r?\n/.test(body)) whitespace.hardBreaks++;
      if (/[^\s\\]\r?\n(?=\S)/.test(body)) whitespace.softBreaks++;
      if (/^[ \t]+\S/m.test(body)) whitespace.leadingWhitespace++;
      if (/<[a-z]+(?:[ >])/i.test(body)) whitespace.html++;
    }
  }
  console.log(JSON.stringify({
    count: poems.length,
    contentDigest: hash.digest('hex'),
    collections: collections.map(({ name }) => name).sort(),
    fields, statuses: Object.fromEntries(statuses), dateFormats: Object.fromEntries(dateFormats), whitespace,
    duplicateNumbers: Array.from(numbers).filter(([, count]) => count > 1),
    duplicateDateCount: Array.from(dates).filter(([, count]) => count > 1).length,
    firstDate: Array.from(dates.keys()).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort().at(0),
    lastDate: Array.from(dates.keys()).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort().at(-1),
    sourceReadCheck: 'IDs, titles, and exact source bodies match',
    samples: lengths.sort((a, b) => a.lines - b.lines).filter(({ lines }) => lines > 2)
      .filter((_, index, values) => index === 0 || index === values.length - 1),
    boundaryRecords: poems.filter(({ poemNumber, date }) => poemNumber === 6 || date === '2020-09-01')
      .map(({ _id, poemNumber, date }) => ({ id: String(_id), poemNumber, date })),
  }, null, 2));
} catch (error) {
  // Driver connection errors can include infrastructure details.
  console.error(error.code || error.name);
  process.exitCode = 1;
} finally {
  await client.close();
}
