import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ArchiveBrowser, ArchiveHeading } from '@/components/library/ArchiveBrowser';
import { ArchiveLoading } from '@/components/library/ArchiveLoading';
import type { SearchParams } from '@/lib/archive-query';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Poetry Archive',
  description: 'Explore the complete poetry archive of Stephen Harlow Berman.',
  alternates: { canonical: '/poems' },
};

export default async function Archive({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <div className="shell page">
    <ArchiveHeading mode="archive" />
    <Suspense fallback={<ArchiveLoading />}><ArchiveBrowser params={await searchParams} mode="archive" /></Suspense>
  </div>;
}
