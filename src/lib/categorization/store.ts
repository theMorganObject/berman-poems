import { BSON, ObjectId, type Db, type MongoClient } from 'mongodb';
import { untrashedPoems } from '../archive-model.ts';
import { readStoredCategoryDefinitions } from '../category-store.ts';
import { mongoIdCandidates } from '../mongodb.ts';
import {
  activeTaxonomy, canonicalHash, classificationHash, digest, existingSlugs, idKey, representativeSample,
  type Classification, type SourcePoem, type TaxonomyEntry,
} from './model.ts';

export const AUDIT_COLLECTION = 'poemCategorizationAudit';

type CategoryState = { present: false } | { present: true; value: unknown };

export interface SnapshotRow {
  poemKey: string;
  canonicalHash: string;
  categories: CategoryState;
}

interface Receipt {
  _id: string;
  runId: string;
  poemKey: string;
  poemId: SourcePoem['_id'];
  result: Classification;
  appliedAt: string;
  provider: string;
  taxonomyHash: string;
  before: CategoryState;
  after: CategoryState;
  canonicalHash: string;
  added: string[];
  confirmed: string[];
  confirmedAt?: string;
  rolledBackAt?: string;
  removed?: string[];
}

export interface Operation {
  poemKey: string;
  status: 'applied' | 'unchanged' | 'already-processed' | 'stale' | 'conflict' | 'rolled-back';
  added?: string[];
  removed?: string[];
  preserved?: string[];
  expected?: CategoryState;
  detail?: string;
}

export function sourceIdentity(client: MongoClient, db: Db): string {
  return digest({ database: db.databaseName, cluster: client.options.srvHost ?? client.options.hosts.map(String).sort() });
}

export async function authoritativeTaxonomy(db: Db): Promise<TaxonomyEntry[]> {
  const taxonomy = activeTaxonomy(await readStoredCategoryDefinitions(db));
  if (!taxonomy.length) throw new Error('The database has no active stored taxonomy. Use a seeded review database or seed this target after approval.');
  return taxonomy;
}

export async function sourceInventory(db: Db) {
  return db.collection<SourcePoem>('poems').find(untrashedPoems).sort({ poemNumber: 1, date: 1, _id: 1 })
    .project<SourcePoem>({ _id: 1, categoryIds: 1, categories: 1 }).toArray();
}

export async function selectSources(db: Db, options: { limit?: number; uncategorized?: boolean; poemId?: string }) {
  const poems = db.collection<SourcePoem>('poems');
  if (options.poemId) {
    const matches = await poems.find({ ...untrashedPoems, _id: { $in: mongoIdCandidates(options.poemId) } }).limit(2).toArray();
    if (matches.length !== 1) throw new Error('The poem ID must resolve to exactly one document.');
    return matches;
  }
  const all = await sourceInventory(db);
  const eligible = options.uncategorized ? all.filter(({ categories, categoryIds }) => !categories?.length && !categoryIds?.length) : all;
  return readSources(db, representativeSample(eligible, options.limit).map(({ _id }) => idKey(_id)));
}

function typedId(key: string): SourcePoem['_id'] {
  if (key.startsWith('string:')) return key.slice(7);
  if (key.startsWith('object:') && /^[\da-f]{24}$/i.test(key.slice(7))) return new ObjectId(key.slice(7));
  throw new Error('Invalid recorded poem identifier.');
}

export async function readSources(db: Db, keys: readonly string[], preserveBson = false) {
  const rows = await db.collection<SourcePoem>('poems')
    .find({ ...untrashedPoems, _id: { $in: keys.map(typedId) } }, { promoteValues: !preserveBson }).toArray();
  const byId = new Map(rows.map((row) => [idKey(row._id), row]));
  return keys.flatMap((key) => byId.get(key) ?? []);
}

function categoryState(poem: SourcePoem): CategoryState {
  return Object.hasOwn(poem, 'categories')
    ? { present: true, value: BSON.EJSON.serialize(poem.categories ?? null, { relaxed: false }) }
    : { present: false };
}

export async function snapshot(db: Db): Promise<SnapshotRow[]> {
  const records = await db.collection<SourcePoem>('poems').find({}, { promoteValues: false }).toArray();
  return records.map((poem) => ({
    poemKey: idKey(poem._id), canonicalHash: canonicalHash(poem), categories: categoryState(poem),
  })).sort((a, b) => a.poemKey.localeCompare(b.poemKey));
}

export function verifySnapshot(before: SnapshotRow[], after: SnapshotRow[], operations: Operation[]): void {
  if (before.length !== after.length) throw new Error('Critical integrity failure: poem count changed.');
  const updated = new Map(after.map((row) => [row.poemKey, row]));
  const expected = new Map(operations.flatMap((row) => row.expected ? [[row.poemKey, row.expected] as const] : []));
  for (const row of before) {
    const current = updated.get(row.poemKey);
    if (!current || current.canonicalHash !== row.canonicalHash) {
      throw new Error('Critical integrity failure: a poem ID or canonical field changed.');
    }
    if (digest(current.categories) !== digest(expected.get(row.poemKey) ?? row.categories)) {
      throw new Error('Critical integrity failure: unexpected category changes were detected.');
    }
  }
}

function receiptKey(runId: string, poemKey: string) {
  return runId + ':' + digest(poemKey);
}

