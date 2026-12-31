'use client';

// Needs vs Wants: how to play and the keys, on the book page and in the pause box. No three.js here: the book must stay light.
import { clsx } from 'clsx';
import type { NeedsStep } from '@/lib/needs-store';
import '../city/city.css';

const HOW: { id: NeedsStep; title: string; text: string }[] = [
  { id: 'home', title: 'Look around at home', text: 'Walk to the things at home and look at them with Space. What you saw stays in a list.' },
  { id: 'bazaar', title: 'The evening bazaar', text: 'One purse, eight shops. Space buys or mends a thing, F writes it on your Later list. The door at the left end takes you home.' },
  { id: 'night', title: 'Sunday night', text: 'Something happens that nobody planned. The shops take back what is new.' },
  { id: 'monday', title: 'Monday, in the rain', text: 'Walk to school with your sister and see what your shopping did.' },
];
export function NeedsHow({ now }: { now?: NeedsStep }) { return <ol className="cy-how">{HOW.map((h, i) => <li key={h.id} className={clsx(h.id === now && 'is-now')}><i aria-hidden>{i + 1}</i><span><b>{h.title}</b>{h.text}</span></li>)}</ol>; }
export function NeedsKeys() { return <ul className="cy-keys">{[['W A S D', 'walk (or the arrow keys)'], ['Space', 'look, buy, mend, give'], ['F', 'write it on the Later list'], ['Shift', 'run'], ['Enter', 'skip a scene'], ['Esc', 'pause']].map(([k, t]) => <li key={k}><kbd>{k}</kbd> {t}</li>)}</ul>; }
/** The recordings of the lane ask for these names (see city/sound.ts). */
export function NeedsCredits() { return <p className="cy-credits">Recorded sounds: sparrows by QWerk (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>, Wikimedia Commons), cut and cleaned; footsteps by TinyWorlds (OpenGameArt). Prices in this game are made up.</p>; }
