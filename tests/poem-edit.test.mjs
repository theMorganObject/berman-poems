import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPoemUpdate } from '../src/lib/poem-edit.ts';
import { parseRevision, PoemValidationError } from '../src/lib/poem-model.ts';

const poem = { title: 'Poem', date: '2020-08-01', content: 'Line  \nLine two\n',
  poemNumber: 1, excerpt: '', isFeatured: false, categories: [] };

test('edit revisions reject absent, negative, fractional, and overflowing values', () => {
  assert.equal(parseRevision(0), 0);
  assert.equal(parseRevision(4), 4);
  for (const value of [undefined, null, '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => parseRevision(value), PoemValidationError);
  }
});

test('clearing optional metadata removes stored fields and records editor/revision', () => {
  const update = buildPoemUpdate(poem, 0, 'owner@example.com');
  assert.deepEqual(update.$unset, { location: '', dedication: '' });
  assert.equal(update.$set._revision, 1);
  assert.equal(update.$set.updatedBy, 'owner@example.com');
  assert.ok(update.$set.updatedAt instanceof Date);
  assert.equal(update.$set.content, poem.content);
});

test('set and unset never target the same optional metadata field', () => {
  const update = buildPoemUpdate({ ...poem, location: 'Corvallis' }, 2, 'owner@example.com');
  assert.equal(update.$set.location, 'Corvallis');
  assert.deepEqual(update.$unset, { dedication: '' });
  assert.equal(buildPoemUpdate({ ...poem, location: 'Corvallis', dedication: 'For Jane' }, 3, 'owner@example.com').$unset, undefined);
});
