import Link from 'next/link';
import { IoSearchOutline } from 'react-icons/io5';
import { MONTHS } from '@/lib/archive-model';
import { archiveQuery, pagePath, type SearchParams } from '@/lib/archive-query';
import { findArchiveResults } from '@/lib/archive-repository';
import { Pagination, PoemRow } from './LibraryElements';

export function ArchiveHeading({ mode }: { mode: 'archive' | 'search' }) {
  return <header className="page-heading">
    <h1>{mode === 'search' ? 'Search the poems' : 'The Archive'}</h1>
    <p>{mode === 'search'
      ? 'Search titles and poem text. Put a phrase in quotation marks to match it exactly.'
      : 'Browse the complete collection by date, title, poem number, or volume.'}</p>
  </header>;
}

export async function ArchiveBrowser({ params, mode }: { params: SearchParams; mode: 'archive' | 'search' }) {
  const query = archiveQuery(params);
  const action = mode === 'search' ? '/search' : '/poems';
  const { archive, poems, excerpts, page, pages, count } = await findArchiveResults(query);
  const years = [...new Set(archive.poems.flatMap(({ written }) => written?.key ? [written.key.slice(0, 4)] : []))].sort().reverse();
  const hasFilters = Boolean(query.q || query.number || query.collection || query.year || query.month || query.date || query.sort !== 'newest');
  const showResults = mode === 'archive' || hasFilters;
  const scoped = archive.collections.find(({ slug }) => slug === query.collection);
  return <>
    <form className="archive-filters" action={action} role="search" aria-label={mode === 'search' ? 'Search the collection' : 'Filter the archive'}>
      <div className="keyword-filter">
        <label htmlFor="keywords">Keywords</label>
        <div className="keyword-row">
          <span className="keyword-field">
            <IoSearchOutline aria-hidden="true" />
            <input id="keywords" type="search" name="q" defaultValue={query.q} maxLength={160} placeholder="Search poem titles and text" />
          </span>
          <button className="button primary" type="submit">{mode === 'search' ? 'Search' : 'Apply filters'}</button>
        </div>
      </div>
      <div className="filter-grid">
        <label>Collection
          <select name="collection" defaultValue={query.collection}>
            <option value="">All collections</option>
            {query.collection && !scoped && <option value={query.collection}>Unavailable collection</option>}
            {archive.collections.map(({ slug, title }) => <option key={slug} value={slug}>{title}</option>)}
          </select>
        </label>
        <label>Year
          <select name="year" defaultValue={query.year}>
            <option value="">All years</option>
            {query.year && !years.includes(query.year) && <option>{query.year}</option>}
            {years.map((year) => <option key={year}>{year}</option>)}
          </select>
        </label>
        <label>Month
          <select name="month" defaultValue={query.month}>
            <option value="">All months</option>
            {MONTHS.map((month, index) => <option key={month} value={String(index + 1).padStart(2, '0')}>{month}</option>)}
          </select>
        </label>
        <label>Composition date
          <input name="date" type="date" defaultValue={query.date} />
        </label>
        <label>Poem number
          <input name="number" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={15} defaultValue={query.number} placeholder="Any number" />
        </label>
        <label>Sort by
          <select name="sort" defaultValue={query.sort}>
            <option value="newest">Newest written</option>
            <option value="oldest">Oldest written</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </div>
      {hasFilters && <Link href={action} className="text-link clear-filters">Clear filters</Link>}
    </form>
    {showResults && <section aria-labelledby="archive-results" className="archive-results">
      <div className="section-heading">
        <h2 id="archive-results">{mode === 'search' ? 'Search results' : 'Poems'}</h2>
        <p className="result-count">{count.toLocaleString('en-US')} {count === 1 ? 'poem' : 'poems'}{hasFilters ? ' found' : ''}</p>
      </div>
      {poems.length ? <ul className="poem-list">{poems.map((poem) =>
        <PoemRow key={poem.id} poem={poem} volumes={archive.memberships.get(poem.id)} activeCollection={scoped?.slug}
          excerpt={excerpts.get(poem.id) ?? poem.excerpt} />)}</ul>
        : <p className="empty-state">{hasFilters ? 'No poems match these filters.' : 'No poems have been published yet.'}</p>}
      <Pagination page={page} pages={pages} label="Results pages" href={(page) => pagePath(action, query, page)} />
    </section>}
  </>;
}
