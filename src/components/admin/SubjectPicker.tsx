'use client';

import { useState } from 'react';
import type { SubjectChoice } from '@/lib/studio-model';

export function SubjectPicker({ choices, selected, unavailable, onChange }: {
  choices: SubjectChoice[]; selected: string[]; unavailable: string[]; onChange: (slugs: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Set<string>>(() => new Set(choices.filter(({ slug }) => selected.includes(slug))
    .flatMap((subject) => {
      const parents = [];
      let parent = choices.find(({ id }) => id === subject.parentId);
      while (parent) {
        parents.push(parent.id);
        const nextId = parent.parentId;
        parent = choices.find(({ id }) => id === nextId);
      }
      return parents;
    })));
  const query = search.trim().toLocaleLowerCase();
  const visible = new Set(choices.filter(({ name }) => name.toLocaleLowerCase().includes(query)).map(({ id }) => id));
  if (query) {
    for (const { id, parentId } of choices) if (parentId && visible.has(parentId)) visible.add(id);
    for (const { id, parentId } of choices.toReversed()) if (parentId && visible.has(id)) visible.add(parentId);
  }
  const byParent = Map.groupBy(choices.filter(({ id }) => visible.has(id)), ({ parentId }) => parentId);
  const checked = new Set(selected);
  const change = (slug: string) => onChange(checked.has(slug) ? selected.filter((entry) => entry !== slug) : [...selected, slug]);

  function branches(parentId: string | null): React.ReactNode {
    return (byParent.get(parentId) ?? []).map(({ id, name, slug }) => {
      const nested = byParent.has(id);
      const expanded = Boolean(query || open.has(id));
      return <li key={id}>
        <div className="studio-subject-row">
          {nested && !query && <button type="button" className="studio-expand" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${name}`}
            aria-expanded={expanded} aria-controls={'subject-branch-' + slug}
            onClick={() => setOpen((current) => {
              const next = new Set(current);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })}>{expanded ? '−' : '+'}</button>}
          <label className="studio-check"><input type="checkbox" checked={checked.has(slug)} onChange={() => change(slug)} />{name}</label>
        </div>
        {nested && <ul id={'subject-branch-' + slug} hidden={!expanded}>{expanded && branches(id)}</ul>}
      </li>;
    });
  }

  return <fieldset className="studio-subjects">
    <legend>Subjects and themes</legend>
    <p className="studio-muted" aria-live="polite">{selected.length} selected</p>
    {selected.length > 0 && <ul className="studio-chips" aria-label="Selected subjects">
      {choices.filter(({ slug }) => checked.has(slug)).map(({ slug, name }) => <li key={slug}>
        <button type="button" aria-label={'Remove ' + name} onClick={() => change(slug)}>{name} <span aria-hidden="true">×</span></button>
      </li>)}
    </ul>}
    {unavailable.length > 0 && <p className="studio-muted">Kept from the original poem · {unavailable.join(', ')}</p>}
    {choices.length ? <>
      <label>Search subjects<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      {visible.size ? <ul className="studio-subject-tree">{branches(null)}</ul> : <p>No subjects match your search.</p>}
    </> : <p>The subject list will appear here once categories are available.</p>}
  </fieldset>;
}
