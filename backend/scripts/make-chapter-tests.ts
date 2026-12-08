// Measured learning, build step 2 (featur1.txt): a chapter's pre / post test QUESTION BANK, made ONCE.
// Owner 2026-12-08: students must not all get the same questions -> 10 SLOTS (section + style + difficulty) x 6 checked
// VERSIONS; each test takes one version per slot, the post-test only unseen ones (migration measured-learning-bank).
//   1. PLAN     code: shared/chapter-tests.ts planSlots (10 slots over the sections; recall / apply / assertion-reason /
//               compare; difficulty 1-3).
//   2. WRITER   --writer deepseek (DeepSeek V4.1 Flash, Sarvam Token Factory, route chapter_tests; 2 slots per call) |
//               haiku (Claude Haiku 5.5, AICredits; 1 slot per call with a large budget: on AICredits it always thinks,
//               even at "low" / thinking off, and 4,400 tokens ran out before the answer, 2026-12-08) |
//               sonnet (Claude Sonnet 5.5, AICredits, ~10x the price). AICredits gets NCERT text only, no student data.
//   3. CODE     quiz gates (finalizeQuiz: 4 options, no "all of the above", no length giveaway, a cited passage,
//               numericals recomputed), assertion-reason options in the standard order, version checks (right
//               section, nothing close to in-class questions, no "the passage" in explanations), bank checks (no near
//               copy inside a slot; never the same fact as another slot: sameThing on stems, explanations, options).
//   4. CHECKER  Sarvam 105B answers every question WITHOUT the key from the cited passages; its quote must be real and
//               its answer must equal the key (agents/validator.ts on the offline route chapter_tests_check).
//   Up to 3 rounds; each round asks only for the versions still missing. 5. OWNER reads the review file; --save after.
// Usage (in backend/):
//   npx tsx scripts/make-chapter-tests.ts --chapter 10 --writer deepseek
//   npx tsx scripts/make-chapter-tests.ts --chapter 10 --writer haiku --key D:/keys/aicredits.txt.txt
//   npx tsx scripts/make-chapter-tests.ts --chapter 10 --writer deepseek --save        (after the owner read the file)
// Review file: <repo>/chapter-tests-review-ch<N>-<writer>.txt (gitignored). Cache: <OS temp>/vv-chapter-tests/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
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
import { compareNumericAnswer } from '../src/verify/numeric.ts';
import { toQuestionRows } from '../src/agents/quiz-pipeline.ts';
import type { ChunkHit } from '../src/shared/retrieval.ts';
import {
  AR_OPTIONS, bankConflict, MIN_VERSIONS, overlap, planSlots, planSlotsFrom, restoreAssertionReason, sectionOf, shortSlots, versionProblems,
  VERSIONS, type Bank, type Section, type Slot,
} from '../src/shared/chapter-tests.ts';

// Sections whose "apply" slots are numericals (calculation chapters).
const NUMERIC_SECTIONS: Record<number, string[]> = { 9: ['9.2.4', '9.3.7'], 10: [], 11: ['11.4', '11.6.1', '11.7'], 12: [] };
// Hand-made slot plans (10 sections in NCERT order) where the weight plan would leave out exam-core sections.
// Ch 9 has 15 sections: the weight plan dropped the mirror / lens formula numericals and the power of a lens.
// Ch 1: the weight plan spent 2 slots on balancing and dropped double displacement, corrosion and rancidity.
// Ch 3: it dropped displacement by metals, the reactivity series and prevention of corrosion.
const SLOT_PLAN: Record<number, string[]> = {
  1: ['1.1', '1.1.2', '1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.2.5', '1.3.1', '1.3.2'],
  3: ['3.1.1', '3.1.2', '3.2.1', '3.2.4', '3.2.5', '3.3', '3.3.1', '3.4.4', '3.4.6', '3.5.1'],
  // Ch 7: the weight plan put 3 slots on human reproduction and dropped fission, regeneration and spores.
  7: ['7.1', '7.2.1', '7.2.3', '7.2.5', '7.2.6', '7.3.1', '7.3.2', '7.3.2', '7.3.3', '7.3.3'],
  9: ['9.1', '9.2', '9.2.2', '9.2.4', '9.3.1', '9.3.2', '9.3.3', '9.3.5', '9.3.7', '9.3.8'],
};

const WRITERS = {
  deepseek: { label: 'DeepSeek V4.1 Flash (Sarvam Token Factory)', aic: null, slotsPerCall: 2 },
  haiku: { label: 'Claude Haiku 5.5 (AICredits)', aic: 'anthropic/claude-haiku-5.5', slotsPerCall: 1 },
  sonnet: { label: 'Claude Sonnet 5.5 (AICredits)', aic: 'anthropic/claude-sonnet-5.5', slotsPerCall: 1 },
} as const;
type WriterName = keyof typeof WRITERS;
const MAX_ROUNDS = 3;

