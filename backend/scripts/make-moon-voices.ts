// Lunar Mission: record Bindu Ma'am's Moon lesson ONCE (owner 2026-12-26) in her class voice, from the approved words in
// frontend/src/lib/moon-lesson.ts, into frontend/public/games/moon/voice-<n>.mp3. No AI calls while students play.
// A part that is already recorded is skipped; --redo 3,5 records those parts again. About Rs 1 per 1,000 characters.
// Usage (in backend/): npx tsx --env-file=.env scripts/make-moon-voices.ts [--redo 3,5] [--dry-run]
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MOON_LESSON, lessonText } from '../../frontend/src/lib/moon-lesson.ts';
import { HEAD_TEACHER } from '../src/shared/class-teachers.ts';
import { speak } from '../src/shared/speech.ts';
import { compressVoice } from './voice-compress.ts';

const at = process.argv.indexOf('--redo');
const redo = new Set(at > 0 ? process.argv[at + 1].split(',').map(Number) : []);
const dry = process.argv.includes('--dry-run');
let chars = 0, cost = 0;
for (const [i, part] of MOON_LESSON.entries()) {
  const file = fileURLToPath(new URL(`../../frontend/public/games/moon/voice-${i + 1}.mp3`, import.meta.url));
  if (existsSync(file) && !redo.has(i + 1)) { console.log(`${i + 1} already recorded`); continue; }
  // "Chandrayaan-3" is read letter by letter (C, H, A, N ...); "Chandrayaan 3" is said as one word (heard back 2026-12-26)
  const text = lessonText(part).replace(/(Chandrayaan)-(\d)/g, '$1 $2');
  chars += text.length;
  if (dry) { console.log(`${i + 1} ${part.title}: ${text.length} characters`); continue; }
  const said = await speak(text, 'en', { timeoutMs: 40_000, speaker: HEAD_TEACHER.voice });
  const raw = Buffer.from(said.audioBase64, 'base64');
  writeFileSync(file, raw); // paid for: keep it even if making it smaller fails
  const small = compressVoice(raw);
  writeFileSync(file, small);
  cost += said.costInr;
  console.log(`${i + 1} ${part.title}: ${Math.round(small.length / 1024)} KB, about ${(small.length * 8 / 40_000).toFixed(1)} s`);
}
console.log(`${chars} characters, about Rs ${cost.toFixed(2)}`);
