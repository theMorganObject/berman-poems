import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { SiteFooter, SiteHeader } from '@/components/library/SiteChrome';
import { SiteAnalytics } from '@/components/library/SiteAnalytics';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/site';
import './globals.css';

const display = localFont({ src: '../fonts/cormorant.woff2', variable: '--font-display', weight: '400 700', display: 'swap' });
const reading = localFont({
  src: [
    { path: '../fonts/literata.woff2', weight: '400 600', style: 'normal' },
    { path: '../fonts/literata-italic.woff2', weight: '400 600', style: 'italic' },
  ],
  variable: '--font-reading', display: 'swap', preload: false,
});
const controls = localFont({ src: '../fonts/source-sans.woff2', variable: '--font-controls', weight: '400 700', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: { default: SITE_NAME + ' | Stephen Harlow Berman', template: '%s | ' + SITE_NAME },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: 'website', siteName: SITE_NAME, url: '/',
    title: SITE_NAME + ' | Stephen Harlow Berman', description: SITE_DESCRIPTION,
    images: [{ url: '/quill-and-books.webp', alt: 'An engraved quill, inkwell, and books' }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en">
    <body className={[display.variable, reading.variable, controls.variable].join(' ')}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <SiteHeader />
      <main id="main-content">{children}</main>
      <SiteFooter />
      <SiteAnalytics />
    </body>
  </html>;
}
