// Bindu's Class: record Bindu's free voices ONCE (owner 2026-12-01) with Bulbul (voice-speak's voice) and store them in
// the PUBLIC `explainers` bucket, where the app plays them for free (frontend/src/lib/class-store.ts):
//   class/welcome.mp3                     first visit (any time of day)
//   class/greet-<morning|afternoon|evening>.mp3
//   class/q/<section no>.mp3              "Please explain <topic> to the class, in your own words."
//   class/l/<section no>.mp3              chapter lessons (2026-12-02): Bindu TEACHES the part (class_key_points.lesson)
//   class/r/<section no>.mp3              "Let me explain it another way." (class_key_points.reteach)
//   class/ch/<chapter no>-intro|recap.mp3 the chapter's opening and closing lines (class_chapters)
// A line whose TEXT changed since it was recorded is recorded again (a manifest of text hashes is kept on this PC);
// --redo <key,key> forces named files (e.g. recordings made before the manifest existed).
// Names are not spoken (a per-name voice would cost money on every visit); the chalkboard shows the name.
// About Rs 1 per 1,000 characters. Usage (in backend/): npx tsx scripts/make-class-voices.ts [--force] [--dry-run]
import { adminClient } from './admin.ts';
import { createClient } from '@supabase/supabase-js';
import { speak } from '../src/shared/speech.ts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { compressVoice } from './voice-compress.ts';
import { HEAD_TEACHER, TEACHERS, teacherForSubject } from '../src/shared/class-teachers.ts';

// Every recording is kept on this PC first and reused, so a failed upload never pays for the same voice twice.
const CACHE = join(tmpdir(), 'vv-class-voices');
mkdirSync(CACHE, { recursive: true });

const FORCE = process.argv.includes('--force');
const REDO = new Set(process.argv.includes('--redo') ? process.argv[process.argv.indexOf('--redo') + 1].split(',') : []);
const MANIFEST = join(CACHE, 'manifest.json');
const manifest: Record<string, string> = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
const hashOf = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 12);
const DRY = process.argv.includes('--dry-run');
const url = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY missing');
const storage = createClient(url, secret, { auth: { persistSession: false } }).storage.from('explainers');
const db = adminClient().database;

