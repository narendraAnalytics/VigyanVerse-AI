'use client';

// The way into the Knowledge Library (owner 2026-12-05: the navbar was full, labels were cut off): a red index tab
// sticking out of the book's right edge, like the thumb-index tab of a dictionary, in the colour of the library's
// bookmark ribbon. Two-page layout: it pokes out past the page edges. One-page layout (phones): it sits just inside the
// right edge of the page. On the Library itself it is pushed in (the open section).
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Library } from 'lucide-react';
import './library.css';

export function LibraryTab({ active, outside, offset, top }: { active: boolean; outside: boolean; offset: number; top: number }) {
  // Little room beside the book (laptop windows): pull the tab in so it never sticks out past the window edge.
  const ref = useRef<HTMLAnchorElement>(null);
  const [pull, setPull] = useState(0);
  useEffect(() => {
    if (!outside) { setPull(0); return; }
    const measure = () => {
      const el = ref.current; if (!el) return;
      const book = el.parentElement?.getBoundingClientRect();
      if (!book) return;
      const room = window.innerWidth - (book.right + offset) - 4;   // space right of the page edges
      setPull(Math.max(0, el.offsetWidth - room));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [outside, offset]);
  return (
    <Link
      ref={ref}
      href="/library"
      aria-label="Knowledge Library"
      aria-current={active ? 'page' : undefined}
      className={clsx('lib-tab', outside ? 'lib-tab-out' : 'lib-tab-in', active && 'lib-tab-on')}
      style={outside ? { right: -offset, top, ['--lib-tab-pull' as string]: `${pull}px` } : { top }}
    >
      <Library aria-hidden className="h-4 w-4 shrink-0" strokeWidth={2} />
      <span className="lib-tab-label">Library</span>
      {!active && <span aria-hidden className="lib-tab-new">New</span>}
    </Link>
  );
}
