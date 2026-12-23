'use client';

// Cell Rescue: how to play, step by step with small drawings (owner 2026-12-23: instructions, not only the keys). Shown on
// the book's right page and in the game's pause box. No three.js here: the book page must stay light.
import type { ReactNode } from 'react';
import { clsx } from 'clsx';
import type { Step } from '@/lib/cell-rescue-store';

const leaf = '#3f9a45', dark = '#2c5f33', gold = '#e9a93a', red = '#e2513f', water = '#4db4dd', ink = '#33283c';
const Drop = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y - 7} q6 7 0 11 q-6 -4 0 -11`} fill={water} stroke="#1f6d91" />;
const Co2 = ({ x, y }: { x: number; y: number }) => <g stroke={ink} strokeWidth=".8"><circle cx={x - 7} cy={y} r="4.4" fill={red} /><circle cx={x + 7} cy={y} r="4.4" fill={red} /><circle cx={x} cy={y} r="5" fill="#4a5163" /></g>;
const Green = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><ellipse rx="18" ry="11" fill="#8fce63" stroke={dark} strokeWidth="1.6" />{[-9, 0, 9].map((k) => <g key={k} fill={leaf}>{[-4, -0.5, 3].map((h) => <rect key={h} x={k - 3.2} y={h} width="6.4" height="2.4" rx="1" />)}</g>)}</g>
);
const Sub = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`} stroke={ink} strokeWidth="1"><path d="M-12 -4 l-6 -4 v11 l6 -4z" fill="#1f7f78" /><rect x="-13" y="-6" width="25" height="12" rx="6" fill="#fff3d6" /><path d="M-3 -6 a5.5 5.5 0 0 1 11 0z" fill="#8ff5e4" /><circle cx="9" cy="1" r="2" fill={gold} /></g>
);

const ART: Record<'swim' | 'pore' | 'materials' | 'light' | 'reaction', ReactNode> = {
  swim: <><Sub x={24} y={32} /><ellipse cx="62" cy="34" rx="13" ry="6" fill="none" stroke={gold} strokeWidth="3" /><path d="M41 32 h6 m-3 -3 l3 3 l-3 3" fill="none" stroke={gold} strokeWidth="2" /></>,
  pore: <><path d="M36 10 Q20 32 36 54" fill="none" stroke={dark} strokeWidth="12" strokeLinecap="round" /><path d="M36 10 Q20 32 36 54" fill="none" stroke="#9ed58a" strokeWidth="9" strokeLinecap="round" /><path d="M46 10 Q62 32 46 54" fill="none" stroke={dark} strokeWidth="12" strokeLinecap="round" /><path d="M46 10 Q62 32 46 54" fill="none" stroke="#9ed58a" strokeWidth="9" strokeLinecap="round" /><Drop x={11} y={30} /><Drop x={71} y={30} /></>,
  materials: <><Co2 x={18} y={16} /><Drop x={18} y={48} /><path d="M32 19 l8 6 M28 46 l12 -6" stroke={gold} strokeWidth="2.4" strokeLinecap="round" /><Green x={59} y={32} /></>,
  light: <><path d="M22 2 H50 L70 56 H34 Z" fill="#ffd970" opacity=".65" /><circle cx="17" cy="13" r="8" fill={gold} /><Green x={50} y={40} /></>,
  reaction: <><path d="M41 12 L59 22 V42 L41 52 L23 42 V22 Z" fill="#ffe9a8" stroke={ink} strokeWidth="2" />{[[41, 12], [59, 42], [41, 52], [23, 42], [23, 22]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.6" fill="#4a5163" />)}<circle cx="59" cy="22" r="4.6" fill={red} /></>,
};

export const HOW: { id: keyof typeof ART; title: string; todo: string }[] = [
  { id: 'swim', title: 'Swim to the ring', todo: 'You drive a tiny probe inside a leaf cell. Use W A S D to reach the ring of light.' },
  { id: 'pore', title: 'Open the pore', todo: 'Go left to the xylem, the big water tube. Press Space to grab water. Give 2 loads to each guard cell: they swell and the pore opens.' },
  { id: 'materials', title: 'Bring CO₂ and water', todo: 'Swim out through the pore for CO₂ and back to the xylem for water. The big chloroplast needs 6 of each. You can carry 3 at a time.' },
  { id: 'light', title: 'Move into the light', todo: 'The sun rises. Press Space beside the chloroplast to hook it, then pull it into the sunlight.' },
  { id: 'reaction', title: 'Make glucose', todo: 'Watch how light, water and CO₂ become glucose. The cell is saved!' },
];

export function HowSteps({ now, small }: { now?: Step; small?: boolean }) {
  return (
    <ol className={clsx('cr-how', small && 'is-small')}>
      {HOW.map((h, i) => (
        <li key={h.id} className={clsx(`is-${h.id}`, now === h.id && 'is-now')}>
          <svg viewBox="0 0 82 64" aria-hidden>{ART[h.id]}</svg>
          <p><b>{i + 1}. {h.title}</b>{h.todo}</p>
        </li>
      ))}
    </ol>
  );
}

/** Every key in one panel: the key on the left, what it does on the right, all in line. */
const KEYS: { id: string; keys: string[]; name: string; what: string }[] = [
  { id: 'swim', keys: ['W', 'A', 'S', 'D'], name: 'Swim', what: 'The arrow keys work too, or hold the mouse button where you want to go.' },
  { id: 'grab', keys: ['Space'], name: 'Grab and give', what: 'Pick up a molecule, then give it to a cell part.' },
  { id: 'dash', keys: ['Shift'], name: 'Dash', what: 'A quick burst of speed.' },
  { id: 'drop', keys: ['X'], name: 'Drop', what: 'Let go of the last molecule.' },
  { id: 'pause', keys: ['Esc'], name: 'Pause', what: 'Stop the clock and read the steps.' },
];
export function KeyPanel({ small }: { small?: boolean }) {
  return (
    <ul className={clsx('cr-panel', small && 'is-small')}>
      {KEYS.map((k) => (
        <li key={k.id} className={`is-${k.id}`}>
          <span className={clsx(k.keys.length > 1 && 'cr-wasd')}>
            {k.keys.map((c) => <kbd key={c} className={clsx('cr-cap', k.keys.length > 1 && `cr-${c.toLowerCase()}`, c === 'Space' && 'cr-cap-wide', c === 'Shift' && 'cr-cap-mid')}>{c}</kbd>)}
          </span>
          <p><b>{k.name}</b>{k.what}</p>
        </li>
      ))}
    </ul>
  );
}

export function Tips() {
  return (
    <ul className="cr-tips">
      <li><b>Lost?</b> Follow the golden arrow. It always points to the next thing to do.</li>
      <li><b>You have 4 minutes.</b> The clock starts when you go to open the pore. The cell lives on stored starch: when it is finished, the game stops.</li>
      <li><b>Wrong move?</b> No problem. The cell shows what happens and why, with the NCERT page.</li>
      <li><b>3 stars:</b> make glucose, at most 1 wrong move, and at least 40% starch left.</li>
    </ul>
  );
}
