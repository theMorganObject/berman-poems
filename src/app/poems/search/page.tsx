import { permanentRedirect } from 'next/navigation';
import { archiveQuery, pagePath, type SearchParams } from '@/lib/archive-query';

export default async function LegacySearch({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = archiveQuery(await searchParams);
  permanentRedirect(pagePath('/search', query, query.page));
}
