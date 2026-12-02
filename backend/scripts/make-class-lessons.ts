// Bindu's Class chapter lessons (owner 2026-12-02: an online school; Bindu TEACHES each part first). For every part:
//   lesson   the teaching, ~60-90 s spoken, starts with a short link to the part before
//   reteach  "Let me explain it another way." with a different everyday example (said when it is not understood yet)
//   board    3-5 short chalk notes written on the board while she speaks
// and per chapter an intro (start) and a recap (end). Made ONCE, offline, in three checks (owner: "take help of the
// other model, make it perfect"):
//   1. WRITER   Sarvam 105B (route class_lessons), from the VERIFIED key points + NCERT quotes only;
//   2. CODE     lessonLineProblem (length, ending, no page / section numbers, no markup, formulas said in words);
//   3. REVIEWER GLM 5.3 (route class_review, another model family): every fact supported, every key point taught,
//               simple friendly English, chalk notes match. Rejected -> rewritten with the reasons (up to 2 rounds).
//               Still rejected -> NOT saved (the part keeps the older "explain it to the class" flow) and listed.
// The owner reads every line before anything is saved or recorded:
//   npx tsx scripts/make-class-lessons.ts --only <chapter no> [--part <section no>]   make + check -> review file
//   npx tsx scripts/make-class-lessons.ts --save [--only <chapter no>]               save the REVIEWED lines (no model call)
// Review file + cache: <OS temp>/vv-class-lessons/ (paths printed). Then record: scripts/make-class-voices.ts.
import { adminClient } from './admin.ts';
import { z } from 'zod';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractJson } from '../src/agents/kit.ts';
import { chat } from '../src/shared/llm.ts';
import { parsePoints } from '../src/shared/class-entry.ts';
import { lessonLineProblem, lessonTemplates } from '../src/shared/class-topics.ts';
import type { KeyPoint } from '../src/agents/class-check.ts';

const args = process.argv.slice(2);
const SAVE = args.includes('--save');
const ONLY = args.includes('--only') ? Number(args[args.indexOf('--only') + 1]) : undefined;
const PART = args.includes('--section') ? args[args.indexOf('--section') + 1] : undefined;
// Model contest (owner 2026-12-02): --writer <model> tries another Token Factory model as the Lesson Writer (the
// reviewer stays GLM 5.3); its lines go to their own cache / review file, never mixed with the real ones.
const WRITER = args.includes('--writer') ? args[args.indexOf('--writer') + 1] : undefined;
// --recheck <model>: a SECOND reviewer of another family re-reviews the saved lines of --writer (bias check: a GLM
// reviewer could favour GLM-written lessons). Prints pass / fail per part; changes nothing.
const RECHECK = args.includes('--recheck') ? args[args.indexOf('--recheck') + 1] : undefined;
const WRITER_EFFORT: Record<string, 'none' | 'low' | null> = { 'sarvam-105b': 'none', 'deepseekv4.1-flash-1017': 'none', 'glm5.3-flash': 'low' };
const DIR = join(tmpdir(), 'vv-class-lessons');
mkdirSync(DIR, { recursive: true });
const CACHE = join(DIR, WRITER ? `lines-${WRITER}.json` : 'lines.json');
const REVIEW = join(DIR, WRITER ? `review-${WRITER}.txt` : 'review.txt');
const db = adminClient().database;

interface Section { id: string; section_no: string; title: string; points: KeyPoint[] }
interface PartLines { lesson: string; reteach: string; board: string[]; how: string }
interface ChapterLines {
  chapter_id: string; number: number; subject: string; title: string;
  intro: string; recap: string; how: Record<string, string>;
  /** By class_key_points id. Missing = not accepted (the part keeps the older flow). */
  parts: Record<string, PartLines>;
}
const plain = (title: string) => title.replace(/^\d+(\.\d+)*\s+/, '').replace(/\s+/g, ' ').trim();
const tidy = (t: unknown) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim() : '');
const all: Record<string, ChapterLines> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};

