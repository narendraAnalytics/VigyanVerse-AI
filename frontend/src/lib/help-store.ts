// Civic Sense, game 5 "Community Helper": its words and what the 3D engine shows on the screen (components/civic/help/). Best result =
// mission 11 in lib/cell-rescue-store.ts. Sign-in needed (owner). Everybody here is made up. Badges are set by backend/scripts/make-civic-facts.ts, never typed.
import { createStore } from './store';
import { onStudentChange } from './student-switch';
import sources from '@/components/civic/help/help-sources.json';

/** The key of the saved result: never renumber. */
export const HELP_GAME = 11;
export type HelpFact = keyof typeof sources;
export const helpBadge = (id: HelpFact): string => sources[id].name;

export type HelpStep = 'gran' | 'ramp' | 'bus' | 'gate' | 'papers';
export const HELP_STEPS: { id: HelpStep; text: string }[] = [
  { id: 'gran', text: 'Two heavy bags' }, { id: 'ramp', text: 'The way into the bank' }, { id: 'bus', text: 'The man with the white cane' }, { id: 'gate', text: 'Trouble at the school gate' }, { id: 'papers', text: 'On your way home' },
];
export const HELP_LINE = {
  gran: 'Good morning! This is your street. Somebody in front of you is carrying a lot today.', granWalk: 'Her door is the one before the bank. Go together.', granDoor: 'You are at her door.',
  ramp: 'A woman in a wheelchair has stopped in front of the bank. Go to her.', rampWork: 'Look at the ramp. What stands in the way, and whose is it?', rampUp: 'The ramp is free. Leave her the space she needs.',
  bus: 'A man with a white cane stands at the zebra crossing. He has been there for a while.', busLead: 'He holds your elbow and walks half a step behind you. The bus stop is further down the footpath.', busWait: 'He cannot read the numbers on the buses. You can.',
  gate: 'School is over. At the gate, three pupils have taken a new boy’s notebook. The others only look.', gateStand: 'He is not alone now. Watch the others.', gateBack: 'It is quiet at the gate, and the notebook is back.', gateGo: 'His teacher is in the school yard, behind the gate.',
  papers: 'Evening, and your school bag breaks open. Your project flies down the street!', end: 'This is one street, and these are its people.',
};
/** What the people say. */
export const HELP_SAYS = {
  granAsk: ['You', 'Can I help you, grandmother?'], gran: ['The grandmother', 'Yes, but only one bag, please. The other one has my eggs! And walk slowly with me.'], granSlow: ['The grandmother', 'Not so fast, my child. My knees are seventy-four years old.'], granBye: ['The grandmother', 'Thank you! You asked me first. Most people just pull.'],
  ladyAsk: ['You', 'Can I help you?'], lady: ['The woman', 'I don’t need a push, I drive myself. But the ramp is full of things. Can you help me there?'], owner: ['The scooter’s owner', 'Oh! That is a ramp? I only saw a free place. I will move it at once.'], ladyBye: ['The woman', 'Thank you. The rest I can do alone.'],
  guruAsk: ['You', 'Good morning, sir. Do you need any help?'], guru: ['The man', 'I don’t want to cross, everybody thinks that! I am looking for the bus stop. May I hold your elbow?'], guruStop: ['The man', 'Thank you. My bus is number 21. Will you tell me when it is here?'], bus8: ['The conductor', 'This is number 8, sir!'], guruBye: ['The man', 'Number 21, right on time. Good eyes, my friend!'],
  boyAsk: ['You', 'Are you all right? Shall I stay with you?'], boy: ['The new boy', 'Yes, please. Just stay here next to me.'], boyGo: ['The new boy', 'Will you come with me to our teacher?'], teacher: ['The teacher', 'It is good that you both came. This is not telling tales. I will talk to all of them today.'],
  guruBag: ['The man', 'Put the pages in here. I will hold the bag open for you.'],
  end: ['The grandmother', 'This time we did not even have to ask!'],
} as const satisfies Record<string, readonly [string, string]>;
/** One line for every wrong move: what happened, never what to do instead. */
export const HELP_FAULT = {
  gran: { text: 'You pulled at her bag. For a moment she thought somebody wanted to rob her.' }, ramp: { text: 'You pushed her chair, and she put on the brake. Not everybody in a wheelchair needs a push.', fact: 'askFirst' },
  bus: { text: 'You took his arm. He cannot see who is pulling at him, or where to.', fact: 'arm' }, gate: { text: 'You shouted at them. Now everybody shouts, and the new boy is still alone in the middle.' },
  hasty: { text: 'You asked, and then you did not wait for the answer.' }, bump: { text: 'You saw it, and he did not know. He walked right against it.' }, number: { text: 'That bus had another number. He walked to the door for nothing.' },
} as const satisfies Record<string, { text: string; fact?: HelpFact }>;
export const HELP_GOOD = {
  gran: { text: 'She chose what to give you. Help fits when the other person decides.' }, ramp: { text: 'A ramp must stay free of parked vehicles. For her it is the only way in.', fact: 'ramp' }, bus: { text: 'He holds you, you do not hold him. So he feels every turn and every step.', fact: 'elbow' },
  gate: { text: 'You did not fight. You stood there, and that made it easy for the others to come too.' }, teacher: { text: 'A school must have a safe way to report bullying, also for those who only saw it.', fact: 'bystander' },
} as const satisfies Record<string, { text: string; fact?: HelpFact }>;

export interface HelpHud {
  phase: 'intro' | 'play' | 'paused' | 'won' | 'broken'; step: HelpStep; /** a scene without walking */ film: string | null; line: string;
  /** what Space and F do here */ a: string | null; b: string | null;
  note: { id: number; tone: 'good' | 'wrong' | 'info'; text: string; fact?: HelpFact } | null; says: readonly [string, string] | null; /** he has asked and nobody has answered yet */ waiting: boolean;
  meter: { name: string; k: number } | null; seconds: number; /** touched before he asked */ touched: number; /** asked and did not wait */ hasty: number; stars: number; muted: boolean;
}
export const NEW_HELP: HelpHud = { phase: 'intro', step: 'gran', film: null, line: HELP_LINE.gran, a: null, b: null, note: null, says: null, waiting: false, meter: null, seconds: 0, touched: 0, hasty: 0, stars: 0, muted: false };
export const helpHud = createStore<HelpHud>(NEW_HELP);
onStudentChange(() => helpHud.reset());
