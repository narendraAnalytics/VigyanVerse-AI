'use client';

// Learn & Play: the pieces every game's screen uses (round tool buttons, the paper sheet, leaving the game).
import { useEffect, useRef, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { closeGame } from '@/lib/cell-rescue-store';

export function leave() {
  if (document.fullscreenElement) void document.exitFullscreen();
  closeGame();
}

export function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  // blur: Space belongs to the game, not to the button pressed last
  return (
    <button type="button" className="cr-tool" aria-label={label} onClick={(e) => { e.currentTarget.blur(); onClick(); }}>
      {children}<span aria-hidden className="cr-tool-name">{label}</span>
    </button>
  );
}

export function Sheet({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className="cr-shade">
      <section className={clsx('cr-sheet', wide && 'is-wide')}>
        <h2 ref={ref} tabIndex={-1}>{title}</h2>
        {children}
      </section>
    </div>
  );
}
