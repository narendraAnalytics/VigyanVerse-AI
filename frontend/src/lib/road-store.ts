// Civic Sense, game 2 "Road Safety Hero": its words and what the 3D engine shows on the screen (the engine writes `roadHud`,
// components/civic/road/RoadScreen.tsx draws it). Best result = mission 8 in lib/cell-rescue-store.ts (this device, per student).
// Badges: the Driving Regulations, set by backend/scripts/make-civic-facts.ts, never typed.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import sources from '@/components/civic/road/road-sources.json';

/** The key of the saved result: never renumber (7 = Clean City Mission). */
export const ROAD = 8;
export type RoadFact = keyof typeof sources;
export const roadBadge = (id: RoadFact): string => sources[id].name;

/** There is no clock: a clock would teach running. At most this many wrong moves for the second star. */
export const ROAD_STAR_WRONG = 2;

export type RoadStep = 'truck' | 'zebra' | 'driver' | 'signal' | 'girl';
export const ROAD_STEPS: { id: RoadStep; text: string }[] = [
  { id: 'truck', text: 'Cross the street with the truck' },
  { id: 'zebra', text: 'Cross at the zebra' },
  { id: 'driver', text: 'See it with a driver’s eyes' },
  { id: 'signal', text: 'Cross at the big signal' },
  { id: 'girl', text: 'Bring Mini to the school gate' },
];

export const ROAD_LINE = {
  truck: 'Good morning! The school is up ahead, behind four roads. Here is the first one. Q and E turn your head, so look before you go.',
  zebra: 'A zebra crossing, but no signal. Press Space to show your hand to the drivers, and watch what each of them does.',
  driver: 'Now look at the road with a driver’s eyes. Press Space the moment something comes onto the road.',
  signal: 'A big junction with a signal. The walking man is your light, and the numbers tell you how many seconds are left.',
  phone: 'Your friend writes, and your phone is in your hand. Don’t use your phone while walking on the road! Press F and put it away first.',
  girl: 'That is Mini from Class 1. She has just come off the bus, and she wants to run to the gate. Go to her.',
  hand: 'She holds your hand now, and she walks more slowly than you. You decide when both of you go.',
  won: 'Both of you are safe at the gate. That is a real road hero!',
};

/** One line for every wrong move: what happened, never what to do instead. */
export type Slip = 'hidden' | 'close' | 'behind' | 'nozebra' | 'red' | 'late' | 'turning' | 'phone' | 'run' | 'busfront' | 'slow';
export const SLIPS: Record<Slip, { text: string; fact?: RoadFact }> = {
  hidden: { text: 'The truck hid you. The rider could not see you, and you could not see the rider.' },
  close: { text: 'Too close! At 30 km an hour a vehicle covers more than 8 metres in one second.' },
  behind: { text: 'One driver stopped for you. The rider in the next lane could not see why.', fact: 'noOvertaking' },
  nozebra: { text: 'Here no driver expects a person on the road.' },
  red: { text: 'The standing man was red. For the drivers the road was free.', fact: 'stopLine' },
  late: { text: 'The numbers ran out while you were still on the road.' },
  turning: { text: 'Your light was green, and so was the light of the driver who turned.', fact: 'weakest' },
  phone: { text: 'Don’t use your phone while walking on the road! Your eyes were on the screen, and you did not see what was coming.' },
  run: { text: 'You ran on the road. A driver cannot guess where a running person will be, and you can fall.' },
  busfront: { text: 'The bus hid both of you from the rider who passed it.', fact: 'weakest' },
  slow: { text: 'The gap was long enough for you, but not for Mini’s short steps.' },
};

/** The three braking tests (a ball, thrown dust, three on one bike): metres from the first sight to the place of the danger, and how hard a car on a dry road brakes (m/s²). */
export const TEST = { speeds: [25, 40, 50] as const, ball: 15, brake: 7 };
export const metres = (kmh: number, reaction: number) => { const v = kmh / 3.6; return { think: v * reaction, brake: (v * v) / (2 * TEST.brake) }; };
/** After each test: what it was, and one sentence about it. */
export const DANGERS = [
  { name: 'the ball', text: 'Behind a ball there is often a child.' },
  { name: 'the rubbish', text: 'Dust in the air hides the road, and rubbish on it can make a rider slip.' },
  { name: 'the place where the bike crossed', text: 'Three people on one bike, and none of them looked to the side.' },
];
export interface Run { kmh: number; reaction: number; think: number; brake: number }

export interface RoadHud {
  phase: 'intro' | 'play' | 'paused' | 'won' | 'broken';
  step: RoadStep;
  /** a little film plays: no walking */ film: string | null;
  line: string;
  prompt: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: RoadFact } | null;
  /** the friend's message at the big signal */ phone: 'off' | 'buzz' | 'open';
  /** the driver's part: km/h on the dial, null = not driving */ speed: number | null;
  runs: Run[];
  /** roads where the player looked to both sides before stepping down */ looked: number;
  hand: boolean;
  seconds: number; wrong: number; stars: number; muted: boolean;
}
export const NEW_ROAD: RoadHud = {
  phase: 'intro', step: 'truck', film: null, line: ROAD_LINE.truck, prompt: null, note: null, phone: 'off', speed: null, runs: [], looked: 0, hand: false,
  seconds: 0, wrong: 0, stars: 0, muted: false,
};
export const roadHud = createStore<RoadHud>(NEW_ROAD);

onStudentChange(() => roadHud.reset());
