// "Ride with Bindu Ma'am": the voice lesson on the Moon (Lunar Mission). The words were approved by the owner on 2026-12-26
// and checked with ISRO / NASA. The voice (public/games/moon/voice-<n>.mp3) is recorded from THESE words with
// backend/scripts/make-moon-voices.ts: change a word here = record that part again and set its times again.
export interface LessonPart {
  title: string;
  /** what the small 3D picture shows; "model" where it stands for a real machine */
  shows: string | null;
  /** the second at which she starts these words, and the words */
  lines: readonly (readonly [number, string])[];
}

export const MOON_LESSON: readonly LessonPart[] = [
  { title: 'Welcome to the Moon', shows: null, lines: [[0, 'Welcome to the Moon! I am Bindu, your AI teacher.'], [3.4, 'You are about three lakh eighty-four thousand kilometres from home.'], [8.1, 'Look up. That blue ball is our Earth.'], [10.9, 'Walk, jump or drive, and I will tell you the story of the Moon.']] },
  { title: 'Why the sky is black', shows: null, lines: [[0, 'It is daytime here, but the sky is black.'], [3.1, 'On Earth, air scatters sunlight, and blue light scatters the most.'], [7.7, 'So our sky looks blue.'], [9.9, 'The Moon has almost no air, so there is almost nothing to scatter the light.']] },
  { title: 'Craters', shows: 'How a crater is made', lines: [[0, 'See these round holes? They are craters.'], [2.7, 'Rocks from space hit the Moon very fast and made them.'], [6.6, 'There is no wind or rain here to wipe them away.'], [10.6, 'Your footprints can also stay for a very long time.']] },
  { title: 'The weak pull of the Moon', shows: 'Hammer and feather', lines: [[0, 'The Moon pulls you about six times less than the Earth. That is why you jump so high.'], [6.2, 'In 1971, an astronaut dropped a hammer and a feather here together.'], [12.3, 'Both reached the ground at the same time, because there was no air to slow the feather.']] },
  { title: 'Chandrayaan-1', shows: 'Chandrayaan-1 · model', lines: [[0, 'Now, India\'s story. In 2008, India sent its first mission to the Moon, Chandrayaan-1.'], [7.2, 'It carried instruments from India and other countries.'], [11.2, 'One of them, made by NASA, helped to find water molecules on the Moon.']] },
  { title: 'Chandrayaan-2', shows: 'Chandrayaan-2 orbiter · model', lines: [[0, 'In 2019 came Chandrayaan-2.'], [3, 'Its lander lost contact close to the ground and landed too hard.'], [7.9, 'But its orbiter kept working around the Moon.'], [10.95, 'Our scientists learned from this, and tried again.']] },
  { title: 'Chandrayaan-3', shows: 'Vikram and Pragyan · model', lines: [[0, 'On 23 August 2023, Chandrayaan-3 landed safely near the south pole of the Moon.'], [7.3, 'The lander is Vikram, and the small rover is Pragyan.'], [11.1, 'The landing place is named Shiv Shakti.']] },
  { title: 'What we found', shows: 'Vikram\'s soil thermometer · model', lines: [[0, 'Vikram also carried a thermometer for the Moon\'s soil.'], [4.05, 'In the daytime, the ground there reached about 82 degrees Celsius.'], [8.7, 'Now you know the Moon. Your missions are waiting for you!']] },
];

/** All words of a part, as they are spoken. */
export const lessonText = (p: LessonPart): string => p.lines.map((l) => l[1]).join(' ');
export const lessonVoice = (i: number): string => `/games/moon/voice-${i + 1}.mp3`;
