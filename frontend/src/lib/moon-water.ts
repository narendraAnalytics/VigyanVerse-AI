// Lunar Mission, mission 4 "Clean the water": the machine that works like one nephron of a kidney, the spare machine that works like an
// artificial kidney, and all the words. Every fact names its NCERT page through FactId (set by backend/scripts/make-cell-facts.ts).
// START and END are spoken by Bindu Ma'am (approved by the owner 2026-12-27): record them again after a change (backend/scripts/make-moon-voices.ts).
import type { FactId } from './cell-rescue-store';
import type { Note } from './moon-power';

/** Open to students since the owner's test on 2026-12-27. */
export const WATER_OPEN: boolean = true;

/** Between the two missions: in the dark on the way back into the base. */
export const WATER_STAGE = {
  done: 'Mission 3 complete', cheer: 'Well done! The crew has water.', next: 'Mission 4: Clean the water',
  why: 'Ice is hard to get, so no drop may be lost. Can you make used water clean again? Your own body does it all day.',
};
/** After the last mission: in the dark on the way out to the flag. */
export const READY_STAGE = { done: 'Message sent to Earth', cheer: 'Moon base is ready!', next: 'Power, clean air, water from ice, clean water', why: 'You brought all four back with your own science. New astronauts can come now.' };

export type WaterStep = 'tank' | 'known' | 'filter' | 'through' | 'tube' | 'chosen' | 'share' | 'enough' | 'proof' | 'done';
export const WATER_STEPS: WaterStep[] = ['tank', 'known', 'filter', 'through', 'tube', 'chosen', 'share', 'enough', 'proof', 'done'];

/* ---- the machine: a filter, then a long tube with four gates */
export const STUFF = ['water', 'glucose', 'salts', 'urea'] as const;
export type Stuff = (typeof STUFF)[number];
export const STUFF_NAMES: Record<Stuff, string> = { water: 'Water', glucose: 'Glucose', salts: 'Salts', urea: 'Urea' };
export const COLOURS: Record<Stuff, string> = { water: '#4db4ff', glucose: '#ffd23e', salts: '#ffffff', urea: '#ff6d4a' };
export type Gates = Record<Stuff, boolean>;
export const SHUT: Gates = { water: false, glucose: false, salts: false, urea: false };
/** How much of the water goes back, percent: the four places of the water wheel. And the litres that a person's kidneys filter in a day. */
export const SHARES = [50, 90, 99, 100] as const, DAY = 180;
/** Litres that are lost in a day. */
export const lost = (share: number): number => Math.round(DAY * (100 - share)) / 100;
/** The part of each thing that goes back, percent. Without water nothing can be washed out, so then the urea stays too. */
export function back(open: Gates, share: number): Record<Stuff, number> {
  return { water: open.water ? share : 0, glucose: open.glucose ? 100 : 0, salts: open.salts ? 100 : 0, urea: open.urea || (open.water && share === 100) ? 100 : 0 };
}
export const right = (open: Gates): boolean => open.water && open.glucose && open.salts && !open.urea;

/* ---- the spare machine: thin tubes in a tank of fluid. A thing moves out only if the fluid has less of it. */
export type Fluid = 'plain' | 'good' | 'full';
export const ABC = ['A', 'B', 'C'] as const;
export const SMALL = ['glucose', 'salts', 'urea'] as const;
/** What a fluid holds: the same as the model blood, or none. */
export const HOLDS: Record<Fluid, Record<(typeof SMALL)[number], boolean>> = {
  plain: { glucose: false, salts: false, urea: false }, good: { glucose: true, salts: true, urea: false }, full: { glucose: true, salts: true, urea: true },
};
/** What is left in the model blood after `k` (0 to 1) of the run, percent. */
export const leftIn = (f: Fluid, s: (typeof SMALL)[number], k: number): number => (HOLDS[f][s] ? 100 : Math.round(100 * Math.exp(-2.6 * k)));
/** The right fluid never stands first: the student has to compare. */
export function mixed(random: () => number = Math.random): Fluid[] {
  const ways: Fluid[][] = [['plain', 'good', 'full'], ['full', 'good', 'plain'], ['plain', 'full', 'good'], ['full', 'plain', 'good']];
  return ways[Math.floor(random() * ways.length) % ways.length];
}

/* ---- the words */
export const START = 'The crew has water, but only a little. We cannot throw used water away. This machine cleans it in the same way as your kidneys clean your blood. Let us find out how a kidney works.';
export const END = 'Well done! You ran a machine like a kidney. First everything small is filtered out. Then the body takes back water, glucose and salts. Urea leaves with a little water, and that is urine.';

