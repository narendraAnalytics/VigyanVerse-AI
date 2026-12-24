// Mission 3 "The race" (Cell Rescue, owner 2026-12-24): what the 3D engine shows on the screen. The engine writes it,
// components/the-race/RaceScreen.tsx draws it. Best results and the mission list: cell-rescue-store.ts.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import type { Note } from './cell-rescue-store';

/** Seconds for the race (owner 2026-12-24). The clock starts with the first move. */
export const RACE_TIME = 300;
/** Job 1: oxygen molecules for one glucose (C6H12O6 + 6 O2). */
export const O2_LOADS = 6;
/** What the blood carries past the probe. */
export type Load = 'glucose' | 'o2' | 'co2' | 'urea';

export type RaceStep = 'blood' | 'glucose' | 'mito' | 'atp' | 'win';

export interface RaceHud {
  phase: 'shoes' | 'intro' | 'play' | 'paused' | 'lost' | 'broken';
  /** the opening: 0 the shoes and the title, 1 the push and the way down, 2 slipping into the cell */
  shot: 0 | 1 | 2;
  step: RaceStep;
  line: string;
  /** how fast the runner is, 0-1, and how far along the track, 0-1 */
  pace: number; far: number;
  /** job 1: what is behind the probe, and what the cell has */
  cargo: Load[]; glucose: number; o2: number;
  wrong: number;
  prompt: string | null;
  note: Note | null;
  seconds: number;
  muted: boolean;
}

export const raceHud = createStore<RaceHud>({
  phase: 'shoes', shot: 0, step: 'blood', line: '', pace: 0.3, far: 0, cargo: [], glucose: 0, o2: 0, wrong: 0, prompt: null, note: null, seconds: 0, muted: false,
});

onStudentChange(() => raceHud.reset());
