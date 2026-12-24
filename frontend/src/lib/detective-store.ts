// Mission 4 "The AI Detective" (owner 2026-12-24): what the 3D engine shows on the screen. The engine writes it,
// components/ai-detective/DetectiveScreen.tsx draws it. Best results and the mission list: cell-rescue-store.ts.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import pages from '@/components/ai-detective/module-pages.json';

/** Seconds until the whole town believes the video. The clock starts with the first move. */
export const TOWN_TIME = 360;

export type ModuleFact = keyof typeof pages;
/** NCERT's module on AI, Classes 9 to 12 (not the Class 10 textbook). Pages: backend/scripts/make-ai-facts.ts, never typed by hand. */
export const moduleBadge = (id: ModuleFact) => `NCERT AI module · p. ${pages[id]}`;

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

export interface DetectiveHud {
  phase: 'opening' | 'intro' | 'play' | 'paused' | 'won' | 'lost' | 'broken';
  /** the opening: 0 the leopard and the title, 1 the video jumps from phone to phone, 2 down to the drone */
  shot: 0 | 1 | 2;
  step: DetectiveStep;
  line: string;
  /** how much of the town believes the video, in percent */
  red: number;
  /** the phone beside the drone, if it is open */
  phone: OpenPhone | null;
  opened: number;
  /** job 1: the earliest time found so far; the first phone, once it is found */
  earliest: string | null; home: string | null;
  wrong: number;
  prompt: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: ModuleFact } | null;
  seconds: number;
  muted: boolean;
}

export const NEW_HUD: Omit<DetectiveHud, 'muted'> = {
  phase: 'opening', shot: 0, step: 'follow', line: '', red: 0, phone: null, opened: 0, earliest: null, home: null, wrong: 0, prompt: null, note: null, seconds: 0,
};
export const detectiveHud = createStore<DetectiveHud>({ ...NEW_HUD, muted: false });

onStudentChange(() => detectiveHud.reset());