const SORT = 'What must go back, and what must leave?', MUCH = 'How much water must go back?';
export const WATER_PROBLEMS: Record<WaterStep, string> = {
  tank: 'The used water is not clean. What is in it?', known: 'How can we take the urea out?', filter: 'Can a fine filter alone clean the water?', through: 'The urea is still there.',
  tube: SORT, chosen: SORT, share: MUCH, enough: MUCH, proof: 'Take the urea out of the model blood, and nothing else.', done: 'The base can use its water again.',
};
export const WATER_NOTES: Record<WaterStep, Note> = {
  tank: { text: `${START} First read the screen of the used water tank.`, tone: 'ask' },
  known: { text: 'The tank holds water, glucose, salts and urea, and also dust. We can use water, glucose and salts again. Urea is a waste. Your body makes it too, and your kidneys take it out of the blood.', fact: 'ureaKidneys', tone: 'see' },
  filter: { text: 'This red ball of thin tubes sits in a cup, as in your kidney. Start the pump: it presses the water through the thin walls into the cup. Watch what comes through.', fact: 'filterUnit', tone: 'ask' },
  through: { text: 'Only the dust stayed behind. Water, glucose, salts and urea are all small, so all of them came through. A filter alone cannot sort them. That is why a kidney has a second part: a long tube.', tone: 'see' },
  tube: { text: 'The liquid now runs along the tube to the waste bottle. There are four gates. An open gate takes one thing back to the clean tank. Open the gates you want, then start the pump.', tone: 'ask' },
  chosen: { text: 'Yes! Water, glucose and salts go back, and urea runs on to the waste. In a kidney this is called selective re-absorption. Amino acids are taken back too.', fact: 'takeBack', tone: 'good' },
  share: { text: `Your kidneys filter about ${DAY} litres every day. That is much more than all the water in your body: the same water goes round again and again. Set the water wheel, start the pump, and see how much is lost in a day.`, fact: 'dayLitres', tone: 'ask' },
  enough: { text: `${lost(99)} litres leave in a day, and all the urea leaves with them. The other 178 litres go back. If you drink a lot, your body takes back less water, and there is more urine.`, fact: 'waterDepends', tone: 'good' },
  proof: { text: 'This spare machine works like an artificial kidney. Model blood runs through thin tubes, and a fluid lies around them. Test the fluids A, B and C, choose one, and start the pump. This time you decide alone.', tone: 'ask' },
  done: { text: END, tone: 'good' },
};
export const WATER_NEXT: Partial<Record<WaterStep, string>> = { known: 'Try the filter', through: 'Go to the long tube', chosen: 'How much water?', enough: 'Test the spare machine', done: 'See what you learned' };

