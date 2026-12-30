import type { ObjectId } from 'mongodb';

export interface ArchiveRecord extends Record<string, unknown> {
  _id: ObjectId | string;
}

export const untrashedPoems = { trashedAt: { $exists: false } };

export function isTrashedPoem(record: Record<string, unknown>): boolean {
  return Object.hasOwn(record, 'trashedAt');
}

export interface ArchiveDate {
  key: string;
  label: string;
}

export interface PoemSummary {
  id: string;
  slug?: string;
  title: string;
  number?: number;
  written?: ArchiveDate;
  published?: ArchiveDate;
  excerpt?: string;
  featured: boolean;
}

export interface ReadingPoem extends PoemSummary {
  body: string;
  format: 'markdown' | 'plain';
  dedication?: string;
  location?: string;
  notes?: string;
}

export interface CollectionSection {
  id: string;
  title: string;
  position: number;
}

export interface Volume {
  id: string;
  slug: string;
  title: string;
  description?: string;
  subtitle?: string;
  introduction?: string;
  coverImage?: string;
  order: 'curated' | 'chronological';
  sections: CollectionSection[];
}

export interface VolumeEntry {
  poem: PoemSummary;
  position?: number;
  sectionId?: string;
  sequenceNumber?: number;
}

export interface CollectionVolume extends Volume {
  entries: VolumeEntry[];
}

export const AUTHOR = 'Stephen Harlow Berman';
export const DAILY_SLUG = 'poem-a-day';
export const DAILY_START = '2020-08-21';
export const VOLUME_PAGE_SIZE = 36;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function integer(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

export function slug(value: unknown): string | undefined {
  return typeof value === 'string' && SLUG_PATTERN.test(value) ? value : undefined;
}

export function archiveDate(source: unknown): ArchiveDate | undefined {
  const raw = source instanceof Date && Number.isFinite(source.getTime())
    ? source.toISOString() : text(source);
  if (!raw) return undefined;
  const parts = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?:T\d{2}:\d{2}.*)?$/.exec(raw.trim());
  if (!parts) return { key: '', label: raw };
  const [, year, month, day] = parts;
  const key = [year, month, day].filter(Boolean).join('-');
  const iso = [year, month ?? '01', day ?? '01'].join('-');
  const value = new Date(iso + 'T00:00:00Z');
  if (!Number.isFinite(value.getTime()) || !value.toISOString().startsWith(iso)) {
    return { key: '', label: raw };
  }
  return {
    key,
    label: [month && MONTHS[Number(month) - 1], day && String(Number(day))]
      .filter(Boolean).join(' ') + (month ? (day ? ', ' : ' ') : '') + year,
  };
}

export function summary(record: ArchiveRecord): PoemSummary {
  return {
    id: String(record._id),
    slug: slug(record.slug),
    title: text(record.title) ?? 'Untitled',
    number: integer(record.poemNumber),
    written: archiveDate(record.writtenOn ?? record.date),
    published: archiveDate(record.publishedAt),
    excerpt: text(record.excerpt),
    featured: record.isFeatured === true || record.isFeatured === 'true',
  };
}

export function readPoem(record: ArchiveRecord): ReadingPoem {
  const modernBody = typeof record.body === 'string';
  return {
    ...summary(record),
    body: modernBody ? (record.body as string) : typeof record.content === 'string' ? record.content : '',
    format: record.bodyFormat === 'markdown' || (!modernBody && record.bodyFormat !== 'plain') ? 'markdown' : 'plain',
    dedication: text(record.dedication),
    location: text(record.location)?.trim().toLowerCase() === 'unknown' ? undefined : text(record.location),
    notes: text(record.notes) ?? text(record.annotations),
  };
}

export function isPublishedPoem(record: ArchiveRecord): boolean {
  return !isTrashedPoem(record) &&
    (record.status === 'published' || (record.status === undefined && typeof record.content === 'string'));
}

function dateOrder(a: PoemSummary, b: PoemSummary, direction: 1 | -1): number {
  const first = a.written?.key;
  const second = b.written?.key;
  if (first && second) return direction * first.localeCompare(second);
  return first ? -1 : second ? 1 : 0;
}

const titles = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export type SortOrder = 'newest' | 'oldest' | 'title';

export function comparePoems(a: PoemSummary, b: PoemSummary, sort: SortOrder): number {
  return (sort === 'title' ? titles.compare(a.title, b.title) : dateOrder(a, b, sort === 'oldest' ? 1 : -1))
    || a.id.localeCompare(b.id);
}

