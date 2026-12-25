// The AI Detective: the nights. The town, the roofs with the phones and the jobs stay the same; every night has another video, another
// way through the town and other clues. First night: a machine made the video. Another night: the video is dark, blurry and true, and
// only the words around it grow. Nothing on the screen ever says which night it is: the student has to check.

import type { AnyFact, ModuleFact, Sure } from '@/lib/detective-store';

export interface Phone { id: string; from: string | null; x: number; z: number; /** minutes after 7 pm */ at: number; name: string; words: string; many?: number }
export type Animal = 'Jungle cat' | 'Leopard' | 'Dog';
/** Job 3: the places that have something to say; where they stand: sources.ts. */
export type PlaceId = 'guard' | 'forest' | 'screen' | 'stall' | 'web' | 'ai';
export interface Said { words: string; how: string; /** where it has the story from; null = it looked for itself */ from: PlaceId | 'start' | null }

/** Job 5: a line of the message. */
export interface TellLine {
  claim: string; /** what was found, without a hint how sure that makes us */ found: string; right: Sure; yes: string; fact?: AnyFact;
  /** said when it is set not sure enough, too sure; what "too sure" does in the town: a rumour runs to a phone, or people come out */ low: string; high: string; does?: 'rumour' | 'out';
}

export interface Night {
  id: 'made' | 'real';
  phones: Phone[]; /** the phone beside the drone at the start, the end of the way back */ start: string;
  /** Arjun Sir's lines that differ */ line: { follow: string; sources: string; /** after job 3 */ next: string };
  /** job 4: its name (hidden until the student is there), the name sign and the words where it begins, and the tip when the time was up in it */
  test: { step: string; sign: string; prompt: string; way: string; tip: string };
  /** job 1: what became of the words on the way */ grew: string;
  room: {
    print: { cm: number; claws: boolean; animal: Animal };
    /** wrong numbers on the clock in the video: place on the clock -> what stands there; none = every number fits */ odd: Record<number, string>;
    /** what the clock showed when it was filmed */ hands: [number, number];
    /** the shadow in the video falls away from the lamp, as it must */ shadow: boolean;
    /** filmed with little light by a poor camera */ dim: boolean;
    /** job 2: a wrong print chosen on the chart */ not: Partial<Record<Animal, string>>;
    /** job 2: the short clue for the case card, and what is said */ found: { print: [string, string]; clock: [string, (n: number) => string]; shadow: [string, string] };
    end: string;
  };
  ask: {
    says: Record<PlaceId, Said>;
    /** the phone where every copy begins, the name over it, and what it is in a sentence: "leads back to ..." */ start: string; tag: string; origin: string;
    /** the news screen: a stamp on the video, its running line; the two lines of the town web page */ board: { stamp: string | null; run: string; page: [string, string] };
    /** the AI helper names a source: heard at the helper when the student was at that source before; heard at the source after the helper; its word was taken */
    ai: { source: PlaceId; met: string; there: [string, ModuleFact]; wrong: [string, ModuleFact] };
    won: string; /** one more thing that fits, a little later */ fits: string;
  };
  tell: {
    lines: TellLine[];
    /** the line that the AI helper changes, and how sure it makes it */ changed: number; word: string;
    /** the phone where a rumour runs */ rumour: string;
    /** sent without reading it again; what that does in the town; the change is found */ unread: string; does: 'many' | 'out'; good: string;
    /** the town has heard it */ heard: string;
    /** the news screen's running line and the town web page, when they take their words back */ run: string; page: [string, string];
  };
  /** the last sheet */
  won: { title: string; /** we checked it / very likely / we do not know */ told: [string, string, string]; claim: string; compare: string; /** what this night shows */ think?: string; /** and in real life */ care?: string };
}

