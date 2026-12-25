// Mission 4 "The AI Detective" (owner 2026-12-24): what the 3D engine shows on the screen. The engine writes it,
// components/ai-detective/DetectiveScreen.tsx draws it. Best results and the mission list: cell-rescue-store.ts.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import { ncertBadge, type FactId } from './cell-rescue-store';
import pages from '@/components/ai-detective/module-pages.json';

/** Seconds until the whole town is sure without checking. The clock starts with the first move. */
export const TOWN_TIME = 480;
/** Stars (owner 2026-12-24): the town is told / at most 3 wrong moves / at least 1 minute left. */
export const TOWN_STAR_WRONG = 3, TOWN_STAR_LEFT = 60;

export type ModuleFact = keyof typeof pages;
/** NCERT's module on AI, Classes 9 to 12 (not the Class 10 textbook). Pages: backend/scripts/make-ai-facts.ts, never typed by hand. */
const moduleBadge = (id: ModuleFact) => `NCERT AI module · p. ${pages[id]}`;
/** The AI module, or the Class 10 textbook (the shadow in job 2). */
export type AnyFact = ModuleFact | FactId;
export const badgeOf = (id: AnyFact) => (id in pages ? moduleBadge(id as ModuleFact) : ncertBadge(id as FactId));

/** NCERT's Five Checks, one job each. */
export type DetectiveStep = 'follow' | 'corridor' | 'sources' | 'machine' | 'tell';

/** One phone, opened by the student. */
export interface OpenPhone {
  id: string; name: string;
  /** when the video reached it */ time: string;
  /** what was written with it */ words: string;
  /** to how many phones it was sent on */ sent: number;
  /** the student said "this is the first phone": right or wrong */ first: boolean | null;
}

/** Job 2: what the student works with, and what is found out. */
export type ToolKind = 'print' | 'chart' | 'clock' | 'shadow';
/** Job 5: how sure we are of a line. */
export type Sure = 0 | 1 | 2;
export const SURE = ['We do not know', 'Very likely', 'We checked it'], SURE_MEANS = ['no proof, and no strong clue', 'strong clues, but no proof', 'we have a proof'];
export interface TownMessage { mode: 'write' | 'read' | 'sent'; /** a wrong move is seen in the town: a small screen hides the card */ watch: boolean; /** the line in hand; 3 = "Send it" */ at: number; pick: Sure | null; lines: { claim: string; found: string; sure: Sure | null; /** how sure it says it is */ word: string | null; out: Sure[] }[] }
/** Job 3: a place that was asked, what it says and how it knows. */
export interface AskedPlace { id: string; name: string; words: string; how: string | null; state: 'free' | 'carried' | 'copy' | 'real' }
/** Job 4 on a night when the leopard was real: a paw print behind the school. cat = like the one in the corridor, old = the same, but from days ago. */
export type PrintKind = 'cat' | 'dog' | 'old';
export interface PrintLook { kind: PrintKind; /** its toes point to the school */ back: boolean; cm: number; /** what the student has to find out here */ ask: string }
export interface Clues { print: string | null; clock: string | null; shadow: string | null }

export interface DetectiveHud {
  phase: 'opening' | 'intro' | 'play' | 'paused' | 'won' | 'lost' | 'broken';
  /** the opening: 0 the leopard and the title, 1 the video jumps from phone to phone, 2 down to the drone */
  shot: 0 | 1 | 2;
  step: DetectiveStep;
  line: string;
  /** how much of the town is sure without checking, in percent */
  red: number;
  /** the phone beside the drone, if it is open */
  phone: OpenPhone | null;
  opened: number;
  /** job 1: the earliest time found so far; the first phone, once it is found */
  earliest: string | null; home: string | null;
  /** job 2: in the school corridor; the screen is dark for a moment on the way in and out */
  inside: boolean; dark: boolean;
  tool: { kind: ToolKind | /** job 5: writing, reading */ 'sure' | 'read'; /** cm of light, the print or the number pointed at */ value: number; /** what A / D, Space and (at the clock) X do now */ turn: string; act: string; other?: string; /** the clock: how many numbers were looked at */ seen?: number } | null;
  /** the measured print in cm, 0 = not yet */ cm: number;
  clues: Clues;
  /** job 3: the place beside the drone, the words on board, the places asked, the lamps that burn */
  place: AskedPlace | null; carry: string[]; heard: number; lamps: number;
  /** job 4: in the hall of the AI machine; the sets of pictures in it, the rings that are done, the dots are on their way */
  hall: boolean; loads: string[]; rings: number; running: boolean;
  /** job 4 on another night: behind the school. What was found at the places where the track splits, the print under the lamp, at the forest */
  trail: { found: string[]; look: PrintLook | null; end: boolean } | null;
  /** job 5: the message at the tower, the lines that are set, sent or not */
  message: TownMessage | null; said: number; sent: boolean;
  stars: number;
  wrong: number;
  prompt: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: AnyFact } | null;
  seconds: number;
  muted: boolean;
}

export const NEW_HUD: Omit<DetectiveHud, 'muted'> = {
  phase: 'opening', shot: 0, step: 'follow', line: '', red: 0, phone: null, opened: 0, earliest: null, home: null, inside: false, dark: false, tool: null, cm: 0, clues: { print: null, clock: null, shadow: null }, place: null, carry: [], heard: 0, lamps: 0, hall: false, loads: [], rings: 0, running: false, trail: null, message: null, said: 0, sent: false, stars: 0, wrong: 0, prompt: null, note: null, seconds: 0,
};
export const detectiveHud = createStore<DetectiveHud>({ ...NEW_HUD, muted: false });

onStudentChange(() => detectiveHud.reset());
