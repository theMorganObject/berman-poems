'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { archiveDate, poemPath } from '@/lib/archive-model';
import { isCompositionDay } from '@/lib/poem-model';
import { verseLines } from '@/lib/verse';
import { STUDIO_TRASH_PATH, type SubjectChoice } from '@/lib/studio-model';
import { POEM_LOCATION_SUGGESTIONS, type StudioPoemInput } from '@/types/poem';
import { PoemReading } from '@/components/library/PoemReading';
import { SubjectPicker } from './SubjectPicker';
import { confirmDeskDeparture } from './desk-navigation';
import { DeskLink } from './DeskLink';

interface ExistingEdit {
  id: string;
  revision: number;
  version: string;
  published: boolean;
  publishedOn?: string;
  notes?: string;
}

interface LocalDraft {
  draft: StudioPoemInput;
  version?: string;
  requestId?: string;
}

function recoverDraft(key: string): LocalDraft | undefined {
  try {
    const recovered = JSON.parse(sessionStorage.getItem(key) ?? 'null') as LocalDraft | null;
    const poem = recovered?.draft;
    if (poem && [poem.title, poem.content, poem.date, poem.excerpt].every((value) => typeof value === 'string')
      && Number.isSafeInteger(poem.poemNumber) && typeof poem.isFeatured === 'boolean'
      && (poem.bodyFormat === 'plain' || poem.bodyFormat === 'markdown')
      && Array.isArray(poem.categories) && poem.categories.every((slug) => typeof slug === 'string')) return recovered ?? undefined;
  } catch { /* The browser may restrict storage. */ }
}

function rememberDraft(key: string, value?: LocalDraft) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch { /* Saving to the archive remains available without browser storage. */ }
}

