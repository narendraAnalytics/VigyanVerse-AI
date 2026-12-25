// Mission 5 "Superbug Survival" (owner 2026-12-25): what the 3D engine shows on the screen. The engine writes it,
// components/superbug/SuperbugScreen.tsx draws it. Best results and the mission list: cell-rescue-store.ts.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import { ncertBadge, type FactId } from './cell-rescue-store';
import sources from '@/components/superbug/health-sources.json';

/** Seconds for the whole mission (owner 2026-12-25: 5 minutes). The clock starts with the first move. */
export const BUG_TIME = 300;
/** Job 1: how many bacteria with pumps are hidden in the dish. */
export const ODD_ONES = 3;
/** Stars: one for breaking the chain, one for few wrong moves, one for the time left. */
export const BUG_STAR_WRONG = 3;
export const BUG_STAR_LEFT = 60;

export type HealthFact = keyof typeof sources;
/** The Class 10 textbook, or a public health page (backend/scripts/make-superbug-facts.ts): never typed by hand. */
export type AnyFact = HealthFact | FactId;
export const badgeOf = (id: AnyFact) => (id in sources ? sources[id as HealthFact].name : ncertBadge(id as FactId));

export type BugStep = 'odd' | 'medicine' | 'empty' | 'enemy' | 'chain';

/** A question over the dish. A guess is never a wrong move; `out` = answers that were tried and are wrong. */
export interface Ask { id: 'guess' | 'why' | 'again'; title: string; hint: string; options: string[]; at: number; out: number[] }
/** Job 4: not seen yet, seen, had a dose that did not help, had the dose and it helped. */
export type SampleState = 'new' | 'seen' | 'out' | 'right';
/** One point of the live chart, every second. */
export interface Count { ordinary: number; strong: number }

export interface BugHud {
  phase: 'opening' | 'intro' | 'play' | 'paused' | 'won' | 'lost' | 'broken';
  /** the opening: 0 the dish and the title, 1 down into it, 2 the dots are bacteria */
  shot: 0 | 1 | 2;
  step: BugStep;
  line: string;
  /** job 1: how many of the odd ones carry a mark */
  marked: number;
  /** the live chart: now, and what was before; the ones with pumps show only after all of them are found */
  now: Count; past: Count[];
  /** the share of living bacteria this medicine can kill, in percent; null = not tried yet, 'open' = job 3 asks */
  works: number | 'open' | null;
  /** job 3: caught against swimming; `left` = the time to catch, `full` = the bars end here */
  race: { caught: number; here: number; left: string | null; full: number } | null;
  /** job 4: the three samples, the note of the one below the probe, and the dark moment while the plate is changed */
  samples: { name: string; state: SampleState }[] | null; sample: { name: string; text: string } | null; dark: boolean;
  /** job 5: the three ways, what the probe carries, how many superbugs got through (now, and every half second before) */
  ways: { id: string; name: string; closed: boolean }[] | null; carry: string | null; through: number; spread: number[];
  ask: Ask | null;
  wrong: number;
  stars: number;
  prompt: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: AnyFact } | null;
  seconds: number;
  muted: boolean;
}

export const NEW_BUG_HUD: Omit<BugHud, 'muted'> = {
  phase: 'opening', shot: 0, step: 'odd', line: '', marked: 0, now: { ordinary: 0, strong: 0 }, past: [], works: null, race: null, samples: null, sample: null, dark: false, ways: null, carry: null, through: 0, spread: [], ask: null, wrong: 0, stars: 0, prompt: null, note: null, seconds: 0,
};
export const bugHud = createStore<BugHud>({ ...NEW_BUG_HUD, muted: false });

onStudentChange(() => bugHud.reset());
