import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { ArchiveBrowser } from '@/components/library/ArchiveBrowser';
import { CategoryIndexCards, CategoryName } from '@/components/library/CategoryLinks';
import { Arrow, Breadcrumbs } from '@/components/library/LibraryElements';
import { comparePoems, poemPath } from '@/lib/archive-model';
import type { SearchParams } from '@/lib/archive-query';
import { getArchive } from '@/lib/archive-repository';
import { categoryPath, categoryPoemCount } from '@/lib/category-model';
import { getCategoryIndex } from '@/lib/category-repository';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string[] }>; searchParams: Promise<SearchParams> };

async function findCategory(parts: string[]) {
  const index = await getCategoryIndex();
  const requested = parts.join('/');
  const category = index.byPath.get(requested) ?? (parts.length === 1 ? index.bySlug.get(parts[0]) : undefined);
  if (!category) notFound();
  if (category.path.join('/') !== requested) permanentRedirect(categoryPath(category));
  return { category, index };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await findCategory((await params).slug);
  const path = categoryPath(category);
  const description = category.description ?? 'Browse poems filed under ' + category.name + '.';
  return {
    title: category.name, description, alternates: { canonical: path },
    robots: { index: category.poemIds.size > 0, follow: true },
    openGraph: { title: category.name, description, url: path, ...(category.coverImage ? { images: [category.coverImage] } : {}) },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { category, index } = await findCategory(slug);
  const children = index.children.get(category.id) ?? [];
  const archive = await getArchive();
  const first = archive.poems.filter(({ id }) => category.poemIds.has(id))
    .sort((a, b) => comparePoems(a, b, 'oldest')).at(0);
  return <div className="shell page">
    <Breadcrumbs items={[
      { label: 'Categories', href: '/categories' },
      ...category.lineage.slice(0, -1).map((ancestor) => ({
        label: ancestor.name, href: categoryPath(index.byId.get(ancestor.id)!),
      })),
    ]} current={category.name} />
    <header className="page-heading category-heading">
      <div>
        <h1><CategoryName name={category.name} /></h1>
        {category.description && <p>{category.description}</p>}
        <div className="category-summary">
          <span>{categoryPoemCount(category.poemIds.size)}</span>
          {first && <Link className="text-link" href={poemPath(first.id, undefined, category)}>Begin reading <Arrow /></Link>}
        </div>
      </div>
      {category.coverImage && <div className="category-cover">
        <Image src={category.coverImage} alt="" fill sizes="(max-width: 640px) 65vw, 220px" />
      </div>}
    </header>
    {children.length > 0 && <section className="category-section" aria-labelledby="subcategories">
      <div className="section-heading"><h2 id="subcategories">Subcategories</h2></div>
      <CategoryIndexCards categories={children} subcategoriesByParent={index.children} />
    </section>}
    {category.poemIds.size > 0 ? <ArchiveBrowser params={query} mode="category" category={category} />
      : <section className="category-section" aria-labelledby="category-poems">
        <div className="section-heading"><h2 id="category-poems">Poems</h2></div>
        <p className="empty-state">No published poems have been assigned to this category yet.</p>
      </section>}
  </div>;
}
