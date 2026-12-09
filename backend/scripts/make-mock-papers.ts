// MOCK BOARD EXAMS (owner 2026-12-09; featur-final.txt): the question BANK of one subject paper, made ONCE.
// Blueprint = the official CBSE 2026-27 sample paper's section for the subject (src/shared/mock-exams.ts BLUEPRINTS).
// Per slot several VERSIONS, so a retake or the final never repeats a question the student already had.
//   MCQ / ASSERTION-REASON  writer Claude Haiku 5.5 (AICredits; owner: "use the best model") from the chapter's NCERT
//              passages -> quiz gates (finalizeQuiz: 4 options, one cited passage, no giveaways; A-R standard order)
//              -> CHECKER Sarvam 105B answers WITHOUT the key from the passages (agents/validator.ts).
//   WRITTEN (2 / 3 / 5 marks) + CASE-BASED (source text + parts A 1, B 1, C 2 marks)  the writer picks the marking
//              SCHEME from the chapter's VERIFIED key points (class_key_points: each with its NCERT quote + page), one
//              mark per point, and writes the question + a model answer -> code checks (exact point count, known ids,
//              no markup) -> REVIEWER GLM 5.3 (another model family): a real CBSE-style question answered exactly by
//              those points, fair for Class 10.
//   Every version is compared with the in-class questions, the Exam Corner and the chapter checks (never reused).
//   Claude reads the review file; the owner spot-checks; --save writes the bank (mock_items).
// Usage (in backend/):
//   npx tsx scripts/make-mock-papers.ts --subject biology --key D:/keys/aicredits.txt.txt [--versions 3] [--only 1,15]
//   npx tsx scripts/make-mock-papers.ts --subject biology --remove 3.2,15.1 "why"
//   npx tsx scripts/make-mock-papers.ts --subject biology --save
// Review file: <repo>/mock-review-<subject>.txt (gitignored). Cache: <OS temp>/vv-mock-papers/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { adminClient } from './admin.ts';
import { chat } from '../src/shared/llm.ts';
import { aicChat } from '../src/shared/aicredits.ts';
import { extractJson, type AgentContext } from '../src/agents/kit.ts';
import { finalizeQuiz, ModelQuestion, type QuizQuestion } from '../src/agents/quiz.ts';
import { runValidator } from '../src/agents/validator.ts';
import { runMath } from '../src/agents/math.ts';
import { compareNumericAnswer, computeAnswer } from '../src/verify/numeric.ts';
import type { KeyPoint } from '../src/agents/class-check.ts';
import type { ChunkHit } from '../src/shared/retrieval.ts';
import { AR_OPTIONS, overlap, restoreAssertionReason, sectionOf } from '../src/shared/chapter-tests.ts';
import { BLUEPRINTS, CASE_PARTS, KIND_LABEL, type BlueprintSlot, type MockSubject } from '../src/shared/mock-exams.ts';

const args = process.argv.slice(2);
const arg = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const SUBJECT = (arg('--subject') ?? 'biology') as MockSubject;
if (!BLUEPRINTS[SUBJECT]) throw new Error('--subject biology | chemistry | physics');
const VERSIONS = Number(arg('--versions') ?? 3);
const ONLY = arg('--only')?.split(',').map(Number);
const SAVE = args.includes('--save');
const REMOVE = arg('--remove');
const keyFile = arg('--key');
if (keyFile) process.env.AICREDITS_API_KEY = readFileSync(keyFile, 'utf8').trim();
const HAIKU = 'anthropic/claude-haiku-5.5';
const MAX_ROUNDS = 3;

const DIR = join(tmpdir(), 'vv-mock-papers');
mkdirSync(DIR, { recursive: true });
const CACHE = join(DIR, `bank-${SUBJECT}.json`);
const REVIEW = join(process.cwd(), '..', `mock-review-${SUBJECT}.txt`);
const db = adminClient().database;