const INTRO = 'Welcome to the VigyanVerse Online Class! We teach you section by section, and then you tell us what you understood.';
/** voice = a teacher's Bulbul voice (default: Bindu, the head teacher). */
const lines: { key: string; text: string; voice?: string }[] = [
  { key: 'class/welcome.mp3', text: `Hello, class! ${INTRO} Ask me any doubt. There are no marks here, only learning together.` },
  { key: 'class/greet-morning.mp3', text: `Good morning, class! ${INTRO}` },
  { key: 'class/greet-afternoon.mp3', text: `Good afternoon, class! ${INTRO}` },
  { key: 'class/greet-evening.mp3', text: `Good evening, class! ${INTRO}` },
  // After 4 dots (owner 2026-12-01: ask first, a friendly chat, not an exam) and at the end of the class.
  { key: 'class/deeper.mp3', text: 'Excellent! You explained it very well. Shall we talk a little more about it? I will ask you three easy questions. No marks, just to make you more confident. Or we can move to the next section.' },
  { key: 'class/finish.mp3', text: 'Great class today! You worked really hard. Your notebook keeps everything you explained. See you next time!' },
  // Class talk (owner 2026-12-01: a real to-and-fro, never silent). The texts match frontend/src/lib/class-store.ts.
  { key: 'class/letmesee.mp3', text: 'Hmm, let me see what you wrote.' },
  { key: 'class/takeyourtime.mp3', text: 'Good! Take your time. Fix the red marks, then tap Check again.' },
  { key: 'class/moveon.mp3', text: 'Great, let us move on!' },
  { key: 'class/continue.mp3', text: 'Welcome back! Let us continue where we stopped. Your notebook page is open. Take your time, and tap Check when you are ready.' },
  { key: 'class/firstq.mp3', text: 'Wonderful! Here comes the first question.' },
  { key: 'class/nudge1.mp3', text: 'Take your time, I am here. If you are stuck, look at the board or your NCERT book, and tell me when you are ready.' },
  { key: 'class/nudge2.mp3', text: 'Still thinking? That is fine! You can keep going, try another section, or finish the class for today.' },
  // Chapter lessons (owner 2026-12-02). Texts match PAUSE_LINE, ALREADY_LINE, NOTYET_LINE, NEXTPART_LINE in class-store.ts.
  { key: 'class/pause.mp3', text: 'Let us pause here. Your place is saved. Top up your credits, and we will continue right from here.' },
  { key: 'class/already.mp3', text: 'You already explained this one very well. Shall we explain it again, or skip to the next section?' },
  { key: 'class/notyet.mp3', text: 'That is okay, we can come back to it later. Let us move on!' },
  { key: 'class/nextpart.mp3', text: 'Well done! On to the next section.' },
  // Bindu teaches (owner 2026-12-02). Texts match DOUBTS_LINE, UNDERSTOOD_LINE, QUESTIONS_LINE, ONEMORE_LINE,
  // LEARNED_LINE, LEARNED_TOGETHER_LINE in class-store.ts.
  { key: 'class/doubts.mp3', text: 'Do you have any doubts? Ask me anything about this section. If it is all clear, just tell me, and we will go on.' },
  { key: 'class/tellme.mp3', text: 'Now tell me, in your own words: what did you understand from this section? Just speak, like you are telling a friend.' },
  { key: 'class/twoq.mp3', text: 'Very nice! Now two quick questions. No marks, just to see how well it went in.' },
  { key: 'class/onemore.mp3', text: 'Now, one more question.' },
  { key: 'class/learned.mp3', text: 'Wonderful! You have understood this section. Here is your gold star!' },
  // "Stop here" (owner 2026-12-02). Texts match STOPPED_LINE and WELCOME_BACK_LINE in class-store.ts.
  { key: 'class/stopped.mp3', text: 'Of course! I have saved our place. Come back any time, and we will continue right from here.' },
  { key: 'class/welcomeback.mp3', text: 'Welcome back! Let us continue right where we stopped.' },
  // Quick recall (owner 2026-12-02). Text matches RECALL_LINE in class-store.ts.
  { key: 'class/recall.mp3', text: 'Before today’s lesson, a quick recall from what you learned earlier. Just one or two questions.' },
  { key: 'class/learnedtogether.mp3', text: 'Well done for sticking with it! We learned this section together. Here is your star!' },
];

// Teachers (owner 2026-12-02: 2 female + 1 male): the lesson-time lines again in Arjun's and Tulsi's voices.
const HEAD_ONLY = new Set(['class/welcome.mp3', 'class/greet-morning.mp3', 'class/greet-afternoon.mp3', 'class/greet-evening.mp3', 'class/finish.mp3']);
const SUBJECT_NAME: Record<string, string> = { physics: 'Physics', chemistry: 'Chemistry', biology: 'Biology' };
for (const [subject, t] of Object.entries(TEACHERS)) {
  lines.push({ key: `class/t/${t.id}/hello.mp3`, voice: t.voice, text: `Hello! I am ${t.name}, your ${SUBJECT_NAME[subject]} teacher. Let us begin.` });
  if (t.id === HEAD_TEACHER.id) continue;
  for (const l of lines.filter((x) => x.key.startsWith('class/') && x.key.split('/').length === 2 && !HEAD_ONLY.has(x.key))) {
    lines.push({ key: `class/t/${t.id}/${l.key.slice('class/'.length)}`, text: l.text, voice: t.voice });
  }
}

const { data: topics, error } = await db.from('class_key_points').select('section_no, title, chapters(subject_code)').order('sort');
if (error) throw new Error('topics query failed');
const voiceOf = (row: { chapters?: { subject_code: string } | null }) => teacherForSubject(row.chapters?.subject_code).voice;
for (const t of (topics ?? []) as unknown as { section_no: string; title: string; chapters: { subject_code: string } | null }[]) {
  const name = t.title.replace(/^\d+(\.\d+)*\s+/, '').replace(/[—–]/g, ',').trim();
  // A heading that is a question ("How do Acids ... React with Metals?") is asked as it is.
  const text = name.endsWith('?') ? `Tell the class: ${name[0].toLowerCase()}${name.slice(1)}` : `Please explain ${name} to the class.`;
  lines.push({ key: `class/q/${t.section_no}.mp3`, text, voice: voiceOf(t) });
}