export async function applyClassification(
  client: MongoClient, db: Db, runId: string, poemKey: string, result: Classification,
  taxonomy: readonly TaxonomyEntry[], taxonomyHash: string, provider: string, threshold: number,
): Promise<Operation> {
  const slugs = new Set(taxonomy.map(({ slug }) => slug));
  if (result.suggestions.some(({ slug }) => !slugs.has(slug))) throw new Error('The report contains a category absent from the active taxonomy.');
  const eligible = result.suggestions.filter(({ confidence }) => confidence >= threshold).map(({ slug }) => slug);
  if (!eligible.length || result.error) return { poemKey, status: 'unchanged' };
  const poems = db.collection<SourcePoem>('poems');
  const audit = db.collection<Receipt>(AUDIT_COLLECTION);
  const _id = receiptKey(runId, poemKey);
  return client.withSession((session) => session.withTransaction(async () => {
    if (await audit.findOne({ _id }, { session })) return { poemKey, status: 'already-processed' } as const;
    const poem = await poems.findOne({ ...untrashedPoems, _id: typedId(poemKey) }, { session });
    if (!poem || String(poem._id) !== result.poemId || classificationHash(poem) !== result.contentHash
        || canonicalHash(poem) !== result.canonicalHash) {
      return { poemKey, status: 'stale', detail: 'The poem or its existing assignments changed after analysis.' } as const;
    }
    const before = categoryState(poem);
    if (before.present && (!Array.isArray(before.value) || before.value.some((slug) => typeof slug !== 'string'))) {
      return { poemKey, status: 'conflict', detail: 'The existing category field is not an array of slugs.' } as const;
    }
    const existing = new Set(existingSlugs(poem, taxonomy));
    const added = [...new Set(eligible)].filter((slug) => !existing.has(slug));
    if (!added.length) return { poemKey, status: 'unchanged' } as const;

    await poems.updateOne({ _id: poem._id }, { $addToSet: { categories: { $each: added } } }, { session });
    const updated = (await poems.findOne({ _id: poem._id }, { session }))!;
    const after = categoryState(updated);
    if (!after.present || !Array.isArray(after.value)
        || new Set(after.value).size !== new Set([...(poem.categories ?? []), ...added]).size
        || [...(poem.categories ?? []), ...added].some((slug) => !(after.value as string[]).includes(slug))
        || canonicalHash(updated) !== canonicalHash(poem)) {
      throw new Error('Critical integrity failure: additive update did not match its expected result.');
    }
    await audit.insertOne({
      _id, runId, poemKey, poemId: poem._id, result, appliedAt: new Date().toISOString(),
      provider, taxonomyHash, before, after, canonicalHash: canonicalHash(poem), added, confirmed: [],
    }, { session });
    return { poemKey, status: 'applied', added, expected: after } as const;
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
}

export async function listReceipts(db: Db, runId: string) {
  return db.collection<Receipt>(AUDIT_COLLECTION).find({ runId }).sort({ _id: 1 }).toArray();
}

export async function confirmAssignment(client: MongoClient, db: Db, runId: string, poemKey: string, slug: string) {
  const audit = db.collection<Receipt>(AUDIT_COLLECTION);
  const _id = receiptKey(runId, poemKey);
  return client.withSession((session) => session.withTransaction(async () => {
    const receipt = await audit.findOne({ _id }, { session });
    const poem = await db.collection<SourcePoem>('poems').findOne({ _id: typedId(poemKey) }, { session });
    if (!receipt || receipt.rolledBackAt || !receipt.added.includes(slug) || !poem?.categories?.includes(slug)) {
      throw new Error('No current assignment from that run can be confirmed.');
    }
    await audit.updateOne({ _id }, {
      $addToSet: { confirmed: slug }, $set: { confirmedAt: new Date().toISOString() },
    }, { session });
    return { poemKey, slug, status: 'confirmed' };
  }));
}

export async function rollbackClassification(client: MongoClient, db: Db, runId: string, poemKey: string): Promise<Operation> {
  const audit = db.collection<Receipt>(AUDIT_COLLECTION);
  const poems = db.collection<SourcePoem>('poems');
  const _id = receiptKey(runId, poemKey);
  return client.withSession((session) => session.withTransaction(async () => {
    const receipt = await audit.findOne({ _id }, { session });
    if (!receipt || receipt.rolledBackAt) return { poemKey, status: 'already-processed' } as const;
    const poem = await poems.findOne({ _id: receipt.poemId }, { session });
    if (!poem || canonicalHash(poem) !== receipt.canonicalHash
        || digest(categoryState(poem)) !== digest(receipt.after)) {
      return { poemKey, status: 'conflict', detail: 'Poem data or its category state changed since application. Editorial review is required.' } as const;
    }
    const removable = receipt.added.filter((slug) => !receipt.confirmed.includes(slug));
    const remaining = (poem.categories ?? []).filter((slug) => !removable.includes(slug));
    const expected: CategoryState = receipt.before.present || remaining.length ? { present: true, value: remaining } : { present: false };
    if (removable.length) {
      await poems.updateOne({ _id: poem._id }, expected.present
        ? { $pull: { categories: { $in: removable } } } : { $unset: { categories: '' } }, { session });
      const updated = (await poems.findOne({ _id: poem._id }, { session }))!;
      if (digest(categoryState(updated)) !== digest(expected) || canonicalHash(updated) !== receipt.canonicalHash) {
        throw new Error('Critical integrity failure: rollback did not match its expected result.');
      }
    }
    await audit.updateOne({ _id }, { $set: { rolledBackAt: new Date().toISOString(), removed: removable } }, { session });
    return { poemKey, status: 'rolled-back', removed: removable, preserved: receipt.confirmed, expected } as const;
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
}