const args = process.argv.slice(2);
const arg = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const CHAPTER = Number(arg('--chapter') ?? 10);
const WRITER = (arg('--writer') ?? 'deepseek') as WriterName;
const SAVE = args.includes('--save');
if (!WRITERS[WRITER]) throw new Error(`--writer must be one of ${Object.keys(WRITERS).join(', ')}`);
const keyFile = arg('--key');
if (keyFile) process.env.AICREDITS_API_KEY = readFileSync(keyFile, 'utf8').trim();
if (WRITERS[WRITER].aic && !process.env.AICREDITS_API_KEY && !SAVE && !args.includes('--remove')) {
  throw new Error('AICredits writer: pass --key <file>');
}

const DIR = join(tmpdir(), 'vv-chapter-tests');
mkdirSync(DIR, { recursive: true });
const CACHE = join(DIR, `bank-ch${CHAPTER}-${WRITER}.json`);
const REVIEW = join(process.cwd(), '..', `chapter-tests-review-ch${CHAPTER}-${WRITER}.txt`);
const db = adminClient().database;

// ---------------------------------------------------------------------------------------------------------------------
// Chapter, sections, passages, in-class questions
// ---------------------------------------------------------------------------------------------------------------------
const chRes = await db.from('chapters').select('id, number, title_en, subject_code, assessment_scope')
  .eq('board_code', 'CBSE').eq('grade', 10).eq('number', CHAPTER).single();
if (chRes.error || !chRes.data) throw new Error(`chapter ${CHAPTER}: ${chRes.error?.message ?? 'not found'}`);
const chapter = chRes.data as { id: string; number: number; title_en: string; subject_code: string; assessment_scope: string };
if (chapter.assessment_scope !== 'summative') throw new Error(`Chapter ${CHAPTER} is formative only: no pre / post test.`);

interface Cache {
  chapter: number; writer: WriterName; model: string; slots: Slot[]; objectives: Record<number, string>; bank: Record<number, QuizQuestion[]>;
  log: string[]; rejected: { round: number; slot: number; reason: string }[]; costs: { writer: number; checker: number };
  rounds: number; firstRound: { written: number; passedCode: number; passedCheck: number }; seconds: number;
  /** Versions taken out after a human read (--remove). */
  removed?: { id: string; stem: string; why: string }[];
}

if (SAVE) {
  if (!existsSync(CACHE)) throw new Error(`no cache for chapter ${CHAPTER} / ${WRITER}: run without --save first`);
  await save(JSON.parse(readFileSync(CACHE, 'utf8')) as Cache);
  process.exit(0);
}

// --remove 3.4,8.6 "why": drop versions after a human read (Claude or the owner), renumber, rewrite the review file.
const REMOVE = arg('--remove');
if (REMOVE) {
  if (!existsSync(CACHE)) throw new Error(`no cache for chapter ${CHAPTER} / ${WRITER}`);
  const c = JSON.parse(readFileSync(CACHE, 'utf8')) as Cache;
  const why = args[args.indexOf('--remove') + 2] && !args[args.indexOf('--remove') + 2].startsWith('--') ? args[args.indexOf('--remove') + 2] : 'removed after review';
  const ids = REMOVE.split(',').map((x) => x.trim()).filter(Boolean);
  const drop = new Map<number, Set<number>>();
  for (const id of ids) {
    const m = /^(\d+)\.(\d+)$/.exec(id);
    if (!m || !c.bank[Number(m[1])]?.[Number(m[2]) - 1]) throw new Error(`no version ${id} in the bank`);
    if (!drop.has(Number(m[1]))) drop.set(Number(m[1]), new Set());
    drop.get(Number(m[1]))!.add(Number(m[2]) - 1);
  }
  for (const [slot, idx] of drop) {
    for (const i of [...idx]) {
      const q = c.bank[slot][i];
      (c.removed ??= []).push({ id: `${slot}.${i + 1}`, stem: q.stem, why });
    }
    c.bank[slot] = c.bank[slot].filter((_, i) => !idx.has(i));
  }
  writeFileSync(CACHE, JSON.stringify(c, null, 1));
  writeFileSync(REVIEW, review(c));
  console.log(`removed ${ids.join(', ')}; versions per slot now [${c.slots.map((s) => c.bank[s.slot].length).join(' ')}]; review file rewritten (versions renumbered)`);
  process.exit(0);
}

const kpRes = await db.from('class_key_points').select('id, section_no, title, sort').eq('chapter_id', chapter.id).order('sort');
if (kpRes.error) throw new Error(kpRes.error.message);
const keyPoints = kpRes.data as { id: string; section_no: string; title: string }[];

const chunkRes = await db.from('document_chunks').select('id, page_start, page_end, section_path, content, chunk_index')
  .eq('chapter_id', chapter.id).eq('language', 'en').order('page_start').order('chunk_index');
if (chunkRes.error) throw new Error(chunkRes.error.message);
const firstSection = keyPoints[0]?.section_no ?? null;
// Exercises / "What you have learnt" are left out: tests are about the taught sections.
const chunks = (chunkRes.data as { id: string; page_start: number; page_end: number; section_path: string | null; content: string }[])
  .filter((c) => c.section_path === null || sectionOf(c.section_path) !== null)
  .map((c) => ({ ...c, section: sectionOf(c.section_path) ?? firstSection }));
