import { ObjectId, type AnyBulkWriteOperation, type Db } from 'mongodb';
import { untrashedPoems } from './archive-model.ts';
import type { ThematicCategory } from '../types/category.ts';
import { buildCategoryIndex, planCategorySeed, validateCategoryTree } from './category-model.ts';
import { initialCategories } from './category-seed.ts';
import { mongoIdCandidates } from './mongodb.ts';

interface CategoryDocument extends Omit<ThematicCategory, 'id' | 'parentId' | 'createdAt' | 'updatedAt'> {
  _id: ObjectId | string;
  parentId?: ObjectId | string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

interface CategoryPoem {
  _id: ObjectId | string;
  title?: string;
  date?: string;
  writtenOn?: string;
  status?: string;
  categoryIds?: string[];
  categories?: string[];
}

interface Assignment {
  poemId: string;
  categoryId: string;
}

function isoDate(value: Date | string | undefined) {
  return value instanceof Date ? value.toISOString() : value;
}

export async function readStoredCategoryDefinitions(db: Db): Promise<ThematicCategory[]> {
  const documents = await db.collection<CategoryDocument>('categories').find().toArray();
  return documents.map(({ _id, parentId, createdAt, updatedAt, coverImage, ...fields }) => {
    if (typeof fields.slug !== 'string' || typeof fields.name !== 'string') {
      throw new Error('Category ' + String(_id) + ' is missing a name or slug.');
    }
    return {
      ...fields,
      id: String(_id),
      parentId: parentId == null ? null : String(parentId),
      sortOrder: Number.isSafeInteger(fields.sortOrder) ? fields.sortOrder : 0,
      status: fields.status === undefined || fields.status === 'active' ? 'active'
        : fields.status === 'archived' ? 'archived' : 'draft',
      hideWhenEmpty: fields.hideWhenEmpty === true,
      coverImage: typeof coverImage === 'string' && coverImage.startsWith('/') && !coverImage.startsWith('//')
        && !coverImage.includes('\\') ? coverImage : undefined,
      createdAt: isoDate(createdAt),
      updatedAt: isoDate(updatedAt),
    };
  });
}

export async function readCategoryDefinitions(db: Db) {
  const existing = await readStoredCategoryDefinitions(db);
  return [...existing, ...planCategorySeed(existing, initialCategories)];
}

export async function seedCategories(db: Db, apply = false) {
  const existing = await readStoredCategoryDefinitions(db);
  const additions = planCategorySeed(existing, initialCategories);
  if (apply) {
    const collection = db.collection<CategoryDocument>('categories');
    await collection.createIndex({ slug: 1 }, { unique: true });
    if (additions.length) {
      const now = new Date();
      const result = await collection.bulkWrite(additions.map(({ id, ...fields }) => ({
        updateOne: {
          filter: { _id: id },
          update: { $setOnInsert: { ...fields, createdAt: now, updatedAt: now } },
          upsert: true,
        },
      })));
      return { existing: existing.length, planned: additions.length, inserted: result.upsertedCount };
    }
  }
  return { existing: existing.length, planned: additions.length, inserted: 0 };
}

export function parseCategoryAssignments(input: unknown): Assignment[] {
  if (!Array.isArray(input)) throw new Error('Assignments must be a JSON array.');
  const assignments = new Map<string, Assignment>();
  for (const [index, row] of input.entries()) {
    const { poemId, categoryId } = row ?? {};
    if (typeof poemId !== 'string' || !poemId.trim() || poemId !== poemId.trim()
      || typeof categoryId !== 'string' || !categoryId.trim() || categoryId !== categoryId.trim()) {
      throw new Error('Assignment ' + (index + 1) + ' requires a poemId and categoryId.');
    }
    assignments.set(JSON.stringify([poemId, categoryId]), { poemId, categoryId });
  }
  return [...assignments.values()];
}

async function writeAssignments(db: Db, input: unknown, operation: 'assign' | 'remove', apply: boolean) {
  const assignments = parseCategoryAssignments(input);
  if (!assignments.length) return { assignments: 0, poems: 0, modified: 0 };
  const collection = db.collection<CategoryPoem>('poems');
  const poemIds = [...new Set(assignments.map(({ poemId }) => poemId))];
  const [definitions, records] = await Promise.all([
    readStoredCategoryDefinitions(db),
    collection.find({ ...untrashedPoems, _id: { $in: poemIds.flatMap(mongoIdCandidates) } })
      .project<CategoryPoem>({ categoryIds: 1, categories: 1 }).toArray(),
  ]);
  const { byId } = validateCategoryTree(definitions);
  const byPoem = new Map(records.map((record) => [String(record._id), record]));
  const assignmentsByPoem = new Map<CategoryPoem, ThematicCategory[]>();
  for (const { poemId, categoryId } of assignments) {
    const poem = byPoem.get(poemId);
    if (!poem) throw new Error('Unknown poem: ' + poemId);
    const category = byId.get(categoryId);
    if (!category) throw new Error('Unknown stored category: ' + categoryId + '. Run the category seed first.');
    if (operation === 'assign') {
      let ancestor: ThematicCategory | undefined = category;
      while (ancestor) {
        if (ancestor.status !== 'active') throw new Error('Category is inactive: ' + categoryId);
        ancestor = ancestor.parentId === null ? undefined : byId.get(ancestor.parentId);
      }
    }
    if ((poem.categoryIds !== undefined && !Array.isArray(poem.categoryIds))
      || (operation === 'remove' && poem.categories !== undefined && !Array.isArray(poem.categories))) {
      throw new Error('Poem has an invalid category array: ' + poemId);
    }
    const current = assignmentsByPoem.get(poem) ?? [];
    current.push(category);
    assignmentsByPoem.set(poem, current);
  }

  if (!apply) return { assignments: assignments.length, poems: poemIds.length, modified: 0 };
  const updates: AnyBulkWriteOperation<CategoryPoem>[] = [...assignmentsByPoem].map(([poem, categories]) => {
    const ids = categories.map(({ id }) => id);
    const update = operation === 'assign' ? { $addToSet: { categoryIds: { $each: ids } } } : {
      $pull: { categoryIds: { $in: ids }, categories: { $in: categories.map(({ slug }) => slug) } },
    };
    return { updateOne: { filter: { ...untrashedPoems, _id: poem._id }, update } };
  });
  const result = await collection.bulkWrite(updates);
  if (result.matchedCount !== poemIds.length) {
    throw new Error('Some poems became unavailable during the import. Review the input and rerun the import.');
  }
  return { assignments: assignments.length, poems: poemIds.length, modified: result.modifiedCount };
}

export function assignCategories(db: Db, input: unknown, apply = false) {
  return writeAssignments(db, input, 'assign', apply);
}

export function removeCategories(db: Db, input: unknown, apply = false) {
  return writeAssignments(db, input, 'remove', apply);
}

export async function uncategorizedPoems(db: Db) {
  const [categories, poems] = await Promise.all([
    readCategoryDefinitions(db),
    db.collection<CategoryPoem>('poems').find(untrashedPoems).sort({ _id: 1 }).project<CategoryPoem>({
      title: 1, date: 1, writtenOn: 1, status: 1, categoryIds: 1, categories: 1,
    }).toArray(),
  ]);
  const index = buildCategoryIndex(categories, poems.map(({ _id, categories, categoryIds }) => ({
    id: String(_id), categories, categoryIds,
  })));
  return poems.filter(({ _id }) => !index.directByPoem.has(String(_id))).map(({ _id, title, writtenOn, date, status }) => ({
    id: String(_id), title, date: writtenOn ?? date, status: status ?? 'legacy',
  }));
}
