'use client';

export default function AdminError({ reset }: { reset: () => void }) {
  return <section className="studio-card studio-heading">
    <h1>The Writing Desk is unavailable</h1>
    <p>Try again in a moment.</p>
    <div className="studio-actions"><button type="button" className="button primary" onClick={reset}>Try again</button>
      <a className="text-link" href="/admin">Back to The Writing Desk</a></div>
  </section>;
}
