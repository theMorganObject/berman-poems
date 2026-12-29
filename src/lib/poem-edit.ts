import { createHash } from 'node:crypto';
import { BSON, ObjectId, type Filter } from 'mongodb';
import type { StudioPoemInput } from '../types/poem';
import { DAILY_SLUG, type ArchiveRecord } from './archive-model.ts';
import { CATEGORY_SLUG } from './category-model.ts';
import { PoemValidationError } from './poem-model.ts';
import { stringReferences, type SubjectChoice } from './studio-model.ts';

const editFields = [
  'title', 'body', 'content', 'bodyFormat', 'writtenOn', 'date', 'poemNumber',
  'excerpt', 'isFeatured', 'location', 'dedication', 'categories', 'categoryIds',
] as const;

function fingerprint(value: object) {
  return createHash('sha256').update(JSON.stringify(BSON.EJSON.serialize(value, { relaxed: false }))).digest('hex');
}

export function editVersion(record: ArchiveRecord) {
  return fingerprint(editFields.map((field) => [field, Object.hasOwn(record, field), record[field]]));
}

export function editFilter(record: ArchiveRecord, revision: number): Filter<ArchiveRecord> {
  return {
    _id: record._id,
    _revision: revision === 0 ? { $in: [0, null] } : revision,
    $and: editFields.map((field) => ({
      [field]: Object.hasOwn(record, field) ? { $exists: true, $eq: record[field] } : { $exists: false },
    })),
  };
}

export function buildPoemUpdate(record: ArchiveRecord, poem: StudioPoemInput, existing: StudioPoemInput,
  subjects: readonly SubjectChoice[], revision: number, editor: string) {
  const set: Record<string, unknown> = { _revision: revision + 1, updatedAt: new Date(), updatedBy: editor };
  const unset: Record<string, ''> = {};
  for (const key of ['title', 'isFeatured'] as const) {
    if (poem[key] !== existing[key]) set[key] = poem[key];
  }
  if (poem.excerpt !== existing.excerpt.trim()) set.excerpt = poem.excerpt;
  for (const key of ['location', 'dedication'] as const) {
    if (poem[key] === existing[key]) continue;
    if (poem[key]) set[key] = poem[key];
    else unset[key] = '';
  }
  if (poem.date !== existing.date) {
    if (Object.hasOwn(record, 'writtenOn')) set.writtenOn = poem.date;
    if (!Object.hasOwn(record, 'writtenOn') || Object.hasOwn(record, 'date')) set.date = poem.date;
  }
  if (poem.content !== existing.content) {
    if (typeof record.body === 'string') set.body = poem.content;
    if (typeof record.body !== 'string' || typeof record.content === 'string') set.content = poem.content;
  }
  if (poem.bodyFormat !== existing.bodyFormat) set.bodyFormat = poem.bodyFormat;

  const active = new Set(subjects.map(({ slug }) => slug));
  const selected = new Set(poem.categories.filter((slug) => active.has(slug)));
  if (selected.size !== existing.categories.length || existing.categories.some((slug) => !selected.has(slug))) {
    // A category can be linked by both ID and slug. Removing it clears both active references.
    const deselectedIds = new Set(subjects.filter(({ slug }) => !selected.has(slug)).map(({ id }) => id));
    set.categories = [...new Set([...selected, ...stringReferences(record.categories)
      .filter((slug) => CATEGORY_SLUG.test(slug) && !active.has(slug))])];
    if (Array.isArray(record.categoryIds)) set.categoryIds = record.categoryIds.filter((id) => !deselectedIds.has(id));
  }
  return { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) };
}

export function buildPublication(poem: StudioPoemInput, editor: string, requestId?: unknown) {
  if (requestId !== undefined && (typeof requestId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId))) {
    throw new PoemValidationError('A valid publication request ID is required.');
  }
  const { content, date, ...fields } = poem;
  const now = new Date();
  // One insert key per author and submission. Matching retries return the same public ID.
  const key = requestId ? fingerprint(['writing-desk', editor.toLowerCase(), requestId.toLowerCase()]) : undefined;
  return {
    ...fields, _id: key ? new ObjectId(key.slice(0, 24)) : new ObjectId(),
    body: content, writtenOn: date, status: 'published', publishedAt: now, createdAt: now, updatedAt: now,
    updatedBy: editor, createdBy: editor, collectionSlugs: [DAILY_SLUG], _revision: 0,
    ...(key ? { _publication: fingerprint([key, { ...poem, categories: [...poem.categories].sort() }]) } : {}),
  };
}
