// Civic Sense, game 3 "Respect Their Space": its words and what the 3D engine shows on the screen (the engine writes `spaceHud`,
// components/civic/space/SpaceScreen.tsx draws it). Best result = mission 9 in lib/cell-rescue-store.ts. Sign-in needed (owner).
// The cricketer is made up: no real names; the faces are formed in code and show nobody. Badges are set by backend/scripts/make-civic-facts.ts, never typed.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import sources from '@/components/civic/space/space-sources.json';

/** The key of the saved result: never renumber. */
export const SPACE = 9;
export type SpaceFact = keyof typeof sources;
export const spaceBadge = (id: SpaceFact): string => sources[id].name;
/** At most this many wrong moves for the second star, and this many people at the family's door for the third. */
export const SPACE_STAR_WRONG = 2, SPACE_STAR_CAME = 4;
/** So many people at the door: the family closes the shutters, and this part starts again. */
export const DOOR_FULL = 14;

export type SpaceStep = 'car' | 'gate' | 'lake';
/** Three places, three problems (owner 2026-12-31). */
export const SPACE_STEPS: { id: SpaceStep; text: string }[] = [
  { id: 'car', text: 'The family in the car' },
  { id: 'gate', text: 'The crush at the gate' },
  { id: 'lake', text: 'The secret address' },
];
export const SPACE_LINE = {
  inside: 'You are eight years old. Your father plays cricket for India, and people have found your car. Your little sister sits beside you.',
  road: 'Now you are outside: one of the fans around the same car. Move, and watch what the people beside you do. The car needs a free road.',
  police: 'The police saw people stepping back, and now they can come through. They keep the road open with wide arms.',
  leaving: 'The road is free. Look at the back window!',
  gate: 'Next morning the cricketer visits a school. Everybody wants to see him first, and the gate is narrow. Go with the crowd.',
  fallen: 'A grandmother has fallen right in front of you, and the people behind you cannot see her.',
  calm: 'The people behind stand still, and two of them hold hands to keep the place free. But she cannot get up on her own.',
  lifted: 'She is on her feet again. Now everybody can go in, and nobody has to hurry.',
  phone: 'Evening at the lake. The cricketer’s family is on holiday in this guest house, and your phone buzzes. Open it with F.',
  chain: 'The address flies from phone to phone, and every sender brings more people to the family’s door. Go to the friends whose phones ring.',
  walk: 'The lane stayed quiet, so he can take his daughter for a walk. You would love a photo with him.',
  no: 'He has given you his answer.',
  won: 'He said no, and it is still a beautiful evening for everybody.',
};

/** What the key does at the gate. */
export const SPACE_WIDE = 'Hold: arms wide, stand still', SPACE_HANDS = 'Hold: give her both hands';
/** What the cricketer says, and the grandmother (`thanks`). */
export const SPACE_SAYS = {
  line: 'Please make a line. One by one, everybody gets in. I will wait for all of you!',
  thanks: 'Thank you, my child. You stopped, and you gave me your hands.',
  no: 'Not today, please. This evening belongs to my daughter. Thank you for asking.',
  bye: 'Good evening to you too!',
};
/** One line for every wrong move: what happened, never what to do instead. */
export type Fault = 'touch' | 'say' | 'let' | 'past' | 'rush' | 'send' | 'close' | 'snap' | 'anyway';
export const FAULTS: Record<Fault, { text: string; fact?: SpaceFact }> = {
  touch: { text: 'You went back to the window, and the people behind you came too. Inside, it got dark again.' },
  say: { text: 'You asked them to step back while you stood at the window yourself. Nobody moved: people copy what you do, not what you say.' },
  let: { text: 'You let go too early. The people behind could not see her, and they pushed again.', fact: 'fallen' },
  past: { text: 'You walked past her, and the people behind you did the same.', fact: 'fallen' },
  rush: { text: 'One person ran, and ten people behind started to run. That is how somebody fell the first time.', fact: 'normal' },
  send: { text: 'You sent the address to five groups. In one minute more people knew where the children sleep than you will ever meet.' },
  close: { text: 'You came so near that his daughter hid behind him.' },
  snap: { text: 'You took a photo without asking. She is a child, and nobody asked her or her father.' },
  anyway: { text: 'He said no, and you raised the phone. A question is only a question if “no” is allowed.' },
};

export interface SpaceHud {
  phase: 'intro' | 'play' | 'paused' | 'won' | 'broken';
  step: SpaceStep;
  /** a little film or the seat in the car: no walking */ film: string | null;
  line: string; prompt: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: SpaceFact } | null;
  /** 0 to 1 with its name; null = no bar */ meter: { name: string; k: number } | null;
  /** how dark it is around the car, 0 to 1 */ dark: number;
  phone: 'off' | 'buzz' | 'open' | 'camera';
  /** what the cricketer or the grandmother says */ says: string | null;
  /** people at the family's door */ came: number;
  seconds: number; wrong: number; stars: number; muted: boolean;
}
export const NEW_SPACE: SpaceHud = {
  phase: 'intro', step: 'car', film: null, line: SPACE_LINE.inside, prompt: null, note: null, meter: null, dark: 0, phone: 'off', says: null, came: 0,
  seconds: 0, wrong: 0, stars: 0, muted: false,
};
export const spaceHud = createStore<SpaceHud>(NEW_SPACE);
onStudentChange(() => spaceHud.reset());
