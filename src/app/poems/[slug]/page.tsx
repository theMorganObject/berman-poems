import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { AUTHOR, VOLUME_PAGE_SIZE, collectionPath, contentsPath, poemPath } from '@/lib/archive-model';
import { getArchive, getReadingPoem } from '@/lib/archive-repository';
import { absoluteUrl, structuredData } from '@/lib/site';
import { Arrow, Breadcrumbs, DateText, PoemDetails } from '@/components/library/LibraryElements';
import { ReadingTools } from '@/components/library/ReadingTools';
import { Verse } from '@/components/library/Verse';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ collection?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const poem = await getReadingPoem(slug);
  if (!poem) notFound();
  const path = poemPath(poem.id);
  const description = poem.excerpt ?? 'A poem by ' + AUTHOR + '.';
  return {
    title: poem.title, description, alternates: { canonical: path },
    openGraph: { type: 'article', title: poem.title, description, url: path, authors: [AUTHOR],
      images: [{ url: '/quill-and-books.webp', alt: 'An engraved quill, inkwell, and books' }] },
  };
}

export default async function PoemPage({ params, searchParams }: Props) {
  const [{ slug }, { collection }] = await Promise.all([params, searchParams]);
  const poem = await getReadingPoem(slug);
  if (!poem) notFound();
  const archive = await getArchive();
  const volumes = archive.memberships.get(poem.id) ?? [];
  const active = volumes.find(({ slug }) => slug === collection) ?? (volumes.length === 1 ? volumes[0] : undefined);
  if (slug !== poem.id) permanentRedirect(poemPath(poem.id, active?.slug));
  const index = active?.entries.findIndex(({ poem: entry }) => entry.id === poem.id) ?? -1;
  const previous = index > 0 ? active?.entries[index - 1] : undefined;
  const next = index >= 0 ? active?.entries[index + 1] : undefined;
  const contentsPage = Math.floor(index / VOLUME_PAGE_SIZE) + 1;
  const canonical = absoluteUrl(poemPath(poem.id));

  return <div className="shell reading-page">
    <div className="reading-topline">
      <Breadcrumbs items={active ? [
        { label: 'Collections', href: '/collections' },
        { label: active.title, href: collectionPath(active.slug) },
      ] : [{ label: 'The Archive', href: '/poems' }]} />
      <ReadingTools poem={{ id: poem.id, title: poem.title }} canonical={canonical} />
    </div>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData({
      '@context': 'https://schema.org', '@type': 'CreativeWork', genre: 'Poetry', name: poem.title,
      author: { '@type': 'Person', name: AUTHOR }, url: canonical,
      dateCreated: poem.written?.key || undefined, datePublished: poem.published?.key || undefined,
      isPartOf: volumes.map((volume) => ({ '@type': 'CreativeWorkSeries', name: volume.title, url: absoluteUrl(collectionPath(volume.slug)) })),
    }) }} />
    <article className="reading-document">
      <header className="reading-heading">
        <h1>{poem.title}</h1>
        <p className="reading-author">{AUTHOR}</p>
        <div className="reading-meta"><PoemDetails poem={poem} />{poem.location && <span>{poem.location}</span>}</div>
        {poem.published && <p className="reading-published">Published <DateText date={poem.published} /></p>}
        {poem.dedication && <p className="dedication">{poem.dedication}</p>}
      </header>
      <div className="reading-rule" aria-hidden="true">✦</div>
      <Verse body={poem.body} format={poem.format} />
      {poem.notes && <section className="poem-note"><h2>Author’s note</h2><p>{poem.notes}</p></section>}
      {volumes.length > 1 && <section className="poem-collections">
        <h2>In these collections</h2>
        <ul>{volumes.map(({ slug, title }) => <li key={slug}><Link href={poemPath(poem.id, slug)}
          aria-current={slug === active?.slug ? 'true' : undefined}>{title}</Link></li>)}</ul>
      </section>}
      <nav className="reading-navigation" aria-label="Continue reading">
        <div>{previous && <Link rel="prev" href={poemPath(previous.poem.id, active?.slug)}>
          <span className="eyebrow">← Previous poem</span><span>{previous.poem.title}</span>
        </Link>}</div>
        <div>{next && <Link rel="next" href={poemPath(next.poem.id, active?.slug)}>
          <span className="eyebrow">Next poem →</span><span>{next.poem.title}</span>
        </Link>}</div>
      </nav>
      <div className="reading-return">
        <Link className="text-link" href={active ? contentsPath(active.slug, contentsPage) : '/poems'}>
          {active ? 'Table of contents' : 'Back to the archive'} <Arrow />
        </Link>
      </div>
    </article>
  </div>;
}
