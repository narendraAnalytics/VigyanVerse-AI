// Civic Sense, game 1 "Clean City Mission": its words and what the 3D engine shows on the screen (the engine writes `cityHud`,
// components/civic/city/CityScreen.tsx draws it). Best result = mission 7 in lib/cell-rescue-store.ts (this device, per student).
// Badges: NCERT pages from backend/scripts/make-cell-facts.ts, government pages from make-civic-facts.ts, never typed.
import { createStore } from './store';
import { ncertBadge, type FactId } from './cell-rescue-store';
import { onStudentChange } from './student-switch';
import sources from '@/components/civic/city/civic-sources.json';

/** The key of the saved result. Learn & Play has 1 to 6: never renumber. */
export const CITY = 7;
export type CityFact = keyof typeof sources | Extract<FactId, 'bioRots' | 'staysLong'>;
export const cityBadge = (id: CityFact): string => (id in sources ? sources[id as keyof typeof sources].name : ncertBadge(id as FactId));

/** Seconds until the garbage truck reaches the lane (jobs 1 to 4). Job 5 has no clock: it is about the nights after. */
export const CITY_TIME = 420;
export const CITY_STAR_LEFT = 60;
export const CITY_STAR_WRONG = 3;

export type BinId = 'wet' | 'dry' | 'sanitary' | 'special';
export const BINS: { id: BinId; name: string; colour: string; deep: string }[] = [
  { id: 'wet', name: 'Wet', colour: '#3fa34a', deep: '#2a7434' },
  { id: 'dry', name: 'Dry', colour: '#2f7fd0', deep: '#205a99' },
  { id: 'sanitary', name: 'Sanitary', colour: '#d8433a', deep: '#a02a24' },
  { id: 'special', name: 'Special care', colour: '#3d3a45', deep: '#25232a' },
];

export type LitterId = 'banana' | 'peels' | 'tea' | 'bottle' | 'paper' | 'packet' | 'glass' | 'diaper' | 'pad' | 'battery' | 'bulb' | 'tablets';
export interface Litter { id: LitterId; name: string; bin: BinId; at: [number, number]; sharp?: boolean; good: string; fact: CityFact }
export const LITTER: Litter[] = [
  { id: 'banana', name: 'Banana peel', bin: 'wet', at: [-5.2, 1.9], good: 'It rots, so it can turn into compost for plants.', fact: 'bioRots' },
  { id: 'bottle', name: 'Plastic bottle', bin: 'dry', at: [-10.6, 0.4], good: 'Empty and dry, it can be made into something new.', fact: 'dryBin' },
  { id: 'battery', name: 'Old battery', bin: 'special', at: [2.4, 3.2], good: 'It holds harmful metals. Kept apart, they stay out of the soil.', fact: 'batteries' },
  { id: 'packet', name: 'Chips packet', bin: 'dry', at: [-16.4, 2.6], good: 'Plastic does not rot. Thrown on the street, it stays for years.', fact: 'staysLong' },
  { id: 'diaper', name: 'Used diaper, rolled up', bin: 'sanitary', at: [7.2, 1.6], good: 'Wrapped and kept apart, so that no worker has to touch it.', fact: 'sanitaryBin' },
  { id: 'peels', name: 'Vegetable peels', bin: 'wet', at: [0.4, -3.7], good: 'Peels from the kitchen become food for the soil.', fact: 'wetBin' },
  { id: 'glass', name: 'Broken glass', bin: 'dry', at: [-1.6, 0.1], sharp: true, good: 'Wrapped in paper first, so that it cuts nobody. Glass can be used again.', fact: 'dryBin' },
  { id: 'paper', name: 'Old newspaper', bin: 'dry', at: [16.2, 3.0], good: 'Dry paper can become new paper.', fact: 'dryBin' },
  { id: 'tablets', name: 'Old medicines', bin: 'special', at: [-13.2, -3.8], good: 'Old medicines must not reach water, animals or small children.', fact: 'specialBin' },
  { id: 'tea', name: 'Used tea leaves', bin: 'wet', at: [4.2, 0.2], good: 'Tea leaves rot quickly and feed the soil.', fact: 'wetBin' },
  { id: 'pad', name: 'Sanitary pad, wrapped', bin: 'sanitary', at: [21.6, 1.2], good: 'Wrapped well: that is respect for the person who collects it.', fact: 'wrapIt' },
  { id: 'bulb', name: 'Old CFL bulb', bin: 'special', at: [18.4, -0.4], good: 'A CFL bulb holds a little mercury, which is a poison.', fact: 'bulbs' },
];

