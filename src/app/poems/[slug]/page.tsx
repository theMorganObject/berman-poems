import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { AUTHOR, VOLUME_PAGE_SIZE, collectionPath, comparePoems, contentsPath, poemPath } from '@/lib/archive-model';
import { ARCHIVE_PAGE_SIZE, archiveQuery, type SearchParams } from '@/lib/archive-query';
import { getArchive, getReadingPoem } from '@/lib/archive-repository';
import { categoryPath } from '@/lib/category-model';
import { getCategoryIndex } from '@/lib/category-repository';
import { absoluteUrl, structuredData } from '@/lib/site';
import { Arrow, Breadcrumbs, DateText, PoemDetails } from '@/components/library/LibraryElements';
import { CategoryLinks } from '@/components/library/CategoryLinks';
import { ReadingTools } from '@/components/library/ReadingTools';
import { Verse } from '@/components/library/Verse';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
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
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { category, collection, sort } = archiveQuery(query, 'oldest');
  const poem = await getReadingPoem(slug);
  if (!poem) notFound();
  const [archive, categories] = await Promise.all([getArchive(), getCategoryIndex()]);
  const volumes = archive.memberships.get(poem.id) ?? [];
  const assignments = categories.directByPoem.get(poem.id) ?? [];
  const requestedCategory = categories.bySlug.get(category);
  const theme = requestedCategory?.poemIds.has(poem.id) ? requestedCategory : undefined;
  const active = theme ? undefined : volumes.find(({ slug }) => slug === collection) ?? (volumes.length === 1 ? volumes[0] : undefined);
  const readingPath = (id: string) => poemPath(id, active?.slug, theme ? { slug: theme.slug, sort } : undefined);
  if (slug !== poem.id) permanentRedirect(readingPath(poem.id));
  const sequence = theme
    ? archive.poems.filter(({ id }) => theme.poemIds.has(id)).sort((a, b) => comparePoems(a, b, sort))
    : active?.entries.map(({ poem }) => poem) ?? [];
  const index = sequence.findIndex(({ id }) => id === poem.id);
  const previous = index > 0 ? sequence[index - 1] : undefined;
  const next = index >= 0 ? sequence[index + 1] : undefined;
  const contentsPage = Math.floor(index / VOLUME_PAGE_SIZE) + 1;
  const themePage = Math.floor(index / ARCHIVE_PAGE_SIZE) + 1;
  const themeParams = new URLSearchParams();
  if (sort !== 'oldest') themeParams.set('sort', sort);
  if (themePage > 1) themeParams.set('page', String(themePage));
  const returnPath = theme ? categoryPath(theme) + (themeParams.size ? '?' + themeParams : '')
    : active ? contentsPath(active.slug, contentsPage) : '/poems';
  const canonical = absoluteUrl(poemPath(poem.id));

  return <div className="shell reading-page">
    <div className="reading-topline">
      <Breadcrumbs items={theme ? [
        { label: 'Categories', href: '/categories' },
        ...theme.lineage.map((node) => ({ label: node.name, href: categoryPath(categories.byId.get(node.id)!) })),
      ] : active ? [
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
      {assignments.length > 0 && <section className="poem-collections">
        <h2>Explore related subjects</h2>
        <CategoryLinks categories={assignments} />
      </section>}
      {volumes.length > 1 && <section className="poem-collections">
        <h2>In these collections</h2>
        <ul>{volumes.map(({ slug, title }) => <li key={slug}><Link href={poemPath(poem.id, slug)}
          aria-current={slug === active?.slug ? 'true' : undefined}>{title}</Link></li>)}</ul>
      </section>}
      <nav className="reading-navigation" aria-label="Continue reading">
        <div>{previous && <Link rel="prev" href={readingPath(previous.id)}>
          <span className="eyebrow">← Previous poem</span><span>{previous.title}</span>
        </Link>}</div>
        <div>{next && <Link rel="next" href={readingPath(next.id)}>
          <span className="eyebrow">Next poem →</span><span>{next.title}</span>
        </Link>}</div>
      </nav>
      <div className="reading-return">
        <Link className="text-link" href={returnPath}>
          {theme ? 'Back to ' + theme.name : active ? 'Table of contents' : 'Back to the archive'} <Arrow />
        </Link>
      </div>
    </article>
  </div>;
}
