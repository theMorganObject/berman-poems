'use client';

import { useState } from 'react';
import { studioEditPath } from '@/lib/studio-model';

export function RestorePoemButton({ id, title, revision }: { id: string; title: string; revision: number }) {
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState('');

  async function restore() {
    if (restoring) return;
    setRestoring(true);
    setError('');
    try {
      const response = await fetch('/api/poems/' + encodeURIComponent(id), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', revision }), signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || 'Unable to restore the poem.');
      }
      location.assign(studioEditPath(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to restore the poem.');
      setRestoring(false);
    }
  }

  return <div>
    <button type="button" className="button secondary" aria-label={'Restore ' + title} disabled={restoring} onClick={restore}>
      {restoring ? 'Restoring…' : 'Restore'}
    </button>
    {error && <p role="alert" className="studio-error">{error}</p>}
  </div>;
}
