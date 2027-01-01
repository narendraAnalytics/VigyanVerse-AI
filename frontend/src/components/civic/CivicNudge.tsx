'use client';

// The card of lib/civic-nudge.ts, mounted once in BookShell. Esc or a click outside only closes it.
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { civicNudge } from '@/lib/civic-nudge';
import { useStore } from '@/lib/store';
import './civic-nudge.css';

export function CivicNudge({ onClass }: { onClass: boolean }) {
  const { go } = useStore(civicNudge);
  const box = useRef<HTMLDialogElement>(null);
  const open = onClass && !!go;
  useEffect(() => { const d = box.current; if (open && d && !d.open) d.showModal(); }, [open]);
  useEffect(() => { if (!onClass) civicNudge.set({ go: null }); }, [onClass]);
  if (!open) return null;
  const close = () => civicNudge.set({ go: null });
  return (
    <dialog ref={box} className="cn-box" aria-labelledby="cn-title" onClose={close} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="cn-in">
        <h2 id="cn-title">Before your lesson, one small step for India</h2>
        <p>Science makes you smart. Civic Sense makes you a good neighbour. Try one game today.</p>
        <div className="cn-row">
          <Link href="/civic-sense" className="cn-play" onClick={close}>Play a game (about 6 min)</Link>
          <button type="button" className="cn-lesson" onClick={() => { close(); go(); }}>Start my lesson</button>
        </div>
      </div>
    </dialog>
  );
}
