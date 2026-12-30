// Learn & Play: the missions + game "Cell Rescue" (owner 2026-12-23): free for signed-in students, no AI calls, no effect on My Learning mastery.
// `cellRescue` = is the game open + this student's best results; `cellHud` = what the 3D engine shows on the screen
// (the engine writes it, components/cell-rescue/GameScreen.tsx draws it). Best results stay on this device, per student.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import pages from '@/components/cell-rescue/ncert-pages.json';

export type FactId = keyof typeof pages;

/** "NCERT Ch 5 · p. 83-84": from the textbook index (backend/scripts/make-cell-facts.ts), never typed by hand. */
export function ncertBadge(id: FactId): string {
  const p = pages[id];
  return `NCERT Ch ${p.chapter} · p. ${p.from === p.to ? p.from : `${p.from}-${p.to}`}`;
}

/** `id` is also the key of the saved best result: never renumber an open mission. */
export interface Mission { id: number; game: 'Cell Rescue' | 'Oxygen Zero' | 'The Race' | 'The AI Detective' | 'Superbug Survival' | 'Lunar Mission'; subject: string; title: string; where: string; goal: string; open: boolean }
export const MISSIONS: Mission[] = [
  { id: 1, game: 'Cell Rescue', subject: 'Biology', title: 'First light', where: 'Leaf cell, end of the night', goal: 'Open the pore, bring in the raw materials and light, make glucose.', open: true },
  { id: 2, game: 'Oxygen Zero', subject: 'Chemistry', title: 'Oxygen Zero', where: 'Space station, the air is leaking out', goal: 'Collect ice, split the water, make oxygen for the crew.', open: true },
  { id: 3, game: 'The Race', subject: 'Biology', title: 'The Race', where: 'Muscle cell, the race starts', goal: 'Turn the food in the blood into energy, and win the race.', open: true },
  { id: 4, game: 'The AI Detective', subject: 'Artificial Intelligence', title: 'The AI Detective', where: 'A town at night, a video spreads', goal: 'Find out if the leopard video is true, before the whole town believes it.', open: true },
  { id: 5, game: 'Superbug Survival', subject: 'Biology', title: 'Superbug Survival', where: 'Inside a dish of bacteria', goal: 'Find out why some bacteria live on after the medicine.', open: true },
  { id: 6, game: 'Lunar Mission', subject: 'Space', title: 'Lunar Mission', where: 'Outside a space station, then on the Moon', goal: 'Float on a rope, then walk, jump and drive on the Moon.', open: true },
];

/** Missions that anyone can play, signed in or not: Lunar Mission (owner 2026-12-25) and the Civic Sense games Clean City Mission and Road Safety Hero (owner 2026-12-30). */
export const forAll = (mission: number) => mission === 6 || mission === 7 || mission === 8;

/** Seconds for mission 1 (owner 2026-12-23: a time limit). The clock runs from "Open the pore" until the reaction starts; the
 *  stored starch runs down with it, so time up = the starch is finished. */
export const TIME_LIMIT = 240;

export interface Best { stars: number; seconds: number }

/** The way into a game (Doorway.tsx): where the cover picture lies on the page when Play is pressed, and how far it has drifted. */
export interface Door { left: number; top: number; width: number; height: number; /** the picture the browser already has */ src: string; drift: { x: number; y: number; scale: number } }

export const cellRescue = createStore<{
  uid: string | null; playing: boolean; /** the mission both pages show; null = none yet, the left page says what Learn & Play is for */ chosen: number | null; best: Record<number, Best>;
  /** set from Play until the game is on the screen */ door: Door | null; /** the game has drawn its first picture */ drawn: boolean; /** the game's files did not arrive */ failed: boolean;
}>({ uid: null, playing: false, chosen: null, best: {}, door: null, drawn: false, failed: false });

/** A click on a mission: the left page and "How to play" change to it. */
export const chooseMission = (id: number) => { if (MISSIONS.some((m) => m.id === id && m.open)) cellRescue.set({ chosen: id, failed: false }); };
/** Back to the words about Learn & Play. */
export const showAbout = () => cellRescue.set({ chosen: null, failed: false });

const key = (uid: string) => `vv-cell:${uid}`;

export function loadCellRescue(uid: string): void {
  if (cellRescue.get().uid === uid) return;
  let best: Record<number, Best> = {};
  try { best = (JSON.parse(localStorage.getItem(key(uid)) ?? '{}') as { best?: Record<number, Best> }).best ?? {}; } catch { /* storage blocked or old data */ }
  cellRescue.set({ uid, best });
}

/** Keeps the better stars; with equal stars, the faster time. */
export function saveResult(mission: number, r: Best): void {
  const { uid, best } = cellRescue.get();
  const old = best[mission];
  if (old && (old.stars > r.stars || (old.stars === r.stars && old.seconds <= r.seconds))) return;
  const next = { ...best, [mission]: r };
  cellRescue.set({ best: next });
  if (!uid) return;
  try { localStorage.setItem(key(uid), JSON.stringify({ best: next })); } catch { /* storage blocked: kept for this visit */ }
}

/** Play: first the doorway, which starts the game (`playing`) once the picture fills the window. */
export const openGame = (door: Door) => { if (!cellRescue.get().door) cellRescue.set({ door, drawn: false, failed: false }); };
export const closeGame = () => cellRescue.set({ playing: false, door: null });
let leaving: ReturnType<typeof setTimeout> | undefined;
/** Leaving the page also leaves the game. The next visit starts with no mission: only after the page has turned (1.15 s), so
 *  that the words on the turning page do not change. */
export const leaveGames = () => { closeGame(); clearTimeout(leaving); leaving = setTimeout(showAbout, 1600); };
export const enterGames = () => clearTimeout(leaving);
/** Every engine calls this after each picture it draws (and a screen when 3D cannot start): the doorway may open. */
export const gameDrawn = () => { const s = cellRescue.get(); if (s.door && !s.drawn) cellRescue.set({ drawn: true }); };

export type Step = 'swim' | 'pore' | 'materials' | 'light' | 'reaction' | 'done';
export interface Note { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: FactId }
export interface Hud {
  phase: 'loading' | 'leaf' | 'intro' | 'play' | 'paused' | 'won' | 'lost' | 'broken';
  /** the opening on the leaf: 0 its title, 1 on the way down, 2 slipping into the cell */
  shot: 0 | 1 | 2;
  step: Step;
  /** Tulsi Ma'am's line for this step */
  line: string;
  poreLeft: number; poreRight: number;
  co2: number; water: number;
  starch: number;
  cargo: ('co2' | 'water' | 'o2')[];
  /** the words beside the Space key, floating over the thing it acts on */
  prompt: string | null;
  near: string | null;
  note: Note | null;
  /** 1-3 while the three events of photosynthesis play */
  event: 0 | 1 | 2 | 3;
  seconds: number; wrong: number; stars: number;
  muted: boolean;
}

export const cellHud = createStore<Hud>({
  phase: 'loading', shot: 0, step: 'swim', line: '', poreLeft: 0, poreRight: 0, co2: 0, water: 0, starch: 100, cargo: [], prompt: null, near: null,
  note: null, event: 0, seconds: 0, wrong: 0, stars: 0, muted: false,
});

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

onStudentChange(() => { cellRescue.reset(); cellHud.reset(); });
