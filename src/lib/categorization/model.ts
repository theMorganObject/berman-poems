import { createHash } from 'node:crypto';
import { BSON, ObjectId } from 'mongodb';
import type { ThematicCategory } from '../../types/category.ts';
import { validateCategoryTree } from '../category-model.ts';

export const CLASSIFIER_VERSION = 'literary-index-1';
export const REVIEW_THRESHOLD = 0.5;
export const AUTO_THRESHOLD = 0.9;

export interface SourcePoem {
  _id: ObjectId | string;
  title?: string;
  content?: string;
  body?: string;
  dedication?: string;
  location?: string;
  date?: string;
  writtenOn?: string;
  poemNumber?: number;
  categories?: string[];
  categoryIds?: string[];
}

export interface TaxonomyEntry {
  id: string;
  slug: string;
  name: string;
  description?: string;
  parentSlug: string | null;
}

export interface Suggestion {
  slug: string;
  confidence: number;
  rationale: string;
}

export interface Usage {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  unreportedUsage: number;
}

export interface Classification {
  poemId: string;
  title: string;
  number?: number;
  date?: string;
  classifierVersion: string;
  classifiedAt: string;
  contentHash: string;
  canonicalHash: string;
  existing: string[];
  suggestions: Suggestion[];
  duplicateSuggestions: number;
  cacheHit: boolean;
  usage: Usage;
  error?: string;
}

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, entry]) => [key, ordered(entry)]));
  }
  return value;
}

export function digest(value: unknown): string {
  const plain = BSON.EJSON.serialize(value as object, { relaxed: false });
  return createHash('sha256').update(JSON.stringify(ordered(plain))).digest('hex');
}

export function idKey(id: SourcePoem['_id']): string {
  return typeof id === 'string' ? 'string:' + id : 'object:' + String(id);
}

export function canonicalHash(poem: SourcePoem): string {
  const { categories: _, ...canonical } = poem;
  return digest(canonical);
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

export function literaryInput(poem: SourcePoem) {
  return {
    title: typeof poem.title === 'string' ? poem.title : '',
    content: typeof poem.body === 'string' ? poem.body : typeof poem.content === 'string' ? poem.content : '',
    dedication: typeof poem.dedication === 'string' ? poem.dedication : '',
    location: typeof poem.location === 'string' ? poem.location : '',
    date: poem.writtenOn ?? poem.date ?? '',
    categories: strings(poem.categories),
    categoryIds: strings(poem.categoryIds),
  };
}

export function classificationHash(poem: SourcePoem): string {
  return digest(literaryInput(poem));
}

export function activeTaxonomy(definitions: readonly ThematicCategory[]): TaxonomyEntry[] {
  const { byId, children } = validateCategoryTree(definitions);
  const result: TaxonomyEntry[] = [];
  const pending = (children.get(null) ?? []).toReversed();
  while (pending.length) {
    const entry = pending.pop()!;
    if (entry.status !== 'active') continue;
    result.push({
      id: entry.id, slug: entry.slug, name: entry.name, description: entry.description,
      parentSlug: entry.parentId === null ? null : byId.get(entry.parentId)!.slug,
    });
    pending.push(...(children.get(entry.id) ?? []).toReversed());
  }
  return result;
}

export function existingSlugs(poem: SourcePoem, taxonomy: readonly TaxonomyEntry[]): string[] {
  const byId = new Map(taxonomy.map(({ id, slug }) => [id, slug]));
  return [...new Set([...strings(poem.categories), ...strings(poem.categoryIds).flatMap((id) => byId.get(id) ?? [])])];
}

export function representativeSample<T>(rows: readonly T[], limit?: number): T[] {
  if (limit === undefined || rows.length <= limit) return [...rows];
  return Array.from({ length: limit }, (_, i) => rows[Math.floor(((i + 0.5) * rows.length) / limit)]);
}

export function thresholds(review: number, automate: number) {
  if (!Number.isFinite(review) || !Number.isFinite(automate) || review < 0.5 || automate < 0.5
    || automate > 1 || review > automate) {
    throw new Error('Thresholds must satisfy 0.50 ≤ review ≤ auto ≤ 1.');
  }
}

export function validateSuggestions(value: unknown, taxonomy: readonly TaxonomyEntry[]): Suggestion[] {
  const suggestions = (value as { suggestions?: unknown } | null)?.suggestions;
  if (!Array.isArray(suggestions) || suggestions.length > 8) throw new Error('Invalid suggestions array.');
  const slugs = new Set(taxonomy.map(({ slug }) => slug));
  return suggestions.map((candidate) => {
    const { slug, confidence, rationale } = candidate ?? {};
    if (!slugs.has(slug) || typeof confidence !== 'number' || !Number.isFinite(confidence)
      || confidence < 0 || confidence > 1 || typeof rationale !== 'string'
      || !rationale.trim() || rationale.trim().length > 240) {
      throw new Error('Classifier returned an invalid slug, confidence or rationale.');
    }
    return { slug, confidence, rationale: rationale.trim().replace(/\s+/g, ' ') };
  });
}

export function mergeSuggestions(suggestions: Suggestion[], existing: string[], taxonomy: readonly TaxonomyEntry[], review: number) {
  const alreadyAssigned = new Set(existing);
  const best = new Map<string, Suggestion>();
  let duplicates = 0;
  for (const suggestion of suggestions) {
    if (suggestion.confidence < review) continue;
    if (alreadyAssigned.has(suggestion.slug)) {
      duplicates++;
      continue;
    }
    const previous = best.get(suggestion.slug);
    if (previous) duplicates++;
    if (!previous || suggestion.confidence >= previous.confidence) best.set(suggestion.slug, suggestion);
  }
  const parent = new Map(taxonomy.map(({ slug, parentSlug }) => [slug, parentSlug]));
  for (const slug of [...best.keys(), ...alreadyAssigned]) {
    let ancestor = parent.get(slug);
    while (ancestor) {
      if (best.delete(ancestor)) duplicates++;
      ancestor = parent.get(ancestor);
    }
  }
  return {
    suggestions: [...best.values()].sort((a, b) => b.confidence - a.confidence || a.slug.localeCompare(b.slug)),
    duplicates,
  };
}

export function noUsage(): Usage {
  return { requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, unreportedUsage: 0 };
}
