'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Matches' },
  { href: '/leagues', label: 'Leagues' },
  { href: '/search', label: 'Search' },
  { href: '/compare', label: 'Compare' },
  { href: '/following', label: 'Following' },
  { href: '/play', label: 'Play' },
  { href: '/ask', label: 'Ask' },
  { href: '/news', label: 'News' },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <div className="brand">Pitch<span>side</span></div>
      {LINKS.map((l) => (
        <Link key={l.label} href={l.href} className={path === l.href || (l.href.length > 1 && path.startsWith(l.href)) ? 'active' : ''} aria-current={path === l.href ? 'page' : undefined}>
          {l.label}
        </Link>
      ))}
      <Link href="/login" className={path === '/login' ? 'active' : ''} style={{ marginTop: 16 }}>Account</Link>
    </nav>
  );
}
