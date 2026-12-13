'use client';
// "Online mock exams" on Our Story: when the row scrolls into view a pencil strikes out "planned" and writes
// "done" next to it. Plays once per visit to the page. Previews (page-turn leaves) get no moving parts and show
// "planned" as before; reduced motion shows the finished state at once.
// Also "Check my handwritten answer" (owner 2026-12-13): ink 'violet' = a violet pencil (the homework report's teacher
// colour), and a delay so the two pencils do not write at the same time.
import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { usePreview } from '@/components/book/page-context';
import './mock-done.css';

type Phase = 'idle' | 'go' | 'final';

export function MockDonePill({ color, ink = 'green', delayMs = 0 }: { color: string; ink?: 'green' | 'violet'; delayMs?: number }) {
  const preview = usePreview();
  const box = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  const tick = useRef<SVGSVGElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');

  useEffect(() => {
    if (preview) return;
    const el = box.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('final');
      return;
    }
    let timer: number | undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const p = pill.current;
        const w = word.current;
        const k = tick.current;
        if (p && w && k) {
          el.style.setProperty('--x1', `${p.offsetWidth}px`);
          el.style.setProperty('--x2', `${w.offsetLeft}px`);
          el.style.setProperty('--x4', `${w.offsetLeft + w.offsetWidth}px`);
          el.style.setProperty('--x5', `${k.getBoundingClientRect().left - el.getBoundingClientRect().left}px`);
          el.style.setProperty('--x3', `${k.getBoundingClientRect().right - el.getBoundingClientRect().left}px`);
        }
        timer = window.setTimeout(() => {
          setPhase('go');
          timer = window.setTimeout(() => setPhase('final'), 4700);
        }, delayMs);
      },
      { threshold: 0.9 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [preview, delayMs]);

  return (
    <span ref={box} className={`mock-done is-${phase} ink-${ink}`}>
      <span
        ref={pill}
        className="mock-done-pill font-hand text-[0.85rem] leading-tight"
        style={{ color, boxShadow: `inset 0 0 0 1px ${color}` }}
      >
        planned
        <span aria-hidden className="mock-done-strike" />
      </span>
      <span ref={word} aria-hidden className="mock-done-word font-hand" data-word="done" />
      <svg ref={tick} aria-hidden viewBox="0 0 18 20" className="mock-done-tick">
        <path pathLength="1" d="M2 11 L7 16 L16 4" />
      </svg>
      <Pencil aria-hidden className="mock-done-pencil" strokeWidth={1.7} />
    </span>
  );
}