export function orderVolume(volume: Volume, entries: VolumeEntry[]): VolumeEntry[] {
  const sectionOrder = new Map(volume.sections.map(({ id }, index) => [id, index]));
  const sectionIndex = (id?: string) => sectionOrder.get(id ?? '') ?? volume.sections.length;
  return entries.toSorted((a, b) =>
    sectionIndex(a.sectionId) - sectionIndex(b.sectionId)
    || (volume.order === 'curated'
      ? (a.position ?? a.sequenceNumber ?? Infinity) - (b.position ?? b.sequenceNumber ?? Infinity)
      : dateOrder(a.poem, b.poem, 1))
    || comparePoems(a.poem, b.poem, 'oldest'));
}

export function poemPath(id: string, collection?: string, category?: { slug: string; sort?: SortOrder }): string {
  const params = new URLSearchParams();
  if (collection) params.set('collection', collection);
  if (category) {
    params.set('category', category.slug);
    if (category.sort && category.sort !== 'oldest') params.set('sort', category.sort);
  }
  return '/poems/' + encodeURIComponent(id) + (params.size ? '?' + params : '');
}

export function collectionPath(slug: string): string {
  return '/collections/' + encodeURIComponent(slug);
}

export function contentsPath(slug: string, page = 1): string {
  return collectionPath(slug) + (page > 1 ? '?page=' + page : '') + '#contents';
}

export function dateSpan(poems: PoemSummary[]): string | undefined {
  const years = [...new Set(poems.flatMap(({ written }) => written?.key ? [written.key.slice(0, 4)] : []))].sort();
  const first = years.at(0);
  const last = years.at(-1);
  return first && first === last ? first : first && last ? first + '–' + last : undefined;
}

const dailyVolume: Volume = {
  id: DAILY_SLUG,
  slug: DAILY_SLUG,
  title: 'Poem a Day',
  subtitle: 'Since August 21, 2020',
  description: 'The daily writing project that began the collection.',
  order: 'chronological',
  sections: [],
};

function asVolume(record: ArchiveRecord): Volume | undefined {
  const key = slug(record.slug);
  const title = text(record.title);
  if (!key || !title) return undefined;
  const sections = (Array.isArray(record.sections) ? record.sections : []).flatMap((section) => {
    const id = text(section?.id);
    const title = text(section?.title);
    return id && title ? [{ id, title, position: integer(section.position) ?? 0 }] : [];
  }).sort((a, b) => a.position - b.position);
  const cover = text(record.coverImage);
  return {
    id: String(record._id), slug: key, title, sections,
    subtitle: text(record.subtitle),
    description: text(record.description),
    introduction: text(record.introduction),
    coverImage: cover?.startsWith('/') && !cover.startsWith('//') ? cover : undefined,
    order: record.ordering === 'curated' ? 'curated' : 'chronological',
  };
}

export function archiveFromRecords(records: ArchiveRecord[], definitions: ArchiveRecord[], links: ArchiveRecord[]) {
  const poems = new Map(records.map((record) => [String(record._id), summary(record)]));
  const volumes = definitions.filter(({ status }) => status === 'published')
    .map(asVolume).filter((volume): volume is Volume => Boolean(volume));
  if (!definitions.some(({ slug }) => slug === DAILY_SLUG)) volumes.unshift(dailyVolume);
  const slugById = new Map(definitions.map(({ _id, slug }) => [String(_id), slug]));
  const explicit = new Set<string>();
  const entriesByVolume = new Map(volumes.map((volume) => [volume.slug, new Map<string, VolumeEntry>()]));

  for (const link of links) {
    const id = String(link.poemId);
    const key = slug(slugById.get(String(link.collectionId)) ?? link.collectionId);
    explicit.add(id);
    const poem = poems.get(id);
    if (!key || !poem) continue;
    entriesByVolume.get(key)?.set(id, {
      poem,
      position: integer(link.position),
      sectionId: text(link.sectionId),
      sequenceNumber: integer(link.sequenceNumber),
    });
  }

  for (const record of records) {
    const id = String(record._id);
    const poem = poems.get(id);
    if (!poem) continue;
    const keys = Array.isArray(record.collectionSlugs) ? record.collectionSlugs
      : record.status === undefined && !explicit.has(id) ? [DAILY_SLUG] : [];
    for (const key of keys) {
      const entries = entriesByVolume.get(key);
      if (entries && !entries.has(id)) entries.set(id, { poem });
    }
  }

  const collections: CollectionVolume[] = volumes.map((volume) => ({
    ...volume, entries: orderVolume(volume, [...(entriesByVolume.get(volume.slug)?.values() ?? [])]),
  }));
  const memberships = new Map<string, CollectionVolume[]>();
  for (const volume of collections) {
    for (const { poem } of volume.entries) {
      const current = memberships.get(poem.id) ?? [];
      current.push(volume);
      memberships.set(poem.id, current);
    }
  }
  return { poems: [...poems.values()], collections, memberships };
}
