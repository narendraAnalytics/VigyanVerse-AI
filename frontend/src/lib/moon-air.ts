// Lunar Mission, job 2 "Clean air": the air of the base, the three jars, the filters, the litmus paper, and all the words. Every fact names its NCERT page
// through FactId (set by backend/scripts/make-cell-facts.ts). START and END are for Bindu Ma'am's voice: the owner reads them first.
import type { FactId } from './cell-rescue-store';
import type { Note } from './moon-power';

/** Mission 2 is open to students (owner 2026-12-27). They reach it from the end page of Mission 1. */
export const AIR_OPEN = true;

/** Between the two missions: on the last page of Mission 1, and in the dark on the way into the base. */
export const STAGE = {
  done: 'Mission 1 complete', cheer: 'Well done! The base has power.', next: 'Mission 2: Clean air',
  why: 'The lights are on, but two crew members sleep inside and carbon dioxide is rising. Can you clean the air?',
};

export type JarId = 'acid' | 'salt' | 'base';
export type AirStep = 'meter' | 'alarm' | 'jars' | 'found' | 'fit' | 'clean' | 'spent' | 'proof' | 'done';
export const AIR_STEPS: AirStep[] = ['meter', 'alarm', 'jars', 'found', 'fit', 'clean', 'spent', 'proof', 'done'];
export const JARS: { id: JarId; kind: string; name: string }[] = [
  { id: 'acid', kind: 'Acid', name: 'Dilute hydrochloric acid' },
  { id: 'salt', kind: 'Salt', name: 'Common salt in water' },
  { id: 'base', kind: 'Base', name: 'Calcium hydroxide in water' },
];
/** Carbon dioxide in a space cabin, in percent: about 0.5 is usual (NASA, OCHMO-TB-004). */
export const USUAL = 0.5;
/** The cabin air at the start, and after `dt` more seconds: it rises while two people sleep and nothing cleans it. A game minute is faster than a real one. */
export const FIRST = 1;
export const rise = (co2: number, dt: number): number => Math.max(co2, Math.min(1.6, co2 + dt * 0.0012));
/** What is left in the air that has gone through a jar. Only the base reacts with carbon dioxide. */
export const after = (jar: JarId, into: number): number => (jar === 'base' ? Math.min(into, 0.1) : into);
export const pct = (n: number): string => `${n.toFixed(1)} %`;

export interface Test { into: number; out: number }
export type Tests = Partial<Record<JarId, Test>>;
/* ---- the air cleaner and its filters */

/** What each filter holds. The same three kinds as in the jars, but other chemicals: the student must know the kind from the name. */
export const FILTERS: Record<JarId, string> = { salt: 'Common salt', base: 'Lithium hydroxide', acid: 'Citric acid' };
export const RACK: JarId[] = ['salt', 'base', 'acid'];
export const LETTERS = ['A', 'B', 'C'] as const;
/** The new filters without names. The base never stands where its jar stood. */
export function shuffled(random: () => number = Math.random): JarId[] {
  const ways: JarId[][] = [['base', 'acid', 'salt'], ['base', 'salt', 'acid'], ['acid', 'base', 'salt'], ['salt', 'base', 'acid']];
  return ways[Math.floor(random() * ways.length) % ways.length];
}

/** The fan runs: with a filter that does nothing, with a new base, until the base is used up, and with the new base at the end. */
export type Blow = 'nothing' | 'works' | 'spent' | 'again';
export const BLOW: Record<Blow, number> = { nothing: 4.5, works: 7, spent: 9, again: 6.5 };
const ease = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** The air of the cabin after `t` seconds, what leaves the filter, and how much of the base is left (1 = all of it, null = there is none). */
export function blown(kind: Blow, t: number, from: number): { co2: number; out: number; left: number | null } {
  if (kind === 'nothing') return { co2: from, out: from, left: null };
  if (kind === 'spent') {
    const left = 0.5 * (1 - Math.min(1, t / 5)), co2 = from + 0.4 * ease((t - 4.6) / 4.2);
    return { co2, left, out: 0.1 + (co2 - 0.1) * ease((t - 4) / 1.4) };
  }
  const k = t / BLOW[kind], co2 = from + (Math.min(from, USUAL) - from) * ease(k);
  return { co2, left: 1 - 0.5 * Math.min(1, k), out: after('base', co2) };
}

/* ---- litmus paper */

export type Paper = 'red' | 'blue';
export type Dips = Partial<Record<Paper, true>>;
/** The colour of a litmus paper after it was in the liquid. */
export const litmus = (kind: JarId, paper: Paper): Paper => (kind === 'acid' ? 'red' : kind === 'base' ? 'blue' : paper);
/** Enough to decide: one paper changed its colour, or both were tried. */
export const sure = (kind: JarId, d: Dips = {}): boolean => (!!d.red && !!d.blue) || (['red', 'blue'] as Paper[]).some((p) => d[p] && litmus(kind, p) !== p);
export const dipped = (kind: JarId, paper: Paper, letter: string): Note => { const to = litmus(kind, paper); return { text: to === paper ? `Beaker ${letter}: the ${paper} paper stayed ${paper}.` : `Beaker ${letter}: the ${paper} paper turned ${to}!`, tone: 'see' }; };