type Point = KeyPoint & { ref: string; numeric?: { answer: string } };
interface Version {
  kind: BlueprintSlot['kind']; marks: number; stem: string;
  options: string[] | null; answerIndex: number | null;
  points: Point[] | null;
  parts: { label: string; question: string; marks: number; points: Point[]; answer: string }[] | null;
  /** MCQ: why the key is right; written: a full-marks model answer. */
  explanation: string;
  citations: { chunkId: string; chapterNumber: number; chapterTitle: string; section: string | null; pageStart: number; pageEnd: number }[];
}
interface Cache { subject: MockSubject; bank: Record<number, Version[]>; log: string[]; cost: { writer: number; checker: number }; removed?: { id: string; stem: string; why: string }[] }
const cache: Cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : { subject: SUBJECT, bank: {}, log: [], cost: { writer: 0, checker: 0 } };
const blueprint = BLUEPRINTS[SUBJECT];

// ---------------------------------------------------------------------------------------------------------------------
// Chapters, passages, key points, texts never to reuse
// ---------------------------------------------------------------------------------------------------------------------
const numbers = [...new Set(blueprint.map((b) => b.chapter))];
const chRes = await db.from('chapters').select('id, number, title_en, subject_code').eq('board_code', 'CBSE').eq('grade', 10).in('number', numbers);
if (chRes.error) throw new Error(chRes.error.message);
const chapters = new Map((chRes.data as { id: string; number: number; title_en: string }[]).map((c) => [c.number, c]));

interface ChapterData { id: string; number: number; title: string; passages: ChunkHit[]; points: Map<string, Point>; pointLines: string; avoid: string[] }
const data = new Map<number, ChapterData>();
for (const n of numbers) {
  const ch = chapters.get(n);
  if (!ch) throw new Error(`chapter ${n} not found`);
  const kp = await db.from('class_key_points').select('id, section_no, title, points').eq('chapter_id', ch.id).order('sort');
  const chunks = await db.from('document_chunks').select('id, page_start, page_end, section_path, content, chunk_index')
    .eq('chapter_id', ch.id).eq('language', 'en').order('page_start').order('chunk_index');
  const cq = await db.from('class_questions').select('question').in('topic_id', ((kp.data ?? []) as { id: string }[]).map((k) => k.id));
  const ex = await db.from('class_exams').select('question').eq('chapter_id', ch.id);
  const ti = await db.from('chapter_test_items').select('questions(stem)').eq('chapter_id', ch.id);
  if (kp.error || chunks.error || cq.error || ex.error || ti.error) throw new Error(`chapter ${n}: load failed`);
  const points = new Map<string, Point>();
  const lines: string[] = [];
  for (const t of (kp.data ?? []) as { section_no: string; title: string; points: KeyPoint[] }[]) {
    for (const p of t.points ?? []) {
      const ref = `${t.section_no}:${p.id}`;
      points.set(ref, { ...p, ref });
      lines.push(`${ref}  (${t.title.replace(/^\s*\d+(\.\d+)*\s*/, '')})  ${p.point}  [NCERT p. ${p.page_start}: "${p.quote}"]`);
    }
  }
  const passages: ChunkHit[] = ((chunks.data ?? []) as { id: string; page_start: number; page_end: number; section_path: string | null; content: string }[])
    .filter((c) => c.section_path === null || sectionOf(c.section_path) !== null)
    .map((c) => ({ chunk_id: c.id, chapter_id: ch.id, chapter_number: n, chapter_title_en: ch.title_en, subject_code: SUBJECT,
      page_start: c.page_start, page_end: c.page_end, section_path: c.section_path, content: c.content, rank: 0 }));
  const avoid = [
    ...((cq.data ?? []) as { question: string }[]).map((r) => r.question),
    ...((ex.data ?? []) as { question: string }[]).map((r) => r.question),
    ...((ti.data ?? []) as unknown as { questions: { stem: string } | null }[]).map((r) => r.questions?.stem ?? '').filter(Boolean),
  ];
  data.set(n, { id: ch.id, number: n, title: ch.title_en, passages, points, pointLines: lines.join('\n'), avoid });
}

