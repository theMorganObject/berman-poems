import { cache } from 'react';
import type { Filter } from 'mongodb';
import { connectToDatabase, mongoIdCandidates } from './mongodb';
import {
  type ArchiveRecord, archiveFromRecords, comparePoems, readPoem, slug, untrashedPoems,
} from './archive-model';
import { ARCHIVE_PAGE_SIZE, type ArchiveQuery, literalPattern, matchesDate, resultExcerpt, terms } from './archive-query';

export const publishedPoems: Filter<ArchiveRecord> = {
  ...untrashedPoems,
  $or: [{ status: 'published' }, { status: { $exists: false }, content: { $type: 'string' } }],
};

const summaryFields = {
  slug: 1, title: 1, poemNumber: 1, date: 1, writtenOn: 1, publishedAt: 1,
  excerpt: 1, isFeatured: 1, status: 1, collectionSlugs: 1, categoryIds: 1, categories: 1,
};

function idFilter(id: string) {
  return { $in: mongoIdCandidates(id) };
}

export const getArchive = cache(async () => {
  const db = await connectToDatabase();
  const [records, collections, links] = await Promise.all([
    db.collection<ArchiveRecord>('poems').find(publishedPoems).project<ArchiveRecord>(summaryFields).toArray(),
    db.collection<ArchiveRecord>('collections').find().sort({ position: 1, _id: 1 }).toArray(),
    db.collection<ArchiveRecord>('collectionPoems').find().sort({ _id: 1 }).toArray(),
  ]);
  return {
    ...archiveFromRecords(records, collections, links),
    categoryReferences: records.map(({ _id, categoryIds, categories }) => ({ id: String(_id), categoryIds, categories })),
  };
});

export const getReadingPoem = cache(async (identifier: string) => {
  if (!identifier || identifier.length > 160) return null;
  const db = await connectToDatabase();
  const collection = db.collection<ArchiveRecord>('poems');
  const exact = await collection.findOne({ $and: [publishedPoems, { _id: idFilter(identifier) }] });
  if (exact) return readPoem(exact);
  if (!slug(identifier)) return null;
  const matches = await collection.find({ $and: [publishedPoems, { slug: identifier }] }).limit(2).toArray();
  return matches.length === 1 ? readPoem(matches[0]) : null;
});

export async function findArchiveResults(query: ArchiveQuery, categoryPoemIds?: ReadonlySet<string>) {
  const db = await connectToDatabase();
  const collection = db.collection<ArchiveRecord>('poems');
  const archive = await getArchive();
  const searchTerms = terms(query.q);
  const scoped = query.collection
    ? new Set(archive.collections.find(({ slug }) => slug === query.collection)?.entries.map(({ poem }) => poem.id) ?? [])
    : undefined;
  let candidates = archive.poems.filter((poem) =>
    (!scoped || scoped.has(poem.id))
    && (!categoryPoemIds || categoryPoemIds.has(poem.id))
    && (!query.number || poem.number === Number(query.number))
    && matchesDate(poem, query));

  if (searchTerms.length && candidates.length) {
    const matchText: Filter<ArchiveRecord>[] = searchTerms.map((term) => ({
      $or: ['title', 'body', 'content', 'excerpt'].map((field) => ({
        [field]: { $regex: literalPattern(term), $options: 'i' },
      })),
    }));
    const number = /^\d{1,15}$/.test(query.q) ? Number(query.q) : undefined;
    const matches = await collection.find({
      $and: [publishedPoems, number === undefined ? { $and: matchText } : {
        $or: [{ $and: matchText }, { poemNumber: number }],
      }],
    }).project({ _id: 1 }).toArray();
    const matchIds = new Set(matches.map(({ _id }) => String(_id)));
    candidates = candidates.filter(({ id }) => matchIds.has(id));
  }

  candidates.sort((a, b) => comparePoems(a, b, query.sort));
  const pages = Math.max(1, Math.ceil(candidates.length / ARCHIVE_PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const poems = candidates.slice((page - 1) * ARCHIVE_PAGE_SIZE, page * ARCHIVE_PAGE_SIZE);
  const excerpts = new Map<string, string>();
  if (searchTerms.length && poems.length) {
    const ids = poems.flatMap(({ id }) => idFilter(id).$in);
    const sources = await collection.find({ $and: [publishedPoems, { _id: { $in: ids } }] })
      .project<ArchiveRecord>({ body: 1, content: 1, excerpt: 1 }).toArray();
    for (const source of sources) {
      const { id, body, excerpt } = readPoem(source);
      const snippet = resultExcerpt(body, query.q, excerpt);
      if (snippet) excerpts.set(id, snippet);
    }
  }

  return { archive, poems, excerpts, page, pages, count: candidates.length };
}

export async function randomPoemId(): Promise<string | undefined> {
  const db = await connectToDatabase();
  const [poem] = await db.collection<ArchiveRecord>('poems')
    .aggregate([{ $match: publishedPoems }, { $sample: { size: 1 } }, { $project: { _id: 1 } }]).toArray();
  return poem ? String(poem._id) : undefined;
}

export async function poemIdsByNumber(number: number): Promise<string[]> {
  const db = await connectToDatabase();
  const matches = await db.collection<ArchiveRecord>('poems')
    .find({ $and: [publishedPoems, { poemNumber: number }] }).sort({ _id: 1 }).project({ _id: 1 }).toArray();
  return matches.map(({ _id }) => String(_id));
}

export async function legacyPublicPoem(id: string) {
  const db = await connectToDatabase();
  return db.collection<ArchiveRecord>('poems').findOne({ $and: [publishedPoems, { _id: idFilter(id) }] });
}
