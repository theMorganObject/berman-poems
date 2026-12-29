import Link from 'next/link';
import { requireAdminPage } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { SignOutButton } from '@/components/admin/AuthButtons';

const PAGE_SIZE = 25;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const session = await requireAdminPage();
  const params = await searchParams;
  const query = (typeof params.q === 'string' ? params.q : '').trim().slice(0, 150);
  const requestedPage = Math.max(1, Math.min(100000, Number.parseInt(typeof params.page === 'string' ? params.page : '1', 10) || 1));
  const titleFilter = { title: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } };
  const filter = !query ? {} : /^\d+$/.test(query)
    ? { $or: [titleFilter, { poemNumber: Number(query) }] } : titleFilter;
  const db = await connectToDatabase();
  const collection = db.collection('poems');
  const count = await collection.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const page = Math.min(requestedPage, pages);
  const poems = await collection.find(filter, { projection: { title: 1, poemNumber: 1, date: 1 } })
    .sort({ poemNumber: 1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray();
  const pageUrl = (number: number) => `/admin?${new URLSearchParams({ q: query, page: String(number) })}`;
  return <>
    <header className='admin-header'><div><p className='admin-muted'>Author workspace</p><h1>Edit existing poems</h1><p>{session.user?.email}</p></div><SignOutButton /></header>
    <section className='admin-card'>
      <form className='admin-search' action='/admin'>
        <label>Find a poem<input name='q' defaultValue={query} placeholder='Title or poem number' maxLength={150} /></label>
        <button className='admin-primary' type='submit'>Search</button>
        {query && <Link href='/admin'>Clear</Link>}
      </form>
      <p className='admin-muted mt-4'>{count} {count === 1 ? 'poem' : 'poems'} found</p>
      <ul className='admin-list'>{poems.map((poem) => <li key={poem._id.toString()}>
        <Link href={`/admin/poems/${poem._id.toString()}`}>№ {String(poem.poemNumber ?? '—')} · {String(poem.title || 'Untitled')}</Link>
        <p className='admin-muted'>{typeof poem.date === 'string' ? poem.date : ''}</p>
      </li>)}</ul>
      {!count && <p className='my-4'>No poems match your search.</p>}
      <nav aria-label='Poem list pages' className='admin-actions mt-4'>
        {page > 1 ? <Link href={pageUrl(page - 1)}>Previous</Link> : <span />}
        <span>Page {page} of {pages}</span>
        {page < pages ? <Link href={pageUrl(page + 1)}>Next</Link> : <span />}
      </nav>
    </section>
  </>;
}
