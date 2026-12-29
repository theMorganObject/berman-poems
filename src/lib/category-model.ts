import type { ThematicCategory } from '../types/category.ts';

export const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface PoemCategoryReferences {
  id: string;
  categoryIds?: unknown;
  categories?: unknown;
}

export interface CategoryNode extends ThematicCategory {
  path: string[];
  lineage: ThematicCategory[];
  poemIds: ReadonlySet<string>;
  descendantCount: number;
}

export function categoryPath(category: Pick<CategoryNode, 'path'>): string {
  return '/categories/' + category.path.join('/');
}

export function categoryLabel(category: Pick<CategoryNode, 'lineage'>): string {
  return category.lineage.map(({ name }) => name).join(' / ');
}

export function categoryPoemCount(count: number): string {
  return count.toLocaleString('en-US') + (count === 1 ? ' poem' : ' poems');
}

export function validateCategoryTree(categories: readonly ThematicCategory[]) {
  const byId = new Map<string, ThematicCategory>();
  const bySlug = new Map<string, ThematicCategory>();
  const children = new Map<string | null, ThematicCategory[]>();
  for (const category of categories) {
    if (!category.id.trim() || !category.name.trim() || !CATEGORY_SLUG.test(category.slug)) {
      throw new Error('A category requires an ID, name and lowercase URL slug.');
    }
    if (byId.has(category.id)) throw new Error('Duplicate category ID: ' + category.id);
    if (bySlug.has(category.slug)) throw new Error('Duplicate category slug: ' + category.slug);
    byId.set(category.id, category);
    bySlug.set(category.slug, category);
    const siblings = children.get(category.parentId) ?? [];
    siblings.push(category);
    children.set(category.parentId, siblings);
  }

  const checked = new Set<string>();
  for (const category of categories) {
    const chain = new Set<string>();
    let current: ThematicCategory | undefined = category;
    while (current && !checked.has(current.id)) {
      if (chain.has(current.id)) throw new Error('Circular category hierarchy at ' + current.slug);
      chain.add(current.id);
      const parentId: string | null = current.parentId;
      current = parentId === null ? undefined : byId.get(parentId);
      if (parentId !== null && !current) throw new Error('Unknown parent category: ' + parentId);
    }
    for (const id of chain) checked.add(id);
  }
  for (const siblings of children.values()) {
    siblings.sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
  }
  return { byId, bySlug, children };
}

export function directCategoryIds(poem: PoemCategoryReferences, bySlug: ReadonlyMap<string, ThematicCategory>): Set<string> {
  const modern = Array.isArray(poem.categoryIds) ? poem.categoryIds.filter((value): value is string => typeof value === 'string') : [];
  const legacy = Array.isArray(poem.categories)
    ? poem.categories.flatMap((slug) => typeof slug === 'string' ? bySlug.get(slug)?.id ?? [] : []) : [];
  return new Set([...modern, ...legacy]);
}

export function buildCategoryIndex(categories: readonly ThematicCategory[], poems: readonly PoemCategoryReferences[]) {
  const tree = validateCategoryTree(categories);
  const active = new Map<string, CategoryNode>();
  const stack = (tree.children.get(null) ?? []).toReversed();
  while (stack.length) {
    const category = stack.pop()!;
    if (category.status !== 'active') continue;
    const parents = category.parentId === null ? [] : active.get(category.parentId)!.lineage;
    const lineage = [...parents, category];
    active.set(category.id, {
      ...category, lineage, path: lineage.map(({ slug }) => slug),
      poemIds: new Set(), descendantCount: 0,
    });
    stack.push(...(tree.children.get(category.id) ?? []).toReversed());
  }

  const memberships = new Map<string, Set<string>>();
  const direct = new Map<string, string[]>();
  for (const poem of poems) {
    const assigned = [...directCategoryIds(poem, tree.bySlug)].filter((id) => active.has(id));
    if (assigned.length) direct.set(poem.id, assigned);
    for (const id of assigned) {
      for (const node of active.get(id)!.lineage) {
        const related = memberships.get(node.id) ?? new Set<string>();
        related.add(poem.id);
        memberships.set(node.id, related);
      }
    }
  }

  const nodes = [...active.values()].filter(({ lineage }) =>
    lineage.every(({ id, hideWhenEmpty }) => !hideWhenEmpty || memberships.has(id)));
  const byId = new Map(nodes.map((category) => [category.id, category]));
  const bySlug = new Map(nodes.map((category) => [category.slug, category]));
  const byPath = new Map(nodes.map((category) => [category.path.join('/'), category]));
  const children = new Map<string | null, CategoryNode[]>();
  for (const node of nodes) {
    node.poemIds = memberships.get(node.id) ?? node.poemIds;
    const siblings = children.get(node.parentId) ?? [];
    siblings.push(node);
    children.set(node.parentId, siblings);
    for (const parent of node.lineage.slice(0, -1)) {
      const visibleParent = byId.get(parent.id);
      if (visibleParent) visibleParent.descendantCount += 1;
    }
  }

  const directByPoem = new Map([...direct].map(([id, assigned]) => [
    id, nodes.filter((node) => assigned.includes(node.id)),
  ]));
  return { nodes, byId, bySlug, byPath, children, directByPoem, roots: children.get(null) ?? [] };
}

export function planCategorySeed(existing: readonly ThematicCategory[], seed: readonly ThematicCategory[]) {
  const { byId, bySlug } = validateCategoryTree(existing);
  validateCategoryTree(seed);
  const preservedIds = new Map(seed.map((entry) => [
    entry.id, byId.get(entry.id)?.id ?? bySlug.get(entry.slug)?.id ?? entry.id,
  ]));
  if (new Set(preservedIds.values()).size !== preservedIds.size) {
    throw new Error('Existing category IDs and slugs conflict with the seed.');
  }
  const additions = seed.filter(({ id }) => !byId.has(preservedIds.get(id)!))
    .map((entry) => ({ ...entry, parentId: entry.parentId === null ? null : preservedIds.get(entry.parentId)! }));
  validateCategoryTree([...existing, ...additions]);
  return additions;
}
