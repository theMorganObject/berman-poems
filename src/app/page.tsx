import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { GiQuillInk } from 'react-icons/gi';
import { Arrow, DateText, PoemRow, VolumeCard } from '@/components/library/LibraryElements';
import { CategoryLinks } from '@/components/library/CategoryLinks';
import { AUTHOR, DAILY_START, comparePoems, poemPath } from '@/lib/archive-model';
import { getArchive } from '@/lib/archive-repository';
import { getCategoryIndex } from '@/lib/category-repository';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function Home() {
  const [{ collections, poems, memberships }, { roots }] = await Promise.all([getArchive(), getCategoryIndex()]);
  const populatedThemes = roots.filter(({ poemIds }) => poemIds.size > 0);
  const published = poems.filter(({ published }) => published?.key)
    .sort((a, b) => (b.published?.key ?? '').localeCompare(a.published?.key ?? '') || a.id.localeCompare(b.id));
  const selected = published.find(({ featured }) => featured) ?? poems.find(({ featured }) => featured)
    ?? poems.find(({ written }) => written?.key === DAILY_START) ?? poems[0];
  const recent = (published.length ? published : poems.filter(({ written }) => written?.key)
    .sort((a, b) => comparePoems(a, b, 'newest'))).slice(0, 4);
  return <>
    <section className="shell home-hero">
      <div className="hero-copy">
        <p className="eyebrow hero-author">{AUTHOR}</p>
        <h1>Collected <br />Poems</h1>
        <p className="hero-intro">A living and ongoing collection of poetry, begun with a poem a day in August 2020.</p>
        <div className="button-group">
          <Link href="/collections" className="button primary">Explore the collections <Arrow /></Link>
          {poems.length > 0 && <Link href="/discover" prefetch={false} className="button secondary">Discover a poem</Link>}
        </div>
      </div>
      <div className="hero-art">
        <Image src="/quill-and-books.webp" alt="" width={1050} height={1312} preload sizes="(max-width: 700px) 80vw, (max-width: 1100px) 45vw, 430px" />
      </div>
    </section>
    <div className="shell home-index">
      <p><span className="index-value">{poems.length.toLocaleString('en-US')}</span> {poems.length === 1 ? 'poem' : 'poems'}</p>
      <span className="index-ornament" aria-hidden="true">✦</span>
      <p><span className="index-value">{collections.length.toLocaleString('en-US')}</span> {collections.length === 1 ? 'collection' : 'collections'}</p>
      <Link href="/poems" className="text-link">Browse the archive <Arrow /></Link>
    </div>
    <section className="shell home-section">
      <div className="section-heading">
        <h2>The Collections</h2>
        <Link href="/collections" className="text-link">All collections <Arrow /></Link>
      </div>
      {collections.length ? <div className="volume-list">
        {collections.slice(0, 3).map((volume) => <VolumeCard key={volume.slug} volume={volume} heading="h3" />)}
      </div> : <p>Published collections will appear here.</p>}
    </section>
    <section className="shell home-section home-themes">
      <div className="section-heading">
        <h2>Themes &amp; Subjects</h2>
        <Link href="/categories" className="text-link">Browse categories <Arrow /></Link>
      </div>
      {populatedThemes.length ? <CategoryLinks categories={populatedThemes} /> :
        <p>Explore the people, places, and ideas that connect the collected works.</p>}
    </section>
    <section className="home-archive">
      <div className="shell home-section">
        <div className="section-heading">
          <h2>From the Archive</h2>
          <Link href="/poems" className="text-link">View the archive <Arrow /></Link>
        </div>
        <div className="archive-columns">
          {selected && <article className="archive-feature">
            <GiQuillInk aria-hidden="true" />
            <div>
              <p className="eyebrow">Selected poem</p>
              <h3><Link href={poemPath(selected.id)}>{selected.title}</Link></h3>
              {selected.written && <p><DateText date={selected.written} /></p>}
              <Link href={poemPath(selected.id)} className="text-link">Read poem <Arrow /></Link>
            </div>
          </article>}
          {recent.length > 0 && <div>
            <h3 className="recent-heading">{published.length ? 'Recently published' : 'Latest dated poems'}</h3>
            <ul className="poem-list">{recent.map((poem) => <PoemRow key={poem.id} poem={poem}
              volumes={memberships.get(poem.id)} publicationDate={Boolean(published.length)} />)}</ul>
          </div>}
          {!recent.length && !selected && <p>No poems have been published yet.</p>}
        </div>
      </div>
    </section>
  </>;
}