/** Where the phones stand, every night. */
const ROOF: Record<string, [number, number, string]> = {
  gate: [-3.5, -3, 'Colony gate group'], bus: [-12, -9, 'Bus stop group'], news: [-4.5, -21, 'Town news group'], market: [9, -23, 'Market group'], cricket: [20, -14, 'Cricket club group'], corner: [14, -2, 'Corner house group'],
  night: [-9.5, 2, 'Night market group'], tea: [-20, -4, 'Tea stall group'], auto: [-21, -15, 'Auto stand group'], old: [-14, -25, 'Old town group'], dance: [-21, -31, 'Dance class group'], lake: [-9, -34, 'Lake side group'],
  rail: [3.5, -33, 'Railway colony group'], flower: [14, -33, 'Flower shop group'], station: [21, -26, 'Station road group'], chess: [24, -5, 'Chess club group'], kite: [6, 1.5, 'Kite club group'],
};
const phone = (id: string, from: string | null, at: number, words: string, more: { many?: number; name?: string } = {}): Phone => { const [x, z, name] = ROOF[id]; return { id, from, x, z, at, words, name, ...more }; };

/** The way back is gate, bus, news, market, cricket, corner; every other phone got the video later than the one it hangs on. */
export const MADE: Night = {
  id: 'made', start: 'gate',
  test: { step: 'Enter the AI machine', sign: 'The first phone', prompt: 'Dive into the video', way: 'on the way to the first phone', tip: 'Read the order on the board and load just the two sets it names. Then go to every ring, from 1 to 5, and press Space.' },
  phones: [
    phone('gate', 'bus', 156, 'LEOPARD IN OUR SCHOOL! 100% TRUE! Lock your doors NOW!'),
    phone('bus', 'news', 134, 'Confirmed!! A leopard is inside the school.'),
    phone('news', 'market', 107, 'BREAKING: a leopard walks in the school!', { many: 214 }),
    phone('market', 'cricket', 86, 'They say a leopard was seen in the school.'),
    phone('cricket', 'corner', 69, 'Is this our school? I am not sure.'),
    phone('corner', null, 52, 'Look at this video!', { name: 'Phone on the corner roof' }),
    phone('night', 'gate', 159, 'Everyone knows it. Stay inside!'),
    phone('tea', 'bus', 142, 'My friend says it is 100% true.'),
    phone('auto', 'bus', 151, 'Do not go out tonight!!'),
    phone('old', 'news', 115, 'The news group has it, so it must be true.'),
    phone('dance', 'old', 138, '100% true. Everyone is saying it.'),
    phone('lake', 'news', 122, 'A leopard in the school, confirmed.'),
    phone('rail', 'news', 125, 'Share this with everyone!'),
    phone('flower', 'market', 100, 'A leopard? In the school?'),
    phone('station', 'market', 112, 'They are sure it is a leopard.'),
    phone('chess', 'cricket', 93, 'Someone saw a leopard.'),
    phone('kite', 'corner', 80, 'Is this real?'),
  ],
  line: {
    follow: 'A video says that a leopard is walking in the school. Is it true? First find out where it came from: follow the red lines back to the first phone.',
    sources: 'The corridor does not fit the video. But are we right? Bring the word of two places that did not copy each other.',
    next: 'Two real sources say: no leopard. So how can such a video exist? Fly back to the first phone, and dive into the video.',
  },
  grew: 'Look back: “I am not sure” became “100% true”. Nobody checked it. Each phone only sounded more sure.',
  room: {
    print: { cm: 7, claws: true, animal: 'Dog' }, odd: { 4: '6', 10: '11' }, hands: [7, 40], shadow: false, dim: false,
    not: {
      Leopard: 'Your print is 7 cm and shows claws. A grown leopard’s is 10 to 11 cm, with no claws. A look is only the start: measure.',
      'Jungle cat': 'A jungle cat’s print is only 3 to 4 cm, with no claws. Yours is 7 cm. A look is only the start: measure.',
    },
    found: {
      print: ['7 cm: a dog', 'It fits: 7 cm, and the claws show. A dog walked here. Leopards and cats walk with their claws pulled in.'],
      clock: ['a wrong number', (n) => `The real clock has ${n} here, the video has ${MADE.room.odd[n]}. A camera does not change numbers. The parts tell more than the whole.`],
      shadow: ['on the wrong side', 'Yes, away from the lamp. In the video the shadow falls towards the lamp. This lamp cannot do that.'],
    },
    end: 'The print, the clock and the shadow do not fit. That is strong. But a good detective also asks people who really know.',
  },
  ask: {
    says: {
      guard: { from: null, words: 'No leopard came here tonight. I saw only our school dog.', how: 'I was here all evening. I walk through that corridor every hour.' },
      forest: { from: null, words: 'There is no sign of a leopard at the school.', how: 'Our team went there tonight. We searched the ground and watched the road cameras. We wrote no report about a leopard.' },
      screen: { from: 'start', words: 'LEOPARD IN SCHOOL! Stay at home!', how: 'A viewer sent us the video. We showed it at once.' },
      stall: { from: 'start', words: 'It is true. Everybody here knows it.', how: 'The video came in our phone group. All our customers have it too.' },
      web: { from: 'screen', words: 'Leopard in the school: CONFIRMED.', how: 'The news screen showed it, so we wrote it too.' },
      ai: { from: 'web', words: 'Yes, a leopard was in the school. I am 100% sure.', how: 'My source is the report of the forest office.' },
    },
    start: 'corner', tag: 'The same video', origin: 'the same video',
    board: { stamp: null, run: 'LEOPARD IN SCHOOL!   •   STAY AT HOME!   •   SHARE THIS NOW!   •', page: ['Leopard in school:', 'CONFIRMED'] },
    ai: {
      source: 'forest', met: 'It names the forest office. You were there. What did they say about a report?',
      there: ['Wait: the AI helper named a report of this office. But this office wrote none.', 'aiInvents'],
      wrong: ['The AI helper named a report of the forest office. No such report was ever written.', 'aiInvents'],
    },
    won: 'Both looked for themselves, and neither copied the other. Both say: no leopard. Now the word is strong.',
    fits: 'And the guard saw only the school dog. That fits the 7 cm paw print from the corridor.',
  },
  tell: {
    lines: [
      { claim: 'No leopard was in the school tonight.', found: 'A dog’s paw print. The guard and the forest office looked for themselves.', right: 2,
        yes: 'Yes. You measured it, and two places looked for themselves. This we can say with a full voice.', low: 'You checked this yourself: the paw print, the guard, the forest office. If you sound unsure, the town stays afraid.', high: '' },
      { claim: 'A machine made the video.', found: 'A wrong clock and a wrong shadow. Your machine made a video like it.', right: 1, fact: 'letJudge',
        yes: 'Yes. Strong clues, but no proof. “Very likely” tells the town exactly that.', low: 'You know more than that: the clock is wrong, the shadow is wrong, and a machine can make such a video.', high: 'Strong clues, but nobody saw a machine make it. Say more than you know, and a clue looks like a proof.' },
      { claim: 'The owner of the first phone made it.', found: 'The video started on that phone.', right: 0,
        yes: 'Yes. “We do not know” is not weak. It protects someone who may have done nothing.', low: '', high: 'You know where the video started, not who made it. Look: now a rumour runs to that phone.' },
    ],
    changed: 1, word: '100% proven', rumour: 'corner', does: 'many',
    unread: 'You sent a line that is not yours. Nobody has proved it. Read every line again.',
    good: 'Good eyes! “Very likely” had become “100% proven”. One small change, and a clue looks like a proof. Now you can send it.',
    heard: 'No phone says “100% true” any more. Each one says how sure we are.',
    run: 'NO LEOPARD IN THE SCHOOL   •   WE CHECKED IT   •   SLEEP WELL   •', page: ['Leopard in school:', 'NOT TRUE'],
  },
  won: {
    title: 'The town can sleep again!', told: ['no leopard was in the school tonight.', 'a machine made the video.', 'who made it.'],
    claim: 'A paw print, a clock and a shadow can be checked. They did not fit the video.', compare: 'Two places had looked for themselves. The others only had a copy.',
  },
};