const passages: ChunkHit[] = chunks.map((c) => ({
  chunk_id: c.id, chapter_id: chapter.id, chapter_number: chapter.number, chapter_title_en: chapter.title_en,
  subject_code: chapter.subject_code, page_start: c.page_start, page_end: c.page_end, section_path: c.section_path,
  content: c.content, rank: 0,
}));
const sectionByChunk = new Map(chunks.map((c) => [c.id, c.section]));
const sections: Section[] = keyPoints.map((k) => ({
  no: k.section_no, title: k.title.replace(/^\s*\d+(\.\d+)*\s*/, ''),
  weight: chunks.filter((c) => c.section === k.section_no).length,
}));

const cqRes = await db.from('class_questions').select('question').in('topic_id', keyPoints.map((k) => k.id));
const exRes = await db.from('class_exams').select('question').eq('chapter_id', chapter.id);
if (cqRes.error || exRes.error) throw new Error((cqRes.error ?? exRes.error)!.message);
const classTexts = [...(cqRes.data ?? []), ...(exRes.data ?? [])].map((r) => (r as { question: string }).question);

// ---------------------------------------------------------------------------------------------------------------------
// Writer prompt
// ---------------------------------------------------------------------------------------------------------------------
const SYSTEM = [
  'You write a QUESTION BANK for the pre-test and post-test of one chapter of CBSE Class 10 Science (NCERT textbook,',
  '2026-27 board exam). The tests measure learning: a student answers one version of every slot BEFORE the online class',
  'and a DIFFERENT version of every slot AFTER it. So for each slot you write several VERSIONS that:',
  '- all test EXACTLY the slot\'s OBJECTIVE (nothing else), in the slot\'s style and at its difficulty: a student who',
  '  has the objective gets any version right, one who does not gets any version wrong. A recall question is never a',
  '  version of an apply slot, and an easy question never a version of a difficulty-3 slot;',
  '- are each a different question: a different situation, example or wording, and where the section allows, a',
  '  different right answer, so seeing one version does not give away another.',
  'Rules for every question:',
  '- It must be answerable using ONLY ideas in the numbered NCERT passages; list them in "sources". New everyday',
  '  situations are welcome (CBSE competency style) as long as the answer follows from the passages. Never test a fact',
  '  that is not in the passages.',
  '- Clear, plain English a 15-year-old understands; exactly one correct answer; no trick wording; no question that',
  '  two options could answer (e.g. an eye defect that fits two names).',
  '- MCQ: exactly 4 options of similar length and style that mean 4 clearly different things; wrong options are common',
  '  student mistakes and clearly wrong by the passages; "answer" = the index 0-3 of the correct option. Never "all of',
  '  the above", "none of the above" or "both A and B".',
  '- Do not copy or reword any question in the "Already used in class" list.',
  '- Different SLOTS must test different facts: a version must never test the same fact as a question of another slot',
  '  (listed under "Other slots"), because a test takes one version from every slot.',
  'Styles:',
  '- recall: one key fact, term or definition from the section.',
  '- apply: a short real-life situation (1-2 sentences: home, school, road, sky, a doctor\'s visit ...) and a question',
  '  about it that needs the section\'s idea.',
  '- reason: Assertion-Reason. The stem is "Assertion (A): <statement> Reason (R): <statement>" and the options are',
  `  EXACTLY these four, in this order: ${AR_OPTIONS.map((o) => `"${o}"`).join(' | ')}. Vary which option is right.`,
  '  NEVER make both A and R false (none of the four options would be right). Choose option 1 only when R really',
  '  explains WHY A is true; when both are true but R is about something else, the answer is option 2.',
  '- compare: compare two things or processes from the section, or put steps in the right order.',
  '"numeric" questions (only when a slot says numeric): all values given in the stem; no "options". A CALCULATOR',
  '  recomputes the answer from "given" + "expression", so they must be exactly this shape:',
  '  "given" = a JSON OBJECT (never a list or a sentence) of short symbols to value + unit, signs included, e.g.',
  '  {"u": "-30 cm", "f": "-20 cm", "h": "4 cm"} or {"V": "12 V", "R": "4 ohm"};',
  '  "expression" = ONE formula for the asked quantity using only those symbols, numbers, + - * / ^ ( ): no "v =",',
  '  no "where", no words. Put steps inside each other, e.g. image height with a mirror: -(1/(1/f - 1/u))/u * h;',
  '  "unit" = the answer\'s unit (cm, m, A, V, ohm, W, J; "" for a magnification); "answer" = number and unit, e.g.',
  '  "-60 cm". Use the NCERT sign convention (distances from the pole / optical centre; along the incident light +).',
  '  Example: {"type":"numeric","stem":"An object is placed 30 cm in front of a concave mirror of focal length 20 cm.',
  '  Where is the image formed?","given":{"u":"-30 cm","f":"-20 cm"},"expression":"1/(1/f - 1/u)","unit":"cm",',
  '  "answer":"-60 cm","explanation":"...","difficulty":3,"sources":[5]}',
  '"explanation": 1-2 simple sentences saying why the right answer is right (students read it after the post-test).',
  '  State the science directly; never write "the passage", "the text" or "the textbook says".',
  '"difficulty": copy it from the slot.',
  'Return ONLY JSON: {"slots":[{"slot":1,"versions":[{"type":"mcq","stem":"","options":["","","",""],"answer":0,"explanation":"","difficulty":1,"sources":[2]}]}]}',
].join('\n');

