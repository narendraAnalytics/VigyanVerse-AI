// Online Class EXAM CORNER (owner 2026-12-02): per chapter one 3-mark and one 5-mark CBSE board-style question, made ONCE.
//   1. WRITER   GLM 5.3 Flash (route class_lessons): picks exactly 3 / 5 of the chapter's VERIFIED key points as the
//               marking scheme and writes a clear exam question that those points answer;
//   2. CODE     examProblem (exact count, known points, no numbering / markup, length);
//   3. REVIEWER GLM 5.3 (route class_review): a real CBSE-style question, answerable from exactly those points, fair.
//   Rejected -> rewritten with the reasons (up to 2 rounds); still rejected -> NOT saved (listed).
// Usage (in backend/): npx tsx scripts/make-class-exams.ts [--only <chapter no>]   make + check -> review file
//                      npx tsx scripts/make-class-exams.ts --save [--only <chapter no>]   save the reviewed questions
// Review file + cache: <OS temp>/vv-class-exams/ (paths printed).
import { adminClient } from './admin.ts';
import { z } from 'zod';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractJson } from '../src/agents/kit.ts';
import { chat } from '../src/shared/llm.ts';
import { parsePoints } from '../src/shared/class-entry.ts';
import { examProblem, schemeFor, type PointRef } from '../src/shared/class-exams.ts';
import type { KeyPoint } from '../src/agents/class-check.ts';

const args = process.argv.slice(2);
const SAVE = args.includes('--save');
const ONLY = args.includes('--only') ? Number(args[args.indexOf('--only') + 1]) : undefined;
const DIR = join(tmpdir(), 'vv-class-exams');
mkdirSync(DIR, { recursive: true });
const CACHE = join(DIR, 'exams.json');
const REVIEW = join(DIR, 'review.txt');
const db = adminClient().database;

interface Made { chapter_id: string; number: number; title: string; exams: { marks: 3 | 5; question: string; refs: PointRef[]; points: KeyPoint[]; how: string }[]; notSaved: string[] }
const all: Record<string, Made> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};

if (SAVE) {
  let saved = 0, failed = 0;
  for (const ch of Object.values(all)) {
    if (ONLY !== undefined && ch.number !== ONLY) continue;
    for (const e of ch.exams) {
      const r = await db.from('class_exams').upsert([{ chapter_id: ch.chapter_id, marks: e.marks, question: e.question, points: e.points }], { onConflict: 'chapter_id,marks' });
      if (r.error) { failed++; console.log(`Ch ${ch.number} ${e.marks}-mark: SAVE FAILED ${r.error.message}`); } else saved++;
    }
  }
  console.log(`saved ${saved} question(s), ${failed} failure(s)`);
  process.exit(failed ? 1 : 0);
}

const WRITER = [
  'You set CBSE Class 10 Science board-exam questions (NCERT textbook). From the chapter\'s KEY POINTS below (each has',
  'an id like "1.2.1:p2"), write TWO questions:',
  '- a 3-mark question whose full answer is EXACTLY 3 of the key points, and',
  '- a 5-mark question whose full answer is EXACTLY 5 of the key points.',
  'Use the real CBSE style ("What is ...? Explain with an example.", "Give reasons ...", "Differentiate between ..."),',
  'clear simple English, no page / section numbers, no markdown. The listed points must be what an examiner gives one',
  'mark each for; do not ask for anything outside them. Prefer points that belong together (one idea, compared ideas).',
  'Reply with JSON only: {"exams":[{"marks":3,"question":"...","points":["id","id","id"]},{"marks":5,"question":"...","points":["id","id","id","id","id"]}]}',
].join('\n');
const WriterReply = z.object({ exams: z.array(z.object({ marks: z.union([z.literal(3), z.literal(5)]), question: z.string(), points: z.array(z.string()) })) });

const REVIEWER = [
  'You review CBSE Class 10 Science exam questions. Each question comes with its marking scheme (one mark per point,',
  'with the NCERT text). For EACH question decide ok or not. NOT ok when: the question is unclear or not CBSE style;',
  'a full answer would need something NOT in the scheme; a scheme point does not answer the question; the number of',
  'marks does not fit; or it is unfair / tricky for a Class 10 student.',
  'Reply with JSON only: {"reviews":[{"key":"3","ok":true,"problem":""},{"key":"5","ok":true,"problem":""}]}',
].join('\n');
const ReviewReply = z.object({ reviews: z.array(z.object({ key: z.string(), ok: z.boolean(), problem: z.string().optional().default('') })) });

let cost = 0;
async function ask<T>(task: 'class_lessons' | 'class_review', system: string, user: string, schema: z.ZodType<T>): Promise<T | null> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await chat(task, [{ role: 'system', content: system }, { role: 'user', content: user }]);
      cost += r.costInr;
      const parsed = schema.safeParse(extractJson(r.content));
      if (parsed.success) return parsed.data;
    } catch (e) {
      console.log(`  (${task} failed, try ${attempt}: ${e instanceof Error ? e.message.slice(0, 100) : 'unknown'})`);
    }
  }
  return null;
}

