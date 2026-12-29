'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { IoBookmark, IoBookmarkOutline, IoContractOutline, IoExpandOutline, IoLinkOutline } from 'react-icons/io5';
import { poemPath } from '@/lib/archive-model';

type Bookmark = { id: string; title: string };
const bookmarkKey = 'berman-poems:bookmarks';
const fontKey = 'berman-poems:reading-size';
const eventName = 'berman-poems:reading-preferences';

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(eventName, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(eventName, callback);
  };
}

function read(key: string, fallback: string): string {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

function save(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    window.dispatchEvent(new Event(eventName));
    return true;
  } catch {
    return false;
  }
}

function bookmarks(value: string): Bookmark[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry) =>
      typeof entry?.id === 'string' && typeof entry?.title === 'string') : [];
  } catch {
    return [];
  }
}

function useBookmarks() {
  return bookmarks(useSyncExternalStore(subscribe, () => read(bookmarkKey, '[]'), () => '[]'));
}

export function ReadingTools({ poem, canonical }: { poem: Bookmark; canonical: string }) {
  const saved = useBookmarks();
  const isSaved = saved.some(({ id }) => id === poem.id);
  const initialSize = useSyncExternalStore(subscribe, () => read(fontKey, '1'), () => '1');
  const [temporarySize, setTemporarySize] = useState<number>();
  const size = temporarySize ?? Math.min(3, Math.max(0, Number(initialSize) || 0));
  const [quiet, setQuiet] = useState(false);
  const [message, setMessage] = useState('');

  function resize(next: number) {
    setTemporarySize(save(fontKey, String(next)) ? undefined : next);
  }

  function toggleBookmark() {
    const next = isSaved ? saved.filter(({ id }) => id !== poem.id) : [...saved, poem];
    setMessage(save(bookmarkKey, JSON.stringify(next)) ? (isSaved ? 'Bookmark removed.' : 'Poem bookmarked.') : 'This browser could not save the bookmark.');
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(canonical);
      setMessage('Poem link copied.');
    } catch {
      setMessage('Copy the poem link from your browser address bar.');
    }
  }

  return <div className="reading-tools" data-reading-size={size} data-quiet={quiet}>
    <div className="reading-tool-group" role="group" aria-label="Reading text size">
      <button type="button" aria-label="A− Decrease text size" disabled={size === 0} onClick={() => resize(size - 1)}>A−</button>
      <button type="button" aria-label="A+ Increase text size" disabled={size === 3} onClick={() => resize(size + 1)}>A+</button>
    </div>
    <button type="button" aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>
      {quiet ? <IoContractOutline aria-hidden="true" /> : <IoExpandOutline aria-hidden="true" />} <span>Focus</span>
    </button>
    <button type="button" aria-label="Bookmark poem" aria-pressed={isSaved} onClick={toggleBookmark}>
      {isSaved ? <IoBookmark aria-hidden="true" /> : <IoBookmarkOutline aria-hidden="true" />} <span>Bookmark</span>
    </button>
    <button type="button" onClick={copy}><IoLinkOutline aria-hidden="true" /> <span>Copy link</span></button>
    <span className="visually-hidden" role="status">{message}</span>
  </div>;
}

export function BookmarkList() {
  const saved = useBookmarks();
  const [message, setMessage] = useState('');
  return <>
    {saved.length ? <ul className="poem-list">{saved.map(({ id, title }) => <li key={id} className="poem-row">
      <h2><Link href={poemPath(id)}>{title}</Link></h2>
      <button type="button" className="button secondary" aria-label={'Remove bookmark for ' + title}
        onClick={() => setMessage(save(bookmarkKey, JSON.stringify(saved.filter((poem) => poem.id !== id)))
          ? 'Bookmark removed.' : 'This browser could not remove the bookmark.')}>Remove</button>
    </li>)}</ul> : <p>No poems bookmarked yet. Use Bookmark on any poem to save it here.</p>}
    <p role="status" className="visually-hidden">{message}</p>
  </>;
}