function passagesText(): string {
  return passages.map((p, i) =>
    `[${i + 1}] ${p.section_path ?? 'introduction'} (p. ${p.page_start}${p.page_end !== p.page_start ? `-${p.page_end}` : ''})\n${p.content}`).join('\n\n');
}

const slotLine = (s: Slot) => `slot ${s.slot}: section ${s.section} ${s.sectionTitle} | ${s.type} | style ${s.style} | ` +
  `difficulty ${s.difficulty}\n  OBJECTIVE: ${objectives.get(s.slot) ?? '(none)'}`;

// ---------------------------------------------------------------------------------------------------------------------
// Step 1b: one learning OBJECTIVE per slot (found 2026-12-08: with only "section + style + difficulty", versions of a
// slot drifted in level (recall questions in an "apply" slot) and two slots tested the same fact). Every version must
// test its slot's objective; the objectives must all be different facts. One small writer call (+1 retry).
// ---------------------------------------------------------------------------------------------------------------------
const OBJ_SYSTEM = [
  'You plan the 10 question slots of a pre-test / post-test for one chapter of CBSE Class 10 Science (NCERT textbook).',
  'For each slot write ONE learning objective: one specific idea or skill from that slot\'s section that a student',
  'should have after the class, written as "The student can ..." (at most 25 words).',
  'It must fit the slot\'s style and difficulty: recall = knows one key fact or term; apply = uses one idea in a',
  'real-life situation; reason = judges an assertion about one idea and its reason; compare = compares two things or',
  'puts steps in order. Difficulty 1 = basic, 2 = standard, 3 = harder (needs understanding, not memory).',
  'All 10 objectives must be about DIFFERENT facts (never two objectives whose answers are the same fact) and together',
  'cover the most important ideas of the chapter. Only ideas that are in the numbered NCERT passages.',
  'Return ONLY JSON: {"objectives":[{"slot":1,"objective":"The student can ..."}]}',
].join('\n');
const ObjReply = z.object({ objectives: z.array(z.object({ slot: z.coerce.number().int(), objective: z.string().min(10).max(300) })).max(12) });

