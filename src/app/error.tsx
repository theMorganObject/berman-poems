'use client';

export default function ArchiveError({ reset }: { reset: () => void }) {
  return <div className="shell page route-state">
    <h1>The archive is unavailable</h1>
    <p>Please try again in a moment.</p>
    <button className="button primary" onClick={reset}>Try again</button>
  </div>;
}
