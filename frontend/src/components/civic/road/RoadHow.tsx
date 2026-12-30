'use client';

// Road Safety Hero: how to play and the keys, on the book page and in the pause box. No three.js here: the book must stay light.
import { clsx } from 'clsx';
import type { RoadStep } from '@/lib/road-store';
import '../city/city.css';

const HOW: { id: RoadStep; title: string; text: string }[] = [
  { id: 'truck', title: 'See and be seen', text: 'Walk to the first road. Turn your head to both sides before you step down.' },
  { id: 'zebra', title: 'Show your hand', text: 'At the zebra press Space, and watch every lane, not only the first one.' },
  { id: 'driver', title: 'Drive', text: 'You sit on the driver’s seat for a moment. Press Space when something comes onto the road.' },
  { id: 'signal', title: 'Read the signal', text: 'The walking man and the seconds are for you. The drivers have their own lights. Put your phone away first.' },
  { id: 'girl', title: 'Take care', text: 'Mini is small and slow. Take her hand, and decide for both of you.' },
];
export function RoadHow({ now }: { now?: RoadStep }) { return <ol className="cy-how">{HOW.map((h, i) => <li key={h.id} className={clsx(h.id === now && 'is-now')}><i aria-hidden>{i + 1}</i><span><b>{h.title}</b>{h.text}</span></li>)}</ol>; }
export function RoadKeys() { return <ul className="cy-keys">{[['W A S D', 'walk (or the arrow keys)'], ['Q', 'look left'], ['E', 'look right'], ['Space', 'show your hand, take a hand, brake'], ['Shift', 'run'], ['F', 'your phone'], ['Esc', 'pause']].map(([k, t]) => <li key={k}><kbd>{k}</kbd> {t}</li>)}</ul>; }