// ---------------------------------------------------------------------------------------------------------------
// --save: the reviewed lines go to the database exactly as the owner read them (no model call).
// ---------------------------------------------------------------------------------------------------------------
if (SAVE) {
  if (!Object.keys(all).length) throw new Error(`no reviewed lines at ${CACHE}: run without --save first`);
  let chapters = 0, parts = 0, failed = 0;
  for (const ch of Object.values(all)) {
    if (ONLY !== undefined && ch.number !== ONLY) continue;
    const c = await db.from('class_chapters').upsert([{ chapter_id: ch.chapter_id, intro: ch.intro, recap: ch.recap, updated_at: new Date().toISOString() }], { onConflict: 'chapter_id' });
    if (c.error) { failed++; console.log(`Ch ${ch.number}: SAVE FAILED ${c.error.message}`); continue; }
    chapters++;
    for (const [id, p] of Object.entries(ch.parts)) {
      const r = await db.from('class_key_points').update({ lesson: p.lesson, reteach: p.reteach, board: p.board }).eq('id', id);
      if (r.error) { failed++; console.log(`  section ${id}: SAVE FAILED ${r.error.message}`); } else parts++;
    }
  }
  console.log(`saved ${chapters} chapter(s), ${parts} section(s), ${failed} failure(s)`);
  process.exit(failed ? 1 : 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------------------------------------------
const TEACHER = [
  'You are Bindu, a warm, cheerful science teacher in an Indian Class 10 classroom (CBSE, NCERT textbook). You are',
  'teaching ONE section of a chapter to one student, spoken aloud (your words will be turned into your voice).',
  'Reply with JSON only: {"lesson":"...","reteach":"...","board":["...","..."]}',
  '- "lesson": 110 to 180 words. The FIRST sentence links to the section before ("We just saw ...", or for the first section',
  '  of the chapter, start the chapter warmly). Then teach EVERY key point given, in order, in simple words, with one',
  '  everyday Indian example where it helps. Short sentences. Talk to the student as "you". End with a one-line',
  '  summary sentence. Do NOT ask the student questions (I ask them after the lesson).',
  '- "reteach": 60 to 120 words. Start with "Let me explain it another way." Teach the same main ideas again with a',
  '  DIFFERENT everyday example (scientifically correct, simple), then a one-line summary.',
  '- "board": 3 to 5 short chalk notes (at most 8 words each) that sum up the section, in order. Formulas, arrows and',
  '  equations ARE fine on the board (e.g. "2Mg + O2 → 2MgO").',
  'Rules for "lesson" and "reteach": use ONLY the facts in the key points and quotes (plus simple, correct everyday',
  'examples); say formulas and equations in WORDS ("magnesium and oxygen give magnesium oxide"), never symbols or',
  'numbers stuck to letters; no page, section, figure or activity numbers; no markdown, no emojis, no names.',
].join('\n');
const LessonReply = z.object({ lesson: z.string(), reteach: z.string(), board: z.array(z.string()).min(1).max(8) });

const CHAPTER = [
  'You are Bindu, a warm, cheerful science teacher in an Indian Class 10 classroom (CBSE, NCERT). Write two spoken',
  'lines for a whole chapter that you will teach section by section. Reply with JSON only: {"intro":"...","recap":"..."}',
  '- "intro": 2 sentences, 25 to 45 words: what the chapter is about in everyday life, then that you will teach it',
  '  section by section and after each section the student tells you what they understood.',
  '- "recap": 2 or 3 sentences, 30 to 60 words, said after the last section: the chapter\'s big ideas using ONLY the key',
  '  points given, then a warm well done.',
  'Simple Class 10 English, no page / section numbers, no names, no emojis, no markdown, formulas in words.',
].join('\n');
const ChapterReply = z.object({ intro: z.string(), recap: z.string() });

const REVIEWER = [
  'You are a strict reviewer of a Class 10 science teacher\'s spoken lesson (CBSE, NCERT). You get the NCERT key points',
  'with their exact textbook quotes, and the teacher\'s text. For EACH item decide ok or not. NOT ok when it:',
  '1. states a science fact that is wrong, or that the key points / quotes do not support (simple everyday examples',
  '   are allowed when they are scientifically correct and do not contradict NCERT);',
  '2. is a LESSON that leaves out a key point (it must teach EVERY key point), or a RETEACH that leaves out the main idea;',
  '3. is not simple English a 15-year-old Indian student understands, or is unkind / boring;',
  '4. mentions a page, section, figure or activity number;',
  '5. is a BOARD (chalk notes) that is wrong or does not match the lesson.',
  'Reply with JSON only: {"reviews":[{"key":"<key>","ok":true|false,"problem":"<short reason, empty when ok>"}]}',
].join('\n');
const ReviewReply = z.object({ reviews: z.array(z.object({ key: z.string(), ok: z.boolean(), problem: z.string().optional().default('') })) });

let cost = 0;
async function ask<T>(task: 'class_lessons' | 'class_review', system: string, user: string, schema: z.ZodType<T>): Promise<T | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await chat(task, [{ role: 'system', content: system }, { role: 'user', content: user }],
        task === 'class_lessons' && WRITER ? { model: WRITER, reasoningEffort: WRITER_EFFORT[WRITER] ?? null }
          : task === 'class_review' && RECHECK ? { model: RECHECK, reasoningEffort: WRITER_EFFORT[RECHECK] ?? null } : {});
      cost += r.costInr;
      const parsed = schema.safeParse(extractJson(r.content));
      if (parsed.success) return parsed.data;
      console.log(`  (${task}: reply was not the expected JSON, try ${attempt})`);
    } catch (e) {
      console.log(`  (${task} failed, try ${attempt}: ${e instanceof Error ? e.message.slice(0, 120) : 'unknown'})`);
    }
  }
  return null;
}