// ---------------------------------------------------------------------------------------------------------------------
// --remove / --save
// ---------------------------------------------------------------------------------------------------------------------
if (REMOVE) {
  const why = args[args.indexOf('--remove') + 2] && !args[args.indexOf('--remove') + 2].startsWith('--') ? args[args.indexOf('--remove') + 2] : 'removed after review';
  for (const id of REMOVE.split(',').map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d+)\.(\d+)$/.exec(id);
    const v = m ? cache.bank[Number(m[1])]?.[Number(m[2]) - 1] : undefined;
    if (!m || !v) throw new Error(`no version ${id}`);
    (cache.removed ??= []).push({ id, stem: v.stem.slice(0, 200), why });
    (v as unknown as { drop: boolean }).drop = true;
  }
  for (const k of Object.keys(cache.bank)) cache.bank[Number(k)] = cache.bank[Number(k)].filter((v) => !(v as unknown as { drop?: boolean }).drop);
  writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  writeFileSync(REVIEW, review());
  console.log(`removed ${REMOVE}; versions per slot [${blueprint.map((b) => cache.bank[b.slot]?.length ?? 0).join(' ')}]`);
  process.exit(0);
}
if (SAVE) {
  const missing = blueprint.filter((b) => !(cache.bank[b.slot]?.length));
  if (missing.length) throw new Error(`slots without a version: ${missing.map((b) => b.slot).join(', ')}`);
  const rows = blueprint.flatMap((b) => cache.bank[b.slot].map((v, i) => ({
    subject_code: SUBJECT, slot: b.slot, version: i + 1, chapter_id: data.get(b.chapter)!.id, kind: v.kind, marks: v.marks,
    stem: v.stem, options: v.options, answer_index: v.answerIndex, points: v.points, explanation: v.explanation,
    parts: v.parts, citations: v.citations, active: true,
  })));
  const del = await db.from('mock_items').delete().eq('subject_code', SUBJECT);
  if (del.error) throw new Error(del.error.message);
  const ins = await db.from('mock_items').insert(rows);
  if (ins.error) throw new Error(ins.error.message);
  console.log(`saved ${rows.length} question(s) for ${SUBJECT} (${blueprint.length} slots)`);
  process.exit(0);
}
if (!process.env.AICREDITS_API_KEY) throw new Error('pass --key <AICredits key file>');

// ---------------------------------------------------------------------------------------------------------------------
// Writer prompts
// ---------------------------------------------------------------------------------------------------------------------
const COMMON = [
  'You set questions for a MOCK CBSE Class 10 Science BOARD EXAM (2026-27, NCERT textbook), in the style of the official',
  'CBSE sample paper: competency-based, real-life situations and experiments welcome, clear plain English for a',
  '15-year-old, exactly as a board examiner would write them. Every answer must follow from the NCERT material given.',
  'Never copy or reword a question from the "Never reuse" list. Each VERSION you write for a slot is a different',
  'question (different situation, example or idea), at the same level, testing the slot\'s topic.',
].join('\n');

const MCQ_SYSTEM = [
  COMMON,
  'You write 1-mark multiple-choice questions from the numbered NCERT passages.',
  '- exactly 4 options of similar length that mean 4 clearly different things; wrong options are common student',
  '  mistakes and clearly wrong by the passages; "answer" = index 0-3 of the right option. Never "all of the above",',
  '  "none of the above", "both A and B".',
  '- ASSERTION-REASON (only when asked): stem "Assertion (A): <statement> Reason (R): <statement>", options EXACTLY',
  `  these four in this order: ${AR_OPTIONS.map((o) => `"${o}"`).join(' | ')}. NEVER both A and R false. Option 1 only`,
  '  when R really explains why A is true. Vary which option is right across versions.',
  '- "explanation": 1-2 sentences why the answer is right (students read it after the exam). State the science; never',
  '  write "the passage" or "the text".',
  '- "sources": the passage numbers the answer comes from.',
  'Return ONLY JSON: {"versions":[{"type":"mcq","stem":"","options":["","","",""],"answer":0,"explanation":"","difficulty":2,"sources":[3]}]}',
].join('\n');

const WRITTEN_SYSTEM = [
  COMMON,
  'You write WRITTEN board questions. The marking scheme gives ONE MARK PER KEY POINT: pick EXACTLY as many key points',
  '(by their ids, e.g. "5.2.1:p2") as the question has marks, from the chapter\'s KEY POINTS list. The full answer to',
  'the question must be exactly those points: do not ask for anything outside them, and each point must answer part',
  'of the question. Use real CBSE styles ("Give reasons ...", "Differentiate between ...", "What happens when ...?",',
  '"Explain with an example", a short situation or experiment). No page / section numbers, no markdown.',
  'NEVER state a scheme point (or its answer) inside the question itself: that gives free marks. Ask FOR it instead.',
  '"answer" = a model full-marks answer a good student would write (2-6 short sentences), using only those points.',
  'Return ONLY JSON: {"versions":[{"question":"","points":["id","id"],"answer":""}]}',
].join('\n');