/** Where the end of the air hose is. */
export type Hose = 'hook' | 'hand' | JarId;

export const START = 'The base has power, but the air is not clean. Two crew members sleep in the next cabin, and they breathe out carbon dioxide. Let us find out what can take it out of the air.';
export const END = 'Well done! The air is clean, and the crew can sleep. A base takes carbon dioxide out of the air and becomes a salt. When the base is used up, the filter must be changed.';
const RISING = 'Carbon dioxide is rising. What can take it out of the air?';
/** The problem to solve, always on the card. It never names a jar before the student has tested all three. */
export const AIR_PROBLEMS: Record<AirStep, string> = { meter: RISING, alarm: RISING, jars: RISING, found: 'The air cleaner is empty. It needs a filter that holds a base.', fit: 'Clean the air: the air cleaner needs a filter that holds a base.', clean: 'Will one filter clean the air for ever?', spent: 'Will one filter clean the air for ever?', proof: 'The new filters have no names. Find the one that holds a base, and prove it.', done: 'The air of the base is clean.' };

export const AIR_NOTES: Record<AirStep, Note> = {
  meter: { text: `${START} First read the air meter.`, fact: 'breathOut', tone: 'ask' },
  alarm: { text: `The air has more and more carbon dioxide. In a space cabin about ${USUAL} % is usual. The air cleaner cannot help: it has no filter. What should the filter hold?`, tone: 'see' },
  jars: { text: 'Three jars: an acid, a salt and a base. Blow cabin air through each one. Compare the carbon dioxide that goes in with what comes out. Never taste or touch chemicals.', fact: 'neverTaste', tone: 'ask' },
  found: { text: 'Only the base took the carbon dioxide in. The milky white is a new solid salt, calcium carbonate. So our filter must hold a base.', fact: 'limeWall', tone: 'good' },
  fit: { text: 'Three filters stand under the air meter. Read what each one holds. Take the one that holds a base, push it into the air cleaner and start the fan.', tone: 'ask' },
  clean: { text: 'The carbon dioxide went down to the usual level! Lithium hydroxide is a base, like the calcium hydroxide in your jar. It takes carbon dioxide in and makes a salt and water.', fact: 'co2Base', tone: 'good' },
  spent: { text: 'The fan still turns, but carbon dioxide rises again! The base is used up. It reacted and became a salt, lithium carbonate, and this salt takes no more carbon dioxide in. The filter must be changed.', fact: 'co2Base', tone: 'see' },
  proof: { text: 'The old filter is out. Filters A, B and C are new, but their names are gone. A little from each one is mixed with water in beakers A, B and C. Test them with red and blue litmus paper. This time you decide alone.', tone: 'ask' },
  done: { text: END, tone: 'good' },
};
/** While the fan runs on, before the student is told why. */
export const WATCH: Note = { text: 'Now time runs fast. Watch two things: the air, and the base that is left in the filter.', tone: 'ask' };
export const FAN: Note = { text: 'The fan pulls the cabin air through the filter. Compare the carbon dioxide that goes in with what comes out.', tone: 'ask' };
/** The wrong filter: what happened, and why. */
export const NO_HELP: Record<'acid' | 'salt', Note> = {
  acid: { text: 'No change: as much carbon dioxide comes out as goes in. Citric acid is an acid, and carbon dioxide is acidic too, so they do not react. Take this filter out.', fact: 'co2Acidic', tone: 'no' },
  salt: { text: 'No change: as much carbon dioxide comes out as goes in. Common salt is a salt, as in your jar. It does not take carbon dioxide in. Take this filter out.', tone: 'no' },
};
export const noHelp = (kind: 'acid' | 'salt', letter: string): Note => (kind === 'acid'
  ? { text: `No change in the air. In beaker ${letter} the blue paper turned red, so filter ${letter} holds an acid. Take it out and look at your papers again.`, fact: 'litmus', tone: 'no' }
  : { text: `No change in the air. In beaker ${letter} no paper changed its colour, so filter ${letter} holds a neutral salt. Take it out and look at your papers again.`, fact: 'neutralSalt', tone: 'no' });
