'use client';

// Respect Their Space: how to play and the keys, on the book page and in the pause box. No three.js here: the book must stay light.
import { clsx } from 'clsx';
import type { SpaceStep } from '@/lib/space-store';
import '../city/city.css';

const HOW: { id: SpaceStep; title: string; text: string }[] = [
  { id: 'car', title: 'The family in the car', text: 'First you sit inside, then you stand outside. Walk and speak, and watch what the people around you do.' },
  { id: 'gate', title: 'The crush at the gate', text: 'Somebody falls and the people behind cannot see it. Hold Space to stand still with your arms wide, and then to help her up.' },
  { id: 'lake', title: 'The secret address', text: 'Open your phone with F. Then go to the friends whose phones ring, before the address flies on.' },
];
export function SpaceHow({ now }: { now?: SpaceStep }) { return <ol className="cy-how">{HOW.map((h, i) => <li key={h.id} className={clsx(h.id === now && 'is-now')}><i aria-hidden>{i + 1}</i><span><b>{h.title}</b>{h.text}</span></li>)}</ol>; }
export function SpaceKeys() { return <ul className="cy-keys">{[['W A S D', 'walk (or the arrow keys)'], ['Q E', 'look left and right'], ['Space', 'speak, hold a hand, stand with arms wide, help somebody up'], ['F', 'your phone'], ['Shift', 'run'], ['Esc', 'pause']].map(([k, t]) => <li key={k}><kbd>{k}</kbd> {t}</li>)}</ul>; }
/** The recording of the crowd asks for this name (see sound.ts). */
export function SpaceCredits() { return <p className="cy-credits">Recorded sounds: stadium crowd from “Free Crowd Cheering Sounds” by <a href="https://opengameart.org/content/free-crowd-cheering-sounds" target="_blank" rel="noreferrer">Gregor Quendel</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>), cut and looped; shouting crowd by <a href="https://opengameart.org/content/crowd-shoutingspeaking-ambience" target="_blank" rel="noreferrer">StarNinjas</a>; footsteps by TinyWorlds.</p>; }