const CASE_SYSTEM = [
  COMMON,
  'You write a 4-mark CASE-BASED (source-based) question: a short SOURCE text (3-6 sentences: a real-life situation,',
  'a student\'s experiment or observations, with names and data where it helps) and three parts:',
  '  A (1 mark, EXACTLY 1 key point), B (1 mark, EXACTLY 1 key point), C (2 marks, EXACTLY 2 key points).',
  'Each part is answered by its key points (ids from the KEY POINTS list) and needs the source to make sense; the',
  'parts test different points. Give each part a model answer. No markdown, no page numbers.',
  'Return ONLY JSON: {"versions":[{"source":"","parts":[{"label":"A","question":"","points":["id"],"answer":""},{"label":"B","question":"","points":["id"],"answer":""},{"label":"C","question":"","points":["id","id"],"answer":""}]}]}',
].join('\n');

const REVIEWER = [
  'You review questions for a mock CBSE Class 10 Science board exam. Each comes with its marking scheme (one mark per',
  'point, with the NCERT text) and a model answer. For EACH question decide ok or not. NOT ok when: unclear or not CBSE',
  'style; a full answer would need something NOT in the scheme; a scheme point does not answer the question (or part);',
  'the marks do not fit; the model answer is wrong or goes beyond the scheme; a case part can be answered without the',
  'source when it is meant to use it; the question itself STATES a scheme point or its answer (free marks); or it is unfair /',
  'tricky for a Class 10 student. Be strict about science errors.',
  'Reply with JSON only: {"reviews":[{"key":"1","ok":true,"problem":""}]}',
].join('\n');
const ReviewReply = z.object({ reviews: z.array(z.object({ key: z.coerce.string(), ok: z.boolean(), problem: z.string().optional().default('') })) });

const passagesText = (d: ChapterData) => d.passages.map((p, i) =>
  `[${i + 1}] ${p.section_path ?? 'introduction'} (p. ${p.page_start}${p.page_end !== p.page_start ? `-${p.page_end}` : ''})\n${p.content}`).join('\n\n');

async function haiku(system: string, user: string, maxTokens: number): Promise<unknown> {
  try {
    const r = await aicChat(HAIKU, [{ role: 'system', content: system }, { role: 'user', content: user }],
      { maxTokens, temperature: 0.6, json: true, reasoningEffort: 'low', timeoutMs: 240_000 });
    cache.cost.writer += r.costInr;
    return extractJson(r.content);
  } catch (e) {
    console.log(`  writer failed: ${e instanceof Error ? e.message.slice(0, 160) : e}`);
    return null;
  }
}

const checkCtx: AgentContext = { chat: (task, messages, o) => chat(task === 'validator' ? 'chapter_tests_check' : task, messages, o) };

function tooClose(text: string, d: ChapterData, slot: number): string | null {
  const hit = d.avoid.find((t) => overlap(text, t) > 0.6);
  if (hit) return `too close to an existing question: "${hit.slice(0, 80)}"`;
  for (const b of blueprint) for (const v of cache.bank[b.slot] ?? []) {
    if (overlap(text, v.stem + ' ' + (v.parts ?? []).map((p) => p.question).join(' ')) > (b.slot === slot ? 0.55 : 0.6)) {
      return b.slot === slot ? 'too close to another version of this slot' : `too close to slot ${b.slot}`;
    }
  }
  return null;
}

const citationsOf = (d: ChapterData, pts: Point[]) => [...new Map(pts.map((p) => [`${refSec(p.ref)}|${p.page_start}`, {
  chunkId: '', chapterNumber: d.number, chapterTitle: d.title, section: refSec(p.ref), pageStart: p.page_start, pageEnd: p.page_end,
}])).values()];
const refSec = (ref: string) => ref.split(':')[0] ?? null;