// Chapter lessons + chapter intro / recap (only those saved by scripts/make-class-lessons.ts --save).
const { data: lessons, error: bErr } = await db.from('class_key_points').select('section_no, lesson, reteach, chapters(subject_code)').not('lesson', 'is', null);
if (bErr) throw new Error('lessons query failed');
for (const b of (lessons ?? []) as unknown as { section_no: string; lesson: string; reteach: string | null; chapters: { subject_code: string } | null }[]) {
  lines.push({ key: `class/l/${b.section_no}.mp3`, text: b.lesson, voice: voiceOf(b) });
  if (b.reteach) lines.push({ key: `class/r/${b.section_no}.mp3`, text: b.reteach, voice: voiceOf(b) });
}
const { data: chLines, error: cErr } = await db.from('class_chapters').select('intro, recap, chapters(number, subject_code)');
if (cErr) throw new Error('class_chapters query failed');
for (const c of (chLines ?? []) as unknown as { intro: string; recap: string; chapters: { number: number; subject_code: string } | null }[]) {
  if (!c.chapters) continue;
  const voice = teacherForSubject(c.chapters.subject_code).voice;
  lines.push({ key: `class/ch/${c.chapters.number}-intro.mp3`, text: c.intro, voice });
  lines.push({ key: `class/ch/${c.chapters.number}-recap.mp3`, text: c.recap, voice });
}

/**
 * Lessons are longer than one speech request should be: record sentence chunks of at most 800 characters and join
 * the MP3s (MP3 frames play back to back), with a longer timeout than the app's 10 s.
 */
async function speakLong(text: string, speaker: string): Promise<Buffer> {
  const sentences = text.match(/[^.!?]+[.!?]+["')]*\s*/g) ?? [text];
  const chunks: string[] = [];
  for (const sentence of sentences) {
    const last = chunks.length - 1;
    if (last >= 0 && chunks[last].length + sentence.length <= 800) chunks[last] += sentence;
    else chunks.push(sentence);
  }
  const parts: Buffer[] = [];
  for (const c of chunks) parts.push(Buffer.from((await speak(c.trim(), 'en', { timeoutMs: 60_000, speaker })).audioBase64, 'base64'));
  // 40 kbps mono (voice-compress.ts): about 3x smaller downloads for students, same voice.
  return compressVoice(Buffer.concat(parts));
}

const existing = new Set<string>();
if (!FORCE) {
  for (const folder of ['class', 'class/q', 'class/l', 'class/r', 'class/ch', ...Object.values(TEACHERS).map((t) => `class/t/${t.id}`)]) {
    const { data } = await storage.list(folder, { limit: 1000 });
    for (const f of data ?? []) existing.add(`${folder}/${f.name}`);
  }
}

let chars = 0, made = 0;
for (const l of lines) {
  const voice = l.voice ?? HEAD_TEACHER.voice;
  // Bindu's lines keep their old hash (text only); another teacher's voice is part of the hash.
  const h = voice === HEAD_TEACHER.voice ? hashOf(l.text) : hashOf(`${voice}|${l.text}`);
  // Skip a file that is there with the same text + voice. Files recorded before the manifest existed were all Bindu's
  // voice: they count as current only when this line is Bindu's (others are recorded again in the new voice).
  const known = manifest[l.key] ?? (voice === HEAD_TEACHER.voice ? h : null);
  if (existing.has(l.key) && !REDO.has(l.key) && known === h) continue;
  chars += l.text.length;
  if (DRY) { console.log(`${l.key}: ${l.text}`); made++; continue; }
  const cached = join(CACHE, `${l.key.split('/').join('__')}.${h}`);
  let bytes: Buffer;
  if (existsSync(cached)) bytes = readFileSync(cached);
  else {
    bytes = await speakLong(l.text, voice);
    writeFileSync(cached, bytes);
  }
  const { error: upErr } = await storage.upload(l.key, bytes, { contentType: 'audio/mpeg', upsert: true, cacheControl: '86400' });
  if (upErr) console.log(`UPLOAD FAILED ${l.key}: ${upErr.message}`);
  else { made++; manifest[l.key] = h; writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1)); }
}
console.log(`${DRY ? 'would make' : 'made'} ${made} file(s), ${chars} characters, about Rs ${(chars / 1000).toFixed(2)}`);
