// Lunar Mission, mission 3 "Water from ice": all the words. The light itself is worked out in lib/moon-mirror.ts. Every fact names its NCERT page
// through FactId (set by backend/scripts/make-cell-facts.ts). START and END are for Bindu Ma'am's voice: the owner reads them first.
import type { FactId } from './cell-rescue-store';
import { BIG, fresh, type Kind } from './moon-mirror';
import type { Note } from './moon-power';

/** Mission 3 is open to students (owner tested it 2026-12-27). */
export const ICE_OPEN = true;

/** Between the two missions: on the last page of Mission 2, and in the dark on the way out of the base. */
export const ICE_STAGE = {
  done: 'Mission 2 complete', cheer: 'Well done! The air of the base is clean.', next: 'Mission 3: Water from ice',
  why: 'The crew needs water. There is ice near the pole of the Moon, but it is very, very cold. Can you melt it with sunlight?',
};

export type IceStep = 'ice' | 'cold' | 'mirrors' | 'found' | 'aim' | 'focus' | 'melt' | 'half' | 'proof' | 'done';
export const ICE_STEPS: IceStep[] = ['ice', 'cold', 'mirrors', 'found', 'aim', 'focus', 'melt', 'half', 'proof', 'done'];
/** The three small mirrors, from left to right. */
export const TESTS: { id: Kind; name: string; shape: string }[] = [
  { id: 'plane', name: 'Plane', shape: 'flat' },
  { id: 'convex', name: 'Convex', shape: 'curved outwards' },
  { id: 'concave', name: 'Concave', shape: 'curved inwards' },
];
export const ABC = ['A', 'B', 'C'] as const;
/** The new mirrors without names. The concave one never stands at the right, where the small one stood. */
export function mixed(random: () => number = Math.random): Kind[] {
  const ways: Kind[][] = [['concave', 'plane', 'convex'], ['concave', 'convex', 'plane'], ['plane', 'concave', 'convex'], ['convex', 'concave', 'plane']];
  return ways[Math.floor(random() * ways.length) % ways.length];
}
/** What the student sees of the own helmet in a mirror. Only what is seen, never what it means. */
export const LOOKS: Record<Kind, string> = { concave: 'bigger', plane: 'same size', convex: 'smaller' };
export const m1 = (n: number): string => `${n.toFixed(1)} m`;
export const m2 = (n: number): string => `${n.toFixed(2)} m`;
export const deg = (n: number): string => `${Math.round(n) < 0 ? '−' : ''}${Math.abs(Math.round(n))} °C`;

export const START = 'The base has power and clean air, but the crew has no water. A rover has brought ice from a dark crater near the pole of the Moon. We have no stove, but we have sunlight. Let us find out how a mirror can melt the ice.';
export const END = 'Well done! The crew has water. A concave mirror brings sunlight together at one point, the principal focus. For a round mirror, this point is half the radius away.';

const COLD_ICE = 'The ice is at −160 °C. How can sunlight melt it?', PLACE = 'Where must the ice stand, so that it melts?', RULE = 'How can you know the right place before you try?';
/** The problem to solve, always on the card. It never names a mirror before the student has seen all three. */
export const ICE_PROBLEMS: Record<IceStep, string> = {
  ice: 'The crew has no water. There is only ice.', cold: COLD_ICE, mirrors: 'Which mirror brings the sunlight together?', found: COLD_ICE,
  aim: 'The light of the big mirror misses the ice.', focus: PLACE, melt: PLACE, half: RULE, proof: 'Find the right mirror and the right place for the ice. Only then open the cover.', done: 'The crew has water.',
};

