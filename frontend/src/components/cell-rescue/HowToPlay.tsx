'use client';

// Learn & Play: how to play each mission, step by step with small drawings (owner 2026-12-23: instructions, not only the keys). Shown on
// the book's right page and in the game's pause box. No three.js here: the book page must stay light.
import type { ReactNode } from 'react';
import { clsx } from 'clsx';
import { Lightbulb } from 'lucide-react';
import { GAMES_COPY } from '@/lib/games-copy';
import type { Step } from '@/lib/cell-rescue-store';
import type { OxygenStep } from '@/lib/oxygen-store';
import type { RaceStep } from '@/lib/race-store';
import type { DetectiveStep } from '@/lib/detective-store';
import type { BugStep } from '@/lib/superbug-store';
import { WATER_OPEN } from '@/lib/moon-water';

const leaf = '#3f9a45', dark = '#2c5f33', gold = '#e9a93a', red = '#e2513f', water = '#4db4dd', ink = '#33283c';
const Drop = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y - 7} q6 7 0 11 q-6 -4 0 -11`} fill={water} stroke="#1f6d91" />;
const Co2 = ({ x, y }: { x: number; y: number }) => <g stroke={ink} strokeWidth=".8"><circle cx={x - 7} cy={y} r="4.4" fill={red} /><circle cx={x + 7} cy={y} r="4.4" fill={red} /><circle cx={x} cy={y} r="5" fill="#4a5163" /></g>;
const Green = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><ellipse rx="18" ry="11" fill="#8fce63" stroke={dark} strokeWidth="1.6" />{[-9, 0, 9].map((k) => <g key={k} fill={leaf}>{[-4, -0.5, 3].map((h) => <rect key={h} x={k - 3.2} y={h} width="6.4" height="2.4" rx="1" />)}</g>)}</g>
);
const Sub = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`} stroke={ink} strokeWidth="1"><path d="M-12 -4 l-6 -4 v11 l6 -4z" fill="#1f7f78" /><rect x="-13" y="-6" width="25" height="12" rx="6" fill="#fff3d6" /><path d="M-3 -6 a5.5 5.5 0 0 1 11 0z" fill="#8ff5e4" /><circle cx="9" cy="1" r="2" fill={gold} /></g>
);

