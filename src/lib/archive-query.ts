import type { PoemSummary, SortOrder } from './archive-model';

export type SearchParams = Record<string, string | string[] | undefined>;
export const ARCHIVE_PAGE_SIZE = 18;

export interface ArchiveQuery {
  q: string;
  number: string;
  collection: string;
  category: string;
  year: string;
  month: string;
  date: string;
  sort: SortOrder;
  page: number;
}

function value(params: SearchParams, key: string): string {
  const field = params[key];
  return (Array.isArray(field) ? field[0] : field)?.trim() ?? '';
}

export function archiveQuery(params: SearchParams, defaultSort: SortOrder = 'newest'): ArchiveQuery {
  const sort = value(params, 'sort');
  const field = (key: string, pattern: RegExp) => {
    const candidate = value(params, key);
    return pattern.test(candidate) ? candidate : '';
  };
  return {
    q: value(params, 'q').slice(0, 160),
    number: field('number', /^\d{1,15}$/),
    collection: field('collection', /^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    category: field('category', /^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    year: field('year', /^\d{4}$/),
    month: field('month', /^(?:0[1-9]|1[0-2])$/),
    date: field('date', /^\d{4}-\d{2}-\d{2}$/),
    sort: sort === 'oldest' || sort === 'title' || sort === 'newest' ? sort : defaultSort,
    page: Math.max(1, Number(field('page', /^\d{1,6}$/)) || 1),
  };
}

export function terms(query: string): string[] {
  return [...query.matchAll(/"([^"]+)"|(\S+)/g)]
    .map((match) => (match[1] ?? match[2]).trim())
    .filter(Boolean).slice(0, 12);
}

export function literalPattern(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
}

export function matchesDate(poem: PoemSummary, filter: ArchiveQuery): boolean {
  const key = poem.written?.key ?? '';
  return (!filter.year || key.slice(0, 4) === filter.year)
    && (!filter.month || key.slice(5, 7) === filter.month)
    && (!filter.date || key === filter.date);
}

export function resultExcerpt(body: string, query: string, fallback?: string): string | undefined {
  const plain = body.replace(/&(?:nbsp|emsp|ensp);/gi, ' ').replace(/<br\s*\/?>/gi, ' ')
    .replace(/(?:\\\r?\n|[*_\x60])/g, ' ').replace(/\s+/g, ' ').trim();
  const match = terms(query).map((term) => plain.search(new RegExp(literalPattern(term), 'iu')))
    .filter((index) => index >= 0).sort((a, b) => a - b).at(0);
  if (match === undefined && fallback) return fallback;
  if (!plain) return undefined;
  const start = Math.max(0, (match ?? 0) - 50);
  const end = Math.min(plain.length, start + 170);
  return (start ? '…' : '') + plain.slice(start, end) + (end < plain.length ? '…' : '');
}

export function pagePath(path: string, query: ArchiveQuery, page: number, defaultSort: SortOrder = 'newest'): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key !== 'page' && value && !(key === 'sort' && value === defaultSort)) params.set(key, String(value));
  }
  if (page > 1) params.set('page', String(page));
  return path + (params.size ? '?' + params : '');
}
