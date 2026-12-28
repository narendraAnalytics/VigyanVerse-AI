// The Moon mission: what the 3D engine shows on the screen. The engine writes it, components/moon-walk/MoonScreen.tsx draws it.
import type { MachineId, Reading, Wire } from './moon-circuit';
import type { AirStep, Dips, Hose, JarId, Tests } from './moon-air';
import type { IceStep } from './moon-ice';
import type { Kind, Mirror } from './moon-mirror';
import type { Note, PowerStep } from './moon-power';
import type { Fluid, Gates, SMALL, Stuff, WaterStep } from './moon-water';
import { createStore } from './store';

/** outside the station, on the ground of the Moon, inside the base */
export type MoonPart = 'space' | 'moon' | 'base';
/** From where the student looks. */
export const VIEWS = ['behind', 'eyes', 'front', 'side'] as const;
export type View = (typeof VIEWS)[number];
export interface Jump { height: number; seconds: number; earth: number }

/** Job 1 "Power": written by moon-walk/power.ts, drawn by moon-walk/PowerPanel.tsx. */
export interface JobHud {
  step: PowerStep; note: Note; /** the button that goes on */ next: string | null; /** another hint is left */ help: boolean;
  /** what E and X do here */ prompt: { e?: string; x?: string } | null; /** what to do now, one short line */ tip: string;
  on: boolean; carry: string | null; wires: (Wire & { amps: number })[]; machines: Reading[]; total: number; broken: MachineId | null;
  /** the volts of each machine in the two tests */ line: number[]; side: number[]; /** how often the power was switched on in this step */ tries: number;
}

/** Job 2 "Clean air": written by moon-walk/air.ts, drawn by moon-walk/AirPanel.tsx. */
export interface AirHud {
  step: AirStep; note: Note; next: string | null; help: boolean; prompt: { e?: string; x?: string } | null; tip: string;
  /** carbon dioxide in the air of the base, percent */ co2: number;
  hose: Hose; /** the pump blows air through this jar now */ run: JarId | null; /** the two numbers while it runs; out is null until the air has come through */ live: { into: number; out: number | null } | null; tests: Tests;
  /** the three filters from left to right, and whether their names are gone (then they are A, B, C) */ rack: JarId[]; secret: boolean;
  /** the filter in the hand, and the one in the air cleaner */ hold: JarId | null; slot: JarId | null;
  /** the fan of the air cleaner: the air that goes in, the air that comes out, and how much base is left (1 = all) */ fan: { on: boolean; into: number; out: number; left: number | null } | null;
  /** the litmus papers already used in each beaker */ dips: Partial<Record<JarId, Dips>>; /** how often the fan was started in the last step */ tries: number;
}

/** Mission 3 "Water from ice": written by moon-walk/ice.ts, drawn by moon-walk/IcePanel.tsx. */
export interface IceHud {
  step: IceStep; note: Note; next: string | null; help: boolean; prompt: { e?: string; x?: string; q?: string } | null; tip: string;
  /** the small mirrors whose cover was opened */ open: Kind[];
  /** the big mirror looks up too much, radians; the ice stands `d` metres in front of it */ tilt: number; d: number; temp: number; /** 0 = ice, 1 = water */ melted: number;
  /** the cover of the big mirror is open */ lit: boolean; /** the wheel in the hand */ hold: 'aim' | 'rail' | null; mirror: Mirror | null;
  /** the new mirrors A, B, C: their kinds, which ones the student has looked into, and which one is on the machine */ rack: Kind[]; looks: boolean[]; on: number | null;
  /** how often the cover was opened in the last step */ tries: number; /** where the ice melted: the first time, and in the last step */ found: number | null; again: number | null;
}
/** Mission 4 "Clean the water": written by moon-walk/water.ts, drawn by moon-walk/WaterPanel.tsx. */
export interface WaterHud {
  step: WaterStep; note: Note; next: string | null; help: boolean; prompt: { e?: string; x?: string } | null; tip: string;
  /** the pump runs */ run: boolean;
  /** the four gates, the water that goes back (percent), and what the last run brought back; null = not tried since the last change */ gates: Gates; share: number; result: Record<Stuff, number> | null;
  /** the fluids A, B, C, which ones were tested, the one in the spare machine, and what is left in the model blood, percent */ rack: Fluid[]; looks: boolean[]; on: number | null; left: Record<(typeof SMALL)[number], number> | null;
  /** how often the pump was started in the last step */ tries: number;
}
/** Between two missions: the words in the dark. */
export interface StageWords { done: string; cheer: string; next: string; why: string }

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
  talk: { part: number; line: string; on: boolean; over: boolean; /** a mission interrupted her: no card, no picture */ away?: boolean } | null;
  /** dark between two scenes, with these words */
  fade: string | null;
  /** a mission is done and the next one begins: the dark shows a message for the student */
  stage: StageWords | null;
  /** a job on the Moon, or null while exploring */
  job: JobHud | null;
  /** the job inside the base, or null */
  air: AirHud | null;
  /** mission 3 in the ice yard, or null */
  ice: IceHud | null;
  /** mission 4 in the water room, or null */
  water: WaterHud | null;
  /** all four missions are done and the message is sent */
  home: boolean;
}

export const NEW_MOON: MoonHud = { phase: 'ready', part: 'space', goal: 0, oxygen: 98, co2: 6, battery: 96, jump: null, radio: null, muted: false, view: 'behind', stood: true, ride: false, near: false, talk: null, fade: null, stage: null, job: null, air: null, ice: null, water: null, home: false };
export const moonHud = createStore<MoonHud>(NEW_MOON);