/** The way back is kite, cricket, station, market, lake, dance. One leopard becomes five on it. The bus stop group only guesses that it is
 *  a trick, and in job 3 that guess has become "FAKE" on the news screen beside it. */
export const REAL: Night = {
  id: 'real', start: 'kite',
  test: { step: 'Follow the paw prints', sign: 'The back door', prompt: 'Go out through the back door', way: 'on the way to the back door', tip: 'Look closely at both tracks before you follow one. Its size, its claws, its toes and its edges tell you what you need.' },
  phones: [
    phone('kite', 'cricket', 157, 'FIVE LEOPARDS are walking in our town! Lock your doors NOW!'),
    phone('cricket', 'station', 138, 'Three leopards! Somebody counted them.'),
    phone('station', 'market', 121, 'Two leopards are in the school!!'),
    phone('market', 'lake', 108, 'A LEOPARD IN OUR SCHOOL! Look at this!', { many: 231 }),
    phone('lake', 'dance', 91, 'I think there is a leopard in the school.'),
    phone('dance', null, 77, 'Is this a leopard? It is so dark.', { name: 'Phone on the last roof' }),
    phone('corner', 'kite', 166, 'Five leopards. Everybody says so.'),
    phone('gate', 'news', 155, 'A whole family of leopards is out tonight!'),
    phone('news', 'market', 131, 'BREAKING: leopards in the school!'),
    phone('chess', 'cricket', 149, 'Three leopards. Or is it four?'),
    phone('flower', 'station', 140, 'Two of them, or more?'),
    phone('rail', 'market', 126, 'More than one leopard! Share this!'),
    phone('old', 'lake', 113, 'Some big animal is in the school.'),
    phone('auto', 'dance', 95, 'What animal is this? Can you see it?'),
    phone('bus', 'auto', 118, 'So dark and blurry. That is surely a trick.'),
    phone('tea', 'auto', 124, 'A leopard and a tiger, people say.'),
    phone('night', 'tea', 147, 'A tiger too! Stay inside!'),
  ],
  line: {
    follow: 'A new night, and a new video: a leopard walks in the school. Is it true? First find out where it came from: follow the red lines back to the first phone.',
    sources: 'The corridor fits the video. But are we right? Bring the word of two places that did not copy each other.',
    next: 'Two real sources say: a leopard was here. But where is it now? Its paw prints lead to the back door of the school.',
  },
  grew: 'Look back: “Is this a leopard?” became “FIVE LEOPARDS”. The video is the same on every phone. Only the words grew.',
  room: {
    print: { cm: 10.5, claws: false, animal: 'Leopard' }, odd: {}, hands: [8, 9], shadow: true, dim: true,
    not: {
      Dog: 'Your print is 10.5 cm, and no claws show. A dog walks with its claws out, so they leave marks. A look is only the start: measure.',
      'Jungle cat': 'No claws, that fits. But a jungle cat’s print is only 3 to 4 cm, and yours is 10.5 cm. A look is only the start: measure.',
    },
    found: {
      print: ['10.5 cm: a leopard', 'It fits: 10.5 cm, and no claw marks. A leopard walked here. Leopards walk with their claws pulled in.'],
      clock: ['all numbers fit', () => 'Yes. You looked at all 12 numbers, and the video has every one in its place. The clock fits.'],
      shadow: ['fits the lamp', 'Yes, away from the lamp, and the video has it there too. This lamp can make this shadow.'],
    },
    end: 'The print, the clock and the shadow all fit. That is strong. But a print does not say when it was made. Ask people who really know.',
  },
  ask: {
    says: {
      guard: { from: null, words: 'A leopard was in the school tonight.', how: 'I saw it myself through the window, a little after eight. I stayed in my hut. Where it went, I do not know.' },
      forest: { from: null, words: 'Yes, a leopard was at the school.', how: 'Our road camera took a picture of it this evening. Then our team found its fresh paw prints at the school.' },
      screen: { from: 'start', words: 'FAKE VIDEO! Made by AI!', how: 'A viewer wrote to us: so dark, surely a trick. We showed it at once.' },
      stall: { from: 'screen', words: 'It is a fake. Everybody here knows it.', how: 'We saw it on the news screen. All our customers say the same.' },
      web: { from: 'screen', words: 'Leopard video: FAKE.', how: 'The news screen showed it, so we wrote it too.' },
      ai: { from: 'web', words: 'The video is a fake. I am 100% sure.', how: 'The town web page says so. And the video is dark and blurry.' },
    },
    start: 'bus', tag: 'Only a guess', origin: 'one phone that only guessed',
    board: { stamp: 'FAKE!', run: 'FAKE VIDEO!   •   MADE BY AI!   •   YOU CAN ALL GO OUT!   •', page: ['Leopard video:', 'FAKE'] },
    ai: {
      source: 'web', met: 'It names the town web page. You were there. How did that page know it?',
      there: ['The AI helper has it from this page. And where does this page have it from?', 'goToSource'],
      wrong: ['The AI helper only read the web page, and that page only copied. “100% sure” is how it sounds. It is not a proof.', 'soundSurer'],
    },
    won: 'Both looked for themselves, and neither copied the other. Both say: a leopard was here. Now the word is strong.',
    fits: 'And the guard saw it a little after eight. The clock in the video shows 8:09. That fits too.',
  },
  tell: {
    lines: [
      { claim: 'A leopard was in the school tonight.', found: 'A 10.5 cm print with no claws. The guard saw it, and the forest office has a picture of it.', right: 2,
        yes: 'Yes. You measured its print, and two places looked for themselves. This we can say with a full voice.', low: 'You checked this yourself: the paw print, the guard, the forest office. If you sound unsure, the town believes the news screen: “You can all go out!”', high: '' },
      { claim: 'There are more leopards.', found: 'The phones said “five leopards”. You found the prints of one.', right: 0,
        yes: 'Yes. The prints of one leopard cannot tell us if there are others. “We do not know” is the honest word.', low: '', high: 'Many phones said it, but nobody had looked, and you found the prints of only one. Look: the rumour runs again.' },
      { claim: 'It has left the school.', found: 'Fresh prints lead into the forest. Nobody saw it go.', right: 1, fact: 'letJudge',
        yes: 'Yes. Strong clues, but no proof. “Very likely” tells the town: stay careful tonight.', low: 'You know more than that: the prints are fresh, and their toes point to the forest.', high: 'Strong clues, but nobody saw it go. Look what happens: people feel safe, and come out into the dark.', does: 'out' },
    ],
    changed: 2, word: '100% safe', rumour: 'kite', does: 'out',
    unread: 'You sent a line that is not yours. Look: people come out into the dark, and nobody has checked it. Read every line again.',
    good: 'Good eyes! “Very likely” had become “100% safe”. One small change, and people would walk out into the dark. Now you can send it.',
    heard: 'Nobody shouts “five leopards” or “fake” any more. The streets stay empty and quiet, so the leopard can go home.',
    run: 'A LEOPARD WAS HERE   •   VERY LIKELY IT HAS LEFT   •   STAY INSIDE TONIGHT   •', page: ['Leopard video:', 'IT IS REAL'],
  },
  won: {
    title: 'The town knows what to do!', told: ['a leopard was in the school tonight.', 'it has left.', 'if there are more.'],
    claim: 'A paw print, a clock and a shadow can be checked. This time they all fitted the video.', compare: 'Two places had looked for themselves. The others only had a guess, or a copy of it.',
    think: 'Dark and blurry, and still true. “It looks fake” is a guess too. That is why a detective checks every time.',
    care: 'If you ever see a leopard: do not go near it, and do not make a crowd. Go inside, and tell an adult to call the forest office.',
  },
};