const pointsText = (s: Section) => s.points.map((p) => `   - ${p.point}  [NCERT: "${p.quote}"]`).join('\n');
const partBrief = (chapterTitle: string, s: Section, before: Section | null) =>
  `CHAPTER: ${chapterTitle}\nPART BEFORE: ${before ? plain(before.title) : '(none: this is the first section of the chapter)'}\nTHIS PART: ${plain(s.title)}\n\nKEY POINTS of this section (teach every one), with the NCERT text:\n${pointsText(s)}`;

/** Code checks for a part. */
function partProblems(p: { lesson: string; reteach: string; board: string[] }): Record<string, string> {
  const out: Record<string, string> = {};
  const l = lessonLineProblem(p.lesson, 'lesson'); if (l) out.lesson = `code: ${l}`;
  const r = lessonLineProblem(p.reteach, 'reteach'); if (r) out.reteach = `code: ${r}`;
  else if (!/^let me explain it another way/i.test(p.reteach)) out.reteach = 'code: must start with "Let me explain it another way."';
  if (p.board.length < 3 || p.board.length > 5) out.board = 'code: 3 to 5 chalk notes';
  else { const bad = p.board.map((b) => lessonLineProblem(b, 'board')).find(Boolean); if (bad) out.board = `code: ${bad}`; }
  return out;
}

