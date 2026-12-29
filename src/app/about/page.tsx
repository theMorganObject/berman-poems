import type { Metadata } from 'next';
import Link from 'next/link';
import { AUTHOR, DAILY_START } from '@/lib/archive-model';
import { Arrow } from '@/components/library/LibraryElements';

export const metadata: Metadata = {
  title: 'About the Author',
  description: 'About Stephen Harlow Berman and the poem-a-day project that began the Collected Poems.',
  alternates: { canonical: '/about' },
};

export default function About() {
  return <div className="shell page">
    <article className="prose-page">
      <header className="page-heading">
        <p className="eyebrow">About the author</p>
        <h1>{AUTHOR}</h1>
        <p>Collected Poems brings together the published poetry of Stephen Harlow Berman.</p>
      </header>
      <section>
        <h2>Poem a Day</h2>
        <p>On <time dateTime={DAILY_START}>August 21, 2020</time>, Berman began an ongoing poem-a-day project. The project gave rise to this site and remains a substantial part of the archive.</p>
        <Link href="/collections/poem-a-day" className="text-link">Explore Poem a Day <Arrow /></Link>
      </section>
      <section>
        <h2>The collected works</h2>
        <p>The archive gathers the published poems in one place. Each poem has a permanent reading page, and the collections preserve the order in which each volume is meant to be read.</p>
        <Link href="/poems" className="text-link">Browse the archive <Arrow /></Link>
      </section>
      <section>
        <h2>Copyright</h2>
        <p>Poems © {AUTHOR}.</p>
      </section>
    </article>
  </div>;
}
