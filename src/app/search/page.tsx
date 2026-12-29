import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ArchiveBrowser, ArchiveHeading } from '@/components/library/ArchiveBrowser';
import { ArchiveLoading } from '@/components/library/ArchiveLoading';
import type { SearchParams } from '@/lib/archive-query';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Search',
  description: 'Search Stephen Harlow Berman’s poems by title, words, phrase, number, collection, or date.',
  alternates: { canonical: '/search' },
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <div className="shell page">
    <ArchiveHeading mode="search" />
    <Suspense fallback={<ArchiveLoading />}><ArchiveBrowser params={await searchParams} mode="search" /></Suspense>
  </div>;
}