export function PoemForm({ initial, editing, choices, unavailable = [], draftKey, today }: {
  initial: StudioPoemInput; editing?: ExistingEdit; choices: SubjectChoice[]; unavailable?: string[];
  draftKey: string; today: string;
}) {
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [revision, setRevision] = useState(editing?.revision);
  const [version, setVersion] = useState(editing?.version);
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [largeType, setLargeType] = useState(false);
  const [ready, setReady] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const [pending, setPending] = useState<'save' | 'delete'>();
  const saving = pending !== undefined;
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean; url?: string }>();
  const [publishedId, setPublishedId] = useState<string>();
  const requestId = useRef<string>(undefined);
  const inFlight = useRef(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const dirty = !publishedId && JSON.stringify(draft) !== saved;

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const pending = recoverDraft(draftKey);
      if (pending) {
        setDraft(pending.draft);
        requestId.current = pending.requestId;
        setRecovered(true);
        setOutdated(Boolean(editing && pending.version !== editing.version));
      }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(handle);
  }, [draftKey, editing]);

  useEffect(() => {
    if (ready && !outdated) rememberDraft(draftKey, dirty ? { draft, version, requestId: requestId.current } : undefined);
  }, [draft, draftKey, dirty, outdated, ready, version]);

  useEffect(() => {
    if (!dirty) return;
    let restore: number | undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const allowDeparture = () => window.removeEventListener('beforeunload', warn);
    const clicked = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || event.defaultPrevented || link.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const destination = new URL(link.href, location.href);
      if (destination.pathname !== location.pathname || destination.origin !== location.origin || destination.search !== location.search) {
        // Full-page navigation uses the beforeunload prompt. Next links need a check before routing.
        if (link.dataset.deskNative !== 'true' && !confirmDeskDeparture()) {
          event.preventDefault();
          event.stopPropagation();
        } else if (link.dataset.deskNative !== 'true') {
          allowDeparture();
          window.clearTimeout(restore);
          restore = window.setTimeout(() => window.addEventListener('beforeunload', warn), 500);
        }
      }
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('desk-departure', allowDeparture);
    document.addEventListener('click', clicked, true);
    return () => {
      window.clearTimeout(restore);
      allowDeparture();
      window.removeEventListener('desk-departure', allowDeparture);
      document.removeEventListener('click', clicked, true);
    };
  }, [dirty]);

  useEffect(() => {
    if (publishedId) top.current?.focus();
  }, [publishedId]);

  function update<Key extends keyof StudioPoemInput>(field: Key, value: StudioPoemInput[Key]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFeedback(undefined);
  }

  function resetDraft() {
    if (!window.confirm('Discard the recovered writing and open the saved version?')) return;
    requestId.current = undefined;
    rememberDraft(draftKey);
    setDraft(initial);
    setSaved(JSON.stringify(initial));
    setRecovered(false);
    setOutdated(false);
    setFeedback(undefined);
  }

  function changeTab(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'write' : event.key === 'End' ? 'preview' : tab === 'write' ? 'preview' : 'write';
    setTab(next);
    event.currentTarget.querySelector<HTMLButtonElement>('#studio-tab-' + next)?.focus();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || outdated || !ready) return;
    if (!draft.content.trim()) {
      setFeedback({ message: 'Write a few lines before saving your poem.', error: true });
      setTab('write');
      window.requestAnimationFrame(() => editor.current?.focus());
      return;
    }
    inFlight.current = true;
    setPending('save');
    setFeedback(undefined);
    try {
      if (!editing && !requestId.current) requestId.current = crypto.randomUUID();
      rememberDraft(draftKey, { draft, version, requestId: requestId.current });
      const response = await fetch(editing ? '/api/poems/' + encodeURIComponent(editing.id) : '/api/poems/add', {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, revision, version, requestId: requestId.current }),
        signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setFeedback({
          message: response.status === 401 ? 'Your sign-in expired. Your writing is still here and can be recovered in this tab after you sign in.'
            : result?.error || 'The poem could not be saved. Your writing is still here.',
          error: true, url: result?.existingUrl,
        });
        return;
      }
      if (editing && typeof result?.revision === 'number' && typeof result.version === 'string') {
        setRevision(result.revision);
        setVersion(result.version);
        setFeedback({ message: 'Changes saved.' });
      } else if (!editing && typeof result?.id === 'string') {
        setPublishedId(result.id);
      } else {
        throw new Error('Unexpected save response');
      }
      rememberDraft(draftKey);
      setRecovered(false);
      setSaved(JSON.stringify(draft));
    } catch {
      setFeedback({ error: true, message: 'The save could not be confirmed. Your writing is still here. Try again to check the result.' });
    } finally {
      inFlight.current = false;
      setPending(undefined);
    }
  }

  async function moveToTrash() {
    if (!editing || inFlight.current || outdated || !ready) return;
    const warning = 'Move “' + (JSON.parse(saved) as StudioPoemInput).title + '” to Trash? You can restore the saved poem later.';
    if (!window.confirm(warning + (dirty ? ' Your unsaved changes will be discarded.' : ''))) return;
    inFlight.current = true;
    setPending('delete');
    setFeedback(undefined);
    try {
      const response = await fetch('/api/poems/' + encodeURIComponent(editing.id), {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, version }), signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setFeedback({ error: true, message: result?.error || 'The poem could not be moved to Trash.' });
        return;
      }
      rememberDraft(draftKey);
      window.dispatchEvent(new Event('desk-departure'));
      location.assign(STUDIO_TRASH_PATH);
    } catch {
      setFeedback({ error: true, message: 'The move to Trash could not be confirmed. Try again to check the result.' });
    } finally {
      inFlight.current = false;
      setPending(undefined);
    }
  }

  if (publishedId) return <section className="studio-heading">
    <h1 ref={top} tabIndex={-1}>Poem published</h1>
    <p>{draft.title.trim()}</p>
    <div className="studio-actions">
      <a className="button primary" href={poemPath(publishedId)}>Read the published poem</a>
      <DeskLink className="button secondary" href="/admin/poems/new">Write another poem</DeskLink>
      <DeskLink className="text-link" href="/admin/poems">Back to My poems</DeskLink>
    </div>
  </section>;

  const opening = verseLines(draft.content).find((line) => line.trim())?.trim() ?? '';
  const calendarValue = isCompositionDay(draft.date) ? draft.date : '';
  const preview = {
    id: editing?.id ?? '', title: draft.title.trim() || 'Untitled', number: draft.poemNumber || undefined,
    written: archiveDate(draft.date), published: archiveDate(editing ? editing.publishedOn : today),
    body: draft.content, format: draft.bodyFormat, featured: draft.isFeatured,
    dedication: draft.dedication?.trim(), location: draft.location?.trim(), notes: editing?.notes,
  };

  return <>
    <header className="studio-heading studio-row">
      <div><h1>{editing ? 'Edit poem' : 'A new poem'}</h1>
        <p className="studio-muted">{editing ? (dirty ? 'Unsaved changes' : 'All changes saved') : 'Write, preview, and publish.'}</p></div>
      {editing?.published && <a className="text-link" href={poemPath(editing.id)} data-desk-native="true">View published poem</a>}
    </header>
    {recovered && <div className="studio-notice" role="status">
      <p>{outdated ? 'This recovered draft is older than the saved poem. Copy any writing you want to keep before opening the saved version.'
        : 'Recovered writing from this tab. It is still unsaved.'}</p>
      <button type="button" className="text-link" onClick={resetDraft}>Discard recovered writing</button>
    </div>}
    <form onSubmit={save} data-desk-unsaved={dirty} className="studio-form">
      <fieldset disabled={saving || !ready} className="studio-fields">
        <legend className="visually-hidden">Poem</legend>
        <div className="studio-card studio-grid">
          <label className="studio-wide">Title<input required value={draft.title} onChange={(event) => update('title', event.target.value)} /></label>
          <label>Date written<input type="date" required={!editing || calendarValue !== '' || draft.date !== initial.date}
            value={calendarValue} onChange={(event) => update('date', event.target.value || (!isCompositionDay(initial.date) ? initial.date : ''))} />
            {editing && !calendarValue && draft.date && <small>Current date · {draft.date}</small>}
          </label>
          <label>Poem number<input type="number" min={editing ? 0 : 1} step={1} required readOnly={Boolean(editing)}
            value={draft.poemNumber || (editing ? 0 : '')} onChange={(event) => update('poemNumber', Number(event.target.value))} /></label>
        </div>
        <div className="studio-tabs" role="tablist" aria-label="Poem editor" onKeyDown={changeTab}>
          {(['write', 'preview'] as const).map((name) => <button type="button" role="tab" id={'studio-tab-' + name} key={name}
            aria-selected={tab === name} aria-controls={'studio-pane-' + name} tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}>{name === 'write' ? 'Write' : 'Preview'}</button>)}
        </div>
        <div className="studio-editor">
          <section className="studio-card studio-pane" role="tabpanel" id="studio-pane-write" aria-labelledby="studio-tab-write" data-active={tab === 'write'}>
            <div className="studio-row"><label htmlFor="poem-text">Your poem</label>
              <button type="button" className="text-link" aria-pressed={largeType} onClick={() => setLargeType(!largeType)}>Larger text</button></div>
            <textarea id="poem-text" name="content" ref={editor} rows={17} aria-required="true" aria-describedby="verse-help"
              value={draft.content} onChange={(event) => update('content', event.target.value)} spellCheck={false}
              autoCorrect="off" autoCapitalize="off" className={largeType ? 'studio-verse studio-large' : 'studio-verse'} />
            <p className="studio-muted" id="verse-help">Line breaks, blank lines, and indentation are preserved.</p>
            <label>Text format<select value={draft.bodyFormat}
              onChange={(event) => update('bodyFormat', event.target.value === 'markdown' ? 'markdown' : 'plain')}>
              <option value="plain">Plain verse</option><option value="markdown">Markdown</option>
            </select></label>
          </section>
          <section className="studio-card studio-pane studio-preview" tabIndex={0} role="tabpanel" id="studio-pane-preview"
            aria-labelledby="studio-tab-preview" data-active={tab === 'preview'}>
            <p className="eyebrow">Reader’s preview</p>
            <div className="reading-document"><PoemReading poem={preview} heading="h2" /></div>
          </section>
        </div>
        <div className="studio-card studio-fields">
          <div className="studio-grid">
            <label>Where written <small>Optional</small><input list="studio-locations" value={draft.location ?? ''}
              onChange={(event) => update('location', event.target.value)} /></label>
            <label>Dedication <small>Optional</small><input value={draft.dedication ?? ''} onChange={(event) => update('dedication', event.target.value)} /></label>
            <datalist id="studio-locations">{POEM_LOCATION_SUGGESTIONS.map((place) => <option key={place} value={place} />)}</datalist>
            <label className="studio-wide">Excerpt <small>Optional preview text for the archive</small><textarea rows={2}
              placeholder={opening} value={draft.excerpt} onChange={(event) => update('excerpt', event.target.value)} /></label>
            {opening && <button type="button" className="text-link" onClick={() => update('excerpt', opening)}>Use the opening line</button>}
          </div>
          <SubjectPicker choices={choices} selected={draft.categories} unavailable={unavailable} onChange={(slugs) => update('categories', slugs)} />
          <label className="studio-check"><input type="checkbox" checked={draft.isFeatured}
            onChange={(event) => update('isFeatured', event.target.checked)} />Feature this poem on the public homepage</label>
        </div>
      </fieldset>
      {feedback && <div className={'studio-notice' + (feedback.error ? ' studio-error' : '')} role={feedback.error ? 'alert' : 'status'}>
        <p>{feedback.message}</p>
        {feedback.url && <a className="text-link" href={feedback.url} target="_blank" rel="noreferrer">View the version already published</a>}
      </div>}
      <div className="studio-row studio-form-actions">
        <DeskLink className="text-link" href="/admin/poems">{dirty ? 'Cancel' : 'Back to My poems'}</DeskLink>
        <div className="studio-actions">
          {editing && <button type="button" className="text-link" onClick={moveToTrash} disabled={!ready || saving || outdated}>
            {pending === 'delete' ? 'Moving to Trash…' : 'Delete poem'}
          </button>}
          <button type="submit" className="button primary" disabled={!ready || saving || outdated || Boolean(editing && !dirty)}>
            {pending === 'save' ? (editing ? 'Saving…' : 'Publishing…') : editing ? 'Save changes' : 'Publish poem'}
          </button>
        </div>
      </div>
    </form>
  </>;
}
