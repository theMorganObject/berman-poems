import type { Metadata } from 'next';
import Link from 'next/link';
import { getArchive } from '@/lib/archive-repository';
import { Arrow, VolumeCard } from '@/components/library/LibraryElements';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Collections',
  description: 'Browse Stephen Harlow Berman’s published poetry collections.',
  alternates: { canonical: '/collections' },
};

export default async function Collections() {
  const { collections } = await getArchive();
  return <div className="shell page">
    <header className="page-heading">
      <h1>Collections</h1>
      <p>Explore the published volumes of Stephen Harlow Berman’s collected poems.</p>
    </header>
    {collections.length ? <div className="volume-list">
      {collections.map((volume) => <VolumeCard key={volume.slug} volume={volume} />)}
    </div> : <p>No collections have been published yet.</p>}
    <Link className="text-link page-end-link" href="/poems">Browse the complete archive <Arrow /></Link>
  </div>;
}