// ---------------------------------------------------------------------------------------------------------------------
// One slot
// ---------------------------------------------------------------------------------------------------------------------
async function makeMcq(b: BlueprintSlot, d: ChapterData, want: number, fixes: string[]): Promise<{ made: Version[]; problems: string[] }> {
  const have = cache.bank[b.slot] ?? [];
  const user = [
    `Chapter ${d.number}: ${d.title}`,
    `NCERT passages:\n${passagesText(d)}`,
    `Never reuse:\n${d.avoid.map((t) => `- ${t}`).join('\n') || '- (none)'}`,
    `Slot: question ${b.slot} of the ${SUBJECT} section, ${b.kind === 'ar' ? 'ASSERTION-REASON' : 'MCQ'}, 1 mark, topic: ${b.hint}.`,
    have.length ? `Versions already accepted (write different ones):\n${have.map((v) => `- ${v.stem}`).join('\n')}` : '',
    fixes.length ? `Rejected last time: ${fixes.slice(0, 6).join('; ')}` : '',
    `Write ${want} version(s).`,
  ].filter(Boolean).join('\n\n');
  const raw = await haiku(MCQ_SYSTEM, user, 6000 + 400 * want);
  const list = z.object({ versions: z.array(z.unknown()).max(8) }).safeParse(raw);
  if (!list.success) return { made: [], problems: ['writer reply unreadable'] };
  const problems: string[] = [];
  const cands: QuizQuestion[] = [];
  for (const v of list.data.versions) {
    const q = ModelQuestion.safeParse(v && typeof v === 'object' ? { ...v, type: 'mcq' } : v);
    if (!q.success) { problems.push('unreadable version'); continue; }
    const out = finalizeQuiz({ questions: [q.data] }, { passages: d.passages, count: 1, language: 'en', assessmentScope: 'summative', types: ['mcq'] });
    let fq = out.questions[0];
    if (!fq) { problems.push(out.rejected[0]?.reason ?? 'quiz gates'); continue; }
    if (b.kind === 'ar') {
      const r = restoreAssertionReason(fq);
      if (!r) { problems.push('assertion-reason format'); continue; }
      fq = r;
    } else if (/assertion\s*\(a\)/i.test(fq.stem)) { problems.push('an assertion-reason in an MCQ slot'); continue; }
    const close = tooClose(fq.stem, d, b.slot);
    if (close) { problems.push(close); continue; }
    cands.push(fq);
  }
  const made: Version[] = [];
  for (let i = 0; i < cands.length; i += 8) {
    const run = await runValidator({ questions: cands.slice(i, i + 8), passages: d.passages }, checkCtx);
    cache.cost.checker += run.usage?.costInr ?? 0;
    for (const r of run.output.rejected) problems.push(`checker: ${r.reason}`);
    for (const q of run.output.accepted) {
      made.push({ kind: b.kind, marks: 1, stem: q.stem, options: q.options, answerIndex: q.answerIndex, points: null, parts: null,
        explanation: q.explanation, citations: q.citations.map((c) => ({ ...c, chapterNumber: d.number, chapterTitle: d.title })) as Version['citations'] });
    }
  }
  return { made, problems };
}

