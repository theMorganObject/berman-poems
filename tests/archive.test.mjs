import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  archiveDate, archiveFromRecords, comparePoems, orderVolume, poemPath, readPoem, summary,
} from '../src/lib/archive-model.ts';
import { archiveQuery, literalPattern, matchesDate, pagePath, resultExcerpt, terms } from '../src/lib/archive-query.ts';
import { verseLine, verseLines } from '../src/lib/verse.ts';

test('archive dates represent the source calendar day regardless of local time zone', () => {
  const september = summary({ _id: 'a', date: '2020-09-01' });
  const august = summary({ _id: 'b', date: '2020-08-31' });
  const augustFilter = archiveQuery({ year: '2020', month: '08' });
  assert.equal(matchesDate(august, augustFilter), true);
  assert.equal(matchesDate(september, augustFilter), false);
  assert.equal(matchesDate(september, archiveQuery({ date: '2020-09-01' })), true);
  assert.deepEqual(archiveDate('2020-02-30'), { key: '', label: '2020-02-30' });
  assert.deepEqual(archiveDate('1949-05'), { key: '1949-05', label: 'May 1949' });
  assert.deepEqual(archiveDate('1949'), { key: '1949', label: '1949' });
  assert.deepEqual(archiveDate('Unknown'), { key: '', label: 'Unknown' });
});

test('chronology retains both records with the same number and date and places unknown dates last', () => {
  const poems = [
    { _id: 'b', title: 'Second', poemNumber: 6, date: '2020-08-26' },
    { _id: 'a', title: 'First', poemNumber: 6, date: '2020-08-26' },
    { _id: 'c', title: 'Undated', date: 'Unknown' },
  ].map(summary);
  assert.deepEqual(poems.toSorted((a, b) => comparePoems(a, b, 'newest')).map(({ id }) => id), ['a', 'b', 'c']);
  assert.deepEqual(poems.toSorted((a, b) => comparePoems(a, b, 'oldest')).map(({ id }) => id), ['a', 'b', 'c']);
  assert.equal(poems.filter(({ number }) => number === 6).length, 2);
});

test('collection sections and curated order are independent of the global chronology', () => {
  const later = summary({ _id: 'later', date: '2023-03-01' });
  const earlier = summary({ _id: 'earlier', date: '1930-01-01' });
  const third = summary({ _id: 'third', date: '1980-01-01' });
  const volume = { id: 'volume', slug: 'volume', title: 'Volume', order: 'curated',
    sections: [{ id: 'first', title: 'First section', position: 1 }, { id: 'second', title: 'Second section', position: 2 }] };
  const entries = [
    { poem: earlier, sectionId: 'second', position: 0 },
    { poem: later, sectionId: 'first', position: 0 },
    { poem: third, sectionId: 'first', position: 1 },
  ];
  assert.deepEqual(orderVolume(volume, entries).map(({ poem }) => poem.id), ['later', 'third', 'earlier']);
  assert.deepEqual(orderVolume({ ...volume, order: 'chronological' }, entries).map(({ poem }) => poem.id), ['third', 'later', 'earlier']);
  assert.equal(poemPath(later.id, 'volume'), '/poems/later?collection=volume');
  assert.equal(poemPath(later.id), '/poems/later');
});

test('a public reading retains exact author source, including CRLF, stanzas and indentation', () => {
  const body = '  First line  \r\n\tIndented line\r\n\r\nThird\\\r\nLast  ';
  const reading = readPoem({ _id: 'a', title: '  Title  ', poemNumber: 6, date: 'Unknown',
    publishedAt: '2024-02-01T11:02:03.000Z', content: body, dedication: ' For my friend  ' });
  assert.equal(reading.body, body);
  assert.equal(reading.title, '  Title  ');
  assert.equal(reading.dedication, ' For my friend  ');
  assert.equal(reading.published.key, '2024-02-01');
  assert.deepEqual(verseLines(reading.body), ['  First line  ', '\tIndented line', '', 'Third\\', 'Last  ']);
  assert.deepEqual(verseLine('\tIndented line  ', true), { indent: '\t', text: 'Indented line  ' });
  assert.deepEqual(verseLine('Third\\', true), { indent: '', text: 'Third' });
  assert.deepEqual(verseLine('Third\\', true, false), { indent: '', text: 'Third\\' });
  assert.deepEqual(verseLine('Third\\', false), { indent: '', text: 'Third\\' });
  assert.equal(readPoem({ _id: 'b', body }).format, 'plain');
});

test('collection membership is many-to-many and excludes unpublished volumes', () => {
  const archive = archiveFromRecords([
    { _id: 'legacy', title: 'Original series' },
    { _id: 'shared', title: 'Shared', status: 'published', collectionSlugs: ['poem-a-day', 'book'] },
    { _id: 'assigned', title: 'Assigned explicitly' },
    { _id: 'unassigned', title: 'Unassigned', collectionSlugs: [] },
  ], [
    { _id: 'volume-1', slug: 'book', title: 'Published book', status: 'published' },
    { _id: 'private-volume', slug: 'private', title: 'Draft book', status: 'draft' },
  ], [
    { _id: 'one', poemId: 'assigned', collectionId: 'private-volume' },
  ]);
  assert.deepEqual(archive.collections.map(({ slug }) => slug), ['poem-a-day', 'book']);
  assert.deepEqual(archive.collections[0].entries.map(({ poem }) => poem.id), ['legacy', 'shared']);
  assert.deepEqual(archive.memberships.get('shared').map(({ slug }) => slug), ['poem-a-day', 'book']);
  assert.equal(archive.memberships.has('assigned'), false);
  assert.equal(archive.memberships.has('unassigned'), false);
  assert.equal(archive.poems.length, 4);
});

test('quoted search, metacharacters and URL filters are predictable', () => {
  const q = archiveQuery({ q: ' comet "morning sky" [star] ', number: '6', sort: 'oldest', year: '2020', month: '08', page: '2' });
  assert.deepEqual(terms(q.q), ['comet', 'morning sky', '[star]']);
  assert.equal(new RegExp(literalPattern('[star]')).test('The [star] was bright'), true);
  assert.equal(new RegExp(literalPattern('[star]')).test('The star was bright'), false);
  assert.equal(new RegExp(literalPattern('morning sky')).test('morning\n sky'), true);
  assert.equal(pagePath('/search', q, 3), '/search?q=comet+%22morning+sky%22+%5Bstar%5D&number=6&year=2020&month=08&sort=oldest&page=3');
  assert.match(resultExcerpt('A long line.\nThe morning sky is bright.', '"morning sky"'), /morning sky/);
  assert.equal(archiveQuery({ page: '-20', sort: 'unsupported', month: '13' }).page, 1);
});
