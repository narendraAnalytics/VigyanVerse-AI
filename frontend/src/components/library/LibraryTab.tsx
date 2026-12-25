'use client';

// The tabs on the book's right edge, like the thumb-index tabs of a dictionary: the Knowledge Library (owner 2026-12-05:
// the navbar was full, labels were cut off) in the red of its bookmark ribbon, and under it Learn & Play (owner 2026-12-25)
// in marigold. Everyone sees both, signed out too; playing a game still needs a sign-in (CellRescue.tsx). Two-page layout:
// they poke out past the page edges. One-page layout (phones): they sit just inside the right edge of the page. The tab of
// the open section is pushed in.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Gamepad2, Library } from 'lucide-react';
import type { SectionId } from '@/lib/sections';
import './library.css';

const TABS = [
  { id: 'library', href: '/library', name: 'Knowledge Library', label: 'Library', Icon: Library, look: undefined },
  { id: 'game', href: '/learn-and-play', name: 'Learn & Play', label: 'Learn & Play', Icon: Gamepad2, look: 'lib-tab-game' },
] as const;

export function EdgeTabs({ active, outside, offset, top }: { active: SectionId; outside: boolean; offset: number; top: number }) {
  // Little room beside the book (laptop windows): pull the tabs in so they never stick out past the window edge.
  const ref = useRef<HTMLElement>(null);
  const [pull, setPull] = useState(0);
  useEffect(() => {
    if (!outside) { setPull(0); return; }
    const measure = () => {
      const el = ref.current; if (!el) return;
      const room = window.innerWidth - el.getBoundingClientRect().right - 4;   // space right of the page edges
      setPull(Math.max(0, el.offsetWidth - room));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [outside, offset]);
  return (
    <nav ref={ref} aria-label="More in this book" className="lib-tabs" style={{ right: outside ? -offset : 0, top, ['--lib-tab-pull' as string]: `${pull}px` }}>
      {TABS.map(({ id, href, name, label, Icon, look }) => (
        <Link
          key={id}
          href={href}
          aria-label={name}
          aria-current={active === id ? 'page' : undefined}
          className={clsx('lib-tab', look, outside ? 'lib-tab-out' : 'lib-tab-in', active === id && 'lib-tab-on')}
        >
          <Icon aria-hidden className="h-4 w-4 shrink-0" strokeWidth={2} />
          <span className="lib-tab-label">{label}</span>
          {/* phones: the open tab lies over the page heading, so it stays short */}
          {(outside || active !== id) && <span aria-hidden className="lib-tab-new">New</span>}
        </Link>
      ))}
    </nav>
  );
}
