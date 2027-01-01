'use client';

// The Civic Sense banner over the Home page (owner 2027-01-01): students should see that Civic Sense is part of their studies.
// The pictures are the games' own screenshots (owner: no AI people). Once per visit (sessionStorage), after the intro video
// and the book's cover. Close: the X, Esc or a click outside.
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import './choice-popup.css';

const SEEN = 'vv-choice-banner';

const SHOTS = [
  { file: 'clean-city', name: 'Clean City Mission', learn: 'Keep your street clean', colour: '#2c7433', alt: 'A student in a red cap on a littered Indian lane with a shop, a chai stall and an auto' },
  { file: 'road-safety', name: 'Road Safety Hero', learn: 'Cross the road safely', colour: '#b04c0c', alt: 'A student raises a hand at the kerb as a truck comes' },
  { file: 'their-space', name: 'Respect Their Space', learn: 'Respect people’s privacy', colour: '#8e1d3f', alt: 'A crowd with raised phones around a white car' },
  { file: 'needs-wants', name: 'Needs vs Wants', learn: 'Spend money wisely', colour: '#4c6b12', alt: 'A boy and his family at lit shops in an evening bazaar' },
  { file: 'community-helper', name: 'Community Helper', learn: 'Ask first, then help', colour: '#7a3b8f', alt: 'A student talks to a woman in a wheelchair beside a blocked ramp' },
];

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
    <dialog ref={box} className="cp-box" aria-labelledby="cp-title" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="cp-in">
        <header className="cp-head">
          <h2 id="cp-title"><span className="cp-saffron">Our Choices Today,</span> <span className="cp-green">India’s Tomorrow</span></h2>
          <p className="cp-sub">Your Education Is Incomplete Without Civic Sense.</p>
          <ul className="cp-subjects" aria-label="What you learn here">
            <li>Physics</li>
            <li>Chemistry</li>
            <li>Biology</li>
            <li className="cp-new">Civic Sense</li>
          </ul>
          <button type="button" className="cp-x" aria-label="Close" onClick={close}><X aria-hidden /></button>
        </header>
        <ul className="cp-shots">
          {SHOTS.map((s, i) => (
            <li key={s.file} style={{ '--cp-c': s.colour } as React.CSSProperties}>
              <Link href="/civic-sense" onClick={close}>
                <Image src={`/games/${s.file}.webp`} alt={s.alt} fill sizes={i === 0 ? '(min-width: 700px) 520px, 96vw' : '(min-width: 700px) 260px, 48vw'} loading="eager" />
                <span className="cp-label"><b>{s.learn}</b><small>{s.name}</small></span>
              </Link>
            </li>
          ))}
        </ul>
        <footer className="cp-foot">
          <p>Science shows how the world works. Civic Sense shows how to live in it with others.</p>
          <Link href="/civic-sense" className="cp-go" onClick={close}>Play the five games <ArrowRight aria-hidden /></Link>
        </footer>
      </div>
    </dialog>
  );
}
