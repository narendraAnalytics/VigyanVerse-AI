// The Moon mission: what the 3D engine shows on the screen. The engine writes it, components/moon-walk/MoonScreen.tsx draws it.
import { createStore } from './store';

export type MoonPart = 'space' | 'moon';
/** From where the student looks. */
export const VIEWS = ['behind', 'eyes', 'front', 'side'] as const;
export type View = (typeof VIEWS)[number];
export interface Jump { height: number; seconds: number; earth: number }

export interface MoonHud {
  phase: 'ready' | 'play' | 'paused' | 'broken' | 'done';
  part: MoonPart;
  /** which place to reach now, in this part */
  goal: number;
  oxygen: number; co2: number; battery: number;
  /** the last jump, shown for a few seconds */
  jump: Jump | null;
  /** what Mission Control is saying */
  radio: string | null;
  muted: boolean;
  view: View;
  /** outside the station: the boots hold it */
  stood: boolean;
  /** driving the buggy */
  ride: boolean;
  /** E works now: beside the buggy, or driving slowly enough to get off */
  near: boolean;
  /** Bindu Ma'am's lesson, only on the Moon: the part (from 0), the words she says now, speaking or stopped, all 8 parts heard */
  talk: { part: number; line: string; on: boolean; over: boolean } | null;
  /** dark between the two parts */
  fade: boolean;
}

export const NEW_MOON: MoonHud = { phase: 'ready', part: 'space', goal: 0, oxygen: 98, co2: 6, battery: 96, jump: null, radio: null, muted: false, view: 'behind', stood: true, ride: false, near: false, talk: null, fade: false };
export const moonHud = createStore<MoonHud>(NEW_MOON);