async function planObjectives(): Promise<{ map: Map<number, string>; cost: number; notes: string[] }> {
  const notes: string[] = [];
  let cost = 0;
  let best = new Map<number, string>();
  let fix = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const messages = [
      { role: 'system' as const, content: OBJ_SYSTEM },
      { role: 'user' as const, content: [
        `Chapter ${chapter.number}: ${chapter.title_en}`,
        `NCERT passages:\n${passagesText()}`,
        `Slots:\n${slots.map((s) => `slot ${s.slot}: section ${s.section} ${s.sectionTitle} | style ${s.style}${s.type === 'numeric' ? ' (a numerical: calculate a value)' : ''} | difficulty ${s.difficulty}`).join('\n')}`,
        ...(fix ? [`Your last plan had problems, fix them: ${fix}`] : []),
      ].join('\n\n') },
    ];
    let content = '';
    try {
      const w = WRITERS[WRITER];
      if (w.aic) {
        const r = await aicChat(w.aic, messages, { maxTokens: 7000, temperature: 0.3, json: true, reasoningEffort: 'low', timeoutMs: 180_000 });
        content = r.content; cost += r.costInr;
      } else {
        const r = await chat('chapter_tests', messages, { maxTokens: 1500 });
        content = r.content; cost += r.costInr;
      }
    } catch (e) {
      notes.push(`objectives call ${attempt} failed: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    const parsed = ObjReply.safeParse(extractJson(content));
    if (!parsed.success) { notes.push(`objectives call ${attempt}: unusable JSON`); fix = 'reply with the JSON shape asked for'; continue; }
    const map = new Map(parsed.data.objectives.filter((o) => slots.some((s) => s.slot === o.slot)).map((o) => [o.slot, o.objective.trim()]));
    const problems: string[] = [];
    for (const s of slots) if (!map.has(s.slot)) problems.push(`slot ${s.slot} has no objective`);
    const list = [...map];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (overlap(list[i][1], list[j][1]) > 0.5) problems.push(`slots ${list[i][0]} and ${list[j][0]} are about the same idea`);
      }
    }
    if (map.size >= best.size) best = map;
    if (!problems.length) return { map, cost, notes };
    notes.push(`objectives call ${attempt}: ${problems.join('; ')}`);
    fix = problems.join('; ');
  }
  for (const s of slots) if (!best.has(s.slot)) best.set(s.slot, `The student can answer a ${s.style} question on ${s.sectionTitle}.`);
  return { map: best, cost, notes };
}

function userMessage(part: { slot: Slot; want: number }[], bank: Bank, fixes: Map<number, string[]>): string {
  const mine = new Set(part.map((p) => p.slot.slot));
  const others = slots.filter((s) => !mine.has(s.slot)).map((s) => {
    const have = bank.get(s.slot) ?? [];
    return `${slotLine(s)}${have.length ? `\n${have.map((q) => `    - ${q.stem}`).join('\n')}` : ''}`;
  });
  return [
    `Chapter ${chapter.number}: ${chapter.title_en}`,
    `NCERT passages:\n${passagesText()}`,
    `Already used in class (do not reuse or reword):\n${classTexts.map((t) => `- ${t}`).join('\n') || '- (none)'}`,
    `Other slots of this test (never test the same facts as their questions):\n${others.join('\n')}`,
    `Write versions for these slots:\n${part.map(({ slot, want }) => {
      const have = bank.get(slot.slot) ?? [];
      const fix = fixes.get(slot.slot);
      return `${slotLine(slot)} -> write ${want} new version(s)` +
        (have.length ? `\n  versions already accepted (write different ones):\n${have.map((q) => `    - ${q.stem}`).join('\n')}` : '') +
        (fix?.length ? `\n  rejected last time: ${fix.slice(0, 6).join('; ')}` : '');
    }).join('\n')}`,
  ].join('\n\n');
}

const SlotReply = z.object({ slot: z.coerce.number().int(), versions: z.array(z.unknown()).max(12) });
const Reply = z.object({ slots: z.array(z.unknown()).max(10) });

async function write(part: { slot: Slot; want: number }[], bank: Bank, fixes: Map<number, string[]>):
  Promise<{ got: { slot: Slot; raw: z.infer<typeof ModelQuestion> }[]; cost: number; model: string }> {
  const w = WRITERS[WRITER];
  const messages = [
    { role: 'system' as const, content: SYSTEM },
    { role: 'user' as const, content: userMessage(part, bank, fixes) },
  ];
  const n = part.reduce((k, p) => k + p.want, 0);
  let content = '', cost = 0, model = '';
  try {
    if (w.aic) {
      // Room for the hidden thinking (~4k tokens seen) plus ~300 tokens per question.
      const r = await aicChat(w.aic, messages, { maxTokens: 6000 + 350 * n, temperature: 0.5, json: true, reasoningEffort: 'low', timeoutMs: 240_000 });
      content = r.content; cost = r.costInr; model = r.model;
    } else {
      const r = await chat('chapter_tests', messages, { maxTokens: 800 + 350 * n });
      content = r.content; cost = r.costInr; model = r.model;
    }
  } catch (e) {
    console.log(`  writer call failed for slots ${part.map((p) => p.slot.slot).join(', ')}: ${e instanceof Error ? e.message : e}`);
    return { got: [], cost, model };
  }
  // 2026-12-08 Ch 9: numerical slots came back with 0 usable versions and no reason; keep the raw reply to see why.
  const dump = (why: string) => {
    const file = join(DIR, `raw-ch${CHAPTER}-slots${part.map((p) => p.slot.slot).join('-')}-${Date.now()}.txt`);
    writeFileSync(file, content);
    console.log(`  writer reply for slots ${part.map((p) => p.slot.slot).join(', ')}: ${why} (raw reply: ${file})`);
  };
  const parsed = Reply.safeParse(extractJson(content));
  if (!parsed.success) {
    dump('not usable JSON');
    return { got: [], cost, model };
  }
  const got: { slot: Slot; raw: z.infer<typeof ModelQuestion> }[] = [];
  const unreadable: string[] = [];
  for (const rawSlot of parsed.data.slots) {
    const s = SlotReply.safeParse(rawSlot);
    const entry = s.success ? part.find((p) => p.slot.slot === s.data.slot) : undefined;
    if (!s.success || !entry) { unreadable.push('a slot entry without a known slot number'); continue; }
    for (const v of s.data.versions) {
      // Haiku often types an assertion-reason MCQ as "reason" / "assertion-reason" (whole slot lost, Ch 1-3 2026-12-08).
      const q = ModelQuestion.safeParse(entry.slot.type === 'mcq' && v && typeof v === 'object' ? { ...v, type: 'mcq' } : v);
      if (q.success) got.push({ slot: entry.slot, raw: q.data });
      else unreadable.push(q.error.issues.slice(0, 2).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
  }
  if (unreadable.length) dump(`${unreadable.length} version(s) unreadable: ${[...new Set(unreadable)].slice(0, 3).join(' | ')}`);
  else if (!got.length) dump('no versions');
  return { got, cost, model };
}

/** The quiz gates for one question, then the slot's difficulty and (assertion-reason) the standard option order. */
function gate(raw: z.infer<typeof ModelQuestion>, slot: Slot): { q?: QuizQuestion; reason?: string } {
  const out = finalizeQuiz({ questions: [raw] }, { passages, count: 1, language: 'en', assessmentScope: 'summative', types: [slot.type] });
  if (!out.questions.length) return { reason: out.rejected[0]?.reason ?? 'rejected by the quiz gates' };
  let q: QuizQuestion = { ...out.questions[0], difficulty: slot.difficulty };
  if (slot.style === 'reason') {
    const fixed = restoreAssertionReason(q);
    if (!fixed) return { reason: 'assertion-reason needs "Assertion (A): ... Reason (R): ..." and the 4 standard options' };
    q = fixed;
  }
  return { q };
}

// The checker runs on the longer offline route (the agent asks for 'validator').
const checkCtx: AgentContext = { chat: (task, messages, o) => chat(task === 'validator' ? 'chapter_tests_check' : task, messages, o) };

// ---------------------------------------------------------------------------------------------------------------------
// Rounds
// ---------------------------------------------------------------------------------------------------------------------
const slots = SLOT_PLAN[CHAPTER]
  ? planSlotsFrom(sections, SLOT_PLAN[CHAPTER], NUMERIC_SECTIONS[CHAPTER] ?? [])
  : planSlots(sections, NUMERIC_SECTIONS[CHAPTER] ?? []);
let objectives = new Map<number, string>();
const bank: Bank = new Map(slots.map((s) => [s.slot, []]));
const fixes = new Map<number, string[]>();
const rejected: Cache['rejected'] = [];
const log: string[] = [];
const costs = { writer: 0, checker: 0 };
const firstRound = { written: 0, passedCode: 0, passedCheck: 0 };
let writerModel = '';
const started = Date.now();
let round = 0;
const reject = (slot: number, reason: string) => {
  rejected.push({ round, slot, reason });
  fixes.set(slot, [...(fixes.get(slot) ?? []), reason]);
};

console.log(`Chapter ${chapter.number} ${chapter.title_en}: ${sections.length} sections, ${passages.length} passages, ` +
  `${classTexts.length} in-class questions; writer ${WRITERS[WRITER].label}; ${slots.length} slots x ${VERSIONS} versions`);

// --resume: keep the cached bank + objectives and only fill the slots that are still short (new rounds).
if (args.includes('--resume')) {
  if (!existsSync(CACHE)) throw new Error(`no cache for chapter ${CHAPTER} / ${WRITER} to resume`);
  const c = JSON.parse(readFileSync(CACHE, 'utf8')) as Cache;
  if (JSON.stringify(c.slots) !== JSON.stringify(slots)) throw new Error('the slot plan changed since the cached run: cannot resume');
  objectives = new Map(Object.entries(c.objectives).map(([k, v]) => [Number(k), v]));
  for (const s of slots) bank.set(s.slot, c.bank[s.slot] ?? []);
  rejected.push(...c.rejected);
  log.push(...c.log, `resumed (${new Date().toISOString().slice(0, 16)} UTC)`);
  costs.writer = c.costs.writer; costs.checker = c.costs.checker;
  Object.assign(firstRound, c.firstRound);
  round = c.rounds;
  writerModel = c.model;
  for (const r of c.rejected) fixes.set(r.slot, [...(fixes.get(r.slot) ?? []), r.reason]);
} else {
  const plan = await planObjectives();
  objectives = plan.map;
  costs.writer += plan.cost;
  log.push(...plan.notes, `objectives planned: writer Rs ${plan.cost.toFixed(2)}`);
  for (const n of plan.notes) console.log(`  ${n}`);
}
console.log(`objectives:\n${slots.map((s) => `  ${s.slot}. ${objectives.get(s.slot)}`).join('\n')}`);

const lastRound = round + MAX_ROUNDS;
while (round < lastRound) {
  round++;
  // One extra version is asked for in each slot that is short, so one reject does not cost a whole round.
  const todo = slots.map((s) => ({ slot: s, want: Math.max(0, VERSIONS - bank.get(s.slot)!.length) }))
    .filter((t) => t.want > 0).map((t) => ({ ...t, want: t.want + 1 }));
  if (!todo.length) break;
  const prevFixes = new Map(fixes);
  fixes.clear();

  // Write (batches), then the code gates. Candidates are held in a scratch bank so versions of one round are also
  // compared with each other.
  const scratch: Bank = new Map([...bank].map(([k, v]) => [k, [...v]]));
  const candidates: { slot: Slot; q: QuizQuestion }[] = [];
  let returned = 0;
  const per = WRITERS[WRITER].slotsPerCall;
  for (let i = 0; i < todo.length; i += per) {
    const part = todo.slice(i, i + per);
    const w = await write(part, bank, prevFixes);
    costs.writer += w.cost;
    if (w.model) writerModel = w.model;
    returned += w.got.length;
    for (const { slot, raw } of w.got) {
      if (round === 1) firstRound.written++;
      const g = gate(raw, slot);
      if (!g.q) { reject(slot.slot, g.reason!); continue; }
      const problems = versionProblems(slot, g.q, (id) => sectionByChunk.get(id) ?? null, classTexts);
      const conflict = bankConflict(scratch, slot.slot, g.q);
      if (conflict) problems.push(conflict);
      if (problems.length) { for (const p of problems) reject(slot.slot, p); continue; }
      if (round === 1) firstRound.passedCode++;
      scratch.get(slot.slot)!.push(g.q);
      candidates.push({ slot, q: g.q });
    }
  }

  // Checker, 10 questions per call.
  const ok = new Set<QuizQuestion>();
  const why = new Map<string, string>();
  // Numericals (2026-12-08): the Sarvam checker (reasoning off) calls them "not answerable" because the passages hold
  // only the formula. Instead the Maths agent solves the stem from the cited passages (its own formula, code computes)
  // and its CHECKED answer must equal the key.
  for (const c of candidates.filter((x) => x.q.type === 'numeric')) {
    const cited = passages.filter((p) => c.q.sourceChunkIds.includes(p.chunk_id));
    const run = await runMath({ question: c.q.stem, language: 'en', passages: cited, status: 'grounded' });
    costs.checker += run.usage?.costInr ?? 0;
    const m = run.output;
    if (m.check !== 'verified' && m.check !== 'corrected') { why.set(c.q.stem.slice(0, 200), `maths check could not verify an answer (${m.modelAnswer || 'none'})`); continue; }
    if (!m.answerValue || !compareNumericAnswer(m.answerValue, c.q.answer).match) { why.set(c.q.stem.slice(0, 200), `maths check got ${m.answer}, key is ${c.q.answer}`); continue; }
    ok.add(c.q);
  }
  const mcqs = candidates.filter((x) => x.q.type !== 'numeric');
  for (let i = 0; i < mcqs.length; i += 10) {
    const batch = mcqs.slice(i, i + 10).map((c) => c.q);
    // One unusable verdict (e.g. a quote over 300 characters) fails the whole batch: check it again in two halves.
    const runs = [batch];
    for (let h = 0; h < runs.length; h++) {
      const run = await runValidator({ questions: runs[h], passages }, checkCtx);
      costs.checker += run.usage?.costInr ?? 0;
      if (run.source === 'fallback' && h === 0 && runs[0].length > 1) {
        const mid = Math.ceil(runs[0].length / 2);
        runs.push(runs[0].slice(0, mid), runs[0].slice(mid));
        console.log(`  checker batch failed (${run.error}): checking it again in two halves`);
        continue;
      }
      if (run.source === 'fallback') console.log(`  checker failed for ${runs[h].length} question(s) (${run.error}): rejected`);
      for (const q of run.output.accepted) ok.add(q);
      for (const r of run.output.rejected) why.set(r.stem, r.reason);
    }
  }
  for (const c of candidates) {
    if (!ok.has(c.q)) { reject(c.slot.slot, `checker: ${why.get(c.q.stem.slice(0, 200)) ?? 'not confirmed'}`); continue; }
    if (round === 1) firstRound.passedCheck++;
    const versions = bank.get(c.slot.slot)!;
    if (versions.length >= VERSIONS) continue;
    const conflict = bankConflict(bank, c.slot.slot, c.q);
    if (conflict) { reject(c.slot.slot, conflict); continue; }
    versions.push(c.q);
  }

  const filled = slots.map((s) => bank.get(s.slot)!.length);
  const line = `round ${round}: asked ${todo.reduce((n, t) => n + t.want, 0)} version(s) in ${todo.length} slot(s), ` +
    `${returned} returned, ${candidates.length} passed code; versions per slot now [${filled.join(' ')}]; ` +
    `writer Rs ${costs.writer.toFixed(2)}, checker Rs ${costs.checker.toFixed(2)}`;
  log.push(line);
  console.log(line);
}

const cache: Cache = {
  chapter: CHAPTER, writer: WRITER, model: writerModel, slots, objectives: Object.fromEntries(objectives), bank: Object.fromEntries(bank), log, rejected, costs,
  rounds: round, firstRound, seconds: (Date.now() - started) / 1000,
};
writeFileSync(CACHE, JSON.stringify(cache, null, 1));
writeFileSync(REVIEW, review(cache));
const short = shortSlots(slots, bank);
const total = [...bank.values()].reduce((n, v) => n + v.length, 0);
console.log(`\nfirst round: ${firstRound.passedCode}/${firstRound.written} passed code, ${firstRound.passedCheck} passed the checker`);
console.log(`bank: ${total} questions; ${short.length ? `slots below ${MIN_VERSIONS} versions: ${short.join(', ')} (NOT saveable)` : 'every slot usable'}`);
console.log(`cost: writer Rs ${costs.writer.toFixed(2)} + checker Rs ${costs.checker.toFixed(2)}`);
console.log(`review file: ${REVIEW}`);

// ---------------------------------------------------------------------------------------------------------------------
// Review file (for the owner) and save
// ---------------------------------------------------------------------------------------------------------------------
function pages(q: QuizQuestion): string {
  return q.citations.map((c) => `${c.section ?? 'intro'}, p. ${c.pageStart}${c.pageEnd !== c.pageStart ? `-${c.pageEnd}` : ''}`).join('; ');
}

function review(c: Cache): string {
  const b = new Map(Object.entries(c.bank).map(([k, v]) => [Number(k), v]));
  const total = [...b.values()].reduce((n, v) => n + v.length, 0);
  const short = shortSlots(c.slots, b);
  const out = [
    `CHAPTER ${chapter.number} PRE / POST TEST QUESTION BANK (${chapter.title_en})`,
    `Writer ${WRITERS[c.writer].label} [${c.model}]; checker Sarvam 105B (answers without the key).`,
    `Made ${new Date().toISOString().slice(0, 16)} UTC in ${c.seconds.toFixed(0)} s, ${c.rounds} round(s).`,
    `Cost: writer Rs ${c.costs.writer.toFixed(2)} + checker Rs ${c.costs.checker.toFixed(2)} = Rs ${(c.costs.writer + c.costs.checker).toFixed(2)}`,
    `First round: ${c.firstRound.passedCode}/${c.firstRound.written} passed the code checks, ${c.firstRound.passedCheck} passed the checker.`,
    `Bank: ${total} questions (${c.slots.length} slots, up to ${VERSIONS} versions each). ` +
      (short.length ? `NOT SAVEABLE: slots ${short.join(', ')} have fewer than ${MIN_VERSIONS} versions.` : 'Every slot is usable.'),
    '',
    'LEARNING OBJECTIVES (one per slot; every version of a slot tests its objective):',
    ...c.slots.map((s) => `  ${s.slot}. ${c.objectives?.[s.slot] ?? '(none)'}`),
    '',
    'HOW IT IS USED: a test = one version from EVERY slot (10 questions). Pre-test: random versions. Post-test: versions',
    'the student has not seen. So all versions of one slot must be the SAME LEVEL and test the SAME SKILL.',
    'WHAT TO CHECK (owner): each question correct and clear? Versions of a slot the same level? Anything off the NCERT',
    'book or close to an in-class question? Write the slot + version numbers to fix or remove (e.g. "3.2 remove").',
    '',
  ];
  for (const s of c.slots) {
    const versions = b.get(s.slot) ?? [];
    out.push(`SLOT ${s.slot}  section ${s.section} ${s.sectionTitle}  |  ${s.style}, difficulty ${s.difficulty}  |  ${versions.length} version(s)`,
      `  objective: ${c.objectives?.[s.slot] ?? '(none)'}`);
    versions.forEach((q, i) => {
      out.push(`  ${s.slot}.${i + 1}  ${q.stem}`);
      for (const [j, o] of (q.options ?? []).entries()) out.push(`        ${'abcd'[j]}) ${o}${j === q.answerIndex ? '   <-- right' : ''}`);
      if (q.type === 'numeric') out.push(`        answer: ${q.answer}  (${q.work?.expression})`);
      out.push(`        why: ${q.explanation}`, `        NCERT: ${pages(q)}`);
    });
    out.push('');
  }
  if (c.removed?.length) {
    out.push('REMOVED AFTER REVIEW (old number, reason, question):', ...c.removed.map((r) => `  ${r.id} (${r.why}): ${r.stem}`), '');
  }
  out.push('REJECTED ON THE WAY (round, slot, reason):', ...c.rejected.map((r) => `  r${r.round} slot ${r.slot}: ${r.reason}`), '');
  out.push('LOG:', ...c.log.map((l) => `  ${l}`));
  return out.join('\n') + '\n';
}

async function save(c: Cache): Promise<void> {
  const b = new Map(Object.entries(c.bank).map(([k, v]) => [Number(k), v]));
  const short = shortSlots(c.slots, b);
  if (short.length) throw new Error(`slots ${short.join(', ')} have fewer than ${MIN_VERSIONS} versions: nothing saved`);
  const existing = await db.from('chapter_test_items').select('question_id').eq('chapter_id', chapter.id);
  if (existing.error) throw new Error(existing.error.message);
  if (existing.data.length) throw new Error(`chapter ${CHAPTER} already has ${existing.data.length} bank rows: nothing saved (replacing needs a decision)`);

  const writerLabel = WRITERS[c.writer].aic ?? c.model ?? 'deepseekv4.1-flash-1017';
  const questionRows: Record<string, unknown>[] = [];
  const keyRows: Record<string, unknown>[] = [];
  const itemRows: Record<string, unknown>[] = [];
  for (const s of c.slots) {
    for (const [i, q] of (b.get(s.slot) ?? []).entries()) {
      const [row] = toQuestionRows([q], { chapterId: chapter.id, language: 'en', generatedBy: writerLabel, validatedBy: 'sarvam-105b', newId: randomUUID });
      questionRows.push({ ...row.question, purpose: 'chapter_test' });
      keyRows.push(row.key);
      itemRows.push({ chapter_id: chapter.id, slot: s.slot, version: i + 1, question_id: row.question.id,
        section_no: s.section, style: s.style, difficulty: s.difficulty, objective: c.objectives[s.slot] });
    }
  }
  const qs = await db.from('questions').insert(questionRows);
  if (qs.error) throw new Error(`questions: ${qs.error.message}`);
  const undo = async (why: string) => {
    await db.from('questions').delete().in('id', questionRows.map((r) => r.id as string)); // keys cascade
    throw new Error(`${why}: nothing saved (questions removed again)`);
  };
  const ks = await db.from('question_keys').insert(keyRows);
  if (ks.error) await undo(`question_keys: ${ks.error.message}`);
  const is = await db.from('chapter_test_items').insert(itemRows);
  if (is.error) await undo(`chapter_test_items: ${is.error.message}`);
  console.log(`saved chapter ${CHAPTER}: ${questionRows.length} questions in ${c.slots.length} slots`);
}