export const ICE_NOTES: Record<IceStep, Note> = {
  ice: { text: `${START} First read the thermometer of the ice box.`, tone: 'ask' },
  cold: { text: 'The ice is at −160 °C. In the dark craters it never gets warmer. Sunlight falls on the box, but it is spread out, so the ice stays frozen. We must bring much sunlight to one place. The box is closed, so no water can escape.', tone: 'see' },
  mirrors: { text: 'Three small mirrors: plane, convex and concave. Open the cover of each one and watch the light that comes back. Never look at the Sun, or into a mirror that reflects it.', fact: 'sunNever', tone: 'ask' },
  found: { text: 'Only the concave mirror brings the light together, to one small bright spot. It is curved inwards. The big mirror on our machine is concave too.', fact: 'sunSpot', tone: 'good' },
  aim: { text: 'This is the big concave mirror. Its light goes up, over the ice. Hold the TURN wheel and turn the mirror, until its light runs straight along the rail to the ice.', tone: 'ask' },
  focus: { text: 'Now the mirror looks straight at the Sun. Hold the MOVE wheel and move the ice box along the rail. Watch how wide the light is at the box, and how warm the ice gets.', tone: 'ask' },
  melt: { text: 'Water! All the light meets at one point in front of the mirror. This point is called the principal focus. There the ice gets enough light to melt.', fact: 'focusPoint', tone: 'good' },
  half: { text: `The mirror is a piece of a big ball. The radius of this ball is R = ${m1(BIG.R)}. The light meets at ${m1(BIG.R / 2)}. Compare the two numbers: the focal length f is half of R.`, fact: 'halfRadius', tone: 'see' },
  proof: { text: 'A new box of ice is on the rail, and three new mirrors have no names. Their covers hide them from the Sun. Look into each one: how big is your own helmet? Then choose one mirror, move the ice, and open the cover. This time you decide alone.', tone: 'ask' },
  done: { text: END, tone: 'good' },
};
/** The student melted the ice a little beside the narrowest place. */
export const halfNote = (found: number): Note => ({ ...ICE_NOTES.half, text: `Your ice melted at ${m2(found)}. The light is narrowest at ${m1(BIG.R / 2)}: that is the focal length f. The mirror is a piece of a big ball with radius R = ${m1(BIG.R)}. Compare the two numbers: f is half of R.` });

export const SEEN: Record<Kind, Note> = {
  plane: { text: 'The light comes back just as wide as it went in. A plane mirror does not bring light together.', tone: 'see' },
  convex: { text: 'The light spreads out! This mirror is curved outwards, so it sends the light apart.', fact: 'convexOut', tone: 'see' },
  concave: { text: 'The light comes together in one small bright spot, and then it spreads again! This mirror is curved inwards.', fact: 'concaveIn', tone: 'good' },
};
export const ICE_NEXT: Partial<Record<IceStep, string>> = { cold: 'Test the mirrors', found: 'Go to the big mirror', melt: 'Why at this place?', half: 'Test a new mirror', done: 'See what you learned' };
export const COMPARE_MIRRORS = 'Compare all three';
/** The ice has reached 0 degrees. */
export const MELTING: Note = { text: 'The ice is at 0 °C and it melts! Hold the box here. While ice melts, it stays at 0 °C.', tone: 'good' };

/** A key that does nothing here: why, and what to do first. */
export const ICE_SAY = {
  open: 'You have opened this mirror. Go to another one.',
  noMirror: 'There is no mirror on the machine. First look into A, B and C, and choose one.',
  lightOn: 'The cover is open now. Watch the ice.',
  far: 'The machine is not here. Walk to the wheels first.',
  look: 'First look into this mirror. How big is your helmet?',
} as const;
export const placed = (letter: string): Note => ({ text: `Mirror ${letter} is on the machine, under its cover. If it is curved, its R is ${m1(fresh('concave').R)}. Where must the ice stand? Set the place, then open the cover.`, tone: 'ask' });
export const looked = (kind: Kind, letter: string): Note => ({ text: `Mirror ${letter}: your helmet looks ${kind === 'plane' ? 'just as big as it is' : kind === 'concave' ? 'bigger than it is' : 'smaller than it is'}. What does that tell you?`, tone: 'see' });

/** The cover was open and the ice did not melt: what happened, and why. Never where the ice must stand. */
export function missed(kind: Kind, d: number, letter: string): Note {
  if (kind === 'plane') return { text: `The light comes back as wide as it went in, so the ice stays cold. Mirror ${letter} is a plane mirror: your helmet had the same size in it. Choose another mirror.`, fact: 'planeImage', tone: 'no' };
  if (kind === 'convex') return { text: `The light spreads out, so the ice stays cold. Mirror ${letter} is convex: it made your helmet smaller. Choose another mirror.`, fact: 'convexSmall', tone: 'no' };
  const R = fresh(kind).R;
  if (Math.abs(d - R) < 0.17) return { text: `The right mirror, but ${m1(R)} is its radius R. The light met before it reached the ice, and spread again. Think of the first mirror: was the ice at R?`, fact: 'halfRadius', tone: 'no' };
  if (Math.abs(d - BIG.R / 2) < 0.17) return { text: `The right mirror, but ${m1(BIG.R / 2)} was the place for the first one. This mirror is curved more: its R is only ${m1(R)}. Work it out again.`, fact: 'halfRadius', tone: 'no' };
  return { text: `The right mirror, but the light ${d > R / 2 ? 'met before it reached the ice, and spread again. The ice is too far away' : 'has not met yet when it reaches the ice. The ice is too near'}. Work out the place from R.`, fact: 'focalLength', tone: 'no' };
}