async function reviewPart(brief: string, p: { lesson: string; reteach: string; board: string[] }, keys: string[]): Promise<Record<string, string>> {
  if (!keys.length) return {};
  const items = keys.map((k) => `key: ${k}\n${k.toUpperCase()}: ${k === 'board' ? p.board.join(' | ') : p[k as 'lesson' | 'reteach']}`).join('\n\n');
  const r = await ask('class_review', REVIEWER, `${brief}\n\nITEMS TO REVIEW:\n\n${items}`, ReviewReply);
  if (!r) return Object.fromEntries(keys.map((k) => [k, 'reviewer did not answer']));
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = r.reviews.find((x) => x.key === k);
    if (!v) out[k] = 'reviewer skipped it'; else if (!v.ok) out[k] = v.problem || 'rejected';
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Make + check
// ---------------------------------------------------------------------------------------------------------------
const chaptersRes = await db.from('chapters').select('id, number, title_en, subject_code').order('number');
if (chaptersRes.error) throw new Error('chapters query failed');
const topicsRes = await db.from('class_key_points').select('id, chapter_id, section_no, title, points, sort').order('sort');
if (topicsRes.error) throw new Error('topics query failed');
const chapters = (chaptersRes.data ?? []) as { id: string; number: number; title_en: string; subject_code: string }[];
const topics = (topicsRes.data ?? []) as { id: string; chapter_id: string; section_no: string; title: string; points: unknown }[];
const tally = { first: 0, rewrite: 0, notSaved: 0 };

if (RECHECK) {
  let pass = 0, fail = 0;
  for (const ch of Object.values(all)) {
    if (ONLY !== undefined && ch.number !== ONLY) continue;
    const sections: Section[] = topics.filter((t) => t.chapter_id === ch.chapter_id)
      .map((t) => ({ id: t.id, section_no: t.section_no, title: t.title, points: parsePoints(t.points) ?? [] }));
    for (const [i, sec] of sections.entries()) {
      const p = ch.parts[sec.id];
      if (!p) continue;
      const r = await reviewPart(partBrief(ch.title, sec, sections[i - 1] ?? null), p, ['lesson', 'reteach', 'board']);
      if (Object.keys(r).length) { fail++; console.log(`  FAIL ${sec.section_no}: ${Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(' | ')}`); }
      else { pass++; console.log(`  pass ${sec.section_no}`); }
    }
  }
  console.log(`recheck by ${RECHECK}: pass ${pass}, fail ${fail} | cost Rs ${cost.toFixed(3)}`);
  process.exit(0);
}

for (const ch of chapters) {
  if (ONLY !== undefined && ch.number !== ONLY) continue;
  const sections: Section[] = topics.filter((t) => t.chapter_id === ch.id)
    .map((t) => ({ id: t.id, section_no: t.section_no, title: t.title, points: parsePoints(t.points) ?? [] }));
  if (!sections.length) continue;
  console.log(`\nCh ${ch.number} ${ch.title_en}: ${sections.length} sections`);
  const entry: ChapterLines = all[ch.id] ?? { chapter_id: ch.id, number: ch.number, subject: ch.subject_code, title: ch.title_en, intro: '', recap: '', how: {}, parts: {} };

  // Chapter intro + recap (whole chapter run only).
  if (!PART) {
    const allPoints = sections.map((s) => `${plain(s.title)}:\n${s.points.map((p) => `   - ${p.point}`).join('\n')}`).join('\n');
    const brief = `CHAPTER: ${ch.title_en}\nPARTS IN ORDER with their key points:\n${allPoints}`;
    let lines = await ask('class_lessons', CHAPTER, brief, ChapterReply);
    for (let round = 0; round < 3; round++) {
      const intro = tidy(lines?.intro), recap = tidy(lines?.recap);
      const probs: string[] = [];
      const pi = intro ? lessonLineProblem(intro, 'intro') : 'missing'; if (pi) probs.push(`intro: ${pi}`);
      const pr = recap ? lessonLineProblem(recap, 'recap') : 'missing'; if (pr) probs.push(`recap: ${pr}`);
      if (!probs.length) {
        const rev = await ask('class_review', REVIEWER, `${brief}\n\nITEMS TO REVIEW:\n\nkey: intro\nINTRO: ${intro}\n\nkey: recap\nRECAP: ${recap}`, ReviewReply);
        for (const v of rev?.reviews ?? []) if (!v.ok) probs.push(`${v.key}: ${v.problem}`);
        if (!rev) probs.push('reviewer did not answer');
      }
      if (!probs.length) { entry.intro = intro; entry.recap = recap; entry.how.chapter = round ? `rewrite ${round}` : 'first'; break; }
      console.log(`  chapter lines rejected (${round}): ${probs.join(' | ')}`);
      if (round === 2) { entry.intro = lessonTemplates.intro(ch.title_en, sections.length); entry.recap = lessonTemplates.recap(ch.title_en); entry.how.chapter = `template (${probs.join(' | ')})`; break; }
      lines = await ask('class_lessons', CHAPTER, `${brief}\n\nYour last lines were rejected: ${probs.join(' | ')}. Write them again, fixing that.`, ChapterReply);
    }
    console.log(`  [${entry.how.chapter.split(' ')[0]}] intro: ${entry.intro}\n  [${entry.how.chapter.split(' ')[0]}] recap: ${entry.recap}`);
  }

  // Each part: write, check (code + reviewer), rewrite up to 2 rounds.
  for (const [i, s] of sections.entries()) {
    if (PART && s.section_no !== PART) continue;
    if (!s.points.length) { console.log(`  ${s.section_no}: no key points, skipped`); continue; }
    const brief = partBrief(ch.title_en, s, sections[i - 1] ?? null);
    let w = await ask('class_lessons', TEACHER, brief, LessonReply);
    let accepted: PartLines | null = null;
    let reasons: Record<string, string> = {};
    for (let round = 0; round < 3; round++) {
      const p = { lesson: tidy(w?.lesson), reteach: tidy(w?.reteach), board: (w?.board ?? []).map(tidy).filter(Boolean) };
      reasons = w ? partProblems(p) : { lesson: 'writer did not answer' };
      if (w) Object.assign(reasons, await reviewPart(brief, p, ['lesson', 'reteach', 'board'].filter((k) => !reasons[k])));
      if (!Object.keys(reasons).length) { accepted = { ...p, how: round ? `rewrite ${round}` : 'first' }; break; }
      console.log(`  ${s.section_no} rejected (${round}): ${Object.entries(reasons).map(([k, v]) => `${k}: ${v}`).join(' | ')}`);
      if (round === 2) break;
      w = await ask('class_lessons', TEACHER, `${brief}\n\nYour last version was rejected. Write ALL three again, fixing these problems:\n${Object.entries(reasons).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\nLast version:\n${JSON.stringify(p)}`, LessonReply);
    }
    if (accepted) {
      entry.parts[s.id] = accepted;
      tally[accepted.how === 'first' ? 'first' : 'rewrite']++;
      console.log(`  [${accepted.how}] ${s.section_no} ${plain(s.title)}`);
    } else {
      delete entry.parts[s.id];
      entry.how[s.section_no] = `NOT SAVED: ${Object.entries(reasons).map(([k, v]) => `${k}: ${v}`).join(' | ')}`;
      tally.notSaved++;
      console.log(`  [NOT SAVED] ${s.section_no} ${plain(s.title)}`);
    }
    all[ch.id] = entry;
    writeFileSync(CACHE, JSON.stringify(all, null, 2)); // after every part: a crash never loses paid work
  }
  all[ch.id] = entry;
  writeFileSync(CACHE, JSON.stringify(all, null, 2));
}

// The owner's review file: every word Bindu will say, in class order.
const out: string[] = ['BINDU\'S CLASS: LESSONS TO READ (then run with --save). Each section: LESSON, then RE-TEACH, then the CHALK NOTES.', ''];
for (const ch of Object.values(all).sort((a, b) => a.number - b.number)) {
  out.push('='.repeat(100), `CHAPTER ${ch.number} (${ch.subject}): ${ch.title}`, '='.repeat(100), `INTRO: ${ch.intro}`, '');
  for (const t of topics.filter((x) => x.chapter_id === ch.chapter_id)) {
    const p = ch.parts[t.id];
    out.push(`--- ${t.title} ${p ? `[${p.how}]` : ''}`);
    if (!p) { out.push(`   (no lesson: ${ch.how[t.section_no] ?? 'not made yet'})`, ''); continue; }
    out.push(`LESSON: ${p.lesson}`, `RE-TEACH: ${p.reteach}`, `CHALK NOTES: ${p.board.join('  |  ')}`, '');
  }
  out.push(`RECAP: ${ch.recap}`, '');
}
writeFileSync(REVIEW, out.join('\n'));
console.log(`\nthis run: first try ${tally.first}, after rewrite ${tally.rewrite}, NOT saved ${tally.notSaved} | cost Rs ${cost.toFixed(3)}`);
console.log(`review file: ${REVIEW}`);
console.log(`cache:       ${CACHE}`);
