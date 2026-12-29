import Link from 'next/link';
import { Fragment } from 'react';
import { categoryLabel, categoryPath, categoryPoemCount, type CategoryNode } from '@/lib/category-model';

export function CategoryName({ name }: { name: string }) {
  return <>{name.split('/').map((part, index) =>
    <Fragment key={index}>{index > 0 && <>/<wbr /></>}{part}</Fragment>)}</>;
}

export function CategoryLinks({ categories, href = categoryPath }: {
  categories: readonly CategoryNode[];
  href?: (category: CategoryNode) => string;
}) {
  return <ul className="category-links">
    {categories.map((category) => <li key={category.id}><Link href={href(category)}>{categoryLabel(category)}</Link></li>)}
  </ul>;
}

export function CategoryIndexCards({ categories, subcategoriesByParent, root = false }: {
  categories: readonly CategoryNode[];
  subcategoriesByParent: ReadonlyMap<string | null, CategoryNode[]>;
  root?: boolean;
}) {
  const Heading = root ? 'h2' : 'h3';
  return <div className="category-grid">
    {categories.map((category) => {
      const subcategories = subcategoriesByParent.get(category.id) ?? [];
      return <article className="category-card" key={category.id}>
        <Heading><Link href={categoryPath(category)}><CategoryName name={category.name} /></Link></Heading>
        <p className="category-facts">
          {categoryPoemCount(category.poemIds.size)}
          {category.descendantCount > 0 && <span> · {category.descendantCount} {category.descendantCount === 1 ? 'subcategory' : 'subcategories'}</span>}
        </p>
        {category.description && <p className="category-description">{category.description}</p>}
        {root && subcategories.length > 0 && <ul className="category-links">
          {subcategories.map((child) => <li key={child.id}><Link href={categoryPath(child)}>{child.name}</Link></li>)}
        </ul>}
      </article>;
    })}
  </div>;
}
