import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPoemUpdate, buildPublication, editFilter, editVersion } from '../src/lib/poem-edit.ts';
import { parseRevision, PoemValidationError } from '../src/lib/poem-model.ts';
import { initialCategories } from '../src/lib/category-seed.ts';
import { readPoem } from '../src/lib/archive-model.ts';
import { parseStudioPoem, studioPoem, studioSubjects } from '../src/lib/studio-model.ts';

const subjects = studioSubjects(initialCategories);
const legacy = {
  _id: 'legacy', title: 'Poem', date: 'Unknown', content: 'Line  \nLine two\n',
  poemNumber: 1, location: 'Grants Pass', dedication: 'For the reader', categories: ['nature'],
};
const earlier = studioPoem(legacy, initialCategories, subjects).input;

test('edit revisions reject absent, negative, fractional, and overflowing values', () => {
  assert.equal(parseRevision(0), 0);
  assert.equal(parseRevision(4), 4);
  for (const value of [undefined, null, '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => parseRevision(value), PoemValidationError);
  }
});

test('clearing optional metadata removes stored fields and records editor/revision', () => {
  const update = buildPoemUpdate(legacy, { ...earlier, location: undefined, dedication: undefined, content: '  New line\n' },
    earlier, subjects, 0, 'owner@example.com');
  assert.deepEqual(update.$unset, { location: '', dedication: '' });
  assert.equal(update.$set._revision, 1);
  assert.equal(update.$set.updatedBy, 'owner@example.com');
  assert.ok(update.$set.updatedAt instanceof Date);
  assert.equal(update.$set.content, '  New line\n');
  assert.equal(update.$set.date, undefined);
  assert.equal(update.$set._id, undefined);
});

test('set and unset never target the same optional metadata field', () => {
  const update = buildPoemUpdate(legacy, { ...earlier, location: 'Corvallis', dedication: undefined }, earlier, subjects, 2, 'owner@example.com');
  assert.equal(update.$set.location, 'Corvallis');
  assert.deepEqual(update.$unset, { dedication: '' });
  assert.equal(buildPoemUpdate(legacy, { ...earlier, location: 'Corvallis', dedication: 'For Jane' },
    earlier, subjects, 3, 'owner@example.com').$unset, undefined);
});

test('modern text and both category storage shapes load into one edit', () => {
  const record = { ...legacy, status: 'published', writtenOn: '2023-12-01', body: '\tÅ verse\r\n\r\n  Second  ',
    bodyFormat: 'plain', categories: ['nature', 'unlisted'], categoryIds: ['theme:gardens', 'theme:italy', 'historic-id'],
    notes: 'Private fixture note', collectionSlugs: ['a-collection'] };
  const editor = studioPoem(record, initialCategories, subjects);
  const current = editor.input;
  assert.equal(current.content, record.body);
  assert.equal(current.bodyFormat, 'plain');
  assert.equal(current.date, '2023-12-01');
  assert.deepEqual(new Set(current.categories), new Set(['italy', 'nature', 'gardens']));
  assert.deepEqual(new Set(editor.unavailableSubjects), new Set(['historic-id', 'unlisted']));
  const unrelated = buildPoemUpdate(record, { ...current, title: 'New title' }, current, subjects, 4, 'owner@example.com');
  for (const field of ['_id', 'body', 'content', 'date', 'writtenOn', 'categoryIds', 'categories', 'notes', 'collectionSlugs']) {
    assert.equal(Object.hasOwn(unrelated.$set, field), false);
  }
  const edit = buildPoemUpdate(record, { ...current, content: '  新\r\n\r\nLast  ', categories: ['italy', 'animals'] },
    current, subjects, 4, 'owner@example.com');
  assert.equal(edit.$set.body, '  新\r\n\r\nLast  ');
  assert.equal(edit.$set.content, edit.$set.body);
  assert.deepEqual(edit.$set.categoryIds, ['theme:italy', 'historic-id']);
  assert.deepEqual(edit.$set.categories, ['italy', 'animals', 'unlisted']);
  assert.notEqual(editVersion(record), editVersion({ ...record, categoryIds: [] }));
  assert.deepEqual(editFilter(record, 4)._revision, 4);
});

test('existing unknown dates and original numbers may be retained without bypassing new-poem validation', () => {
  assert.equal(parseStudioPoem(earlier, subjects, earlier).date, 'Unknown');
  assert.throws(() => parseStudioPoem(earlier, subjects), PoemValidationError);
  assert.throws(() => parseStudioPoem({ ...earlier, date: '2025-02-29' }, subjects), PoemValidationError);
  assert.throws(() => parseStudioPoem({ ...earlier, date: '2024-02-29', categories: ['absent-slug'] }, subjects), PoemValidationError);
});

test('publication preserves literal verse and deduplicates by author and request, independently of date and number', () => {
  const input = parseStudioPoem({ ...earlier, date: '2024-02-29', bodyFormat: 'plain', content: '\t新 & <literal>\r\n\r\n  second  ' }, subjects);
  const key = '359574ee-992b-4f9d-bf29-ce8ee551bf7d';
  const first = buildPublication(input, 'owner@example.com', key);
  const retry = buildPublication(input, 'owner@example.com', key);
  const different = buildPublication({ ...input, title: 'Different' }, 'owner@example.com', key);
  assert.equal(first._id.toString(), retry._id.toString());
  assert.equal(first._publication, retry._publication);
  assert.equal(first._id.toString(), different._id.toString());
  assert.notEqual(first._publication, different._publication);
  assert.notEqual(first._id.toString(), buildPublication(input, 'other@example.com', key)._id.toString());
  assert.notEqual(first._id.toString(), buildPublication(input, 'owner@example.com')._id.toString());
  assert.equal(readPoem(first).body, input.content);
  assert.equal(readPoem(first).format, 'plain');
  assert.equal(first.status, 'published');
  assert.deepEqual(first.collectionSlugs, ['poem-a-day']);
});
