import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AUTHOR, VOLUME_PAGE_SIZE, collectionPath, contentsPath, dateSpan, poemPath } from '@/lib/archive-model';
import { getArchive } from '@/lib/archive-repository';
import { absoluteUrl, structuredData } from '@/lib/site';
import { Arrow, Breadcrumbs, Pagination, PoemRow, VolumeCover } from '@/components/library/LibraryElements';
import { CategoryLinks } from '@/components/library/CategoryLinks';
import { archiveQuery, type SearchParams } from '@/lib/archive-query';
import { getCategoryIndex } from '@/lib/category-repository';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { collections } = await getArchive();
  const volume = collections.find((entry) => entry.slug === slug);
  if (!volume) notFound();
  const description = volume.description ?? 'A poetry collection by ' + AUTHOR + '.';
  const path = collectionPath(slug);
  return {
    title: volume.title, description, alternates: { canonical: path },
    openGraph: { title: volume.title, description, url: path, ...(volume.coverImage ? { images: [volume.coverImage] } : {}) },
  };
}

export default async function CollectionPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const [{ collections }, categoryIndex] = await Promise.all([getArchive(), getCategoryIndex()]);
  const volume = collections.find((entry) => entry.slug === slug);
  if (!volume) notFound();
  const years = dateSpan(volume.entries.map(({ poem }) => poem));
  const first = volume.entries[0]?.poem;
  const pages = Math.max(1, Math.ceil(volume.entries.length / VOLUME_PAGE_SIZE));
  const page = Math.min(pages, archiveQuery(query).page);
  const visible = volume.entries.slice((page - 1) * VOLUME_PAGE_SIZE, page * VOLUME_PAGE_SIZE);
  const groups = volume.sections.flatMap((section) => {
    const entries = visible.filter(({ sectionId }) => sectionId === section.id);
    return entries.length ? [{ ...section, entries }] : [];
  });
  const other = visible.filter(({ sectionId }) => !volume.sections.some(({ id }) => id === sectionId));
  const toc = other.length ? [...groups, { id: '', title: '', entries: other }] : groups;
  const assignedIds = new Set(volume.entries.flatMap(({ poem }) =>
    categoryIndex.directByPoem.get(poem.id)?.map(({ id }) => id) ?? []));
  const subjects = categoryIndex.nodes.filter(({ id }) => assignedIds.has(id));
  return <div className="shell page">
    <Breadcrumbs items={[{ label: 'Collections', href: '/collections' }]} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData({
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: volume.title,
      url: absoluteUrl(collectionPath(slug)), author: { '@type': 'Person', name: AUTHOR },
      description: volume.description,
    }) }} />
    <header className="collection-heading">
      <VolumeCover volume={volume} />
      <div>
        <p className="eyebrow">{AUTHOR}</p>
        <h1>{volume.title}</h1>
        {volume.subtitle && <p className="heading-subtitle">{volume.subtitle}</p>}
        {volume.description && <p>{volume.description}</p>}
        <p className="collection-facts">{[years, volume.entries.length.toLocaleString('en-US') + (volume.entries.length === 1 ? ' poem' : ' poems')].filter(Boolean).join(' · ')}</p>
        {first && <Link className="button primary" href={poemPath(first.id, slug)}>Begin reading <Arrow /></Link>}
      </div>
    </header>
    {volume.introduction && <section className="collection-intro"><h2>Introduction</h2><p>{volume.introduction}</p></section>}
    {subjects.length > 0 && <section className="collection-contents" aria-labelledby="collection-subjects">
      <div className="section-heading"><h2 id="collection-subjects">Themes in this collection</h2></div>
      <CategoryLinks categories={subjects} href={(category) =>
        '/poems?' + new URLSearchParams({ collection: slug, category: category.slug })} />
    </section>}
    <section className="collection-contents" aria-labelledby="contents">
      <div className="section-heading">
        <h2 id="contents">Table of contents</h2>
        <Link className="text-link" href={'/poems?collection=' + encodeURIComponent(slug)}>Filter collection <Arrow /></Link>
      </div>
      {toc.length ? toc.map(({ id, title, entries }) => <section key={id} className="contents-group">
        {title && <h3>{title}</h3>}
        <ol className="poem-list">
          {entries.map(({ poem, sequenceNumber }) => <PoemRow key={poem.id} poem={poem}
            sequenceNumber={sequenceNumber} activeCollection={slug} />)}
        </ol>
      </section>) : <p>This collection has no published poems yet.</p>}
      <Pagination page={page} pages={pages} label="Table of contents pages"
        href={(page) => contentsPath(slug, page)} />
    </section>
  </div>;
}
