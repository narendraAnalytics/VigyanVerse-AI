'use client';

// The tabs on the book's right edge: the Knowledge Library (owner 2026-12-05: the navbar was full), Learn & Play (2026-12-25) and
// Civic Sense (2026-12-30). Small icon buttons: the name slides out on hover / focus. When the book opens they all show their name
// once for a moment, so that phones (no hover) learn them too. Everyone sees them, signed out too; playing a game still needs a
// sign-in (CellRescue.tsx). Two-page layout: outside the page edges. One-page layout (phones): just inside the right edge.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Gamepad2, HeartHandshake, Library } from 'lucide-react';
import type { SectionId } from '@/lib/sections';
import './library.css';

const TABS = [
  { id: 'library', href: '/library', name: 'Knowledge Library', Icon: Library, look: undefined },
  { id: 'game', href: '/learn-and-play', name: 'Learn & Play', Icon: Gamepad2, look: 'lib-tab-game' },
  { id: 'civic', href: '/civic-sense', name: 'Civic Sense', Icon: HeartHandshake, look: 'lib-tab-civic' },
] as const;

/** Width of a closed tab, also in library.css. */
const TAB = 42;
/** How long the names stay out when the book opens, in ms. */
const HELLO = 3200;

export function EdgeTabs({ active, outside, offset, top }: { active: SectionId; outside: boolean; offset: number; top: number }) {
  // Little room beside the book (laptop windows): pull the tabs in so they never stick out past the window edge.
  const ref = useRef<HTMLElement>(null);
  const [pull, setPull] = useState(0);
  const [hello, setHello] = useState(false);
  useEffect(() => {
    if (!outside) { setPull(0); return; }
    const measure = () => {
      const book = ref.current?.offsetParent; if (!book) return;
      const room = window.innerWidth - (book.getBoundingClientRect().right + offset) - 4;   // space right of the page edges
      setPull(Math.max(0, TAB - room));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [outside, offset]);
  useEffect(() => {
    const out = setTimeout(() => setHello(true), 500), back = setTimeout(() => setHello(false), 500 + HELLO);
    return () => { clearTimeout(out); clearTimeout(back); };
  }, []);
  return (
    <nav ref={ref} aria-label="More in this book" className={clsx('lib-tabs', outside && 'lib-tabs-out', hello && 'is-hello')} style={{ right: outside ? -offset : 0, top, ['--lib-tab-pull' as string]: `${pull}px` }}>
      {TABS.map(({ id, href, name, Icon, look }) => (
        <Link key={id} href={href} aria-label={name} aria-current={active === id ? 'page' : undefined} className={clsx('lib-tab', look, active === id && 'lib-tab-on')}>
          <span className="lib-tab-name" aria-hidden><span>{name}{active !== id && <i className="lib-tab-new not-italic">New</i>}</span></span>
          <span className="lib-tab-icon" aria-hidden><Icon strokeWidth={2} />{active !== id && <i className="lib-tab-dot" />}</span>
        </Link>
      ))}
    </nav>
  );
}
