import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/library/LibraryElements';
import { CategoryIndexCards } from '@/components/library/CategoryLinks';
import { getCategoryIndex } from '@/lib/category-repository';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Themes & Subjects',
  description: 'Explore the collected poems by people, places, and subjects.',
  alternates: { canonical: '/categories' },
};

export default async function CategoriesPage() {
  const { roots, children } = await getCategoryIndex();
  return <div className="shell page">
    <Breadcrumbs items={[{ label: 'Collected Poems', href: '/' }]} current="Categories" />
    <header className="page-heading">
      <h1>Themes &amp; Subjects</h1>
      <p>Explore the collected works through the people, places, and ideas that inspire them.</p>
    </header>
    {roots.length ? <CategoryIndexCards categories={roots} subcategoriesByParent={children} root />
      : <p className="empty-state">No categories are listed yet.</p>}
  </div>;
}
