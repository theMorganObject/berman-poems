'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Markdown from 'react-markdown';
import { POEM_LOCATION_SUGGESTIONS, type Poem, type PoemInput } from '@/types/poem';
import type { Category } from '@/types/category';

export default function PoemEditor({ poem, revision: initialRevision, categories }: {
  poem: Poem; revision: number; categories: Pick<Category, 'slug' | 'name'>[];
}) {
  const initial: PoemInput = {
    title: poem.title, date: poem.date, poemNumber: poem.poemNumber,
    content: poem.content, excerpt: poem.excerpt, isFeatured: poem.isFeatured,
    location: poem.location || '', dedication: poem.dedication || '', categories: poem.categories,
  };
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [revision, setRevision] = useState(initialRevision);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const dirty = JSON.stringify(draft) !== saved;
  const choices = [...categories, ...poem.categories.filter((slug) => !categories.some((category) => category.slug === slug))
    .map((slug) => ({ slug, name: `${slug} (unlisted)` }))];

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const warnLink = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (link && link.target !== '_blank' && !event.ctrlKey && !event.metaKey &&
        !window.confirm('Leave without saving your changes?')) {
        event.preventDefault(); event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', warnLink, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', warnLink, true);
    };
  }, [dirty]);

  function text(field: 'title' | 'date' | 'content' | 'excerpt' | 'location' | 'dedication', value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setMessage('');
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setMessage(''); setError(false);
    try {
      const response = await fetch(`/api/poems/${poem._id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, revision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(response.status === 401
        ? 'Your session expired. Copy your changes before signing in again.' : result.error || 'Save failed');
      setRevision(result.revision);
      setSaved(JSON.stringify(draft));
      setMessage('Poem saved. The reader pages will show your changes.');
    } catch (cause) {
      setError(true); setMessage(cause instanceof Error ? cause.message : 'Unable to save. Your changes are still here.');
    } finally { setSaving(false); }
  }

  return <>
    <header className='admin-header'>
      <div><p className='admin-muted'>Author workspace · № {poem.poemNumber}</p><h1>Edit poem</h1></div>
      <Link href='/admin'>Back to poems</Link>
    </header>
    <form onSubmit={save} className='admin-card admin-fields'>
      <fieldset disabled={saving} className='admin-fields'>
        <legend>Poem details</legend>
        <label>Title<input required value={draft.title} onChange={(event) => text('title', event.target.value)} /></label>
        <div className='admin-columns'>
          <label>Date written<input required value={draft.date} onChange={(event) => text('date', event.target.value)} placeholder='YYYY-MM-DD' aria-describedby='date-help' /><small id='date-help' className='admin-muted'>Keep the original date format, or use YYYY-MM-DD.</small></label>
          <label>Poem number<input readOnly value={draft.poemNumber} /><small className='admin-muted'>Numbering stays fixed when editing.</small></label>
          <label>Location written<input list='poem-locations' value={draft.location} onChange={(event) => text('location', event.target.value)} placeholder='Optional' /></label>
          <label>Dedication<input value={draft.dedication} onChange={(event) => text('dedication', event.target.value)} placeholder='For… (optional)' /></label>
        </div>
        <datalist id='poem-locations'>{POEM_LOCATION_SUGGESTIONS.map((location) => <option key={location} value={location} />)}</datalist>
        <label>Poem text (Markdown)<textarea required rows={18} value={draft.content} onChange={(event) => text('content', event.target.value)} spellCheck /></label>
        <label>Excerpt<textarea rows={3} value={draft.excerpt} onChange={(event) => text('excerpt', event.target.value)} /></label>
        <label className='admin-check'><input type='checkbox' checked={draft.isFeatured} onChange={(event) => setDraft((current) => ({ ...current, isFeatured: event.target.checked }))} />Featured poem</label>
        <fieldset><legend>Categories</legend>
          {!choices.length && <p className='admin-muted'>No categories have been configured yet. You can still edit and save this poem.</p>}
          {choices.map((category) => <label key={category.slug} className='admin-check'>
            <input type='checkbox' checked={draft.categories.includes(category.slug)} onChange={(event) => setDraft((current) => ({ ...current,
              categories: event.target.checked ? [...current.categories, category.slug] : current.categories.filter((slug) => slug !== category.slug),
            }))} />{category.name}
          </label>)}
        </fieldset>
      </fieldset>
      <div className='admin-actions'><p className='admin-muted'>{dirty ? 'Unsaved changes' : 'No unsaved changes'}</p><button type='submit' disabled={!dirty || saving} className='admin-primary'>{saving ? 'Saving…' : 'Save changes'}</button></div>
      <div aria-live='polite'>{message && <p role={error ? 'alert' : 'status'} className={`admin-feedback ${error ? 'admin-error' : ''}`}>{message}</p>}</div>
    </form>
    <section className='admin-card admin-preview' aria-label='Poem preview'>
      <p className='admin-muted'>Preview</p><h2 className='font-tangerine'>{draft.title}</h2>
      <p>{draft.date}{draft.location && ` · ${draft.location}`}</p>
      {draft.dedication && <p className='italic'>{draft.dedication}</p>}
      <Markdown>{draft.content}</Markdown>
    </section>
  </>;
}
