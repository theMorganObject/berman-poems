import { AUTHOR, type ReadingPoem } from '@/lib/archive-model';
import { DateText, PoemDetails } from './LibraryElements';
import { Verse } from './Verse';

export function PoemReading({ poem, heading: Heading = 'h1' }: { poem: ReadingPoem; heading?: 'h1' | 'h2' }) {
  return <>
    <header className="reading-heading">
      <Heading className="reading-title">{poem.title}</Heading>
      <p className="reading-author">{AUTHOR}</p>
      <div className="reading-meta"><PoemDetails poem={poem} />{poem.location && <span>{poem.location}</span>}</div>
      {poem.published && <p className="reading-published">Published <DateText date={poem.published} /></p>}
      {poem.dedication && <p className="dedication">{poem.dedication}</p>}
    </header>
    <div className="reading-rule" aria-hidden="true">✦</div>
    <Verse body={poem.body} format={poem.format} />
    {poem.notes && <section className="poem-note"><h2>Author’s note</h2><p>{poem.notes}</p></section>}
  </>;
}