/** What a wrong bin does. Never names the right one. */
export function wrongBin(item: Litter, bin: BinId): string {
  if (item.bin === 'sanitary') return 'People sort this bin by hand. Would you like to touch that? Think again.';
  if (item.bin === 'special') return 'There is poison inside it. Here it would leak into everything else.';
  if (bin === 'dry') return 'It is wet. It soaks the clean paper, and nobody can use the paper again.';
  if (bin === 'wet') return 'This never rots. It spoils the compost of the whole lane.';
  return 'This is harmless and still useful. In this bin it is lost for ever.';
}

/** Job 5: why people dump here at night, and what the student can put in the corner. */
export type Why = 'dark' | 'ugly' | 'truck';
export type FixId = 'lamp' | 'garden' | 'times' | 'fine' | 'bigbin';
export const WHY: Record<Why, { says: string; fixed: string; by: FixId }> = {
  dark: { says: 'It is dark. Nobody will see me.', fixed: 'Oh! There is light here.', by: 'lamp' },
  ugly: { says: 'This corner is dirty anyway.', fixed: 'So pretty. Not here!', by: 'garden' },
  truck: { says: 'I never know when the truck comes.', fixed: 'Ah, the truck comes at 7!', by: 'times' },
};
export const FIXES: Record<FixId, { name: string; useless?: string }> = {
  fine: { name: 'the “Fine Rs 500” board', useless: 'Nobody read the board, and nobody was there to ask for the fine.' },
  lamp: { name: 'the street lamp' },
  bigbin: { name: 'one big bin', useless: 'The bin was full after one bag. The next one landed beside it.' },
  times: { name: 'the board with the truck’s time' },
  garden: { name: 'the paint and the plants' },
};

export type CityStep = 'collect' | 'sort' | 'wall' | 'drain' | 'corner';
export const CITY_STEPS: { id: CityStep; text: string }[] = [
  { id: 'collect', text: 'Collect the litter' },
  { id: 'sort', text: 'Sort it into four bins' },
  { id: 'wall', text: 'Clean the school wall' },
  { id: 'drain', text: 'Open the drain' },
  { id: 'corner', text: 'Mend the dirty corner' },
];
export const CITY_LINE = {
  collect: 'Good morning! You can hear the garbage truck far away. Pick up all the litter in the lane before it comes.',
  sort: 'Now sort your sack. Stand in front of a bin and throw. Think what each thing is made of.',
  wall: 'Spit and scribbles on the school wall! This wall belongs to everyone. First take the brush beside the blue bucket.',
  drain: 'Dark clouds! Something blocks the drain. Take the hook at the right end of the drain and open it, or the lane will flood.',
  truck: 'The truck is here. Look how fast it goes when the waste is sorted.',
  watch: 'The lane is clean. But this corner gets dirty again and again. Hide with me tonight, and listen.',
  corner: 'You heard them. Now choose three things for the corner, and we will see what happens at night.',
  again: 'Some still came. What did not help stays where you put it. Listen to them, and add something else.',
  won: 'Not one bag! You did not only clean the corner, you changed the reasons.',
};

export interface CityHud {
  phase: 'intro' | 'play' | 'paused' | 'won' | 'lost' | 'broken';
  step: CityStep;
  /** a little film plays: no keys, Space goes on */ film: string | null;
  line: string;
  collected: number; sorted: number; /** 0 to 1 */ wall: number; clumps: number;
  /** the thing in the hand */ item: string | null;
  placed: FixId[]; /** of these: what did not help last night. It stays in the corner and does not count any more */ spent: FixId[]; night: number; bags: number | null;
  tongs: boolean; /** the tool in the hand */ held: 'tongs' | 'brush' | 'hook' | null;
  prompt: string | null;
  /** 0 to 1 while Space is held for a pull */ pull: number;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: CityFact } | null;
  seconds: number; wrong: number; stars: number; muted: boolean;
}
export const NEW_CITY: CityHud = {
  phase: 'intro', step: 'collect', film: null, line: CITY_LINE.collect, collected: 0, sorted: 0, wall: 0, clumps: 0, item: null, placed: [], spent: [], night: 0, bags: null,
  tongs: false, held: null, prompt: null, pull: 0, note: null, seconds: 0, wrong: 0, stars: 0, muted: false,
};
export const cityHud = createStore<CityHud>(NEW_CITY);

/** Which page of the book: the five games (null), or the page of one game (its mission id: 7 = Clean City, 8 = Road Safety). */
export const civicPage = createStore<{ game: number | null; /** Play was pressed in the list: go on into the game */ go: boolean }>({ game: null, go: false });

onStudentChange(() => cityHud.reset());
