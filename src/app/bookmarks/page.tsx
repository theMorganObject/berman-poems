import type { Metadata } from 'next';
import Link from 'next/link';
import { BookmarkList } from '@/components/library/ReadingTools';
import { Arrow } from '@/components/library/LibraryElements';

export const metadata: Metadata = { title: 'Bookmarks', robots: { index: false, follow: true } };

export default function Bookmarks() {
  return <div className="shell page">
    <header className="page-heading"><h1>Bookmarks</h1><p>Poems saved in this browser.</p></header>
    <BookmarkList />
    <Link href="/poems" className="text-link page-end-link">Browse the archive <Arrow /></Link>
  </div>;
}
