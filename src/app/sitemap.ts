import type { MetadataRoute } from 'next';
import { getArchive } from '@/lib/archive-repository';
import { collectionPath, poemPath } from '@/lib/archive-model';
import { absoluteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { poems, collections } = await getArchive();
  return [
    ...['/', '/about', '/collections', '/poems', '/search'].map((path) => ({ url: absoluteUrl(path) })),
    ...collections.map(({ slug }) => ({ url: absoluteUrl(collectionPath(slug)) })),
    ...poems.map(({ id }) => ({ url: absoluteUrl(poemPath(id)) })),
  ];
}
