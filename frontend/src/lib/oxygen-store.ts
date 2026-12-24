// Mission 2 "Oxygen Zero" (owner 2026-12-23): what the 3D engine shows on the screen. The engine writes it,
// components/oxygen-zero/OxygenScreen.tsx draws it. Best results and the mission list: cell-rescue-store.ts.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import type { FactId } from './cell-rescue-store';

/** Seconds until the station's air is finished: 15 minutes (owner 2026-12-23; this game has five jobs, Cell Rescue keeps 4 minutes). */
export const AIR_TIME = 900;
export const ICE_NEED = 6;
/** Job 3: oxygen molecules for the crew. */
export const O2_NEED = 2;
/** Job 5: loads of gas the ship's engine takes. */
export const ENGINE_LOADS = 3;
/** The third star: at least this many seconds left. */
export const STAR_LEFT = 300;
/** The second star: at most this many wrong moves in all five jobs. */
export const STAR_WRONG = 2;

export type OxygenStep = 'ice' | 'power' | 'split' | 'pipe' | 'home';

export interface OxygenHud {
  phase: 'intro' | 'play' | 'paused' | 'won' | 'lost' | 'broken';
  step: OxygenStep;
  line: string;
  ice: number;
  /** ice loads behind the pod */
  cargo: number;
  /** job 2: the one thing in the pod's claws */
  hold: '+' | '-' | 'acid' | 'glucose' | 'alcohol' | 'hose' | 'flame' | null;
  /** job 2: cables joined to the rods, 0-2 */
  cables: number;
  /** job 2: current flows through the water */
  current: boolean;
  wrong: number;
  /** job 3: the atoms behind the pod (job 5: the loads of gas); H₂O molecules split; gas molecules made */
  atoms: ('H' | 'O')[];
  split: number; h2: number; o2: number;
  /** the screen fades while the pod dives into the water */
  fade: boolean;
  /** job 4: tubes tested with the flame, 0-2; oxygen flows to the crew */
  tested: number; piped: boolean;
  /** job 5: the loads in the ship's engine; the pod is on the ship, nothing more to steer */
  engine: ('H' | 'O')[]; riding: boolean;
  stars: number;
  /** air left in the station, in percent */
  air: number;
  prompt: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: FactId } | null;
  seconds: number;
  muted: boolean;
}

export const oxygenHud = createStore<OxygenHud>({
  phase: 'intro', step: 'ice', line: '', ice: 0, cargo: 0, hold: null, cables: 0, current: false, wrong: 0, atoms: [], split: 0, h2: 0, o2: 0, fade: false, tested: 0, piped: false, engine: [], riding: false, stars: 0, air: 100, prompt: null, note: null, seconds: 0, muted: false,
});

onStudentChange(() => oxygenHud.reset());
