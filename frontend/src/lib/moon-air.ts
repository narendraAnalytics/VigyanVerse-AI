// Lunar Mission, job 2 "Clean air": the air of the base, the three jars, and all the words. Every fact names its NCERT page
// through FactId (set by backend/scripts/make-cell-facts.ts). START is for Bindu Ma'am's voice: the owner reads it first.
import type { FactId } from './cell-rescue-store';
import type { Note } from './moon-power';

/** Only on the developer's computer until the whole job is built and tested. */
export const AIR_OPEN = process.env.NODE_ENV !== 'production';

export type JarId = 'acid' | 'salt' | 'base';
export type AirStep = 'meter' | 'alarm' | 'jars' | 'found' | 'done';
export const AIR_STEPS: AirStep[] = ['meter', 'alarm', 'jars', 'found', 'done'];
export const JARS: { id: JarId; kind: string; name: string }[] = [
  { id: 'acid', kind: 'Acid', name: 'Dilute hydrochloric acid' },
  { id: 'salt', kind: 'Salt', name: 'Common salt in water' },
  { id: 'base', kind: 'Base', name: 'Calcium hydroxide in water' },
];
/** Carbon dioxide in a space cabin, in percent: about 0.5 is usual (NASA, OCHMO-TB-004). */
export const USUAL = 0.5;
/** The cabin air after `t` seconds: it rises while two people sleep and nothing cleans it. A game minute is faster than a real one. */
export const cabin = (t: number): number => Math.min(1.6, 1 + t * 0.0012);
/** What is left in the air that has gone through a jar. Only the base reacts with carbon dioxide. */
export const after = (jar: JarId, into: number): number => (jar === 'base' ? Math.min(into, 0.1) : into);
export const pct = (n: number): string => `${n.toFixed(1)} %`;

export interface Test { into: number; out: number }
export type Tests = Partial<Record<JarId, Test>>;
/** Where the end of the air hose is. */
export type Hose = 'hook' | 'hand' | JarId;

export const START = 'The base has power, but the air is not clean. Two crew members sleep in the next cabin, and they breathe out carbon dioxide. Let us find out what can take it out of the air.';
const RISING = 'Carbon dioxide is rising. What can take it out of the air?';
/** The problem to solve, always on the card. It never names a jar before the student has tested all three. */
export const AIR_PROBLEMS: Record<AirStep, string> = { meter: RISING, alarm: RISING, jars: RISING, found: 'The air cleaner is empty. It needs a filter that holds a base.', done: 'You know what takes carbon dioxide out of the air.' };

export const AIR_NOTES: Record<AirStep, Note> = {
  meter: { text: `${START} First read the air meter.`, fact: 'breathOut', tone: 'ask' },
  alarm: { text: `The air has more and more carbon dioxide. In a space cabin about ${USUAL} % is usual. The air cleaner cannot help: it has no filter. What should the filter hold?`, tone: 'see' },
  jars: { text: 'Three jars: an acid, a salt and a base. Blow cabin air through each one. Compare the carbon dioxide that goes in with what comes out. Never taste or touch chemicals.', fact: 'neverTaste', tone: 'ask' },
  found: { text: 'Only the base took the carbon dioxide in. The milky white is a new solid salt, calcium carbonate. So our filter must hold a base.', fact: 'limeWall', tone: 'good' },
  done: { text: 'You know what the filter needs.', tone: 'good' },
};
export const RESULT: Record<JarId, Note> = {
  acid: { text: 'No change: as much carbon dioxide comes out as went in. Carbon dioxide is acidic itself, so an acid does not take it in.', fact: 'co2Acidic', tone: 'see' },
  salt: { text: 'No change: as much carbon dioxide comes out as went in. Common salt in water does not take it in.', tone: 'see' },
  base: { text: 'The clear liquid turned milky, and almost no carbon dioxide comes out! Calcium hydroxide is a base. It reacts with carbon dioxide and makes a salt and water.', fact: 'co2Base', tone: 'good' },
};
export const AIR_NEXT: Partial<Record<AirStep, string>> = { alarm: 'Go to the test bench', found: 'Fit the filter' };
export const COMPARE = 'Compare all three';
/** A key that does nothing here: why, and what to do first. */
export const AIR_SAY = {
  read: 'Read the note first, then press Enter.',
  noHose: 'The pump needs a jar. First take the air hose and push it into a jar.',
  inHand: 'You still hold the air hose. Push it into a jar, or press X to put it back.',
  tested: 'You have tested this jar. Take the hose out and try another one.',
  short: 'The hose was not long enough, so it went back to the pump.',
} as const;
export const AIR_HINTS: Partial<Record<AirStep, string[]>> = {
  jars: ['Look at the two numbers of a jar: air in and air out. Are they the same?', 'A liquid that takes carbon dioxide in lets less of it out. Watch the colour too.'],
};

export const all = (t: Tests): boolean => JARS.every((j) => t[j.id]);
/** What the hands do next, one short line. Never which jar is right. */
export function airTip(p: { step: AirStep; next: boolean; hose: Hose; run: boolean; near: 'meter' | 'hook' | JarId | null; tests: Tests }): string {
  if (p.run) return 'Watch the liquid and the two numbers';
  if (p.next) return 'Read the note, then press Enter';
  if (p.step === 'meter') return p.near === 'meter' ? 'Press E to read the air meter' : 'Walk to the air meter: follow the yellow label (W A S D)';
  if (p.hose === 'hook') return p.near === 'hook' ? 'Press E to take the air hose' : 'Take the air hose: it hangs on the pump, left of the jars';
  if (p.hose === 'hand') return p.near && p.near !== 'meter' && p.near !== 'hook' ? 'Press E to push the hose in' : 'You hold the air hose. Walk to a jar';
  if (!p.tests[p.hose]) return 'The hose is in. Press Q to blow cabin air through';
  return p.near === p.hose ? 'Press E to take the hose out, then test another jar' : 'Go back to the hose and try another jar';
}
