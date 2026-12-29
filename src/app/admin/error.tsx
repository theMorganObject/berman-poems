'use client';

import Link from 'next/link';

export default function AdminError({ reset }: { reset: () => void }) {
  return <section className='admin-card'>
    <h1>Unable to load the workspace</h1>
    <p className='my-4'>The workspace could not be loaded. Try again, or check the database connection.</p>
    <div className='admin-actions'><button className='admin-primary' onClick={reset}>Try again</button><Link href='/admin'>Back to poems</Link></div>
  </section>;
}