const Pod = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`} stroke={ink} strokeWidth="1"><path d="M-11 -3 l-7 -2 v10 l7 -2z" fill="#ff9a3d" stroke="none" /><rect x="-12" y="-7" width="22" height="14" rx="7" fill="#f7f3ea" /><rect x="-7" y="-7" width="4" height="14" fill="#ef7d2d" stroke="none" /><circle cx="4" cy="0" r="4.6" fill="#7fe3f2" /></g>
);
const Ice = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <g transform={`translate(${x} ${y}) scale(${s})`} stroke="#2a7fa8" strokeWidth="1" strokeLinejoin="round"><path d="M-8 -3 L-2 -9 L7 -6 L9 3 L2 9 L-7 6 Z" fill="#c9f0ff" /><path d="M-2 -9 L0 0 L9 3 M0 0 L-7 6" fill="none" /></g>;
const Ball = ({ x, y, r, c }: { x: number; y: number; r: number; c: string }) => <circle cx={x} cy={y} r={r} fill={c} stroke={ink} strokeWidth=".9" />;
const Water = ({ x, y }: { x: number; y: number }) => <g><Ball x={x - 5} y={y + 5} r={3} c="#fffaf0" /><Ball x={x + 5} y={y + 5} r={3} c="#fffaf0" /><Ball x={x} y={y} r={5} c={red} /></g>;

const Tel = ({ x, y, c }: { x: number; y: number; c: string }) => <g transform={`translate(${x} ${y})`}><rect x="-6" y="-10" width="12" height="20" rx="2.6" fill={ink} /><rect x="-4.4" y="-7.6" width="8.8" height="14" rx="1" fill={c} /></g>;
const Paw = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <g transform={`translate(${x} ${y}) scale(${s})`} fill="#7a4a22"><path d="M0 -2 q8 2 7 9 q-3 4 -7 2 q-4 2 -7 -2 q-1 -7 7 -9" />{[[-9, -3], [-4, -9], [4, -9], [9, -3]].map(([a, b]) => <ellipse key={a} cx={a} cy={b} rx="2.8" ry="3.8" />)}</g>;

const Rod = ({ x, y, a = 0, c = '#5fd8c6', gates = false, s = 1 }: { x: number; y: number; a?: number; c?: string; gates?: boolean; s?: number }) => <g transform={`translate(${x} ${y}) rotate(${a}) scale(${s})`} stroke={ink} strokeWidth="1.1">{gates && [-7, 0, 7].map((k) => <rect key={k} x={k - 1.6} y="-9" width="3.2" height="18" rx="1" fill={gold} />)}<rect x="-13" y="-6" width="26" height="12" rx="6" fill={c} /><path d="M-13 0 q-5 -4 -9 0" fill="none" /></g>;

const ART: Record<'circuit' | 'jars' | 'mirror' | 'kidney' | 'odd' | 'medicine' | 'empty' | 'enemy' | 'chain' | 'follow' | 'corridor' | 'sources' | 'machine' | 'trail' | 'tell' | 'swim' | 'pore' | 'materials' | 'light' | 'reaction' | 'ice' | 'power' | 'split' | 'pipe' | 'home' | 'blood' | 'glucose' | 'mito' | 'atp' | 'win' | 'rope' | 'walk', ReactNode> = {
  rope: <><circle cx="41" cy="96" r="52" fill={water} stroke="#1f6d91" strokeWidth="1.4" /><path d="M4 10 C22 8 18 40 44 30" fill="none" stroke={gold} strokeWidth="2.6" /><g transform="rotate(16 54 27)" stroke={ink} strokeWidth="1.2"><rect x="41" y="20" width="8" height="18" rx="3" fill="#d9dde6" /><rect x="47" y="22" width="14" height="17" rx="5" fill="#f7f3ea" /><path d="M50 39 l-2 10 M58 39 l4 9 M47 26 l-7 5 M61 26 l8 -4" fill="none" strokeWidth="4.6" strokeLinecap="round" /><circle cx="54" cy="15" r="9" fill="#f7f3ea" /><rect x="49" y="11" width="11" height="8" rx="4" fill={gold} /></g></>,
  walk: <><path d="M0 50 Q22 40 44 48 T82 46 V64 H0 Z" fill="#b9b7b0" stroke={ink} strokeWidth="1.3" />{[[14, 56, 6], [62, 55, 8], [38, 59, 4]].map(([x, y, r]) => <ellipse key={x} cx={x} cy={y} rx={r} ry={r / 2.6} fill="#8d8a83" />)}<path d="M10 46 Q30 -8 58 40" fill="none" stroke={gold} strokeWidth="2.4" strokeDasharray="3 4" /><g stroke={ink} strokeWidth="1.2"><rect x="28" y="14" width="12" height="13" rx="4.5" fill="#f7f3ea" /><path d="M31 27 l-4 7 M37 27 l5 6 M29 18 l-6 3 M39 18 l7 -3" fill="none" strokeWidth="4" strokeLinecap="round" /><circle cx="34" cy="9" r="7" fill="#f7f3ea" /><rect x="31" y="6" width="9" height="6" rx="3" fill={gold} /></g></>,
  kidney: <><circle cx="17" cy="20" r="13" fill="#eaf4ff" stroke={ink} strokeWidth="1.6" /><path d="M10 17 q7 -8 13 0 q3 8 -5 7 q-8 -1 -5 5 q6 3 10 -2" fill="none" stroke={red} strokeWidth="2.6" strokeLinecap="round" /><path d="M30 20 q6 -12 10 0 t10 0 t10 0 H72 V44" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />{[['#4db4ff', 34], ['#ffd23e', 46], ['#ffffff', 58]].map(([c, x]) => <g key={x}><path d={`M${x} 29 V41`} stroke={ink} strokeWidth="1.4" /><circle cx={Number(x)} cy="47" r="4.6" fill={String(c)} stroke={ink} strokeWidth="1.2" /></g>)}<circle cx="72" cy="52" r="5" fill="#ff6d4a" stroke={ink} strokeWidth="1.2" /></>,
  mirror: <><path d="M4 12 H68 L30 34 M4 28 H72 L30 28 M4 44 H68 L30 22" fill="none" stroke="#f0b429" strokeWidth="1.8" strokeLinejoin="round" /><path d="M66 6 Q76 28 66 50" fill="none" stroke={ink} strokeWidth="3.4" strokeLinecap="round" /><rect x="23" y="20" width="16" height="16" rx="3" fill="#cfeaff" stroke={ink} strokeWidth="1.6" /><path d="M31 42 q-5 7 0 10 q5 -3 0 -10 Z" fill="#4aa3df" /></>,
  jars: <>{[['#ffb3a7', 4], ['#e4e0d6', 30], ['#a9d8f5', 56]].map(([c, x]) => <g key={x} transform={`translate(${x} 0)`}><path d="M2 34 H20 V52 q0 4 -4 4 H6 q-4 0 -4 -4 Z" fill={String(c)} /><path d="M0 14 H22 M2 14 V52 q0 4 4 4 H16 q4 0 4 -4 V14" fill="none" stroke={ink} strokeWidth="1.6" strokeLinecap="round" /><path d="M11 4 V46" stroke={ink} strokeWidth="2" /><circle cx="7" cy="42" r="1.8" fill="#fff" /><circle cx="15" cy="39" r="1.4" fill="#fff" /></g>)}</>,
  circuit: <><path d="M14 20 V52 H34 M42 52 H68 V20 H14 M14 36 H68" fill="none" stroke={ink} strokeWidth="2" /><path d="M34 44 V60 M42 48 V56" stroke={red} strokeWidth="3" strokeLinecap="round" /><circle cx="41" cy="20" r="9" fill="#ffd970" stroke={ink} strokeWidth="1.6" /><path d="M35 14 L47 26 M47 14 L35 26" stroke={ink} strokeWidth="1.4" /><rect x="29" y="31" width="24" height="10" fill="#ff9a6b" stroke={ink} strokeWidth="1.6" /></>,
  odd: <><Rod x={24} y={16} a={-18} s={0.8} /><Rod x={22} y={48} a={24} s={0.8} /><Rod x={55} y={32} a={-8} c="#ffc061" gates /><circle cx="54" cy="32" r="21" fill="none" stroke={gold} strokeWidth="3" /></>,
  medicine: <><path d="M37 2 h9 v14 l-2.5 10 h-4 l-2.5 -10z" fill="#cfc3ff" stroke={ink} strokeWidth="1.2" /><path d="M41.5 28 q6 7 0 11 q-6 -4 0 -11" fill="#7a62df" stroke={ink} /><ellipse cx="41.5" cy="50" rx="33" ry="8" fill="none" stroke="#7a62df" strokeWidth="2.4" /><ellipse cx="41.5" cy="50" rx="17" ry="4" fill="none" stroke="#7a62df" strokeWidth="2" /></>,
  empty: <><ellipse cx="41" cy="34" rx="36" ry="23" fill="#e2f3ec" stroke={ink} strokeWidth="1.6" /><Rod x={28} y={30} a={-20} c="#ffc061" gates s={0.62} /><Rod x={54} y={40} a={16} c="#ffc061" gates s={0.62} /></>,
  enemy: <><rect x="6" y="18" width="30" height="28" rx="14" fill="#cfc3ff" stroke={ink} strokeWidth="1.3" /><path d="M21 18 v28" stroke={ink} strokeWidth="1.3" /><path d="M42 32 h8 m-3 -3 l3 3 l-3 3" fill="none" stroke={gold} strokeWidth="2.4" /><circle cx="66" cy="32" r="8" fill="#ef9a8a" stroke={ink} strokeWidth="1.2" />{[0, 60, 120, 180, 240, 300].map((k) => <path key={k} transform={`rotate(${k} 66 32)`} d="M66 24 v-6 m-2 0 h4" stroke={ink} strokeWidth="1.6" />)}</>,
  chain: <><rect x="6" y="24" width="24" height="15" rx="7.5" fill="none" stroke={leaf} strokeWidth="4.5" /><rect x="52" y="24" width="24" height="15" rx="7.5" fill="none" stroke={leaf} strokeWidth="4.5" /><path d="M34 26 l5 5 M34 37 l5 -4 M48 26 l-5 5 M48 37 l-5 -4" stroke={red} strokeWidth="2.6" strokeLinecap="round" /></>,
  follow: <><path d="M14 44 Q26 4 41 30 M41 30 Q56 2 68 22" fill="none" stroke={red} strokeWidth="2.6" /><Tel x={14} y={46} c={red} /><Tel x={41} y={36} c={red} /><Tel x={68} y={28} c={gold} /></>,
  corridor: <><Paw x={28} y={30} s={1.5} /><path d="M8 54 H74" stroke={ink} strokeWidth="2" />{[8, 19, 30, 41, 52, 63, 74].map((x) => <path key={x} d={`M${x} 54 v-6`} stroke={ink} strokeWidth="1.6" />)}<circle cx="60" cy="24" r="11" fill="#bff0ea" stroke={gold} strokeWidth="3" /></>,
  sources: <><path d="M12 14 h26 v16 h-14 l-6 7 v-7 h-6z" fill="#bff0ea" stroke={ink} strokeWidth="1.4" strokeLinejoin="round" /><path d="M70 28 h-26 v16 h14 l6 7 v-7 h6z" fill="#ffe3a0" stroke={ink} strokeWidth="1.4" strokeLinejoin="round" /><path d="M20 22 l4 4 l7 -8 M52 36 l4 4 l7 -8" fill="none" stroke={leaf} strokeWidth="2.6" /></>,
  machine: <>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => <circle key={i} cx={10 + ((i * 7) % 19)} cy={18 + ((i * 11) % 29)} r="1.5" fill={water} />)}<path d="M34 32 h9 m-4 -4 l4 4 l-4 4" fill="none" stroke={gold} strokeWidth="2.4" /><circle cx="62" cy="32" r="16" fill="#2b2446" stroke={gold} strokeWidth="2.4" /><path d="M52 34 q-3 -4 -1 -7 M53 32 q8 -5 15 -2 l3 -3 l2 3 l-3 4 v7 m-4 0 v-6 h-8 v6 m-4 0 l1 -8" fill="none" stroke="#ffce74" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></>,
  trail: <><path d="M41 62 Q38 42 22 30 Q14 22 14 8 M41 62 Q46 42 60 30 Q68 22 68 8" fill="none" stroke="#c9a26a" strokeWidth="9" strokeLinecap="round" opacity=".5" /><Paw x={41} y={52} s={0.55} /><Paw x={25} y={33} s={0.55} /><Paw x={15} y={14} s={0.55} /><Paw x={57} y={33} s={0.55} /><Paw x={67} y={14} s={0.55} /><circle cx="57" cy="32" r="11" fill="none" stroke={gold} strokeWidth="3" /></>,
  tell: <><path d="M16 26 h12 l20 -12 v36 l-20 -12 h-12z" fill={gold} stroke={ink} strokeWidth="1.5" strokeLinejoin="round" /><path d="M20 38 l3 14 h7 l-3 -14" fill="#a8431a" stroke={ink} strokeWidth="1.2" /><path d="M56 22 q6 10 0 20 M63 16 q10 16 0 32" fill="none" stroke="#1f7f78" strokeWidth="2.8" strokeLinecap="round" /></>,
  blood: <><path d="M0 14 H82 M0 50 H82" stroke="#b3352c" strokeWidth="4" /><rect y="16" width="82" height="32" fill="#ffd2c0" />{[[14, 26], [38, 38], [62, 25]].map(([x, y]) => <g key={x}><ellipse cx={x} cy={y} rx="10" ry="7" fill="#d8322a" stroke={ink} strokeWidth=".9" /><ellipse cx={x} cy={y} rx="4.5" ry="2.6" fill="#a81f1c" /></g>)}<path d="M70 38 l5 3 v5 l-5 3 l-5 -3 v-5z" fill="#ffe9a8" stroke={ink} /></>,
  glucose: <><path d="M24 12 l15 9 v18 l-15 9 l-15 -9 v-18z" fill="#ffe9a8" stroke={ink} strokeWidth="1.6" /><path d="M24 4 L19 24 L29 34 L23 58" fill="none" stroke={red} strokeWidth="2.6" strokeLinejoin="round" /><path d="M46 30 h8 m-3 -3 l3 3 l-3 3" fill="none" stroke={gold} strokeWidth="2.4" />{[16, 44].map((y) => <path key={y} d={`M60 ${y + 3} l7 -6 l8 5`} fill="none" stroke="#c98a2a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />)}</>,
  mito: <><rect x="8" y="14" width="66" height="36" rx="18" fill="#f39a4c" stroke={ink} strokeWidth="1.6" /><path d="M16 32 V24 q3 -6 6 0 V38 q3 6 6 0 V24 q3 -6 6 0 V38 q3 6 6 0 V24 q3 -6 6 0 V38 q3 6 6 0 V24 q3 -6 6 0 V34" fill="none" stroke="#a8431a" strokeWidth="2.6" /></>,
  atp: <><rect x="8" y="20" width="52" height="26" rx="5" fill="#fff3d6" stroke={ink} strokeWidth="1.8" /><rect x="61" y="28" width="5" height="10" fill={ink} /><rect x="12" y="24" width="26" height="18" fill={leaf} /><path d="M38 8 L26 34 H35 L30 58 L50 27 H40 L46 8 Z" fill={gold} stroke={ink} strokeWidth="1.2" strokeLinejoin="round" /></>,
  win: <><path d="M20 60 V8" stroke={ink} strokeWidth="3" /><path d="M21 9 H66 V37 H21 Z" fill="#fff8e6" stroke={ink} strokeWidth="1.2" />{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x={21.6 + (i % 4) * 11} y={9.6 + (i > 3 ? 18 : 0)} width="5.5" height="9" fill={ink} />)}{[0, 1, 2, 3].map((i) => <rect key={i} x={27 + i * 11} y="18.6" width="5.5" height="9" fill={ink} />)}</>,
  ice: <><Pod x={24} y={34} /><Ice x={60} y={20} /><Ice x={66} y={46} s={0.7} /></>,
  power: <><path d="M16 26 V54 H66 V26" fill="#bfe8f7" stroke={ink} strokeWidth="1.6" /><path d="M30 46 V8 H36 M52 46 V8 H46" fill="none" stroke={ink} strokeWidth="2" /><path d="M37 2 V14 M45 5 V11" stroke={red} strokeWidth="2.6" /><path d="M30 32 V48 M52 32 V48" stroke="#4a5163" strokeWidth="5" /></>,
  split: <><Water x={14} y={18} /><Water x={14} y={42} /><path d="M27 32 h12 m-4 -4 l4 4 l-4 4" fill="none" stroke={gold} strokeWidth="2.4" /><Ball x={50} y={18} r={3.4} c="#fffaf0" /><Ball x={56} y={18} r={3.4} c="#fffaf0" /><Ball x={67} y={18} r={3.4} c="#fffaf0" /><Ball x={73} y={18} r={3.4} c="#fffaf0" /><Ball x={57} y={45} r={5.4} c={red} /><Ball x={66} y={45} r={5.4} c={red} /></>,
  pipe: <><path d="M20 56 V16 a7 7 0 0 1 14 0 V56 Z M48 56 V16 a7 7 0 0 1 14 0 V56 Z" fill="#bfe8f7" stroke={ink} strokeWidth="1.6" /><path d="M21 42 V16 a6 6 0 0 1 12 0 V42 Z M49 28 V16 a6 6 0 0 1 12 0 V28 Z" fill="#fff8e6" /></>,
  home: <><path d="M42 6 Q54 16 52 36 H32 Q30 16 42 6 Z" fill="#f7f3ea" stroke={ink} strokeWidth="1.4" /><circle cx="42" cy="22" r="5" fill="#7fe3f2" stroke={ink} /><path d="M32 28 L24 42 L33 38 M52 28 L60 42 L51 38" fill="#ef7d2d" stroke={ink} strokeWidth="1" /><path d="M35 38 Q42 66 49 38 Z" fill="#ffb13d" /></>,
  swim: <><Sub x={24} y={32} /><ellipse cx="62" cy="34" rx="13" ry="6" fill="none" stroke={gold} strokeWidth="3" /><path d="M41 32 h6 m-3 -3 l3 3 l-3 3" fill="none" stroke={gold} strokeWidth="2" /></>,
  pore: <><path d="M36 10 Q20 32 36 54" fill="none" stroke={dark} strokeWidth="12" strokeLinecap="round" /><path d="M36 10 Q20 32 36 54" fill="none" stroke="#9ed58a" strokeWidth="9" strokeLinecap="round" /><path d="M46 10 Q62 32 46 54" fill="none" stroke={dark} strokeWidth="12" strokeLinecap="round" /><path d="M46 10 Q62 32 46 54" fill="none" stroke="#9ed58a" strokeWidth="9" strokeLinecap="round" /><Drop x={11} y={30} /><Drop x={71} y={30} /></>,
  materials: <><Co2 x={18} y={16} /><Drop x={18} y={48} /><path d="M32 19 l8 6 M28 46 l12 -6" stroke={gold} strokeWidth="2.4" strokeLinecap="round" /><Green x={59} y={32} /></>,
  light: <><path d="M22 2 H50 L70 56 H34 Z" fill="#ffd970" opacity=".65" /><circle cx="17" cy="13" r="8" fill={gold} /><Green x={50} y={40} /></>,
  reaction: <><path d="M41 12 L59 22 V42 L41 52 L23 42 V22 Z" fill="#ffe9a8" stroke={ink} strokeWidth="2" />{[[41, 12], [59, 42], [41, 52], [23, 42], [23, 22]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.6" fill="#4a5163" />)}<circle cx="59" cy="22" r="4.6" fill={red} /></>,
};

type How = { id: keyof typeof ART; art?: keyof typeof ART; title: string; todo: string; /** the hand-written note: concepts, never an answer of the game */ learn?: { subject: string; lines: string[] }; /** what stands there until the student has reached this job */ closed?: { title: string; todo: string } };
const CELL_HOW: How[] = [
  { id: 'swim', title: 'Swim to the ring', todo: 'You drive a tiny probe inside a leaf cell. Use W A S D to reach the ring of light.' },
  { id: 'pore', title: 'Open the pore', todo: 'Go left to the xylem, the big water tube. Press Space to grab water. Give 2 loads to each guard cell: they swell and the pore opens.' },
  { id: 'materials', title: 'Bring CO₂ and water', todo: 'Swim out through the pore for CO₂ and back to the xylem for water. The big chloroplast needs 6 of each. You can carry 3 at a time.' },
  { id: 'light', title: 'Move into the light', todo: 'The sun rises. Press Space beside the chloroplast to hook it, then pull it into the sunlight.' },
  { id: 'reaction', title: 'Make glucose', todo: 'Watch how light, water and CO₂ become glucose. The cell is saved!' },
];

const OXYGEN_HOW: How[] = [
  { id: 'ice', title: 'Collect the ice', todo: 'The water tank broke and the water froze. Fly out, press Space to catch ice, and bring 6 loads to the station. You can carry 3 at a time.' },
  { id: 'power', title: 'Switch on the splitter', todo: 'Join the battery to the two rods and switch it on. Pure water hardly lets current through. What can you mix in so that it does?' },
  { id: 'split', title: 'Split the water', todo: 'Dive into the water and press Space to pull molecules apart. Carry each atom to the rod that attracts it. How many H₂O do you need for one O₂?' },
  { id: 'pipe', title: 'Choose the right pipe', todo: 'The two gases are in two tubes, and one tube has double the gas. Test them with the flame if you like. Then join the crew’s hose to the oxygen.' },
  { id: 'home', title: 'Fly home', todo: 'Your ship burns hydrogen with oxygen. Bring 3 loads of gas to its engine and light it. How many of each, so that nothing is left over? It becomes water again and gives out energy.' },
];
// the steps ask, they never give the answer away
const RACE_HOW: How[] = [
  { id: 'blood', title: 'Meet the blood', todo: 'Swim to the blood vessel. The blood brings what the muscle needs: food, and a gas you breathe in. Take both.' },
  { id: 'glucose', title: 'Break the glucose', todo: 'Glucose is broken down first, into two smaller pieces. In which part of the cell does that happen?' },
  { id: 'mito', title: 'Feed the mitochondrion', todo: 'Bring the smaller pieces to the big orange mitochondrion. What else must be there before it gives its energy?' },
  { id: 'atp', title: 'Charge the ATP', todo: 'The energy must be stored in something the muscle can use. Charge it, like a small battery.' },
  { id: 'win', title: 'Win the race', todo: 'Bring the energy to the long striped fibres. They pull, and the runner gets faster. Clean up the waste gas too.' },
];
const DETECTIVE_HOW: How[] = [
  { id: 'follow', title: 'Follow the video home', todo: 'Red lines join the phones that sent the video to each other. Open phones, read their times, and go back to the one that had it first.' },
  { id: 'corridor', title: 'Search the corridor', todo: 'Go to the place in the video and measure what is really there. Do the paw print, the clock and the shadows fit?' },
  { id: 'sources', title: 'Ask two real sources', todo: 'Bring word from two places that did not copy each other. Who has really seen something?' },
  { id: 'machine', title: 'Enter the AI machine', todo: 'Load pictures into a machine that makes pictures, and see what it can make and what it cannot.', closed: { title: 'One last test', todo: 'When your sources have spoken, one question is still open. Your teacher then tells you where to fly.' } },
  { id: 'tell', title: 'Tell the town', todo: 'Write a message at the town tower, and say how sure we are of each line. Then read it once more before you send it.' },
];
/** Job 4 on a night when the leopard was real. */
const TRAIL_HOW: How[] = DETECTIVE_HOW.map((h) => (h.id === 'machine' ? { ...h, art: 'trail', title: 'Follow the paw prints', todo: 'Three times the prints stop, and two tracks go on. Look closely at each one, then follow the right one to the forest.' } : h));
const BUG_HOW: How[] = [
  { id: 'odd', title: 'Find the odd ones', todo: 'Three bacteria are different. Fly over the dish with your lamp and look closely at their walls. Mark the three with Space.' },
  { id: 'medicine', title: 'Drop the medicine', todo: 'First guess who will be alive after it. Then let one drop fall and watch. Why did some of them live?' },
  { id: 'empty', title: 'The empty dish', todo: 'The ones that lived have all the food and all the space now. They split again and again: catch as many as you can. Then try the same medicine once more.' },
  { id: 'enemy', title: 'Right medicine, right enemy', todo: 'Three samples, and only one dose. Which of them can this medicine really help?' },
  { id: 'chain', title: 'Break the chain', todo: 'The strong ones travel from one place to the next. How can you close their ways without any medicine?' },
];
const MOON_HOW: How[] = [
  { id: 'rope', title: 'Float on a rope', learn: { subject: 'Space', lines: ['why you keep moving when nothing slows you', 'how to stop in space'] }, todo: 'You stand on the porch of a space station. Push off, fly to the handrail light, check the antenna, then come back to the hatch.' },
  { id: 'walk', title: 'Walk on the Moon', learn: { subject: 'Space', lines: ['why you jump higher on the Moon', 'why its sky is black in the daytime', 'what India’s Moon missions found'] }, todo: 'Walk to the yellow light and jump inside it. Then get on the Moon buggy and drive to the research module.' },
  { id: 'power', art: 'circuit', title: 'Mission 1: Power', learn: { subject: 'Physics', lines: ['how voltage is shared in a circuit', 'how series and parallel differ', 'what a short circuit is'] }, todo: 'The base is dark. Join the solar tower to the lamp, the heater and the radio with cables. Test your circuit, and find out how to give every machine its full power.' },
  { id: 'jars', title: 'Mission 2: Clean air', learn: { subject: 'Chemistry', lines: ['what acids, bases and salts do', 'how to take carbon dioxide out of the air', 'how to test with litmus paper'] }, todo: 'Opens when Mission 1 is complete. Carbon dioxide is rising inside the base. Test three jars, choose a filter for the air cleaner, and use litmus paper to be sure.' },
  { id: 'mirror', title: 'Mission 3: Water from ice', learn: { subject: 'Physics', lines: ['how flat and curved mirrors differ', 'what the principal focus is', 'what focal length means'] }, todo: 'Opens when Mission 2 is complete. The crew has only ice, at −160 °C. Test three mirrors, turn a big mirror to the Sun, and find the place where the ice melts.' },
  ...(WATER_OPEN ? [{ id: 'kidney', title: 'Mission 4: Clean the water', learn: { subject: 'Biology', lines: ['how a kidney filters the blood', 'what the body takes back, and what leaves', 'how an artificial kidney works'] }, todo: 'Opens when Mission 3 is complete. Used water holds useful things and a waste. Run a machine that works like a kidney, and find out what must go back and what must leave.' } as How] : []),
];
/** A closed letter: this job must not tell yet what it is. */
const CLOSED = <><rect x="11" y="13" width="60" height="39" rx="4" fill="#fff3d6" stroke={ink} strokeWidth="1.6" /><path d="M12 15 L41 37 L70 15" fill="none" stroke={ink} strokeWidth="1.6" strokeLinejoin="round" /><circle cx="41" cy="37" r="8" fill={red} stroke={ink} strokeWidth="1.2" /><path d="M38.6 35 q0 -2.6 2.6 -2.6 t2.4 2.4 q0 1.8 -2.4 2.6 v1.2 M41.2 40.6 v.6" fill="none" stroke="#fff3d6" strokeWidth="1.6" strokeLinecap="round" /></>;
const HOW: Record<number, How[]> = { 1: CELL_HOW, 2: OXYGEN_HOW, 3: RACE_HOW, 4: DETECTIVE_HOW, 5: BUG_HOW, 6: MOON_HOW };

export function HowSteps({ now, small, mission = 1, trail }: { /** mission 4: tonight job 4 is played behind the school */ trail?: boolean; now?: Step | OxygenStep | RaceStep | DetectiveStep | BugStep; small?: boolean; mission?: number }) {
  const how = trail ? TRAIL_HOW : HOW[mission] ?? CELL_HOW;
  return (
    <ol className={clsx('cr-how', small && 'is-small')}>
      {how.map((h, i) => {
        const shut = h.closed && i > how.findIndex((k) => k.id === now), { title, todo } = shut ? h.closed! : h;
        return (
          <li key={h.id} className={clsx(`is-${h.id}`, now === h.id && 'is-now')}>
            <svg viewBox="0 0 82 64" aria-hidden>{shut ? CLOSED : ART[h.art ?? h.id]}</svg>
            <p><b>{title.startsWith('Mission ') ? '' : `${i + 1}. `}{title}</b>{todo}</p>
            {h.learn && !small && <><button type="button" className="cr-learn-tag" aria-describedby={`learn-${h.id}`} aria-label={`What you learn: ${title}`}><Lightbulb aria-hidden />What you learn</button>
              <div id={`learn-${h.id}`} className="cr-learn"><b>{GAMES_COPY.learn} <small>{h.learn.subject}</small></b><ul>{h.learn.lines.map((t) => <li key={t}>{t}</li>)}</ul></div></>}
          </li>
        );
      })}
    </ol>
  );
}

/** Every key in one panel: the key on the left, what it does on the right, all in line. */
const KEYS: { id: string; keys: string[]; name: string; what: string }[] = [
  { id: 'swim', keys: ['W', 'A', 'S', 'D'], name: 'Move', what: 'The arrow keys work too, or hold the mouse button where you want to go.' },
  { id: 'grab', keys: ['Space'], name: 'Grab and give', what: 'Pick something up, then give it where it is needed.' },
  { id: 'dash', keys: ['Shift'], name: 'Dash', what: 'A quick burst of speed.' },
  { id: 'drop', keys: ['X'], name: 'Drop', what: 'Let go of the last thing you picked up.' },
  { id: 'pause', keys: ['Esc'], name: 'Pause', what: 'Stop the clock and read the steps.' },
];
/** The drone opens, looks and says; in job 3 it carries words, in job 4 it loads pictures (the panel must not say so: it would tell the answer). */
const DRONE_KEYS = KEYS.map((k) => (k.id === 'drop' ? { ...k, what: 'Job 2, at the clock: say that everything fits. Job 3: let go of the last word you took. Job 4: take the last thing out again.' } : k.id === 'swim' ? { ...k, name: 'Fly' } : k.id === 'grab' ? { ...k, name: 'Open, look, say', what: 'Open the phone or look at the thing beside you. Press again to give your answer.' } : k));
const BUG_KEYS = KEYS.filter((k) => k.id !== 'drop').map((k) => (k.id === 'swim' ? { ...k, name: 'Fly', what: 'Over the dish. In a question, A and D choose. The arrow keys work too, or hold the mouse button where you want to go.' } : k.id === 'grab' ? { ...k, name: 'Mark, drop, catch, use', what: 'Mark or catch the bacterium in the ring, let the medicine fall, take a thing and use it, or give your answer.' } : k));
const MOON_KEYS: typeof KEYS = [
  { id: 'swim', keys: ['W', 'A', 'S', 'D'], name: 'Fly or walk', what: 'The arrow keys work too. Drag the mouse to look around.' },
  { id: 'grab', keys: ['Space'], name: 'Up or jump', what: 'Push off and go up outside the station, a jump on the Moon.' },
  { id: 'dash', keys: ['Shift'], name: 'Long hops', what: 'On the Moon: hop in long steps.' },
  { id: 'drop', keys: ['C'], name: 'Down', what: 'Outside the station: go down, and stand on it when your boots touch. X stops you with your jets.' },
  { id: 'grab', keys: ['E'], name: 'Moon buggy', what: 'Beside the buggy: get on. When it stands still: get off. W A S D drive, Space brakes.' },
  { id: 'grab', keys: ['B'], name: 'Bindu Ma’am’s voice', what: 'On the Moon she tells you about the Moon and India’s missions. B or the yellow button: stop and play.' },
  { id: 'grab', keys: ['E', 'X', 'Q'], name: 'Mission 1: cables and power', what: 'E takes a cable or plugs it in, X pulls it out, Q switches the power on and off. Enter goes on.' },
  { id: 'grab', keys: ['E', 'X', 'Q'], name: 'Mission 2: jars and filters', what: 'E takes a thing or puts it in its place, Q starts the pump or the fan. At a beaker, E is red litmus paper and X is blue. Enter goes on.' },
  { id: 'wheel', keys: ['E', 'A', 'D'], name: 'Mission 3: mirrors and wheels', what: 'E opens a cover, looks into a mirror, or holds a wheel. Then A and D turn the wheel, and E lets go. Q opens the cover of the mirror at the end.' },
  ...(WATER_OPEN ? [{ id: 'grab', keys: ['E', 'X', 'Q'], name: 'Mission 4: gates and pump', what: 'E opens or closes a gate, turns the water wheel up, or tests and uses a fluid. X turns the wheel down. Q starts the pump. Enter goes on.' }] : []),
  { id: 'wave', keys: ['F'], name: 'Wave', what: 'Say hello. Beside the flag you salute.' },
  { id: 'view', keys: ['V'], name: 'Change view', what: 'Behind, your own eyes, front or side. M turns the sound off and on.' },
  { id: 'pause', keys: ['Esc'], name: 'Pause', what: 'Stop and take a breath.' },
];
export function KeyPanel({ small, mission = 1 }: { small?: boolean; mission?: number }) {
  return (
    <ul className={clsx('cr-panel', small && 'is-small')}>
      {(mission === 6 ? MOON_KEYS : mission === 5 ? BUG_KEYS : mission === 4 ? DRONE_KEYS : KEYS).map((k) => (
        <li key={k.name} className={`is-${k.id}`}>
          <span className={clsx(k.keys.length > 1 && 'cr-wasd')}>
            {k.keys.map((c) => <kbd key={c} className={clsx('cr-cap', k.keys.length > 1 && `cr-${c.toLowerCase()}`, c === 'Space' && 'cr-cap-wide', c === 'Shift' && 'cr-cap-mid')}>{c}</kbd>)}
          </span>
          <p><b>{k.name}</b>{k.what}</p>
        </li>
      ))}
    </ul>
  );
}

export function Tips({ mission = 1 }: { mission?: number }) {
  if (mission === 6) return (
    <ul className="cr-tips">
      <li><b>Lost?</b> The yellow label and the round map show the next place.</li>
      <li><b>Short of time?</b> Outside the station, “Go to the Moon” takes you there at once.</li>
      <li><b>No time limit.</b> There are four missions in the Moon base: complete one, then the next one begins.</li>
    </ul>
  );
  if (mission === 2) return (
    <ul className="cr-tips">
      <li><b>Lost?</b> Follow the golden arrow. It always points to the next thing to do.</li>
      <li><b>You keep drifting.</b> Space has no air to slow you down. Press the opposite key to brake.</li>
      <li><b>You have 8 minutes.</b> The station is losing its air. When the time is over, the game stops.</li>
      <li><b>Wrong move?</b> No problem. You see what happens and why, with the NCERT page.</li>
      <li><b>3 stars:</b> fly home, at most 2 wrong moves, and at least 2 minutes left.</li>
    </ul>
  );
  if (mission === 3) return (
    <ul className="cr-tips">
      <li><b>Lost?</b> Follow the golden arrow. It shows the way, but you choose what to take.</li>
      <li><b>The blood pushes you</b> with every heartbeat. Swim against it, or use Shift.</li>
      <li><b>Took the wrong thing?</b> Press X to let it go.</li>
      <li><b>You have 5 minutes.</b> The race does not wait. When the time is over, the game stops, and you can try again.</li>
      <li><b>Look at the track</b> at the top: more energy in the cell makes the runner faster.</li>
      <li><b>Wrong move?</b> No problem. You see what happens and why, with the NCERT page.</li>
      <li><b>3 stars:</b> win the race, at most 2 wrong moves, and at least 1 minute left.</li>
    </ul>
  );
  if (mission === 5) return (
    <ul className="cr-tips">
      <li><b>Search in rows.</b> You see the walls of the bacteria only in the light of your lamp.</li>
      <li><b>Look at the wall,</b> not at what is inside. Some bacteria only have grains of food in them.</li>
      <li><b>Watch the chart</b> at the top. It counts every living bacterium in the dish.</li>
      <li><b>A guess is free.</b> Say what you think will happen, then watch.</li>
      <li><b>In job 5,</b> the light of your lamp carries one thing at a time. Take another one, and the first goes back to its place.</li>
      <li><b>You have 5 minutes.</b> When the time is over, the game stops, and you can try again.</li>
      <li><b>Wrong move?</b> No problem. You see what happens and why, with the NCERT page or the health page it comes from.</li>
      <li><b>3 stars:</b> break the chain, at most 3 wrong moves, and at least 1 minute left.</li>
    </ul>
  );
  if (mission === 4) return (
    <ul className="cr-tips">
      <li><b>Lost?</b> The golden arrow brings you back to the earliest phone you have found.</li>
      <li><b>Look at the lights</b> on the red lines. They run the way the video was sent.</li>
      <li><b>Think before you say it.</b> Opening a phone is free. A wrong “this is the first phone” counts as a wrong move.</li>
      <li><b>In the school,</b> A and D work your tool: the ruler of light, the clock or the shadow. S steps back. At the clock, X says that everything fits.</li>
      <li><b>Whose word?</b> Listen, then ask “How do you know?” Take two words to the lamps at the school gate.</li>
      <li><b>In the last test,</b> read the order on the board first. Fly to each ring, from 1 to 5, and press Space.</li>
      <li><b>At the tower,</b> A and D say how sure we are, Space sets the line. Read the whole message again before you send it.</li>
      <li><b>You have 8 minutes.</b> The town turns red as more people are sure without checking. When the time is over, the game stops, and you can try again.</li>
      <li><b>Wrong move?</b> No problem. You see what happens and why, with the page in NCERT’s AI module.</li>
      <li><b>3 stars:</b> tell the town, at most 3 wrong moves, and at least 1 minute left.</li>
    </ul>
  );
  return (
    <ul className="cr-tips">
      <li><b>Lost?</b> Follow the golden arrow. It always points to the next thing to do.</li>
      <li><b>You have 4 minutes.</b> The clock starts when you go to open the pore. The cell lives on stored starch: when it is finished, the game stops.</li>
      <li><b>Wrong move?</b> No problem. The cell shows what happens and why, with the NCERT page.</li>
      <li><b>3 stars:</b> make glucose, at most 1 wrong move, and at least 40% starch left.</li>
    </ul>
  );
}
