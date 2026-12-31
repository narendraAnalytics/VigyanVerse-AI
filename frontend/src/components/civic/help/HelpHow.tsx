'use client';

// Community Helper: how to play and the keys, on the book page and in the pause box. No three.js here: the book must stay light.
import { clsx } from 'clsx';
import type { HelpStep } from '@/lib/help-store';
import '../city/city.css';

const HOW: { id: HelpStep; title: string; text: string }[] = [
  { id: 'gran', title: 'Two heavy bags', text: 'Walk to the grandmother. Space speaks to her, F takes hold. Then watch what she does.' },
  { id: 'ramp', title: 'The way into the bank', text: 'A woman cannot get in. Look around: things can be lifted, and people can be spoken to.' },
  { id: 'bus', title: 'The man with the white cane', text: 'He goes where you go. You have eyes for two, also at the bus stop.' },
  { id: 'gate', title: 'Trouble at the school gate', text: 'Go to the new boy. Hold Space to stand beside him, and see what the others do.' },
  { id: 'papers', title: 'On your way home', text: 'Your school bag breaks open. You are not alone on this street.' },
];
export function HelpHow({ now }: { now?: HelpStep }) { return <ol className="cy-how">{HOW.map((h, i) => <li key={h.id} className={clsx(h.id === now && 'is-now')}><i aria-hidden>{i + 1}</i><span><b>{h.title}</b>{h.text}</span></li>)}</ol>; }
export function HelpKeys() { return <ul className="cy-keys">{[['W A S D', 'walk (or the arrow keys)'], ['Space', 'speak, lift, put down, stand beside somebody'], ['F', 'take hold, or shout'], ['Q E', 'look left and right'], ['Shift', 'run'], ['Enter', 'skip a scene'], ['Esc', 'pause']].map(([k, t]) => <li key={k}><kbd>{k}</kbd> {t}</li>)}</ul>; }
/** The recordings of the lane ask for these names (see city/sound.ts). */
export function HelpCredits() { return <p className="cy-credits">Recorded sounds: sparrows by QWerk (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>, Wikimedia Commons), cut and cleaned; footsteps by TinyWorlds (OpenGameArt).</p>; }