/** The gates were not right: what happened, and why. It never names the gate to open. */
export function wrongGates(open: Gates): Note {
  const none = STUFF.every((s) => !open[s]);
  if (none) return { text: 'All gates were closed, so everything ran into the waste bottle. The clean tank got nothing. Which things does the crew need again?', fact: 'takeBack', tone: 'no' };
  if (open.urea) return { text: `Look at the clean tank: urea came back.${open.water && open.glucose && open.salts ? ' With all gates open, nothing is sorted.' : ''} Urea is a waste and must not go back.`, fact: 'ureaKidneys', tone: 'no' };
  if (!open.water) return { text: 'The water ran into the waste bottle. In a body without water, the cells could not live. Is this a thing to lose?', fact: 'takeBack', tone: 'no' };
  return { text: `Good, no urea came back. But ${!open.glucose && !open.salts ? 'two useful things' : 'one useful thing'} ran into the waste bottle. Look at the colours in the bottle.`, fact: 'takeBack', tone: 'no' };
}
/** The water wheel was not right. */
export function wrongShare(share: number): Note {
  if (share === 100) return { text: 'No water was lost, but the urea could not leave. Urea is dissolved in water: it needs a little water to carry it out.', fact: 'waterDepends', tone: 'no' };
  return { text: `${lost(share)} litres would be lost in one day! You would have to drink all of that again, every day.`, fact: 'dayLitres', tone: 'no' };
}
/** The fluid was not right. */
export function wrongFluid(f: 'plain' | 'full', letter: string): Note {
  return f === 'plain'
    ? { text: `The urea left, but glucose and salts left too. Fluid ${letter} had none of them, so all three moved out. Things spread from where there is more to where there is less.`, fact: 'fluidSame', tone: 'no' }
    : { text: `Nothing changed. Fluid ${letter} holds as much urea as the blood, so the urea had no reason to move out. Things spread from where there is more to where there is less.`, fact: 'wasteSpreads', tone: 'no' };
}
export const tested = (f: Fluid, letter: string): Note => {
  const h = HOLDS[f], has = SMALL.filter((s) => h[s]), not = SMALL.filter((s) => !h[s]), list = (a: readonly string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  return { text: `Fluid ${letter}: ${has.length ? `as much ${list(has)} as in the blood` : ''}${has.length && not.length ? ', and ' : ''}${not.length ? `no ${not.join(', no ')}` : ''}. What will happen if it lies around the tubes?`, tone: 'see' };
};
export const filled = (letter: string): Note => ({ text: `Fluid ${letter} is in the spare machine now. The thin tubes with the model blood lie in it. Are you sure? Then start the pump.`, tone: 'ask' });

export const WATER_SAY = { running: 'The pump is running. Watch the colours.', noFluid: 'There is no fluid in the spare machine. First test A, B and C, and choose one.', most: 'The wheel is at its end. More than 100 % is not possible.', least: 'The wheel is at its end.', again: 'You have tried this. Change something first, then start the pump.' } as const;

export const WATER_HINTS: Partial<Record<WaterStep, Note[]>> = {
  tube: [{ text: 'Think of the crew: which things in this liquid are food, or are needed by every cell? And which one is only waste?', tone: 'ask' }, { text: 'Follow one colour. What is not taken back at its gate ends in the waste bottle.', tone: 'ask' }],
  share: [{ text: 'A healthy adult passes only a litre or two of urine in a day. Which place of the wheel comes near to that?', fact: 'dayLitres', tone: 'ask' }],
  proof: [{ text: 'A thing moves out of the tubes only if the fluid outside has less of it.', fact: 'wasteSpreads', tone: 'ask' }, { text: 'Which things must stay in the blood? The fluid must have just as much of them. And which one must leave?', tone: 'ask' }],
};

export type WaterNear = 'tank' | 'gate' | 'wheel' | 'fluid' | null;
/** What the hands do next, one short line. Never which gate, which place of the wheel or which fluid is right. */
export function waterTip(p: { step: WaterStep; next: boolean; near: WaterNear; run: boolean; stale: boolean; opened: number; seen: boolean; looks: number; on: boolean }): string {
  if (p.next) return 'Read the note, then press Enter';
  if (p.run) return p.step === 'proof' ? 'Watch what leaves the thin tubes' : 'Follow the colours';
  if (p.step === 'tank') return p.near === 'tank' ? 'Press E to read the screen' : 'Walk to the used water tank on the left (W A S D)';
  if (p.step === 'filter') return 'Press Q to start the pump';
  if (p.step === 'tube') return p.near === 'gate' ? 'E opens or closes this gate. Q starts the pump' : p.stale ? 'Walk to the gates and change something' : p.opened ? 'Go to another gate, or press Q to start the pump' : 'Walk to the four gates in the middle';
  if (p.step === 'share') return p.near === 'wheel' ? 'E = more water back, X = less. Q starts the pump' : 'Walk to the water wheel';
  if (p.step === 'proof') return p.near === 'fluid' ? (p.seen ? 'Press E to use this fluid, or test another one' : 'Press E to test this fluid') : p.on && !p.stale ? 'Press Q to start the pump, or choose another fluid' : p.on && p.looks === ABC.length ? 'This fluid was not right. Walk to another fluid and press E to use it' : p.looks ? 'Test the other fluids too. When you are sure, choose one' : 'Walk to the fluids A, B and C';
  return '';
}

export const LEARNED: { text: string; fact?: FactId; from?: string }[] = [
  { text: 'A kidney has many filter units called nephrons. In each one, thin-walled blood capillaries filter the blood', fact: 'filterUnit' },
  { text: 'Glucose, amino acids, salts and most of the water are taken back along the tube (selective re-absorption)', fact: 'takeBack' },
  { text: 'About 180 litres are filtered in a day, but only a litre or two leave as urine', fact: 'dayLitres' },
  { text: 'In an artificial kidney the waste moves into the fluid by diffusion. Nothing has to be taken back there', fact: 'noTakeBack' },
  { text: 'The space station cleans used water too, also urine: about 98 % of the water is used again. It boils the water off and filters it', from: 'NASA' },
];
