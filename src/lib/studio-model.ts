import type { ThematicCategory } from '../types/category';
import type { StudioPoemInput } from '../types/poem';
import { isPublishedPoem, readPoem, type ArchiveRecord } from './archive-model.ts';
import { buildCategoryIndex, CATEGORY_SLUG, directCategoryIds } from './category-model.ts';
import { normalizePoem, parsePoemInput, PoemValidationError } from './poem-model.ts';

export type SubjectChoice = Pick<ThematicCategory, 'id' | 'slug' | 'name' | 'parentId'>;
export const STUDIO_TRASH_PATH = '/admin/poems?view=trash';

export function studioSubjects(definitions: readonly ThematicCategory[]): SubjectChoice[] {
  return buildCategoryIndex(definitions.map((entry) => ({ ...entry, hideWhenEmpty: false })), []).nodes
    .map(({ id, slug, name, parentId }) => ({ id, slug, name, parentId }));
}

export function stringReferences(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

export function studioPoem(record: ArchiveRecord, definitions: readonly ThematicCategory[], choices: readonly SubjectChoice[]) {
  const { _id: id, ...normalized } = normalizePoem(record);
  const reading = readPoem(record);
  const bySlug = new Map(definitions.map((subject) => [subject.slug, subject]));
  const byId = new Map(definitions.map((subject) => [subject.id, subject]));
  const direct = directCategoryIds({ id, categories: record.categories, categoryIds: record.categoryIds }, bySlug);
  const visible = new Set(choices.map((subject) => subject.id));
  const unavailableSubjects = [
    ...[...direct].filter((id) => !visible.has(id)).map((id) => byId.get(id)?.name ?? id),
    ...stringReferences(record.categories).filter((slug) => CATEGORY_SLUG.test(slug) && !bySlug.has(slug)),
  ];
  const input: StudioPoemInput = {
    ...normalized, content: reading.body, bodyFormat: reading.format,
    categories: choices.filter(({ id }) => direct.has(id)).map(({ slug }) => slug),
  };
  return { id, input, published: isPublishedPoem(record), notes: reading.notes, unavailableSubjects };
}

export function parseStudioPoem(value: unknown, choices: readonly SubjectChoice[], existing?: StudioPoemInput,
  historicalSlugs: readonly string[] = []): StudioPoemInput {
  const input = parsePoemInput(value, [...choices.map(({ slug }) => slug), ...historicalSlugs], existing);
  const format = (value as { bodyFormat?: unknown }).bodyFormat ?? existing?.bodyFormat ?? 'markdown';
  if (format !== 'plain' && format !== 'markdown') throw new PoemValidationError('Choose a valid text format.');
  return { ...input, bodyFormat: format };
}

export function studioEditPath(id: string) {
  return '/admin/poems/' + encodeURIComponent(id) + '/edit';
}
