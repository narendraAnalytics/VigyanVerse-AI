'use client';

// The "Our Choices Today" banner over the Home page (owner 2027-01-01), so students meet Civic Sense first. Once per visit
// (sessionStorage), after the intro video and the book's cover. Close: the X, Esc or a click outside.
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import './choice-popup.css';

const SEEN = 'vv-choice-banner';

export function ChoicePopup({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ready) return;
    try { if (sessionStorage.getItem(SEEN) === '1') return; } catch { /* storage blocked */ }
    const t = setTimeout(() => { setOpen(true); try { sessionStorage.setItem(SEEN, '1'); } catch { /* storage blocked */ } }, 600);
    return () => clearTimeout(t);
  }, [ready]);
  useEffect(() => { const d = box.current; if (open && d && !d.open) d.showModal(); }, [open]);
  if (!open) return null;
  const close = () => box.current?.close();
  return (
    <dialog ref={box} className="cp-box" aria-label="Our choices today, India's tomorrow" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <Image src="/ourchoices.png" width={1774} height={887} sizes="(min-width: 1100px) 1060px, 96vw" loading="eager" className="cp-pic"
        alt="Our choices today, India's tomorrow. Littering, breaking traffic rules, blocked drains, pushing crowds and impulsive buying on one side; clean surroundings, following rules, respecting others, smart spending and responsible habits on the other." />
      <div className="cp-row">
        <Link href="/civic-sense" className="cp-go" onClick={close}>Explore Civic Sense <ArrowRight aria-hidden /></Link>
      </div>
      <button type="button" className="cp-x" aria-label="Close" onClick={close}><X aria-hidden /></button>
    </dialog>
  );
}