async function review3(items: { key: string; text: string }[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (let attempt = 1; attempt <= 2 && out.size < items.length; attempt++) {
    try {
      const r = await chat('class_review', [{ role: 'system', content: REVIEWER }, { role: 'user', content: items.filter((x) => !out.has(x.key)).map((x) => `key: ${x.key}\n${x.text}`).join('\n\n') }]);
      cache.cost.checker += r.costInr;
      const p = ReviewReply.safeParse(extractJson(r.content));
      if (p.success) for (const v of p.data.reviews) out.set(v.key, v.ok ? null : (v.problem || 'not ok'));
    } catch (e) {
      console.log(`  reviewer failed: ${e instanceof Error ? e.message.slice(0, 120) : e}`);
    }
  }
  for (const x of items) if (!out.has(x.key)) out.set(x.key, 'reviewer did not answer');
  return out;
}

const schemeText = (pts: Point[]) => pts.map((p) => p.numeric
  ? `  - ${p.point} [checked by a calculator]` : `  - ${p.point} [NCERT: "${p.quote}"]`).join('\n');

/** The final-answer mark of a numerical: calculator + Maths agent must both give the writer's answer. */
async function numericKey(question: string, given: Record<string, string> | undefined, expression: string | undefined,
  unit: string | undefined, final: string | undefined, d: ChapterData, pts: Point[]): Promise<{ point: Point } | { why: string }> {
  if (!given || !Object.keys(given).length || !expression || !final) return { why: 'numerical without given / expression / final answer' };
  let computed: { value: string; display: string };
  try { computed = computeAnswer(expression, given, unit || undefined); } catch (e) { return { why: `calculator could not compute: ${e instanceof Error ? e.message.slice(0, 80) : e}` }; }
  if (!compareNumericAnswer(final, computed.value).match) return { why: `calculator got ${computed.display}, writer said ${final}` };
  const sections = new Set(pts.map((p) => p.ref.split(':')[0]));
  const passages = d.passages.filter((p) => { const s = sectionOf(p.section_path); return s && [...sections].some((x) => s === x || s.startsWith(`${x}.`) || x.startsWith(`${s}.`)); });
  const run = await runMath({ question, language: 'en', passages: passages.length ? passages : d.passages.slice(0, 12), status: 'grounded' });
  cache.cost.checker += run.usage?.costInr ?? 0;
  const m = run.output;
  if (m.check !== 'verified' && m.check !== 'corrected') return { why: `maths check could not verify (${m.modelAnswer || 'no answer'})` };
  if (!m.answerValue || !compareNumericAnswer(m.answerValue, computed.value).match) return { why: `maths check got ${m.answer}, key is ${computed.display}` };
  const first = pts[0];
  return { point: {
    id: 'calc', point: `Correct final answer with its unit: ${computed.display}`, quote: expression,
    page_start: first.page_start, page_end: first.page_end, ref: first.ref, numeric: { answer: computed.value },
  } };
}

async function makeWritten(b: BlueprintSlot, d: ChapterData, want: number, fixes: string[]): Promise<{ made: Version[]; problems: string[] }> {
  const have = cache.bank[b.slot] ?? [];
  const isCase = b.kind === 'case';
  const user = [
    `Chapter ${d.number}: ${d.title}`,
    `KEY POINTS (one mark each):\n${d.pointLines}`,
    `Never reuse:\n${d.avoid.map((t) => `- ${t}`).join('\n') || '- (none)'}`,
    isCase ? `Slot: question ${b.slot}, CASE-BASED, 4 marks (A 1, B 1, C 2), topic: ${b.hint}.`
      : b.numeric ? [
        `Slot: question ${b.slot}, ${b.marks}-mark NUMERICAL question, topic: ${b.hint}.`,
        `It must include a calculation with ALL values given in the question (CBSE style; a ${b.marks}-mark question may also ask`,
        `to state a law or explain a step). Marking: EXACTLY ${b.marks - 1} key point(s) for the working / ideas (formula, law,`,
        'how resistors combine ...), and the LAST mark for the correct final answer with its unit (checked by a calculator).',
        'Add to each version: "given" = a JSON OBJECT of short symbols to value + unit, e.g. {"V": "12 V", "R1": "4 ohm"};',
        '"expression" = ONE formula for the final asked quantity using only those symbols, numbers, + - * / ^ ( ): no words,',
        'no "I ="; e.g. V / (R1 + R2) or V^2 / R * t; "unit" = its unit (A, V, ohm, W, J, kWh); "final" = number and unit, e.g. "1.2 A".',
        'Reply shape: {"versions":[{"question":"","points":["id"],"answer":"","given":{},"expression":"","unit":"","final":""}]}',
      ].join('\n')
      : `Slot: question ${b.slot}, ${b.marks}-mark written question (EXACTLY ${b.marks} key points), topic: ${b.hint}.`,
    have.length ? `Versions already accepted (write different ones, other points where possible):\n${have.map((v) => `- ${v.stem.slice(0, 300)}`).join('\n')}` : '',
    fixes.length ? `Rejected last time: ${fixes.slice(0, 6).join('; ')}` : '',
    `Write ${want} version(s).`,
  ].filter(Boolean).join('\n\n');
  const raw = await haiku(isCase ? CASE_SYSTEM : WRITTEN_SYSTEM, user, 6000 + 700 * want);
  const problems: string[] = [];
  const cands: Version[] = [];
  const pick = (ids: unknown): Point[] | null => {
    if (!Array.isArray(ids)) return null;
    const pts = ids.map((id) => d.points.get(String(id).trim()));
    return pts.every(Boolean) && new Set(ids).size === ids.length ? (pts as Point[]) : null;
  };
  const bad = (t: string) => /[*#_`]/.test(t) || /\b(page|NCERT|section)\s*\d/i.test(t);
  if (isCase) {
    const P = z.object({ versions: z.array(z.object({ source: z.string().min(40).max(1400), parts: z.array(z.object({
      label: z.string(), question: z.string().min(8).max(400), points: z.array(z.string()), answer: z.string().min(3).max(800) })) })).max(6) }).safeParse(raw);
    if (!P.success) return { made: [], problems: ['writer reply unreadable'] };
    for (const v of P.data.versions) {
      const parts: NonNullable<Version['parts']> = [];
      let why: string | null = null;
      for (const want of CASE_PARTS) {
        const p = v.parts.find((x) => x.label.trim().toUpperCase().startsWith(want.label));
        const pts = p ? pick(p.points) : null;
        if (!p || !pts) { why = `part ${want.label}: missing or unknown key points`; break; }
        if (pts.length !== want.marks) { why = `part ${want.label} needs exactly ${want.marks} point(s)`; break; }
        if (bad(p.question)) { why = `part ${want.label}: markup / numbering`; break; }
        parts.push({ label: want.label, question: p.question.replace(/\s+/g, ' ').trim(), marks: want.marks, points: pts, answer: p.answer.trim() });
      }
      const all = parts.flatMap((p) => p.points.map((x) => x.ref));
      if (!why && new Set(all).size !== all.length) why = 'two parts share a key point';
      if (!why && bad(v.source)) why = 'markup in the source';
      if (!why) why = tooClose(v.source + ' ' + parts.map((p) => p.question).join(' '), d, b.slot);
      if (why) { problems.push(why); continue; }
      cands.push({ kind: 'case', marks: 4, stem: v.source.replace(/\s+/g, ' ').trim(), options: null, answerIndex: null, points: null, parts,
        explanation: parts.map((p) => `${p.label}. ${p.answer}`).join(' '), citations: citationsOf(d, parts.flatMap((p) => p.points)) });
    }
  } else {
    const P = z.object({ versions: z.array(z.object({
      question: z.string().min(15).max(700), points: z.array(z.string()), answer: z.string().min(10).max(1200),
      given: z.record(z.string().max(20), z.union([z.string().max(60), z.number()]).transform(String)).optional(),
      expression: z.string().max(200).optional(), unit: z.string().max(30).optional(), final: z.string().max(60).optional(),
    })).max(6) }).safeParse(raw);
    if (!P.success) return { made: [], problems: ['writer reply unreadable'] };
    for (const v of P.data.versions) {
      const pts = pick(v.points);
      const need = b.numeric ? b.marks - 1 : b.marks;
      let why: string | null = null;
      if (!pts) why = 'unknown or repeated key points';
      else if (pts.length !== need) why = `needs exactly ${need} key points${b.numeric ? ' (+ the final answer mark)' : ''}`;
      else if (bad(v.question)) why = 'markup / numbering';
      else why = tooClose(v.question, d, b.slot);
      let points: Point[] | null = pts;
      if (!why && b.numeric) {
        // The answer mark: our calculator recomputes the writer's formula; then the Maths agent solves the question on
        // its own from the NCERT passages. All three must agree (writer, calculator, Maths agent).
        const r = await numericKey(v.question, v.given, v.expression, v.unit, v.final, d, pts!);
        if ('why' in r) why = r.why;
        else points = [...pts!, r.point];
      }
      if (why) { problems.push(why); continue; }
      cands.push({ kind: b.kind, marks: b.marks, stem: v.question.replace(/\s+/g, ' ').trim(), options: null, answerIndex: null, points: points!, parts: null,
        explanation: v.answer.trim(), citations: citationsOf(d, pts!) });
    }
  }
  if (!cands.length) return { made: [], problems };
  const verdicts = await review3(cands.map((c, i) => ({
    key: String(i + 1),
    text: c.parts
      ? `CASE (4 marks). SOURCE: ${c.stem}\n${c.parts.map((p) => `PART ${p.label} (${p.marks} mark): ${p.question}\n SCHEME:\n${schemeText(p.points)}\n MODEL ANSWER: ${p.answer}`).join('\n')}`
      : `QUESTION (${c.marks} marks): ${c.stem}\nSCHEME:\n${schemeText(c.points!)}\nMODEL ANSWER: ${c.explanation}`,
  })));
  const made: Version[] = [];
  cands.forEach((c, i) => {
    const v = verdicts.get(String(i + 1));
    if (v) problems.push(`reviewer: ${v}`); else made.push(c);
  });
  return { made, problems };
}

// ---------------------------------------------------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------------------------------------------------
console.log(`${SUBJECT}: ${blueprint.length} slots x ${VERSIONS} versions; writer Claude Haiku 5.5`);
for (const b of blueprint) {
  if (ONLY && !ONLY.includes(b.slot)) continue;
  const d = data.get(b.chapter)!;
  cache.bank[b.slot] ??= [];
  const fixes: string[] = [];
  for (let round = 1; round <= MAX_ROUNDS && cache.bank[b.slot].length < VERSIONS; round++) {
    const want = VERSIONS - cache.bank[b.slot].length + 1;
    const r = b.kind === 'mcq' || b.kind === 'ar' ? await makeMcq(b, d, want, fixes) : await makeWritten(b, d, want, fixes);
    for (const v of r.made) if (cache.bank[b.slot].length < VERSIONS) cache.bank[b.slot].push(v);
    fixes.push(...r.problems);
    const line = `slot ${b.slot} (${b.kind}, Ch ${b.chapter}) round ${round}: +${r.made.length}, now ${cache.bank[b.slot].length}/${VERSIONS}` +
      (r.problems.length ? `; rejected: ${r.problems.slice(0, 4).join(' | ')}` : '');
    console.log(line);
    cache.log.push(line);
    writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  }
}
writeFileSync(REVIEW, review());
console.log(`\ncost: writer Rs ${cache.cost.writer.toFixed(2)} + checkers Rs ${cache.cost.checker.toFixed(2)}`);
console.log(`versions per slot [${blueprint.map((b) => cache.bank[b.slot]?.length ?? 0).join(' ')}]`);
console.log(`review file: ${REVIEW}`);

function review(): string {
  const out: string[] = [`MOCK BOARD EXAM BANK: ${SUBJECT.toUpperCase()} (read every question; remove with --remove S.V "why"; then --save)`, ''];
  for (const b of blueprint) {
    out.push(`=== SLOT ${b.slot}: ${KIND_LABEL[b.kind]}, Chapter ${b.chapter} (${data.get(b.chapter)?.title}), topic: ${b.hint}`);
    (cache.bank[b.slot] ?? []).forEach((v, i) => {
      out.push(`--- ${b.slot}.${i + 1}`);
      if (v.parts) {
        out.push(`SOURCE: ${v.stem}`);
        for (const p of v.parts) out.push(`  ${p.label} (${p.marks}): ${p.question}`, ...p.points.map((x) => `      * ${x.point} (${x.ref}, p. ${x.page_start})`), `      model: ${p.answer}`);
      } else {
        out.push(v.stem);
        if (v.options) out.push(...v.options.map((o, k) => `  ${k === v.answerIndex ? '=>' : '  '} ${'abcd'[k]}) ${o}`), `  why: ${v.explanation}`);
        if (v.points) out.push(...v.points.map((x) => `    * ${x.point} (${x.ref}, p. ${x.page_start})`), `  model answer: ${v.explanation}`);
      }
    });
    out.push('');
  }
  if (cache.removed?.length) out.push('REMOVED:', ...cache.removed.map((r) => `  ${r.id}: ${r.why} | ${r.stem}`));
  out.push('', `cost so far: writer Rs ${cache.cost.writer.toFixed(2)}, checkers Rs ${cache.cost.checker.toFixed(2)}`);
  return out.join('\n');
}
