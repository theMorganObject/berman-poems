import type { Db, Document, Filter } from 'mongodb';
import { literalPattern, terms, type SearchParams } from './archive-query';
import { archiveDate, isTrashedPoem, summary, untrashedPoems, type ArchiveRecord } from './archive-model';
import { isCompositionDay } from './poem-model';
import type { SubjectChoice } from './studio-model';

export function studioFilters(params: SearchParams) {
  const value = (key: string) => typeof params[key] === 'string' ? params[key].trim() : '';
  const sort = value('sort');
  const from = value('from');
  const to = value('to');
  return {
    q: value('q').slice(0, 160), category: value('category').slice(0, 120),
    from: isCompositionDay(from) ? from : '', to: isCompositionDay(to) ? to : '',
    sort: sort === 'oldest' || sort === 'title' || sort === 'number' ? sort : 'newest' as const,
    view: value('view') === 'trash' ? 'trash' : '',
    page: /^[1-9]\d{0,5}$/.test(value('page')) ? Number(value('page')) : 1,
  };
}

export async function listStudioPoems(db: Db, filters: ReturnType<typeof studioFilters>, subjects: readonly SubjectChoice[], size = 25) {
  const conditions: Filter<ArchiveRecord>[] = [
    filters.view === 'trash' ? { trashedAt: { $exists: true } } : untrashedPoems,
  ];
  const textTerms = terms(filters.q);
  if (textTerms.length) {
    const matchText = textTerms.map((term) => ({
      $or: ['title', 'body', 'content'].map((field) => ({ [field]: { $regex: literalPattern(term), $options: 'i' } })),
    }));
    conditions.push(/^\d{1,15}$/.test(filters.q)
      ? { $or: [{ poemNumber: Number(filters.q) }, { $and: matchText }] } : { $and: matchText });
  }
  if (filters.category) {
    const descendants = new Set<string>();
    const slugs = [];
    // The shared subject list is in parent-before-child order.
    for (const { id, slug, parentId } of subjects) {
      if (slug === filters.category || (parentId && descendants.has(parentId))) {
        descendants.add(id);
        slugs.push(slug);
      }
    }
    conditions.push({ $or: [{ categoryIds: { $in: [...descendants] } }, { categories: { $in: slugs } }] });
  }
  const sort: Document = filters.sort === 'title' ? { title: 1, _id: 1 }
    : filters.sort === 'number' ? { poemNumber: 1, _id: 1 }
    : { missingDate: 1, writtenKey: filters.sort === 'oldest' ? 1 : -1, _id: 1 };
  const range = { ...(filters.from ? { $gte: filters.from } : {}), ...(filters.to ? { $lte: filters.to } : {}) };
  const [result] = await db.collection<ArchiveRecord>('poems').aggregate<{
    total: { count: number }[];
    records: (ArchiveRecord & { visible: boolean })[];
  }>([
    { $match: { $and: conditions } },
    { $set: { dateText: { $convert: { input: { $ifNull: ['$writtenOn', '$date'] }, to: 'string', onError: '', onNull: '' } } } },
    { $set: { dateParts: { $regexFind: { input: '$dateText', regex: /^\d{4}(?:-\d{2}(?:-\d{2})?)?(?=$|T)/ } } } },
    { $set: { writtenKey: { $ifNull: ['$dateParts.match', ''] }, missingDate: { $eq: ['$dateParts', null] } } },
    ...(filters.from || filters.to ? [{ $match: { writtenKey: { $ne: '', ...range } } }] : []),
    { $facet: {
      total: [{ $count: 'count' }],
      records: [{ $sort: sort }, { $skip: (filters.page - 1) * size }, { $limit: size },
        { $project: {
          title: 1, poemNumber: 1, date: 1, writtenOn: 1, trashedAt: 1, _revision: 1,
          visible: { $or: [{ $eq: ['$status', 'published'] }, { $and: [
            { $eq: [{ $type: '$status' }, 'missing'] }, { $eq: [{ $type: '$content' }, 'string'] },
          ] }] },
        } },
      ],
    } },
  ], { collation: { locale: 'en', strength: 2, numericOrdering: true } }).toArray();
  const count = result.total[0]?.count ?? 0;
  return { count, pages: Math.max(1, Math.ceil(count / size)),
    poems: result.records.map((record) => ({
      ...summary(record), visible: !isTrashedPoem(record) && record.visible,
      trashedOn: archiveDate(record.trashedAt),
      revision: typeof record._revision === 'number' ? record._revision : 0,
    })) };
}

export async function nextPoemNumber(db: Db) {
  const [record] = await db.collection<ArchiveRecord>('poems').find({ poemNumber: { $type: 'number', $lt: Number.MAX_SAFE_INTEGER } })
    .sort({ poemNumber: -1 }).project({ poemNumber: 1 }).limit(1).toArray();
  const highest = record?.poemNumber;
  return typeof highest === 'number' && Number.isSafeInteger(highest) && highest > 0 ? highest + 1 : 1;
}
