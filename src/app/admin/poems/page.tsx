import { requireAdminPage } from '@/lib/auth';
import { poemPath } from '@/lib/archive-model';
import type { SearchParams } from '@/lib/archive-query';
import { readStoredCategoryDefinitions } from '@/lib/category-store';
import { connectToDatabase } from '@/lib/mongodb';
import { STUDIO_TRASH_PATH, studioEditPath, studioSubjects } from '@/lib/studio-model';
import { listStudioPoems, studioFilters } from '@/lib/studio-repository';
import { redirect } from 'next/navigation';
import { DeskLink } from '@/components/admin/DeskLink';
import { RestorePoemButton } from '@/components/admin/RestorePoemButton';

export default async function MyPoemsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdminPage();
  const filters = studioFilters(await searchParams);
  const trash = filters.view === 'trash';
  const db = await connectToDatabase();
  const subjects = studioSubjects(await readStoredCategoryDefinitions(db));
  const { count, pages, poems } = await listStudioPoems(db, filters, subjects);
  function pageUrl(page: number) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, page })) {
      if (value && !(key === 'page' && value === 1) && !(key === 'sort' && value === 'newest')) query.set(key, String(value));
    }
    return '/admin/poems' + (query.size ? '?' + query : '');
  }
  if (filters.page > pages) redirect(pageUrl(pages));
  const subjectPaths = new Map<string, string>();
  for (const subject of subjects) {
    subjectPaths.set(subject.id, (subject.parentId ? subjectPaths.get(subject.parentId) + ' / ' : '') + subject.name);
  }

  return <>
    <header className="studio-heading studio-row">
      <h1>{trash ? 'Trash' : 'My poems'}</h1>
      {trash ? <DeskLink href="/admin/poems" className="text-link">Back to My poems</DeskLink> :
        <div className="studio-actions">
          <DeskLink href={STUDIO_TRASH_PATH} className="text-link">Trash</DeskLink>
          <DeskLink href="/admin/poems/new" className="button primary">Write a poem</DeskLink>
        </div>}
    </header>
    {trash && <p className="studio-muted">Restoring a previously published poem returns it to its original public address.</p>}
    <form action="/admin/poems" className="studio-card studio-filters">
      {trash && <input type="hidden" name="view" value="trash" />}
      <label className="studio-wide">Find a poem<input name="q" defaultValue={filters.q} placeholder="Title, poem number, or words from a poem" maxLength={160} /></label>
      <label>Subject<select name="category" defaultValue={filters.category}>
        <option value="">All subjects</option>
        {subjects.map(({ id, slug }) => <option value={slug} key={id}>{subjectPaths.get(id)}</option>)}
      </select></label>
      <label>Sort by<select name="sort" defaultValue={filters.sort}>
        <option value="newest">Newest composition date</option><option value="oldest">Oldest composition date</option>
        <option value="title">Title A to Z</option><option value="number">Poem number</option>
      </select></label>
      <label>Written from<input type="date" name="from" defaultValue={filters.from} /></label>
      <label>Written through<input type="date" name="to" defaultValue={filters.to} /></label>
      <div className="studio-actions studio-wide"><button className="button primary" type="submit">Find poems</button>
        <DeskLink className="text-link" href={trash ? STUDIO_TRASH_PATH : '/admin/poems'}>Clear filters</DeskLink></div>
    </form>
    <section className="studio-section" aria-label="Poem search results">
      <p className="studio-muted">{count} {count === 1 ? 'poem' : 'poems'}</p>
      {poems.length ? <ul className="studio-poems">{poems.map((poem) => <li key={poem.id}>
        <div>{trash ? <span className="studio-poem-title">{poem.title}</span> :
          <DeskLink className="studio-poem-title" href={studioEditPath(poem.id)}>{poem.title}</DeskLink>}
          <p>{[poem.number === undefined ? 'Unnumbered' : 'No. ' + poem.number, poem.written?.label ?? 'Date unknown',
            trash ? (poem.trashedOn && 'Moved to Trash ' + poem.trashedOn.label) : (poem.visible ? null : 'Unpublished')]
            .filter(Boolean).join(' · ')}</p></div>
        {trash ? <RestorePoemButton id={poem.id} title={poem.title} revision={poem.revision} /> :
          <div className="studio-actions"><a className="text-link" href={studioEditPath(poem.id)} aria-label={'Edit ' + poem.title}>Edit</a>
            {poem.visible && <a className="text-link" href={poemPath(poem.id)} aria-label={'View published poem ' + poem.title}>View published poem</a>}</div>}
      </li>)}</ul> : <p>No poems match these filters.</p>}
      {pages > 1 && <nav className="studio-row studio-pagination" aria-label="Poem result pages">
        {filters.page > 1 ? <a className="text-link" href={pageUrl(filters.page - 1)}>Previous page</a> : <span />}
        <span>Page {filters.page} of {pages}</span>
        {filters.page < pages ? <a className="text-link" href={pageUrl(filters.page + 1)}>Next page</a> : <span />}
      </nav>}
    </section>
  </>;
}
