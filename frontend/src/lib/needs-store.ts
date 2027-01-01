// Civic Sense, game 4 "Needs vs Wants": its words and what the 3D engine shows on the screen (the engine writes `needsHud`,
// components/civic/needs/NeedsScreen.tsx draws it). Best result = mission 10 in lib/cell-rescue-store.ts. Sign-in needed (owner).
// Buying something he wants is never called wrong: Monday shows what the shopping did. Badges: backend/scripts/make-civic-facts.ts.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import sources from '@/components/civic/needs/needs-sources.json';
import { PURSE, type GoodId, type LookId, type Need } from '@/components/civic/needs/goods';

/** The key of the saved result: never renumber. */
export const NEEDS_GAME = 10;
export type NeedsFact = keyof typeof sources;
export const needsBadge = (id: NeedsFact): string => sources[id].name;

export type NeedsStep = 'home' | 'bazaar' | 'night' | 'monday' | 'later';
export const NEEDS_STEPS: { id: NeedsStep; text: string }[] = [
  { id: 'home', text: 'Look around at home' }, { id: 'bazaar', text: 'The evening bazaar' }, { id: 'night', text: 'Sunday night' }, { id: 'monday', text: 'Monday, in the rain' },
];
export const NEEDS_LINE = {
  home: 'School opens on Monday. Your parents trust you with ₹3,000 for you and your little sister. First look around: what do you have?',
  door: 'You have seen a lot. You can look further, or go to the bazaar.',
  bazaar: 'What a beautiful evening! All shops are open. Your old things are with you, and your sister comes along. Go home when you are done.',
  night: 'Sunday night. Your sister is hot and tired. The doctor has written down a medicine: ₹350.',
  short: 'There is not enough money in the purse. The shops are still open, and they take back what is new.',
  monday: 'Monday morning, and it rains, as the radio said. Walk to school with your sister.',
  later: 'Some weeks have passed. Every rupee you kept went into the gullak.',
  again: 'You are at home again. Look at whatever you want, then go back to the bazaar.',
  enough: 'Now there is enough money for the medicine. Go to the medical shop.',
  fetch: 'The money for the medicine is in the purse, and your mother gives you the doctor’s paper. Go to the medical shop.',
  chemist: 'The medical shop is open at night too. Bring the medicine home to your mother.',
  give: 'You are home again with the medicine. Your mother sits beside the bed.',
  gate: 'The school gate! The first lesson starts in a few minutes.',
};
export const NEEDS_SAYS = {
  friend: { who: 'Your friend Kabir', text: 'Look at my new shoes! Everybody has them now. You must get them today!' },
  shoes: { who: 'The shoe seller', text: 'Special price, my friend! Tomorrow it is gone!' },
  bag: { who: 'The bookseller', text: 'Only two left! Another boy has already asked for it.' },
  cobbler: { who: 'The cobbler', text: 'Throw it away? No, no. Give it to me, it will walk another year.' },
  chemist: { who: 'The chemist', text: 'Good evening! I give medicine only with the doctor’s paper.' },
  chemistNight: { who: 'The chemist', text: 'Yes, that is the doctor’s paper. The medicine costs ₹350. We are open all night.' },
  chemistGives: { who: 'The chemist', text: 'Here is the medicine. Take it straight to your mother: only she gives it to your sister.' },
  thanks: { who: 'Your mother', text: 'Thank you for bringing it so fast. Now she can sleep.' },
  sister: { who: 'Your sister', text: 'It is even nicer now than on that evening!' },
};
/** Monday: what he sees. */
export const MONDAY: Record<Need, { yes: string; no: string }> = {
  umbrella: { yes: 'One umbrella, two dry heads.', no: 'No umbrella. The rain runs down your necks.' },
  myShoes: { yes: 'Your feet stay dry in every puddle.', no: 'Water comes in through the open sole with every step.' },
  herShoes: { yes: 'Your sister jumps over the puddles in shoes that fit.', no: 'Your sister walks slowly. Her old shoes press on her toes.' },
  bag: { yes: 'Your bag is closed. The books inside are dry.', no: 'The zip is still open, and the rain falls on your books.' },
  uniform: { yes: 'Her sleeves reach her wrists. She walks through the gate with her head up.', no: 'At the gate she pulls at her short sleeves, so that nobody sees them.' },
  books: { yes: 'New notebooks, first page, first line. The year can begin.', no: 'The first lesson starts soon, and there is no empty page to write on.' },
};
export interface NeedsHud {
  phase: 'intro' | 'play' | 'paused' | 'won' | 'broken'; step: NeedsStep; /** a little film: no walking, Enter skips it */ film: string | null; line: string; prompt: string | null; /** what F does here */ prompt2: string | null; /** `prompt` only tells him that this is done: no key */ done: boolean;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: NeedsFact } | null; says: { who: string; text: string } | null;
  money: number; seen: LookId[]; bought: GoodId[]; later: GoodId[]; missing: Need[]; ready: boolean; wish: GoodId | null; seconds: number; stars: number; muted: boolean;
}
export const NEW_NEEDS: NeedsHud = { phase: 'intro', step: 'home', film: null, line: NEEDS_LINE.home, prompt: null, prompt2: null, done: false, note: null, says: null, money: PURSE, seen: [], bought: [], later: [], missing: [], ready: false, wish: null, seconds: 0, stars: 0, muted: false };
export const needsHud = createStore<NeedsHud>(NEW_NEEDS);
onStudentChange(() => needsHud.reset());
