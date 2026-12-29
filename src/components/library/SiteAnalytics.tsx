'use client';

import { Analytics } from '@vercel/analytics/next';
import { usePathname } from 'next/navigation';

const isDesk = (path: string) => path === '/admin' || path.startsWith('/admin/');

export function SiteAnalytics() {
  if (isDesk(usePathname())) return null;
  return <Analytics beforeSend={(event) => {
    return isDesk(new URL(event.url, window.location.origin).pathname) ? null : event;
  }} />;
}
