import Link from 'next/link';
import { GiQuillInk } from 'react-icons/gi';
import { IoSearchOutline } from 'react-icons/io5';
import { AUTHOR, DAILY_START } from '@/lib/archive-model';

export function SiteHeader() {
  return <header className="site-header">
    <div className="shell header-inner">
      <Link href="/" className="wordmark">
        <GiQuillInk aria-hidden="true" />
        <span>S. H. Berman</span>
      </Link>
      <nav aria-label="Main navigation">
        <ul>
          <li><Link href="/collections">Collections</Link></li>
          <li><Link href="/categories">Categories</Link></li>
          <li><Link href="/poems">Archive</Link></li>
          <li><Link href="/about">About</Link></li>
          <li><Link className="header-search" href="/search"><IoSearchOutline aria-hidden="true" /> Search</Link></li>
        </ul>
      </nav>
    </div>
  </header>;
}

export function SiteFooter() {
  return <footer className="site-footer">
    <div className="shell footer-inner">
      <div>
        <Link href="/" className="footer-title">Collected Poems</Link>
        <p>{AUTHOR} <span aria-hidden="true">·</span> Since <time dateTime={DAILY_START}>2020</time></p>
      </div>
      <nav aria-label="Footer">
        <Link href="/about">About</Link>
        <Link href="/bookmarks">Bookmarks</Link>
        <Link href="/search">Search</Link>
      </nav>
    </div>
  </footer>;
}
