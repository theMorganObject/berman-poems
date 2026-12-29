import { requireAdminPage } from '@/lib/auth';
import { poemPath, type ArchiveRecord } from '@/lib/archive-model';
import { DeskLink } from '@/components/admin/DeskLink';
import { publishedPoems } from '@/lib/archive-repository';
import { connectToDatabase } from '@/lib/mongodb';
import { studioEditPath } from '@/lib/studio-model';
import { listStudioPoems, studioFilters } from '@/lib/studio-repository';

export default async function DeskPage() {
  const session = await requireAdminPage();
  const db = await connectToDatabase();
  const [recent, published] = await Promise.all([
    listStudioPoems(db, studioFilters({}), [], 5),
    db.collection<ArchiveRecord>('poems').countDocuments(publishedPoems),
  ]);
  const firstName = session.user?.name?.trim().split(/\s+/)[0];

  return <>
    <header className="studio-heading">
      <p className="eyebrow">Stephen Harlow Berman</p>
      <h1>The Writing Desk</h1>
      <p>{firstName ? `Welcome, ${firstName}.` : 'Welcome to your archive.'}</p>
    </header>
    <div className="studio-start">
      <DeskLink href="/admin/poems/new"><span>Write a poem</span><span>Begin a new work</span></DeskLink>
      <DeskLink href="/admin/poems"><span>My poems</span><span>{recent.count} {recent.count === 1 ? 'poem' : 'poems'} · {published} published</span></DeskLink>
    </div>
    <section className="studio-section" aria-labelledby="recent-poems">
      <div className="studio-row"><h2 id="recent-poems">Recent compositions</h2><DeskLink className="text-link" href="/admin/poems">See all poems</DeskLink></div>
      {recent.poems.length ? <ul className="studio-poems">{recent.poems.map((poem) => <li key={poem.id}>
        <div><a className="studio-poem-title" href={studioEditPath(poem.id)}>{poem.title}</a>
          <p>{[poem.number === undefined ? null : 'No. ' + poem.number, poem.written?.label].filter(Boolean).join(' · ')}</p></div>
        <div className="studio-actions">
          <a className="text-link" href={studioEditPath(poem.id)} aria-label={'Edit ' + poem.title}>Edit</a>
          {poem.visible && <a className="text-link" href={poemPath(poem.id)} aria-label={'Read ' + poem.title}>Read</a>}
        </div>
      </li>)}</ul> : <p>Your first poem will appear here after publication.</p>}
    </section>
  </>;
}
