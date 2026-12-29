import Link from 'next/link';

export default function NotFound() {
  return <div className="shell page route-state">
    <h1>Page not found</h1>
    <p>Search the poems or return to the archive.</p>
    <div className="button-group">
      <Link className="button primary" href="/poems">Browse the archive</Link>
      <Link className="button secondary" href="/search">Search</Link>
    </div>
  </div>;
}