export const ICE_HINTS: Partial<Record<IceStep, Note[]>> = {
  aim: [{ text: 'Look at the light lines that leave the mirror. They must come down to the height of the ice box.', tone: 'ask' }, { text: 'When you turn a mirror a little, its light turns by double. Turn slowly at the end, with short taps on A or D.', tone: 'ask' }],
  focus: [{ text: 'Read the number “light at the box”. Does it get smaller or bigger when the ice moves nearer to the mirror?', tone: 'ask' }, { text: 'The same light on a smaller spot makes it hotter. Find the place where the lines cross.', tone: 'ask' }],
  proof: [{ text: 'A shaving mirror shows a larger face. Which kind of mirror is it? And which kind brought the sunlight together?', fact: 'faceLarger', tone: 'ask' }, { text: `The first mirror had R = ${m1(BIG.R)}, and the ice melted at ${m1(BIG.R / 2)}. What did you do with R to get this number? Do the same with the new R.`, tone: 'ask' }],
};

export type IceNear = 'meter' | 'test' | 'aim' | 'rail' | 'crate' | null;
/** What the hands do next, one short line. Never which mirror is right, and never where the ice must stand. */
export function iceTip(p: { step: IceStep; next: boolean; near: IceNear; busy: boolean; hold: 'aim' | 'rail' | null; lit: boolean; on: boolean; /** what was wrong at the last try */ bad: 'mirror' | 'place' | null; looks: number; /** this mirror was seen */ seen: boolean; left: number }): string {
  if (p.next) return 'Read the note, then press Enter';
  if (p.busy) return 'Watch the light and the ice';
  if (p.step === 'ice') return p.near === 'meter' ? 'Press E to read the thermometer' : 'Walk to the ice box: follow the yellow light (W A S D)';
  if (p.step === 'mirrors') return p.near === 'test' && !p.seen ? 'Press E to open the cover' : p.left === 3 ? 'Walk to the three small mirrors on the left' : `Go to the next mirror: ${p.left} left`;
  if (p.step === 'aim') return p.hold ? 'A and D turn the mirror. Press E to let go' : p.near === 'aim' ? 'Press E to hold the TURN wheel' : 'Walk to the TURN wheel, right of the big mirror';
  if (p.step === 'focus') return p.hold ? 'A and D move the ice. Press E to let go' : p.near === 'rail' ? 'Press E to hold the MOVE wheel' : 'Walk to the MOVE wheel, right of the big mirror';
  if (p.step === 'proof') {
    if (p.hold) return 'A and D move the ice. Q opens the cover of the mirror';
    if (p.near === 'crate') return p.seen ? 'Press E to put this mirror on the machine, or look into another one' : 'Press E to look into this mirror';
    if (p.bad === 'mirror') return 'Walk right to A, B and C, and choose another mirror';
    if (p.bad === 'place') return p.near === 'rail' ? 'Press E, move the ice to a new place with A and D, then press Q' : 'Walk to the MOVE wheel and give the ice a new place';
    if (p.on) return p.near === 'rail' ? 'Press E to hold the MOVE wheel' : 'Walk to the MOVE wheel and set the place of the ice';
    return p.looks ? 'Look into the other mirrors too. When you are sure, choose one' : 'Walk right to the mirrors A, B and C';
  }
  return '';
}

/** The lines on the last page. A line without a page in the textbook says where it comes from. */
export const LEARNED: { text: string; fact?: FactId; from?: string }[] = [
  { text: 'A concave mirror is curved inwards. It brings sunlight together at one point, the principal focus', fact: 'focusPoint' },
  { text: 'The distance from the mirror to this point is the focal length f. For a round mirror, R = 2f', fact: 'halfRadius' },
  { text: 'Near a concave mirror your face looks larger. A convex mirror makes it smaller', fact: 'faceLarger' },
  { text: 'Large concave mirrors make very high heat from sunlight in solar furnaces', fact: 'solarFurnace' },
  { text: 'There is real ice at the poles of the Moon. An instrument on India’s Chandrayaan-1 helped to find it', from: 'NASA' },
];
