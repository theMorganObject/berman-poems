import type { MetadataRoute } from 'next';
import { getArchive } from '@/lib/archive-repository';
import { collectionPath, poemPath } from '@/lib/archive-model';
import { absoluteUrl } from '@/lib/site';
import { categoryPath } from '@/lib/category-model';
import { getCategoryIndex } from '@/lib/category-repository';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ poems, collections }, { nodes }] = await Promise.all([getArchive(), getCategoryIndex()]);
  return [
    ...['/', '/about', '/categories', '/collections', '/poems', '/search'].map((path) => ({ url: absoluteUrl(path) })),
    ...collections.map(({ slug }) => ({ url: absoluteUrl(collectionPath(slug)) })),
    ...nodes.filter(({ poemIds }) => poemIds.size > 0).map((category) => ({ url: absoluteUrl(categoryPath(category)) })),
    ...poems.map(({ id }) => ({ url: absoluteUrl(poemPath(id)) })),
  ];
}
