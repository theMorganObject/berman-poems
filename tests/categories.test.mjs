import assert from 'node:assert/strict';
import { test } from 'node:test';
import { poemPath } from '../src/lib/archive-model.ts';
import { archiveQuery, pagePath } from '../src/lib/archive-query.ts';
import { buildCategoryIndex, categoryLabel, categoryPath, planCategorySeed, validateCategoryTree } from '../src/lib/category-model.ts';
import { initialCategories } from '../src/lib/category-seed.ts';
import { parseCategoryAssignments } from '../src/lib/category-store.ts';

const id = (slug) => 'theme:' + slug;

test('the author seed includes all 40 categories in the original order and terminology', () => {
  const index = buildCategoryIndex(initialCategories, []);
  assert.equal(index.nodes.length, 40);
  assert.deepEqual(index.roots.map(({ name }) => name), [
    'Places', 'Travels', 'People', 'Topics', 'Literary Concerns/Allusions',
    'Ghosts and Dreams', 'Native American', 'Musical Life and Instruments',
  ]);
  assert.deepEqual(index.roots.map(({ descendantCount }) => descendantCount), [4, 6, 6, 11, 5, 0, 0, 0]);
  assert.deepEqual(index.children.get(id('nature')).map(({ name }) => name), [
    'birds and flowers', 'gardens', 'rivers and mountains', 'storms and weather', 'animals',
  ]);
  const birds = index.bySlug.get('birds-and-flowers');
  assert.equal(categoryPath(birds), '/categories/topics/nature/birds-and-flowers');
  assert.equal(categoryLabel(birds), 'Topics / Nature / birds and flowers');
  assert.equal(index.bySlug.get('arcata-mckinleyville').name, 'Arcata/Mckinleyville');
});

test('parent counts include direct and descendant assignments exactly once', () => {
  const poems = [
    { id: 'p1', categoryIds: [id('topics'), id('nature'), id('gardens'), id('italy')], categories: ['gardens'] },
    { id: 'p2', categoryIds: [id('gardens'), id('nature')] },
    { id: 'p3', categories: ['nature', 'japan', 'absent'] },
    { id: 'p4', categoryIds: [] },
  ];
  const index = buildCategoryIndex(initialCategories, poems);
  assert.deepEqual([...index.bySlug.get('topics').poemIds].sort(), ['p1', 'p2', 'p3']);
  assert.deepEqual([...index.bySlug.get('nature').poemIds].sort(), ['p1', 'p2', 'p3']);
  assert.deepEqual([...index.bySlug.get('gardens').poemIds].sort(), ['p1', 'p2']);
  assert.deepEqual([...index.bySlug.get('travels').poemIds].sort(), ['p1', 'p3']);
  assert.deepEqual(index.directByPoem.get('p2').map(({ slug }) => slug), ['nature', 'gardens']);
  assert.equal(index.directByPoem.has('p4'), false);
});

test('archived and draft branches are excluded and hide-when-empty uses descendant counts', () => {
  const categories = initialCategories.map((entry) => entry.slug === 'places' ? { ...entry, status: 'archived' }
    : entry.slug === 'travels' ? { ...entry, status: 'draft' }
    : ['topics', 'people', 'ghosts-and-dreams'].includes(entry.slug) ? { ...entry, hideWhenEmpty: true } : entry);
  const index = buildCategoryIndex(categories, [
    { id: 'p1', categoryIds: [id('morgantown'), id('italy'), id('animals')] },
  ]);
  for (const slug of ['places', 'morgantown', 'travels', 'italy', 'ghosts-and-dreams', 'people', 'carroll']) {
    assert.equal(index.bySlug.has(slug), false);
  }
  assert.equal(index.bySlug.get('topics').poemIds.size, 1);
  assert.equal(index.bySlug.get('native-american').poemIds.size, 0);
});

test('category validation rejects ambiguous slugs, orphaned nodes, and cycles at any depth', () => {
  const roots = initialCategories.filter(({ parentId }) => parentId === null);
  const base = roots[0];
  assert.throws(() => validateCategoryTree([base, { ...base, id: 'duplicate-slug' }]), /Duplicate category slug/);
  assert.throws(() => validateCategoryTree([{ ...base, parentId: 'missing' }]), /Unknown parent category/);
  assert.throws(() => validateCategoryTree([{ ...base, parentId: base.id }]), /Circular/);
  assert.throws(() => validateCategoryTree([
    { ...base, parentId: id('travels') },
    { ...roots[1], parentId: base.id },
  ]), /Circular/);
  const deeper = [...initialCategories, {
    id: 'editorial:seabirds', slug: 'seabirds', name: 'Seabirds', parentId: id('birds-and-flowers'), status: 'active', sortOrder: 0,
  }];
  assert.equal(buildCategoryIndex(deeper, []).bySlug.get('seabirds').path.length, 4);
});

test('seeding is repeatable and preserves existing IDs, edits, and custom definitions', () => {
  const legacy = { ...initialCategories[0], id: 'legacy:places', name: 'Places as edited', description: 'Provided text' };
  const custom = { id: 'custom', slug: 'custom', name: 'Custom', parentId: null, status: 'active', sortOrder: 20 };
  const planned = planCategorySeed([legacy, custom], initialCategories);
  assert.equal(planned.length, 39);
  assert.equal(planned.find(({ slug }) => slug === 'grants-pass').parentId, legacy.id);
  assert.deepEqual(planCategorySeed([legacy, custom, ...planned], initialCategories), []);
  const renamed = initialCategories.map((entry) => entry.slug === 'nature' ? { ...entry, name: 'New Nature', slug: 'natural-world' } : entry);
  assert.deepEqual(planCategorySeed(renamed, initialCategories), []);
  assert.equal(buildCategoryIndex(renamed, []).bySlug.get('natural-world').id, id('nature'));
});

test('assignment manifests validate every record and deduplicate repeated relationships', () => {
  const entry = { poemId: 'p1', categoryId: id('gardens') };
  assert.deepEqual(parseCategoryAssignments([entry, entry]), [entry]);
  assert.throws(() => parseCategoryAssignments([entry, { poemId: ' ', categoryId: id('gardens') }]), /Assignment 2/);
  assert.throws(() => parseCategoryAssignments(entry), /JSON array/);
});

test('theme filters and sequential reading context round-trip through URLs', () => {
  const filter = archiveQuery({ category: 'nature', collection: 'poem-a-day', year: '2020', sort: 'title' });
  assert.equal(filter.category, 'nature');
  assert.equal(pagePath('/search', filter, 2), '/search?collection=poem-a-day&category=nature&year=2020&sort=title&page=2');
  assert.equal(pagePath('/categories/topics/nature', archiveQuery({ sort: 'newest' }, 'oldest'), 2, 'oldest'),
    '/categories/topics/nature?sort=newest&page=2');
  assert.equal(poemPath('p1', undefined, { slug: 'nature', sort: 'title' }), '/poems/p1?category=nature&sort=title');
  assert.equal(poemPath('p1', undefined, { slug: 'nature', sort: 'oldest' }), '/poems/p1?category=nature');
  assert.equal(poemPath('p1', 'poem-a-day'), '/poems/p1?collection=poem-a-day');
});