export const RESULT: Record<JarId, Note> = {
  acid: { text: 'No change: as much carbon dioxide comes out as went in. Carbon dioxide is acidic itself, so an acid does not take it in.', fact: 'co2Acidic', tone: 'see' },
  salt: { text: 'No change: as much carbon dioxide comes out as went in. Common salt in water does not take it in.', tone: 'see' },
  base: { text: 'The clear liquid turned milky, and almost no carbon dioxide comes out! Calcium hydroxide is a base. It reacts with carbon dioxide and makes a salt and water.', fact: 'co2Base', tone: 'good' },
};
export const AIR_NEXT: Partial<Record<AirStep, string>> = { alarm: 'Go to the test bench', found: 'Fit the filter', clean: 'Let the fan run on', spent: 'Get a new filter', done: 'See what you learned' };
export const COMPARE = 'Compare all three';
/** A key that does nothing here: why, and what to do first. */
export const AIR_SAY = {
  read: 'Read the note first, then press Enter.',
  noHose: 'The pump needs a jar. First take the air hose and push it into a jar.',
  inHand: 'You still hold the air hose. Push it into a jar, or press X to put it back.',
  tested: 'You have tested this jar. Take the hose out and try another one.',
  short: 'The hose was not long enough, so it went back to the pump.',
  noFilter: 'The fan has nothing to blow through. First push a filter into the air cleaner.',
  filterInHand: 'You still hold the filter. Push it into the air cleaner first.',
  fanFar: 'The fan switch is on the air cleaner. Walk there first.',
  full: 'There is a filter in the air cleaner. Take it out first.',
  noUse: 'You have tried this filter. Take it out and carry it back to its place.',
  goBack: 'You have tried this filter. Carry it back to its empty place under the air meter.',
  itsPlace: 'You hold a filter. Carry it to the air cleaner, or back to its own empty place.',
  isBack: 'Good, it is back in its place. Now choose another filter.',
} as const;
export const unsure = (letter: string): Note => ({ text: `How do you know what filter ${letter} holds? First test beaker ${letter} with both papers.`, tone: 'no' });
export const AIR_HINTS: Partial<Record<AirStep, Note[]>> = {
  jars: [{ text: 'Look at the two numbers of a jar: air in and air out. Are they the same?', tone: 'ask' }, { text: 'A liquid that takes carbon dioxide in lets less of it out. Watch the colour too.', tone: 'ask' }],
  fit: [{ text: 'Look at your test table. Which jar let almost no carbon dioxide out? Read the full name of its liquid again.', tone: 'ask' }, { text: 'Compare that name with the names on the filters, word by word. Chemicals of one kind often share a part of their name.', fact: 'hydroxideIons', tone: 'ask' }],
  proof: [{ text: 'Blue paper finds an acid: it turns red. Red paper finds a base: it turns blue. Common salt in water changes neither.', fact: 'litmus', tone: 'ask' }, { text: 'Dip both papers into every beaker, and compare your table: which paper changed its colour, and where? The filter with that letter holds the same chemical.', tone: 'ask' }],
};

export const all = (t: Tests): boolean => JARS.every((j) => t[j.id]);
export type Near = 'meter' | 'hook' | JarId | 'filter' | 'slot' | 'beaker' | null;
/** What the hands do next, one short line. Never which jar, filter or beaker is right. */
export function airTip(p: { step: AirStep; next: boolean; hose: Hose; run: boolean; near: Near; tests: Tests; hold?: boolean; slot?: boolean; tried?: boolean; tested?: number; /** a paper is left for this beaker */ fresh?: boolean; /** the filter in the hand did not help */ back?: boolean }): string {
  if (p.run) return p.step === 'jars' ? 'Watch the liquid and the two numbers' : 'Watch the numbers on the air cleaner';
  if (p.next) return 'Read the note, then press Enter';
  if (p.step === 'fit' || p.step === 'proof') {
    if (p.hold && p.back) return p.near === 'filter' ? 'Press E to put the filter back in its place' : 'Carry this filter back to its empty place on the left';
    if (p.hold) return p.near === 'slot' ? 'Press E to push the filter in' : 'You hold a filter. Carry it to the air cleaner on the right';
    if (p.slot) return p.tried ? (p.near === 'slot' ? 'Press E to take the filter out' : 'Go to the air cleaner and take the filter out') : p.near === 'slot' ? 'The filter is in. Press Q to start the fan' : 'Go to the air cleaner and start the fan';
    if (p.near === 'filter') return 'Read the label. Press E to take this filter';
    if (p.step === 'fit') return 'Walk to the filters: they stand under the air meter on the left';
    if (p.near === 'beaker' && p.fresh) return 'Dip the papers, and watch the lower end';
    return (p.tested ?? 0) < 6 ? 'Test the beakers on the bench. When you are sure, take a filter' : 'Look at your papers. Then walk left to the filters A, B, C';
  }
  if (p.step === 'meter') return p.near === 'meter' ? 'Press E to read the air meter' : 'Walk to the air meter: follow the yellow label (W A S D)';
  if (p.hose === 'hook') return p.near === 'hook' ? 'Press E to take the air hose' : 'Take the air hose: it hangs on the pump, left of the jars';
  if (p.hose === 'hand') return JARS.some((j) => j.id === p.near) ? 'Press E to push the hose in' : 'You hold the air hose. Walk to a jar';
  if (!p.tests[p.hose]) return 'The hose is in. Press Q to blow cabin air through';
  return p.near === p.hose ? 'Press E to take the hose out, then test another jar' : 'Go back to the hose and try another jar';
}
