'use client';

// Clean City Mission: how to play and the keys, on the book page and in the pause box. No three.js here: the book must stay light.
import { clsx } from 'clsx';
import type { CityStep } from '@/lib/city-store';
import './city.css';

const HOW: { id: CityStep; title: string; text: string }[] = [
  { id: 'collect', title: 'Collect', text: 'Walk the whole lane and pick up the litter. Something sharp needs a tool: look at the poles along the footpath.' },
  { id: 'sort', title: 'Sort', text: 'Stand in front of a bin and throw. A wrong bin shows you what goes wrong.' },
  { id: 'wall', title: 'Scrub', text: 'Take the brush beside the blue bucket (Space). Then go to the wall, hold Space and walk along it.' },
  { id: 'drain', title: 'Unblock', text: 'Take the hook and pull. Think where you put what comes out: rain is on its way.' },
  { id: 'corner', title: 'Mend', text: 'Listen at night why people dump here. Then choose three things that change it.' },
];
export function CityHow({ now }: { now?: CityStep }) { return <ol className="cy-how">{HOW.map((h, i) => <li key={h.id} className={clsx(h.id === now && 'is-now')}><i aria-hidden>{i + 1}</i><span><b>{h.title}</b>{h.text}</span></li>)}</ol>; }
/** The recordings ask for these names (see sound.ts). */
export function CityCredits() { return <p className="cy-credits">Recorded sounds: house crow by Manoj Karingamadathil (<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>) and house sparrows by QWerk (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>), both from Wikimedia Commons, cut and cleaned; footsteps by TinyWorlds.</p>; }
export function CityKeys() { return <ul className="cy-keys">{[['W A S D', 'walk (or the arrow keys)'], ['Space', 'pick up, throw, hold to scrub or pull'], ['Shift', 'run'], ['Esc', 'pause'], ['Mouse', 'hold on the road to walk there, or rub the wall']].map(([k, t]) => <li key={k}><kbd>{k}</kbd> {t}</li>)}</ul>; }
