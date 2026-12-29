import Image from 'next/image';
import Link from 'next/link';
import { GiQuillInk } from 'react-icons/gi';
import { IoArrowForwardOutline } from 'react-icons/io5';
import { type ArchiveDate, type CollectionVolume, type PoemSummary, type SortOrder, collectionPath, dateSpan, poemPath } from '@/lib/archive-model';

export function Arrow() {
  return <IoArrowForwardOutline aria-hidden="true" className="arrow" />;
}

export function DateText({ date }: { date: ArchiveDate }) {
  return date.key ? <time dateTime={date.key}>{date.label}</time> : <span>{date.label}</span>;
}

export function PoemDetails({ poem }: { poem: PoemSummary }) {
  return <span className="poem-details">
    {poem.written && <DateText date={poem.written} />}
    {poem.number !== undefined && <span>No. {poem.number}</span>}
  </span>;
}

export function VolumeCover({ volume }: { volume: CollectionVolume }) {
  return <div className="volume-cover" aria-hidden="true">
    {volume.coverImage
      ? <Image src={volume.coverImage} alt="" fill sizes="(max-width: 640px) 55vw, 220px" />
      : <div className="cover-border">
          <GiQuillInk aria-hidden="true" />
          <span>{volume.title}</span>
          <small>Stephen Harlow Berman</small>
        </div>}
  </div>;
}

export function VolumeCard({ volume, heading: Heading = 'h2' }: { volume: CollectionVolume; heading?: 'h2' | 'h3' }) {
  const years = dateSpan(volume.entries.map(({ poem }) => poem));
  return <article className="volume-card">
    <VolumeCover volume={volume} />
    <div>
      <p className="eyebrow">{[years, volume.entries.length.toLocaleString('en-US') + (volume.entries.length === 1 ? ' poem' : ' poems')].filter(Boolean).join(' · ')}</p>
      <Heading><Link href={collectionPath(volume.slug)}>{volume.title}</Link></Heading>
      {volume.description && <p>{volume.description}</p>}
      <Link className="text-link" href={collectionPath(volume.slug)} aria-label={'Open collection: ' + volume.title}>Open collection <Arrow /></Link>
    </div>
  </article>;
}

export function PoemRow({ poem, volumes = [], activeCollection, activeCategory, excerpt, publicationDate, sequenceNumber }: {
  poem: PoemSummary;
  volumes?: CollectionVolume[];
  activeCollection?: string;
  activeCategory?: { slug: string; sort: SortOrder };
  excerpt?: string;
  publicationDate?: boolean;
  sequenceNumber?: number;
}) {
  const href = poemPath(poem.id, activeCategory ? undefined : activeCollection, activeCategory);
  return <li className="poem-row">
    <div>
      <div className="row-meta">
        {publicationDate && poem.published ? <DateText date={poem.published} /> : <PoemDetails poem={poem} />}
        {sequenceNumber !== undefined && <span>Sequence {sequenceNumber}</span>}
        {volumes.filter(({ slug }) => activeCategory || slug !== activeCollection).map(({ slug, title }) =>
          <Link key={slug} href={collectionPath(slug)}>{title}</Link>)}
      </div>
      <h3><Link href={href}>{poem.title}</Link></h3>
      {excerpt && <p className="poem-excerpt">{excerpt}</p>}
    </div>
    <Link className="row-arrow" tabIndex={-1} href={href} aria-hidden="true"><Arrow /></Link>
  </li>;
}

export function Breadcrumbs({ items, current }: { items: Array<{ label: string; href: string }>; current?: string }) {
  return <nav className="breadcrumbs" aria-label="Breadcrumb">
    <ol>
      {items.map(({ label, href }) => <li key={href}><Link href={href}>{label}</Link></li>)}
      {current && <li aria-current="page">{current}</li>}
    </ol>
  </nav>;
}

export function Pagination({ page, pages, label, href }: {
  page: number; pages: number; label: string; href: (page: number) => string;
}) {
  if (pages <= 1) return null;
  return <nav className="pagination" aria-label={label}>
    <div>{page > 1 && <Link href={href(page - 1)} rel="prev">← Previous</Link>}</div>
    <span aria-current="page">Page {page} of {pages}</span>
    <div>{page < pages && <Link href={href(page + 1)} rel="next">Next <Arrow /></Link>}</div>
  </nav>;
}