const chaptersRes = await db.from('chapters').select('id, number, title_en').order('number');
const topicsRes = await db.from('class_key_points').select('chapter_id, section_no, title, points').order('sort');
if (chaptersRes.error || topicsRes.error) throw new Error('query failed');
const chapters = (chaptersRes.data ?? []) as { id: string; number: number; title_en: string }[];
const topics = (topicsRes.data ?? []) as { chapter_id: string; section_no: string; title: string; points: unknown }[];

for (const ch of chapters) {
  if (ONLY !== undefined && ch.number !== ONLY) continue;
  const byRef = new Map<PointRef, KeyPoint>();
  const lines: string[] = [];
  for (const t of topics.filter((x) => x.chapter_id === ch.id)) {
    for (const p of parsePoints(t.points) ?? []) {
      const ref = `${t.section_no}:${p.id}`;
      byRef.set(ref, p);
      lines.push(`${ref}  (${t.title})  ${p.point}  [NCERT: "${p.quote}"]`);
    }
  }
  if (byRef.size < 5) { console.log(`Ch ${ch.number}: too few key points`); continue; }
  const brief = `CHAPTER: ${ch.title_en}\n\nKEY POINTS:\n${lines.join('\n')}`;
  console.log(`\nCh ${ch.number} ${ch.title_en}`);
  const made: Made = { chapter_id: ch.id, number: ch.number, title: ch.title_en, exams: [], notSaved: [] };
  let w = await ask('class_lessons', WRITER, brief, WriterReply);
  for (let round = 0; round < 3; round++) {
    const want = ([3, 5] as const).filter((m) => !made.exams.some((e) => e.marks === m));
    if (!want.length) break;
    const problems: string[] = [];
    const candidates = want.map((m) => w?.exams.find((e) => e.marks === m)).filter(Boolean) as { marks: 3 | 5; question: string; points: string[] }[];
    for (const m of want) if (!candidates.some((c) => c.marks === m)) problems.push(`${m}-mark: missing`);
    const okByCode = candidates.filter((c) => {
      const p = examProblem(c.question, c.marks, c.points, new Set(byRef.keys()));
      if (p) problems.push(`${c.marks}-mark: ${p}`);
      return !p;
    });
    if (okByCode.length) {
      const items = okByCode.map((c) => `key: ${c.marks}\nQUESTION (${c.marks} marks): ${c.question.trim()}\nSCHEME:\n${c.points.map((r) => `- ${byRef.get(r)!.point} [NCERT: "${byRef.get(r)!.quote}"]`).join('\n')}`).join('\n\n');
      const rev = await ask('class_review', REVIEWER, `CHAPTER: ${ch.title_en}\n\n${items}`, ReviewReply);
      for (const c of okByCode) {
        const v = rev?.reviews.find((x) => x.key === String(c.marks));
        if (!rev || !v) { problems.push(`${c.marks}-mark: reviewer did not answer`); continue; }
        if (!v.ok) { problems.push(`${c.marks}-mark: ${v.problem}`); continue; }
        made.exams.push({ marks: c.marks, question: c.question.replace(/\s+/g, ' ').trim(), refs: c.points, points: schemeFor(c.points, byRef), how: round ? `rewrite ${round}` : 'first' });
      }
    }
    if (!problems.length || round === 2) { made.notSaved = problems; break; }
    console.log(`  rejected (${round}): ${problems.join(' | ')}`);
    w = await ask('class_lessons', WRITER, `${brief}\n\nWrite again ONLY: ${([3, 5] as const).filter((m) => !made.exams.some((e) => e.marks === m)).map((m) => `the ${m}-mark question`).join(' and ')}. Problems last time: ${problems.join(' | ')}`, WriterReply);
  }
  for (const e of made.exams) console.log(`  [${e.how}] ${e.marks} marks: ${e.question}`);
  for (const p of made.notSaved) console.log(`  [NOT SAVED] ${p}`);
  all[ch.id] = made;
  writeFileSync(CACHE, JSON.stringify(all, null, 2));
}

const out: string[] = ['ONLINE CLASS: EXAM CORNER QUESTIONS (read them; then run with --save)', ''];
for (const ch of Object.values(all).sort((a, b) => a.number - b.number)) {
  out.push(`CHAPTER ${ch.number}: ${ch.title}`);
  for (const e of ch.exams.sort((a, b) => a.marks - b.marks)) {
    out.push(`  ${e.marks} MARKS: ${e.question}`, ...e.points.map((p) => `     - ${p.point}  (NCERT p. ${p.page_start}${p.page_end !== p.page_start ? `-${p.page_end}` : ''})`));
  }
  for (const p of ch.notSaved) out.push(`  NOT SAVED: ${p}`);
  out.push('');
}
writeFileSync(REVIEW, out.join('\n'));
console.log(`\ncost Rs ${cost.toFixed(3)} | review file: ${REVIEW}`);
