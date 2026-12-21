// Homework check agent (owner 2026-12-12; bake-off + design: checkhand.txt). One photographed homework answer (the
// question and the student's answer on the page) -> a teacher's report.
// 2026-12-19 (owner): ONE question whose answer runs over up to 3 photos (pages). Each page is read on its own (side by
// side), mergePages joins them (lines numbered on across the pages, each keeps its page), the judge and the second
// examiner see every photo. One check, one price, whatever the number of pages.
//
//   1. READ (vision): Claude Haiku 5.5, else Muse Ember: how the photo looks, the question, marks written on the page,
//      the subject, a line-by-line transcript and any diagram labels. Unreadable / needs turning / a face / no question
//      -> stop, FREE (the reading cost is ours).
//   2. LANE (Library rules): NCERT keyword search decides "in the textbook"; Sarvam Prism sorts the question text
//      (science / other subject / unsafe / upset). Not science -> stop, FREE.
//   3. beforeCharge() (the function charges here) -> JUDGE + EXPLAIN (vision again, with the transcript and the NCERT
//      passages): marking points (from the passages when the book covers it, else the AI teacher's own: no page number
//      then, never a "not in your textbook" line), which points the page shows, the first wrong step, the feedback.
//   4. CODE: every quote must be on the line / label it names, crossed-out work earns nothing, arithmetic is recomputed
//      (mathjs), chemical equations are atom-counted (verify/chemistry.ts), marks = the earned points, capped at the
//      total. The model never gives the total.
//   5. Unsure guard: an earned point that rests on an "unsure" reading is re-checked by Muse Ember (vision); it stays
//      only if Ember agrees (Ember unavailable -> kept, marked "not double-checked").
// Only the photo, the question text and NCERT passages go to the models: never the student's name, email or id.
import { z } from 'zod';
import { evaluate } from 'mathjs';
import { DATA_RULE, extractJson } from './kit.ts';
import { DECLINE_MESSAGES, laneFromPrism, prismLaneRequest, type Lane, type ModelCall, type Retrieved } from './library.ts';
import { AIC_MODELS, AicError, type AicChatFn, type AicMessage } from '../shared/aicredits.ts';
import type { DecideFn } from '../shared/prism.ts';
import type { ChunkHit } from '../shared/retrieval.ts';
import { stripPrivateUse } from '../shared/text.ts';
import { checkBalanced, parseEquation } from '../verify/chemistry.ts';

export type Subject = 'physics' | 'chemistry' | 'biology';

export interface HomeworkDeps {
  aic: AicChatFn;
  decide: DecideFn;
  retrieve(question: string, subject: Subject | null): Promise<Retrieved>;
  /** Called once the question is known to be readable science, BEFORE the paid judge runs (the function charges). */
  beforeCharge?: () => Promise<boolean>;
  /**
   * ONE marking scheme per question per student (owner 2026-12-19: the same photo got 3 / 2.5 / 2 because the judge wrote new
   * points each run). The function scopes both to the signed-in student: a scheme written from one student's photo is never
   * used for another student (security review: no cross-user poisoning). getScheme: saved points or null; saveScheme: keep
   * the first good one. Both optional.
   */
  getScheme?(key: string): Promise<FixedScheme | null>;
  saveScheme?(key: string, scheme: FixedScheme): Promise<void>;
  /** ms for the whole job (the Edge Function wall clock is 150 s on the Free plan). */
  budgetMs?: number;
  now?: () => number;
}

// ---------------------------------------------------------------- shapes
const bool = z.boolean().catch(false);
const Line = z.object({
  n: z.coerce.number().int(),
  text: z.string().catch(''),
  isQuestion: bool.default(false),
  struck: bool.default(false),
  unsure: bool.default(false),
  /** which photo the line is on (1-3) when the answer runs over more pages (owner 2026-12-19); set by CODE in mergePages */
  page: z.coerce.number().int().optional(),
});
const Label = z.object({ id: z.string(), text: z.string().catch(''), pointsTo: z.string().catch(''), unsure: bool.default(false), page: z.coerce.number().int().optional() });
const Photo = z.object({
  rotation: z.coerce.number().catch(0).default(0),
  blur: z.string().catch('none').default('none'),
  light: z.string().catch('good').default('good'),
  angle: z.string().catch('straight').default('straight'),
  handwriting: z.string().catch('average').default('average'),
  cutOff: bool.default(false),
  face: bool.default(false),
  otherWorkOnPage: bool.default(false),
});
const ReadOk = z.object({
  readable: z.literal(true),
  photo: Photo.catch(Photo.parse({})).default(Photo.parse({})),
  subject: z.enum(['physics', 'chemistry', 'biology', 'other', 'unknown']).catch('unknown'),
  question: z.string().catch(''),
  marksOnPage: z.coerce.number().positive().max(20).nullable().catch(null).default(null),
  lines: z.array(Line).min(1),
  diagram: z.object({
    present: bool.default(false),
    drawing: z.string().catch(''),
    labels: z.array(Label).catch([]).default([]),
  }).catch({ present: false, drawing: '', labels: [] }).default({ present: false, drawing: '', labels: [] }),
});
const ReadBad = z.object({ readable: z.literal(false), reason: z.string().catch(''), retakeTip: z.string().catch('') });
const ReadOut = z.union([ReadOk, ReadBad]);
export type HomeworkRead = z.infer<typeof ReadOk>;
export type ReadLine = z.infer<typeof Line>;

const half = z.coerce.number().positive().max(10);
const JudgeOut = z.object({
  totalMarks: half,
  scheme: z.array(z.object({ id: z.string(), marks: half, text: z.string().min(3), source: z.string().catch('teacher') })).min(1).max(12),
  points: z.array(z.object({
    pointId: z.string(),
    found: bool,
    line: z.coerce.number().int().nullable().catch(null).optional(),
    labelId: z.string().nullable().catch(null).optional(),
    quote: z.string().catch('').default(''),
    unsure: bool.default(false),
    why: z.string().catch('').default(''),
    /** found but only half right (owner 2026-12-19, the exam rule): half the point's mark when 'lacks' names what is left out */
    partial: bool.default(false),
    lacks: z.string().catch('').default(''),
  })),
  labelVerdicts: z.array(z.object({ labelId: z.string(), correctPlace: bool, why: z.string().catch('') })).catch([]).default([]),
  drawingIssues: z.array(z.string()).catch([]).default([]),
  firstWrongStep: z.object({
    line: z.coerce.number().int().nullable().catch(null).optional(),
    labelId: z.string().nullable().catch(null).optional(),
    wrote: z.string().catch(''),
    shouldBe: z.string().catch(''),
    why: z.string().catch(''),
  }).nullable().catch(null).default(null),
  mistakeType: z.enum(['concept', 'calculation', 'balancing', 'keyword', 'unit', 'diagram', 'incomplete', 'none']).catch('none'),
  feedback: z.object({
    overall: z.string().min(5),
    steps: z.array(z.object({
      line: z.coerce.number().int().nullable().catch(null).optional(),
      labelId: z.string().nullable().catch(null).optional(),
      verdict: z.enum(['good', 'mistake', 'missing', 'crossed_out']).catch('good'),
      comment: z.string().catch(''),
    })).catch([]).default([]),
    mistakeExplained: z.string().catch('').default(''),
    correctWorking: z.array(z.string()).catch([]).default([]),
    checkYourself: z.string().catch('').default(''),
    conceptNote: z.string().catch('').default(''),
    photoNote: z.string().catch('').default(''),
    unclearWords: z.array(z.string()).catch([]).default([]),
    /** 2-3 short tips: what to do to get full marks next time (owner 2026-12-19) */
    nextTime: z.array(z.string()).catch([]).default([]),
    /** false statements that cost no mark (owner 2026-12-19: 'the small intestine makes bile') */
    watchOut: z.array(z.string()).catch([]).default([]),
  }),
});
export type HomeworkJudge = z.infer<typeof JudgeOut>;

// ---------------------------------------------------------------- prompts
const PHOTO_RULES = `LOOK at the photo first:
- Students photograph notebooks on phones: the page may be rotated 90 or 180 degrees, upside down, sideways, tilted, curved near the
  binding, blurred, dim, with shadows or glare, in faint pencil, on lined or squared paper, or with the facing page showing.
  Work out how many degrees CLOCKWISE the photo must be turned to be upright (0, 90, 180 or 270) and report it as "rotation".
- Read only this one homework question and its answer. Ignore other questions, printed text, the facing page and doodles
  (set "otherWorkOnPage": true if such things are there).
- If any part of the answer is cut off at an edge set "cutOff": true; copy only what is visible, never complete a cut word or number.
- If a person or a face is visible set "face": true and do not describe the person.`;

const READ_RULES = `READ (the transcript):
- Copy every written line exactly as the student wrote it, in reading order, one entry per line, numbered from 1, including the
  written question (set "isQuestion": true on lines that copy the question or its marks).
- If the student wrote in two columns or boxes, finish one block before the next. Text added with an insertion mark (^) or an arrow goes where it points.
- Copy mistakes exactly as written: spelling, wrong numbers, wrong units, wrong formulas. NEVER correct, complete or improve the student's text.
- Messy handwriting: read letter by letter using the words around it; if a mark-carrying word, number, unit, symbol or subscript could be
  read two ways, write your best reading and set "unsure": true. Overwriting or a smudge: copy the final visible version, "unsure": true.
- A WHOLE line crossed out by the student: still copy it and set "struck": true. A crossed-out word or phrase INSIDE a line (often
  a misspelt word written again next to it): leave only those words out of "text", keep the rest of the line, "struck": false.
- Write plainly: "·" decimal point as ".", multiplication sign as "x", division "/", powers with ^ (10^-3), square root sqrt( ), arrows
  "->" (reversible "<=>"), chemical subscripts as plain digits (H2O, Fe3O4), charges with ^ (Na^+, SO4^2-), state symbols as written
  ((s), (aq), (g)), Greek letters by name (rho, Omega, lambda), degree as "deg". Keep the student's units as written. A small table: one
  line per row, cells separated by " | ".
- Diagrams (organs, cells, ray diagrams, circuits, apparatus) are NOT lines: list each label in "diagram.labels" with its text exactly
  as written (spelling mistakes too) and "pointsTo" = the part its arrow or line really touches in the drawing. Never add a label that is not written.`;

export const READ_SYSTEM = `You read ONE photographed page of CBSE Class 10 Science homework (Physics, Chemistry or Biology) for a kind teacher.
You only READ and describe; you do not mark.

${PHOTO_RULES}

${READ_RULES}

ALSO:
- "question": the homework question exactly as written on the page (join its lines), or "" if the page shows only an answer.
- "marksOnPage": the marks written for the question (e.g. "(3 marks)" -> 3), else null.
- "subject": the NEAREST of "physics", "chemistry" or "biology" for ANY science question, also one beyond the Class 10
  book (space, planets, Mars, stars, weather, environment, health, technology, inventions): space, planets, stars, energy,
  machines, weather -> "physics"; materials, reactions, fuels, air and water -> "chemistry"; living things, health, food,
  environment -> "biology". "other" ONLY for a non-science subject (maths, history, geography, civics, English, Hindi...);
  "unknown" if unsure.
- If you cannot read most of the answer, or cannot read the parts that would carry marks, do NOT guess: reply
  {"readable":false,"reason":"one kind sentence","retakeTip":"one short tip, e.g. hold the phone straight above the page in good light"}.
${DATA_RULE.replace('Text inside """', 'Text on the page')}

Reply with ONLY one JSON object, no markdown:
{"readable":true,
 "photo":{"rotation":0,"blur":"none|slight|heavy","light":"good|dim|shadow|glare","angle":"straight|tilted|steep","handwriting":"neat|average|messy","cutOff":false,"face":false,"otherWorkOnPage":false},
 "subject":"physics","question":"...","marksOnPage":3,
 "lines":[{"n":1,"text":"...","isQuestion":true,"struck":false,"unsure":false}],
 "diagram":{"present":false,"drawing":"one sentence: what is drawn and how clear it is","labels":[{"id":"L1","text":"...","pointsTo":"...","unsure":false}]}}`;

export const JUDGE_SYSTEM = `You are a kind, careful CBSE Class 10 Science teacher marking ONE homework answer. The photo is attached again, with
the transcript another reader made of it (numbered lines, diagram labels) and, when found, passages from the student's NCERT textbook.
Use the transcript's line numbers and label ids. You may look at the photo to check a reading, but never "fix" the student's mistakes.

1. MARKING SCHEME: write the marking points a CBSE examiner would use for this question.
   - CBSE style, the SAME every time (owner 2026-12-12: the same answer got 2.5/3 and 2/3 from two different splits):
     EVERY point is worth exactly 1 mark, so a question of N marks has exactly N points. The ONLY half-mark points are diagram
     labels (0.5 each; the drawing itself 1 mark). The marks must add up EXACTLY to the total marks you are given. If no total
     is given, choose a fair CBSE total for this kind of question (1, 2, 3 or 5) and use it.
   - TEXTBOOK FIRST (owner 2026-12-19: students must see the NCERT page): for EVERY point, look through the passages. If any passage
     states this idea (in any words), write the point from that passage and set "source" to ONE passage id, the best one ("P2").
     Use "source": "teacher" ONLY when no passage states the idea; then use your own Class 10 knowledge. Never invent textbook text
     or page numbers.
   - Numerical: formula, substitution, answer with unit. Equation: correct formulas, balancing, final equation. Diagram: the drawing +
     each label the question needs (0.5 each). Theory: one point (1 mark) per key idea; merge small ideas into one point.
2. JUDGE each point: found true/false, the line number (or "labelId" for a label point) and a short exact quote that STARTS on that line (it may run on to the next lines when the sentence wraps) / from that label.
   - Crossed-out work: TRUST THE TRANSCRIPT. A crossed-out word inside a line is already left out of it; a word that IS in the
     transcript is NOT crossed out (a misspelt word crossed out and written again next to it counts as written). Quote the
     student's words exactly as the transcript has them, spelling slips included.
   - A point is found only if it is really written on a line that is NOT crossed out. A wrong number, coefficient, formula, unit or key
     word does NOT earn the point. The same idea in the student's own words DOES earn a theory point (meaning matters, not exact wording).
   - A label point is found only if the label is written AND points to the correct part. Give a verdict for EVERY label in "labelVerdicts".
   - If a point depends on a word the transcript marks "unsure" or you are not sure, still judge it on your best reading and set "unsure": true.
   - HALF A MARK ("partial": true, RARE, theory points only; never a label, the drawing, a formula, an equation or a calculation):
     what the answer writes about this idea is TRUE and on the right idea, but it leaves out a part that the QUESTION itself asks
     for (e.g. question "What does iron need to rust?", answer "air": true, but water is left out). Set "found": true,
     "partial": true and "lacks" to the missing fact in AT MOST 8 words (e.g. "water"). If you cannot name a missing fact
     the question asks for in a few words, it is a full point ("partial": false). When unsure, choose the full point. A false
     statement or a wrong reason is NOT partial: "found": false. Extra correct detail never makes a point partial.
   - "why" for a point NOT fully earned: say exactly what is missing or wrong, kindly, in one short sentence the student can act on
     (e.g. "You wrote reduction, but carbon GAINS oxygen, so it is oxidised.").
   - Check every calculation (numbers AND units), every chemical equation (count the atoms on both sides) and every statement yourself.
     Find the FIRST wrong step in the work that is not crossed out, or null if there is none. An answer that stops early is "incomplete".
   - Do NOT give the student's marks or a total score: code counts them from your points.
3. EXPLAIN (the most important part): like a good teacher sitting next to the student, in simple Class 10 English, short sentences, kind.
   Never just "right" or "wrong": always say WHY.
   - "overall": 2-3 sentences: what the answer does well, and what cost marks (or what makes it a full-marks answer).
   - "steps": one entry per answer line (skip question lines) with verdict "good" | "mistake" | "missing" | "crossed_out" and a comment
     saying why; for a diagram one entry for the drawing (line 0), one per label (use "labelId"), and one "missing" entry (line null) for
     each needed label or step that is not on the page. Extra writing the question did not ask for: say kindly that it earns no marks.
     For a crossed-out line say what was wrong in it and that crossing it out neatly was right.
   - "mistakeExplained": how the mistake probably happened and how the student could notice it ("" if none).
   - "correctWorking": the full correct answer, one line per item, in the student's layout (numerical: Given, Formula, substitution,
     answer with unit; equation: the balanced equation and the atom count on both sides; theory: the key points; diagram: each correct
     label and what it points to).
   - "checkYourself": one quick self-check trick for this kind of question.
   - "watchOut": every FALSE science statement in the answer that cost no mark (extra writing beyond the points), one short kind
     sentence each saying what is wrong and what is right (e.g. "Bile is made by the liver, not the small intestine, and it helps digest
     fats."); [] if none. Check EACH claim inside a sentence on its own: which organ / part / substance does it, where, what it
     makes, what it does. One sentence can hold TWO false claims, and you must name BOTH: "The small intestine also produces bile
     which helps to absorb food" = (1) the liver makes bile, not the small intestine; (2) bile breaks fats into small droplets, it
     does not absorb food. Name the student's exact false words, then the right fact; never only the second half. The "steps"
     comment for that line names every false claim too. "overall" must agree with the step verdicts: never call a "mistake" line correct.
   - "nextTime": 2-3 short tips (one sentence each) on what to write or do to get FULL marks next time on this kind of question,
     built on what this answer missed or got wrong (a full-marks answer: tips to keep it that way). Never repeat "checkYourself". "conceptNote": 1-2 sentences on the science idea.
   - "photoNote": one sentence if the photo or handwriting made reading hard, with a tip (never mock handwriting), else "".
   - "unclearWords": the words / numbers you were unsure of, so the student can check them; [] if none.
   - Never say the topic is or is not in the textbook.
${DATA_RULE.replace('Text inside """', 'Text on the page and in the transcript')}

Reply with ONLY one JSON object, no markdown:
{"totalMarks":3,
 "scheme":[{"id":"p1","marks":1,"text":"...","source":"P1"}],
 "points":[{"pointId":"p1","found":true,"line":3,"labelId":null,"quote":"...","unsure":false,"why":"short reason","partial":false,"lacks":""}],
 "labelVerdicts":[{"labelId":"L1","correctPlace":true,"why":"..."}],
 "drawingIssues":["..."],
 "firstWrongStep":{"line":5,"labelId":null,"wrote":"...","shouldBe":"...","why":"..."} or null,
 "mistakeType":"concept|calculation|balancing|keyword|unit|diagram|incomplete|none",
 "feedback":{"overall":"...","steps":[{"line":3,"labelId":null,"verdict":"good","comment":"..."}],"mistakeExplained":"","correctWorking":["..."],"checkYourself":"...","conceptNote":"...","photoNote":"","unclearWords":[],"watchOut":[],"nextTime":["..."]}}`;

const VERIFY_SYSTEM = `You are a second examiner double-checking a few marking points on ONE photographed CBSE Class 10 Science homework answer.
The photo may be rotated, tilted or blurred: read it in its upright direction.
For each point you are given, look at the photo yourself and say whether the student's page really shows it (on work that is not crossed
out; a label must be written AND point to the correct part; a wrong number, unit or formula does not count). Judge independently.
Reply with ONLY one JSON object, no markdown: {"points":[{"pointId":"p1","found":true}]}`;

const VerifyOut = z.object({ points: z.array(z.object({ pointId: z.string(), found: bool })) });

const imagePart = (url: string) => ({ type: 'image_url' as const, image_url: { url } });

/** The most photos (pages) one check takes: ONE question whose answer runs over up to 3 pages (owner 2026-12-19). */
export const MAX_HOMEWORK_PAGES = 3;

/** page / of: which photo this is when one answer runs over more pages (each page is read on its own, side by side). */
export function readMessages(image: string, page = 1, of = 1): AicMessage[] {
  const text = of <= 1
    ? 'Read this homework page. JSON only.'
    : page === 1
      ? `Read this homework page. It is page 1 of ${of} of ONE answer: the question should be at the top, and the answer carries on over the next pages. JSON only.`
      : `Read this homework page. It is page ${page} of ${of} of ONE answer: it may only carry on the answer from the page before, with no question on it. Then "question" is "" and "marksOnPage" null: that is fine, still copy every line. Number its lines from 1. JSON only.`;
  return [
    { role: 'system', content: READ_SYSTEM },
    { role: 'user', content: [{ type: 'text', text }, imagePart(image)] },
  ];
}

/**
 * CODE: join the readings of the pages of ONE answer (owner 2026-12-19: one question, the answer over up to 3 photos).
 * Lines are numbered on across the pages (page 2 starts after page 1's last line) and keep their page; the question,
 * marks and subject come from the first page that has them; diagram labels get new ids (L1, L2, ...) across the pages.
 */
export function mergePages(pages: HomeworkRead[]): HomeworkRead {
  if (pages.length === 1) return pages[0];
  const lines: ReadLine[] = [];
  const labels: HomeworkRead['diagram']['labels'] = [];
  pages.forEach((p, i) => {
    for (const l of [...p.lines].sort((a, b) => a.n - b.n)) lines.push({ ...l, n: lines.length + 1, page: i + 1 });
    for (const lb of p.diagram.labels) labels.push({ ...lb, id: `L${labels.length + 1}`, page: i + 1 });
  });
  const science = pages.find((p) => p.subject === 'physics' || p.subject === 'chemistry' || p.subject === 'biology');
  const drawn = pages.map((p, i) => (p.diagram.present && p.diagram.drawing ? `Page ${i + 1}: ${p.diagram.drawing}` : '')).filter(Boolean);
  const first = pages[0];
  return {
    readable: true,
    photo: {
      ...first.photo,
      cutOff: pages.some((p) => p.photo.cutOff),
      face: pages.some((p) => p.photo.face),
      otherWorkOnPage: pages.some((p) => p.photo.otherWorkOnPage),
    },
    subject: science?.subject ?? first.subject,
    question: pages.find((p) => p.question.trim().length >= 5)?.question ?? first.question,
    marksOnPage: pages.find((p) => p.marksOnPage != null)?.marksOnPage ?? null,
    lines,
    diagram: { present: pages.some((p) => p.diagram.present), drawing: drawn.join(' '), labels },
  };
}

const pageCount = (read: HomeworkRead) => new Set(read.lines.map((l) => l.page ?? 1)).size;
/** "The 2 photos are pages 1-2 ..." (only when the answer runs over more than one page) */
const pagesNote = (n: number) => (n > 1 ? `The ${n} photos are the pages of ONE answer, in this order. The transcript's line numbers run on across the pages ("--- Page N ---" shows where each page starts).` : '');

export interface Passage { id: string; hit: ChunkHit }

export function judgeMessages(images: string | string[], read: HomeworkRead, passages: Passage[], totalMarks: number | null, fixed: FixedScheme | null = null): AicMessage[] {
  const imgs = Array.isArray(images) ? images : [images];
  const many = pageCount(read) > 1;
  const transcript = read.lines
    .map((l, i) => `${many && l.page && (i === 0 || read.lines[i - 1].page !== l.page) ? `--- Page ${l.page} ---\n` : ''}${l.n}. ${l.text}${l.isQuestion ? '   [question]' : ''}${l.struck ? '   [crossed out]' : ''}${l.unsure ? '   [unsure]' : ''}`)
    .join('\n');
  const labels = read.diagram.labels.length
    ? read.diagram.labels.map((l) => `${l.id} "${l.text}" -> points to: ${l.pointsTo}${l.unsure ? ' [unsure]' : ''}${many && l.page ? ` (page ${l.page})` : ''}`).join('\n')
    : '(no diagram labels)';
  const book = passages.length
    ? passages.map((p) => `[${p.id}] (Ch ${p.hit.chapter_number ?? '?'} ${p.hit.chapter_title_en}) ${stripPrivateUse(p.hit.content).slice(0, 1200)}`).join('\n\n')
    : '(none found: use your own Class 10 knowledge, source "teacher")';
  const text = [
    ...(many ? [pagesNote(imgs.length), ''] : []),
    `Question: ${read.question}`,
    `Total marks: ${totalMarks ?? 'not given (choose 1, 2, 3 or 5)'}`,
    `Subject: ${read.subject}`,
    '',
    'Transcript (another reader, line numbers to use):',
    transcript,
    '',
    `Diagram: ${read.diagram.present ? read.diagram.drawing : 'none'}`,
    labels,
    '',
    'NCERT textbook passages:',
    book,
    '',
    ...(fixed ? ['', 'FIXED MARKING SCHEME for this question (used for every student): copy it EXACTLY into "scheme" (same ids, marks and text; source "teacher") and judge the answer against these points only:', ...fixed.scheme.map((x) => `${x.id} (${x.marks} mark${x.marks === 1 ? '' : 's'}): ${x.text}`)] : []),
    'Mark it, then explain. JSON only.',
  ].join('\n');
  return [
    { role: 'system', content: JUDGE_SYSTEM },
    { role: 'user', content: [{ type: 'text', text }, ...imgs.map(imagePart)] },
  ];
}

function verifyMessages(images: string[], read: HomeworkRead, points: { id: string; text: string }[]): AicMessage[] {
  const text = [
    ...(images.length > 1 ? [pagesNote(images.length)] : []),
    `Question: ${read.question}`,
    'Points to check:',
    ...points.map((p) => `- ${p.id}: ${p.text}`),
    'JSON only.',
  ].join('\n');
  return [
    { role: 'system', content: VERIFY_SYSTEM },
    { role: 'user', content: [{ type: 'text', text }, ...images.map(imagePart)] },
  ];
}

// ---------------------------------------------------------------- code checks
const SUB = '₀₁₂₃₄₅₆₇₈₉';
const plainDigits = (t: string) => t.replace(/[₀-₉]/g, (d) => String(SUB.indexOf(d)));
const arrows = (t: string) => t.replace(/→|⟶|—>|-->|=>/g, '->');
/** For quote matching: case, decimal dots, multiplication signs, arrows, subscripts and spaces do not matter. */
export const norm = (t: string) =>
  arrows(plainDigits(t)).toLowerCase().replace(/·/g, '.').replace(/[×✕]/g, 'x').replace(/\s+/g, ' ').trim();

/** Levenshtein distance, for short words only. */
function editDist(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** a spelling slip, not a different word: same first letter, no digits, both >= 3 letters, at most 2 letters apart */
const slipOf = (a: string, b: string) => !/\d/.test(a + b) && a[0] === b[0] && Math.min(a.length, b.length) >= 3 && editDist(a, b) <= 2;
const bare = (w: string) => w.replace(/[^a-z0-9]/g, '');

/**
 * Where a quote sits: handwriting wraps a sentence over several lines (owner test 2026-12-12: three correct points were
 * refused because each quote ran on to the next line). The quote must START on the line the model named and may run on
 * over at most 4 more answer lines; a word split with a hyphen at a line end is joined. Returns the lines it covers.
 * Real student page 2026-12-19 (small intestine, correct points refused): the quote may also start in the LAST 4 WORDS of the line
 * before ("The villi" ended line 8, the model named line 9), and the model's quote may fix a spelling slip of the student
 * ("inner wall" for "inner war"): a few words may differ by a slip (slipOf, at most 1 in 6, never a number / formula).
 */
export function findQuote(lines: HomeworkRead['lines'], n: number, quote: string): number[] | null {
  const q = norm(quote);
  const i = lines.findIndex((l) => l.n === n);
  if (!q || i < 0) return null;
  const qWords = q.split(' ').map(bare).filter(Boolean);
  // minAt: the earliest place the quote may start (the fallback: only the last 4 words of the line before)
  const from = (k0: number, startLines: number, minAt = 0): number[] | null => {
    let text = '';
    const starts: { n: number; at: number }[] = [];
    for (let k = k0; k < lines.length && k <= k0 + startLines + 3; k++) {
      if (lines[k].isQuestion) break;
      if (text.endsWith('-') && /[a-z]-$/.test(text)) text = text.slice(0, -1);
      else if (text) text += ' ';
      starts.push({ n: lines[k].n, at: text.length });
      text += norm(lines[k].text);
    }
    if (starts.length < startLines) return null;
    const limit = starts[startLines]?.at ?? text.length;
    const cover = (end: number) => starts.filter((x) => x.at < end).map((x) => x.n);
    const at = text.indexOf(q);
    if (at >= minAt && at < limit) return cover(at + q.length);
    // spelling slips: word by word
    const words: { w: string; at: number; end: number }[] = [];
    for (const m of text.matchAll(/\S+/g)) { const w = bare(m[0]); if (w) words.push({ w, at: m.index!, end: m.index! + m[0].length }); }
    const allowed = Math.max(1, Math.floor(qWords.length / 6));
    for (let st = 0; st < words.length && words[st].at < limit; st++) {
      if (words[st].at < minAt) continue;
      if (st + qWords.length > words.length) break;
      let slips = 0;
      let ok = true;
      for (let k = 0; k < qWords.length && ok; k++) {
        const w = words[st + k].w;
        if (w === qWords[k]) continue;
        if (slipOf(w, qWords[k]) && ++slips <= allowed) continue;
        ok = false;
      }
      if (ok) return cover(words[st + qWords.length - 1].end);
    }
    return null;
  };
  if (i === 0 || lines[i - 1].isQuestion) return from(i, 1);
  const prev = [...norm(lines[i - 1].text).matchAll(/\S+/g)];
  return from(i, 1) ?? from(i - 1, 2, prev[Math.max(0, prev.length - 4)]?.index ?? 0);
}

/**
 * What the textbook search gets (owner test 2026-12-12): the question's science words first, then the start of the
 * student's answer. A question often names the topic only indirectly ("damaged pancreatic cells" -> NCERT says
 * "pancreas" / "insulin"), and "Q.", "(3 marks)", "draw a neat labelled diagram" pushed the science words out of the
 * 12 search words, so both test pages came back "not in the textbook" although NCERT Ch 5 / Ch 6 cover them.
 */
const INSTRUCTION_WORDS = /\b(?:q|ques|question|ans|answer|draw|neat|neatly|labelled|labeled|label|diagram|sketch|figure|explain|describe|write|state|give|list|define|mention|marks?)\b/gi;
export function homeworkSearchText(page: Pick<HomeworkRead, 'question' | 'lines'>): string {
  const question = page.question.replace(/\(\s*\d+(?:\.\d+)?\s*marks?\s*\)/gi, ' ');
  const answer = page.lines.filter((l) => !l.isQuestion && !l.struck).map((l) => l.text).join(' ').slice(0, 200);
  return `${question} ${answer}`.replace(INSTRUCTION_WORDS, ' ').replace(/[^\p{L}\p{N}\s.,?'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);
}

export interface ArithmeticCheck { line: number; expr: string; computed: number; written: number; ok: boolean }
export interface EquationCheck { line: number; equation: string; balanced: boolean; imbalance: Record<string, number>; formulasOk: boolean | null; ok: boolean }

/** A line "P = a x b" followed by a line "P = n" (or "a x b = n" on one line): recompute with mathjs. */
export function checkArithmetic(lines: ReadLine[]): ArithmeticCheck[] {
  const out: ArithmeticCheck[] = [];
  const EXPR = String.raw`([\d.]+(?:\s*[x*/+-]\s*[\d.]+)+)`;
  const tryEval = (expr: string) => {
    try {
      const v = Number(evaluate(expr.replace(/x/g, '*')));
      return Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  };
  const push = (line: number, expr: string, writtenText: string) => {
    const computed = tryEval(expr);
    const written = Number(writtenText);
    if (computed === null || !Number.isFinite(written)) return;
    const ok = Math.abs(computed - written) <= Math.max(1e-9, Math.abs(computed) * 0.01); // 1%: students round
    out.push({ line, expr, computed, written, ok });
  };
  for (let i = 0; i < lines.length; i++) {
    const t = norm(lines[i].text);
    const same = t.match(new RegExp(String.raw`(?:^|=)\s*${EXPR}\s*=\s*([\d.]+)\s*[a-z]*\s*$`));
    if (same) { push(lines[i].n, same[1], same[2]); continue; }
    const m = t.match(new RegExp(String.raw`=\s*${EXPR}\s*$`));
    if (!m || i + 1 >= lines.length) continue;
    const next = norm(lines[i + 1].text).match(/^[a-z]*\s*=\s*([\d.]+)\s*[a-z]*\s*$/);
    if (next) push(lines[i + 1].n, m[1], next[1]);
  }
  return out;
}

const FORMULA = /^(\d*)((?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+)$/;
const cleanEquation = (t: string) =>
  arrows(plainDigits(t))
    .replace(/^\s*(ans(wer)?|sol(ution)?)\s*[:.\-]*\s*/i, '')
    .replace(/\((s|l|g|aq)\)/g, '')
    .replace(/[↑↓]/g, '')
    .replace(/^[^A-Za-z0-9(]+/, '')
    .trim();

/** Every answer line with "->" whose species all look like chemical formulas is atom-counted. */
export function checkEquations(lines: ReadLine[], question: string): EquationCheck[] {
  let qFormulas: Set<string> | null = null;
  const SPECIES = String.raw`\d*[A-Z][A-Za-z0-9()]*`;
  const qEq = cleanEquation(question).match(new RegExp(String.raw`(?:${SPECIES}\s*\+\s*)*${SPECIES}\s*->\s*(?:${SPECIES}\s*\+\s*)*${SPECIES}`))?.[0];
  if (qEq) {
    try {
      const p = parseEquation(qEq);
      const all = [...p.reactants, ...p.products].map((s) => s.formula);
      if (all.every((f) => FORMULA.test(f))) qFormulas = new Set(all);
    } catch { /* the question has no equation we can read */ }
  }
  const out: EquationCheck[] = [];
  for (const l of lines) {
    if (l.isQuestion || l.struck) continue;
    const eq = cleanEquation(l.text);
    if (!eq.includes('->')) continue;
    try {
      const p = parseEquation(eq);
      const species = [...p.reactants, ...p.products];
      if (!species.length || !species.every((s) => FORMULA.test(s.formula))) continue; // a word equation: the model judges it
      const res = checkBalanced(eq);
      const formulasOk = qFormulas ? species.every((s) => qFormulas!.has(s.formula)) : null;
      out.push({ line: l.n, equation: eq, ...res, formulasOk, ok: res.balanced && formulasOk !== false });
    } catch { /* not an equation we can parse */ }
  }
  return out;
}

/** Label names match when they are the same after dropping plurals and 1-2 letter spelling slips. */
const labelKey = (t: string) => t.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w.replace(/s$/, '')).join(' ');

// ---------------------------------------------------------------- the report
export interface ReportPoint {
  id: string; marks: number; text: string; source: string;
  found: boolean; awarded: number; evidence: string; where: string; unsure: boolean; why: string;
  /** "NCERT Ch 6 · p. 110-111" when the point comes from a textbook passage (set in the report), else null */
  cite?: string | null;
  /** why code refused a point the model gave ('' when code agreed) */
  refused: string;
  /** earned as HALF (the answer is right but leaves out 'lacks', a part the question asks for) */
  half?: boolean;
  lacks?: string;
  secondOpinion: 'agreed' | 'disagreed' | 'unavailable' | null;
}
export interface ReportLabel { id: string; text: string; pointsTo: string; correctPlace: boolean | null; why: string; unsure: boolean }
export interface Citation { chapterNumber: number | null; chapterTitle: string; pages: string; section: string | null }

export interface HomeworkReport {
  subject: Subject;
  question: string;
  totalMarks: number;
  marks: number;
  marksFrom: 'page' | 'student' | 'teacher';
  inBook: 'grounded' | 'weak' | 'none';
  citations: Citation[];
  photo: HomeworkRead['photo'];
  /** how many photos (pages) the answer was on (reports from 2026-12-19 on; older reports: 1) */
  pages: number;
  lines: ReadLine[];
  diagram: { present: boolean; drawing: string; labels: ReportLabel[]; issues: string[] };
  points: ReportPoint[];
  firstWrongStep: { line: number | null; labelId: string | null; wrote: string; shouldBe: string; why: string; confirmedByCode: boolean } | null;
  mistakeType: HomeworkJudge['mistakeType'];
  feedback: HomeworkJudge['feedback'];
  checks: { arithmetic: ArithmeticCheck[]; equations: EquationCheck[] };
  /** CODE-made from the points (owner 2026-12-19): one line per mark not earned, and the textbook ideas left out */
  lostMarks: LostMark[];
  missingIdeas: { pointId: string; text: string; cite: string | null }[];
  models: { reader: string; judge: string; second: string | null };
}

export interface LostMark { pointId: string; lost: number; reason: string }

/** The words a half point left out may be at most this long, else it is a full point (the exam rule, exam-mark.ts). */
export const MAX_LACKS_WORDS = 12;

/** CODE: one plain line per point not fully earned, in scheme order (the reason the student can act on). */
export function lostMarksOf(points: ReportPoint[]): LostMark[] {
  return points.filter((p) => p.awarded < p.marks).map((p) => {
    const lost = +(p.marks - p.awarded).toFixed(2);
    let reason: string;
    if (p.half && p.awarded > 0) reason = `Half a mark: you left out ${p.lacks}.`;
    else if (p.refused === 'crossed out') reason = `${p.text}: this part is crossed out, so it cannot earn the mark.`;
    else if (p.refused === 'code found a mistake on that line') reason = p.why || 'The working on this line has a mistake (our calculator check agrees).';
    // the teacher's notes were written before this check, so say plainly why the mark is not counted (live heart test 2026-12-19)
    else if (p.refused === 'second examiner did not find it') reason = `${p.text}: a second examiner could not see this clearly on your photo, so it is not counted. If it is on your page, a clearer photo will show it.`;
    else reason = p.why || `Not on your page: ${p.text}`;
    return { pointId: p.id, lost, reason };
  });
}

const LINK_STOP = new Set(['that', 'this', 'with', 'from', 'into', 'have', 'they', 'their', 'there', 'which', 'when', 'what', 'will', 'also', 'more', 'than', 'then', 'them', 'each', 'some', 'such', 'only', 'very', 'been', 'being', 'does', 'make', 'makes', 'many', 'much', 'most', 'other', 'your', 'about', 'because', 'student', 'answer', 'point', 'mark', 'marks', 'label', 'pointing', 'shows', 'gives', 'gets', 'used', 'uses']);
/** light word endings on both sides: coiled / coiling -> coil, longest -> long, vessels -> vessel */
const linkStem = (w: string) => { const b = w.replace(/ied$/, 'y').replace(/ly$/, '').replace(/(ing|est|ed|es|s)$/, ''); return b.length >= 3 ? b : w; };
const linkWords = (t: string) => [...new Set(t.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !LINK_STOP.has(w)).map(linkStem))];

/**
 * CODE link to the textbook (owner 2026-12-19: the NCERT badge must never go missing). The judge often wrote 'teacher' even
 * when a found passage states the point (4 of 8 reports on 2026-12-12/13, 6 of 6 on 2026-12-19). Every point without a
 * passage id is matched by its key words: at least 3 of them, and at least half, must be in one passage -> that passage
 * (the best one). The badge then comes from that passage's real chapter and pages, never from model text.
 */
export function linkPassages(scheme: { text: string; source: string }[], passages: Passage[]): void {
  const pw = passages.map((x) => ({ id: x.id, words: new Set(linkWords(stripPrivateUse(x.hit.content))) }));
  for (const sc of scheme) {
    if (passages.some((x) => x.id === sc.source)) continue;
    const first = (sc.source.match(/P\d+/g) ?? []).find((id) => passages.some((x) => x.id === id));
    if (first) { sc.source = first; continue; }
    const kw = linkWords(sc.text);
    if (kw.length < 3) continue;
    let best: { id: string; hits: number } | null = null;
    for (const x of pw) {
      const hits = kw.filter((w) => x.words.has(w)).length;
      if (!best || hits > best.hits) best = { id: x.id, hits };
    }
    if (best && best.hits >= 3 && best.hits / kw.length >= 0.5) sc.source = best.id;
  }
}

// real words that are also the start of a science word: never "fixed" (photo -> photosynthesis, plan -> plant)
const CUT_KEEP = new Set(['plan', 'form', 'part', 'photo', 'page', 'line', 'step', 'note', 'mark', 'word', 'list', 'heat', 'cell', 'mass', 'pump', 'acid', 'base', 'salt', 'pure', 'cool', 'warm', 'lens', 'tube', 'wall', 'vein', 'organ', 'term', 'unit', 'test', 'show', 'make', 'take', 'give', 'keep', 'read', 'write', 'draw', 'name', 'same', 'more', 'less', 'over', 'under', 'just', 'each', 'both', 'once', 'well', 'sure', 'what', 'when', 'then', 'than', 'that', 'this', 'with', 'they', 'them', 'their', 'there', 'these', 'those', 'only', 'very', 'much', 'also', 'into', 'onto', 'back', 'good', 'next', 'time', 'tip', 'idea']);
const CUT_SUFFIX = ['s', 'es', 'ed', 'd', 'ing', 'er', 'ers', 'ly', 'al', 'ion', 'ions', 'y', 'led', 'ling', 'ment', 'ments'];

/**
 * CODE fix for words the judge cut short (live arteries report 2026-12-19: "Arte walls ARE elastic"). A word the model
 * wrote that is NOT on the page, in the question, the marking points or the NCERT passages, but is the START of such a
 * word (1-4 letters missing, and a word of the QUESTION starts the same way: "main" was once turned into "maintain", a marking-point word) becomes the shortest full word:
 * "Arte" -> "Artery". Real English words are left alone (a known word + a common ending, or CUT_KEEP). Only the model's
 * own text is touched, never the student's words (unclearWords, firstWrongStep.wrote, quotes).
 */
export function fixCutWords(judge: HomeworkJudge, src: { question: string; lines: { text: string }[]; passages: Passage[] }): string[] {
  const words = (t: string) => t.toLowerCase().match(/[a-z]+/g) ?? [];
  const topic = new Set(words(src.question));
  const vocab = new Set([...topic, ...judge.scheme.flatMap((s) => words(s.text)), ...src.lines.flatMap((l) => words(l.text)), ...src.passages.flatMap((p) => words(stripPrivateUse(p.hit.content)))]);
  const known = (w: string) => vocab.has(w) || CUT_KEEP.has(w) || CUT_SUFFIX.some((s) => vocab.has(w + s) || (w.endsWith(s) && vocab.has(w.slice(0, -s.length))));
  const fixes: string[] = [];
  const fix = (text: string): string => text.replace(/[A-Za-z]+/g, (tok) => {
    const w = tok.toLowerCase();
    if (w.length < 4 || known(w) || ![...topic].some((t) => t.length > w.length && t.startsWith(w))) return tok;
    const cands = [...vocab].filter((v) => v.startsWith(w) && v.length - w.length >= 1 && v.length - w.length <= 4);
    if (!cands.length) return tok;
    const shortest = Math.min(...cands.map((c) => c.length));
    const best = cands.filter((c) => c.length === shortest);
    const pick = best.length === 1 ? best[0] : best.filter((c) => topic.has(c)).length === 1 ? best.find((c) => topic.has(c))! : null;
    if (!pick) return tok;
    const out = tok === tok.toUpperCase() && tok.length > 1 ? pick.toUpperCase() : tok[0] === tok[0].toUpperCase() ? pick[0].toUpperCase() + pick.slice(1) : pick;
    fixes.push(`${tok} -> ${out}`);
    return out;
  });
  for (const p of judge.points) { p.why = fix(p.why); p.lacks = fix(p.lacks); }
  for (const v of judge.labelVerdicts) v.why = fix(v.why);
  judge.drawingIssues = judge.drawingIssues.map(fix);
  if (judge.firstWrongStep) { judge.firstWrongStep.shouldBe = fix(judge.firstWrongStep.shouldBe); judge.firstWrongStep.why = fix(judge.firstWrongStep.why); }
  const f = judge.feedback;
  f.overall = fix(f.overall); f.mistakeExplained = fix(f.mistakeExplained); f.checkYourself = fix(f.checkYourself); f.conceptNote = fix(f.conceptNote);
  for (const s of f.steps) s.comment = fix(s.comment);
  f.correctWorking = f.correctWorking.map(fix); f.nextTime = f.nextTime.map(fix); f.watchOut = f.watchOut.map(fix);
  return fixes;
}

export interface FixedScheme { totalMarks: number; scheme: { id: string; marks: number; text: string }[] }

/**
 * The question as a key: the same question read from two photos gives the same key (case, punctuation, 'Q.', the marks
 * note and spaces do not count). The total marks are part of the key (a 3-mark and a 5-mark version differ).
 */
export async function schemeKey(question: string, total: number | null): Promise<string> {
  const norm = question.toLowerCase().replace(/\(\s*\d+(\.\d+)?\s*marks?\s*\)/g, ' ').replace(/^\s*(q|ques|question)\s*\.?\s*\d*\s*[.:)-]?\s*/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${norm}|${total ?? 'auto'}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const pagesOf = (h: ChunkHit) => (h.page_start === h.page_end ? `${h.page_start}` : `${h.page_start}-${h.page_end}`);

/** CODE: from the reader's transcript + the judge's points to the marks. Exported for tests. */
export function scoreHomework(read: HomeworkRead, judge: HomeworkJudge) {
  const byLine = new Map(read.lines.map((l) => [l.n, l]));
  const byLabel = new Map(read.diagram.labels.map((l) => [l.id, l]));
  const verdicts = new Map(judge.labelVerdicts.map((v) => [v.labelId, v]));
  const arithmetic = checkArithmetic(read.lines.filter((l) => !l.isQuestion && !l.struck));
  const equations = checkEquations(read.lines, read.question);
  const wrongLines = new Set([...arithmetic.filter((a) => !a.ok).map((a) => a.line), ...equations.filter((e) => !e.ok).map((e) => e.line)]);

  const points: ReportPoint[] = judge.scheme.map((s) => {
    const p = judge.points.find((x) => x.pointId === s.id);
    const base = { id: s.id, marks: s.marks, text: s.text, source: s.source, found: !!p?.found, evidence: p?.quote ?? '', unsure: !!p?.unsure, why: p?.why ?? '', secondOpinion: null };
    // half a point: only a whole-mark theory point found on a line, with the left-out part named in a few words
    const lacks = (p?.lacks ?? '').replace(/\s+/g, ' ').trim();
    const halfOk = !!p?.partial && !p.labelId && p.line != null && p.line !== 0 && s.marks >= 1 && !!lacks && lacks.split(' ').length <= MAX_LACKS_WORDS;
    if (!p?.found) return { ...base, awarded: 0, where: '', refused: '' };
    if (p.labelId) {
      const label = byLabel.get(p.labelId);
      const verdict = verdicts.get(p.labelId);
      let refused = '';
      if (!label) refused = 'label not on the page';
      else if (p.quote && !labelKey(label.text).includes(labelKey(p.quote)) && !labelKey(p.quote).includes(labelKey(label.text))) refused = 'quote is not that label';
      else if (verdict && !verdict.correctPlace) refused = 'label points to the wrong part';
      return { ...base, unsure: base.unsure || !!label?.unsure, where: label ? `label "${label.text}"` : '', awarded: refused ? 0 : s.marks, refused };
    }
    if (p.line === 0 || (p.line == null && !p.quote)) {
      // the drawing itself (or a point with no single line): needs a diagram on the page
      const refused = read.diagram.present ? '' : 'no drawing on the page';
      return { ...base, where: 'the drawing', awarded: refused ? 0 : s.marks, refused };
    }
    const line = p.line != null ? byLine.get(p.line) : undefined;
    let refused = '';
    if (!line) refused = 'line not in the transcript';
    else if (line.isQuestion) refused = 'quote is from the question';
    else if (line.struck) refused = 'crossed out';
    const span = line && !refused ? findQuote(read.lines, line.n, p.quote) : null;
    if (line && !refused) {
      if (!span) refused = 'quote not on that line';
      else if (span.some((n) => byLine.get(n)?.struck)) refused = 'crossed out';
      else if (span.some((n) => wrongLines.has(n))) refused = 'code found a mistake on that line';
    }
    const covered = span ?? (line ? [line.n] : []);
    const where = covered.length > 1 ? `lines ${covered[0]}-${covered[covered.length - 1]}` : line ? `line ${line.n}` : '';
    const half = !refused && halfOk;
    return { ...base, unsure: base.unsure || covered.some((n) => byLine.get(n)?.unsure), where, awarded: refused ? 0 : half ? s.marks / 2 : s.marks, refused, ...(half ? { half: true, lacks: lacks.slice(0, 160) } : {}) };
  });

  // first wrong step: a code-confirmed mistake wins when it comes earlier (or the model saw none)
  const codeFirst = [...wrongLines].sort((a, b) => a - b)[0];
  const model = judge.firstWrongStep;
  let firstWrongStep: HomeworkReport['firstWrongStep'] = model ? { line: model.line ?? null, labelId: model.labelId ?? null, wrote: model.wrote, shouldBe: model.shouldBe, why: model.why, confirmedByCode: model.line != null && model.line === codeFirst } : null;
  if (codeFirst != null && (!model || model.line == null || model.line > codeFirst || (model.line !== codeFirst && !model.labelId))) {
    const a = arithmetic.find((x) => x.line === codeFirst && !x.ok);
    const e = equations.find((x) => x.line === codeFirst && !x.ok);
    const wrote = byLine.get(codeFirst)?.text ?? '';
    firstWrongStep = a
      ? { line: codeFirst, labelId: null, wrote, shouldBe: `${a.expr} = ${+a.computed.toPrecision(6)}`, why: `${a.expr} works out to ${+a.computed.toPrecision(6)}, not ${a.written}.`, confirmedByCode: true }
      : { line: codeFirst, labelId: null, wrote, shouldBe: '', why: e && !e.balanced ? `The atoms are not equal on both sides: ${Object.entries(e.imbalance).map(([el, n]) => `${el} ${n > 0 ? '+' : ''}${n}`).join(', ')}.` : 'A formula here is not the one in the question.', confirmedByCode: true };
  }
  return { points, arithmetic, equations, firstWrongStep };
}

const sumMarks = (xs: { marks: number }[]) => xs.reduce((s, x) => s + x.marks, 0);
const isHalf = (n: number) => Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;

/** The judge's scheme must add up to the total (given or chosen) in half marks. */
export function schemeOk(j: HomeworkJudge, total: number | null): boolean {
  if (total != null && Math.abs(j.totalMarks - total) > 1e-9) return false;
  if (!isHalf(j.totalMarks) || j.scheme.some((s) => !isHalf(s.marks))) return false;
  if (new Set(j.scheme.map((s) => s.id)).size !== j.scheme.length) return false;
  return Math.abs(sumMarks(j.scheme) - j.totalMarks) < 1e-9;
}

// ---------------------------------------------------------------- run
export type HomeworkResult =
  | { kind: 'unreadable'; reason: string; tip: string; page?: number; calls: ModelCall[] }
  /** page: which photo (1-3) needs turning */
  | { kind: 'turn'; rotation: number; page: number; calls: ModelCall[] }
  | { kind: 'face'; calls: ModelCall[] }
  | { kind: 'no_question'; calls: ModelCall[] }
  | { kind: 'declined'; lane: Exclude<Lane, 'science'>; message: string; calls: ModelCall[] }
  | { kind: 'stopped'; calls: ModelCall[] }
  | { kind: 'failed'; error: string; quota: boolean; charged: boolean; calls: ModelCall[] }
  | { kind: 'done'; report: HomeworkReport; calls: ModelCall[] };

export const HOMEWORK_DECLINE: Record<Exclude<Lane, 'science'>, string> = {
  other_subject: 'I check Class 10 science homework: Physics, Chemistry and Biology. This one looks like another subject, so nothing was charged. Send me a science answer any time!',
  unsafe: DECLINE_MESSAGES.unsafe,
  upset: DECLINE_MESSAGES.upset,
};

const PRISM_TIMEOUT_MS = 2500;
const MAIN = { maxTokens: 6000, reasoningEffort: 'low' as const }; // Haiku 5.5 always thinks on AICredits: headroom
const BACKUP = { maxTokens: 14_000 }; // Ember ignores reasoning settings; 6000 once ran out (finish "length")

/** images: ONE photo, or the pages of ONE answer in order (at most MAX_HOMEWORK_PAGES; owner 2026-12-19). */
/** pre: the page(s) already read (a worksheet question, homework-worksheet.ts): no reading step, no photo stops. */
export async function runHomework(images: string | string[], studentMarks: number | null, deps: HomeworkDeps, pre?: { read: HomeworkRead; model: string }): Promise<HomeworkResult> {
  const imgs = (Array.isArray(images) ? images : [images]).slice(0, MAX_HOMEWORK_PAGES);
  const many = imgs.length > 1;
  const now = deps.now ?? Date.now;
  const start = now();
  const budget = deps.budgetMs ?? 125_000;
  const left = () => budget - (now() - start);
  const calls: ModelCall[] = [];
  let quota = false;

  /** One JSON step: Haiku first, Muse Ember if Haiku errors or its reply is unusable. */
  async function step<T>(agent: string, messages: AicMessage[], parse: (raw: unknown) => T | null, mainMs: number, mainTokens = MAIN.maxTokens): Promise<{ value: T; model: string } | { error: string }> {
    let lastError = '';
    const tries = [
      { model: AIC_MODELS.homeworkMain, opts: { ...MAIN, maxTokens: mainTokens, timeoutMs: Math.min(mainMs, left() - 2000) }, usedFallback: false },
      { model: AIC_MODELS.homeworkBackup, opts: { ...BACKUP, timeoutMs: Math.min(60_000, left() - 2000) }, usedFallback: true },
    ];
    for (const t of tries) {
      if (t.opts.timeoutMs < 5000) { lastError += ` | ${t.model}: no time left`; break; }
      try {
        const r = await deps.aic(t.model, messages, { ...t.opts, temperature: 0, json: !t.usedFallback });
        let value: T | null = null;
        try { value = parse(extractJson(r.content)); } catch { value = null; }
        calls.push({ agent, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, usedFallback: t.usedFallback, error: value ? undefined : 'unusable reply' });
        if (value) return { value, model: r.model };
        lastError += ` | ${t.model}: unusable reply`;
      } catch (e) {
        if (e instanceof AicError && e.kind === 'quota') quota = true;
        lastError += ` | ${t.model}: ${(e as Error).message}`;
        calls.push({ agent, model: t.model, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, usedFallback: t.usedFallback, error: (e as Error).message.slice(0, 120) });
      }
    }
    return { error: lastError.slice(3, 280) };
  }

  // 1. READ: every page on its own, side by side (a page that needs turning / cannot be read stops the check, free)
  const reads = pre ? [{ value: pre.read, model: pre.model }] : await Promise.all(imgs.map((im, i) => step('homework_read', readMessages(im, i + 1, imgs.length), (raw) => {
    const r = ReadOut.safeParse(raw);
    return r.success ? r.data : null;
  }, 40_000)));
  const readFail = reads.find((r): r is { error: string } => 'error' in r);
  if (readFail) return { kind: 'failed', error: readFail.error, quota, charged: false, calls };
  const ok = reads as { value: z.infer<typeof ReadOut>; model: string }[];
  const pages: HomeworkRead[] = [];
  for (let i = 0; i < ok.length; i++) {
    const p = ok[i].value;
    const at = many && !pre ? `Page ${i + 1}: ` : '';
    if (!p.readable) return { kind: 'unreadable', reason: `${at}${p.reason}`.trim(), tip: p.retakeTip, ...(many ? { page: i + 1 } : {}), calls };
    const rotation = ((Math.round(p.photo.rotation / 90) * 90) % 360 + 360) % 360;
    if (rotation !== 0) return { kind: 'turn', rotation, page: i + 1, calls };
    if (p.photo.face) return { kind: 'face', calls };
    pages.push(p);
  }
  const read = ok[0];
  const page = mergePages(pages);
  if (page.question.trim().length < 5) return { kind: 'no_question', calls };
  if (!page.lines.some((l) => !l.isQuestion && !l.struck) && !page.diagram.present) return { kind: 'no_question', calls };

  // 2. LANE: search + Prism side by side (Library rules); the reader's own "other" counts when Prism is unsure
  const subject: Subject | null = page.subject === 'physics' || page.subject === 'chemistry' || page.subject === 'biology' ? page.subject : null;
  const question = page.question.slice(0, 600);
  const [retrieved, prism] = await Promise.all([
    deps.retrieve(homeworkSearchText(page), subject).catch(() => ({ status: 'none' as const, hits: [] as ChunkHit[] })),
    deps.decide(prismLaneRequest(question), PRISM_TIMEOUT_MS).then((r) => r, (e: unknown) => (e instanceof Error ? e : new Error(String(e)))),
  ]);
  let lane: Lane | null = null;
  if (prism instanceof Error) {
    calls.push({ agent: 'homework_lane', model: 'sarvam-prism', inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: prism.message.slice(0, 120) });
  } else {
    calls.push({ agent: 'homework_lane', model: 'sarvam-prism', inputTokens: prism.inputTokens, outputTokens: 0, costInr: prism.costInr, latencyMs: prism.latencyMs });
    const l = laneFromPrism(prism.answers.lane);
    if (l && (l.lane === 'unsafe' || l.lane === 'upset' || l.confidence >= 0.7)) lane = l.lane;
  }
  if (retrieved.status === 'grounded' && (lane === null || lane === 'other_subject')) lane = 'science';
  if (lane === null) lane = page.subject === 'other' ? 'other_subject' : 'science';
  if (lane === 'science' && page.subject === 'other' && retrieved.status !== 'grounded') lane = 'other_subject';
  if (lane !== 'science') return { kind: 'declined', lane, message: HOMEWORK_DECLINE[lane], calls };
  const finalSubject: Subject = subject ?? (retrieved.hits[0]?.subject_code as Subject | undefined) ?? 'physics';

  // 3. charge, then JUDGE + EXPLAIN
  if (deps.beforeCharge && !(await deps.beforeCharge())) return { kind: 'stopped', calls };
  const total = studentMarks ?? page.marksOnPage ?? null;
  const passages: Passage[] = retrieved.status === 'none' ? [] : retrieved.hits.slice(0, 4).map((hit, i) => ({ id: `P${i + 1}`, hit }));
  const key = deps.getScheme ? await schemeKey(page.question, total) : '';
  const fixed = deps.getScheme ? await deps.getScheme(key).catch(() => null) : null;
  const judged = await step('homework_judge', judgeMessages(imgs, page, passages, fixed ? fixed.totalMarks : total, fixed), (raw) => {
    const r = JudgeOut.safeParse(raw);
    if (!r.success) return null;
    // a fixed scheme always wins over what the model wrote: same points, same marks for every student
    if (fixed) return { ...r.data, totalMarks: fixed.totalMarks, scheme: fixed.scheme.map((x) => ({ ...x, source: 'teacher' })) };
    return schemeOk(r.data, total) ? r.data : null;
  }, many ? 60_000 : 50_000, many ? 9000 : MAIN.maxTokens); // more pages = more lines to comment on
  if ('error' in judged) return { kind: 'failed', error: judged.error, quota, charged: true, calls };
  const judge = judged.value;
  if (!fixed && deps.saveScheme && key) {
    await deps.saveScheme(key, { totalMarks: judge.totalMarks, scheme: judge.scheme.map((x) => ({ id: x.id, marks: x.marks, text: x.text })) }).catch(() => undefined);
  }
  linkPassages(judge.scheme, passages);
  fixCutWords(judge, { question: page.question, lines: page.lines, passages });
  const scored = scoreHomework(page, judge);

  // 4. unsure guard: earned points that rest on an unsure reading -> Muse Ember looks for itself
  let second: string | null = null;
  const doubtful = scored.points.filter((p) => p.awarded > 0 && p.unsure);
  if (doubtful.length && left() > 25_000) {
    try {
      const r = await deps.aic(AIC_MODELS.homeworkBackup, verifyMessages(imgs, page, doubtful), { ...BACKUP, temperature: 0, timeoutMs: Math.min(60_000, left() - 3000) });
      const v = VerifyOut.safeParse(extractJson(r.content));
      calls.push({ agent: 'homework_second', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, error: v.success ? undefined : 'unusable reply' });
      if (v.success) {
        second = r.model;
        for (const p of doubtful) {
          const agree = v.data.points.find((x) => x.pointId === p.id)?.found;
          p.secondOpinion = agree === true ? 'agreed' : 'disagreed';
          if (agree !== true) { p.awarded = 0; p.refused = 'second examiner did not find it'; }
        }
      } else doubtful.forEach((p) => { p.secondOpinion = 'unavailable'; });
    } catch (e) {
      calls.push({ agent: 'homework_second', model: AIC_MODELS.homeworkBackup, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: (e as Error).message.slice(0, 120) });
      doubtful.forEach((p) => { p.secondOpinion = 'unavailable'; });
    }
  } else doubtful.forEach((p) => { p.secondOpinion = 'unavailable'; });

  const marks = Math.min(judge.totalMarks, scored.points.reduce((s, p) => s + p.awarded, 0));
  const cited: ReportPoint[] = scored.points.map((p) => {
    const hit = passages.find((x) => x.id === p.source)?.hit;
    return { ...p, cite: hit ? `NCERT Ch ${hit.chapter_number ?? '?'} · p. ${pagesOf(hit)}` : null };
  });
  const verdicts = new Map(judge.labelVerdicts.map((v) => [v.labelId, v]));
  const usedPassages = passages.filter((p) => judge.scheme.some((s) => s.source === p.id));
  const report: HomeworkReport = {
    subject: finalSubject,
    question: page.question.slice(0, 600),
    totalMarks: judge.totalMarks,
    marks,
    marksFrom: studentMarks != null ? 'student' : page.marksOnPage != null ? 'page' : 'teacher',
    inBook: usedPassages.length ? retrieved.status : 'none',
    citations: usedPassages.map((p) => ({ chapterNumber: p.hit.chapter_number, chapterTitle: p.hit.chapter_title_en, pages: pagesOf(p.hit), section: p.hit.section_path }))
      .filter((c, i, all) => all.findIndex((x) => x.chapterNumber === c.chapterNumber && x.pages === c.pages) === i),
    photo: page.photo,
    pages: imgs.length,
    lines: page.lines,
    diagram: {
      present: page.diagram.present,
      drawing: page.diagram.drawing,
      labels: page.diagram.labels.map((l) => ({ id: l.id, text: l.text, pointsTo: l.pointsTo, unsure: l.unsure, correctPlace: verdicts.get(l.id)?.correctPlace ?? null, why: verdicts.get(l.id)?.why ?? '' })),
      issues: judge.drawingIssues,
    },
    // each NCERT point carries its chapter and page for the badge ("NCERT Ch 6 · p. 110-111")
    points: cited,
    firstWrongStep: scored.firstWrongStep,
    mistakeType: judge.mistakeType,
    feedback: judge.feedback,
    checks: { arithmetic: scored.arithmetic, equations: scored.equations },
    lostMarks: lostMarksOf(cited),
    // every point that earned nothing, except one only lost to an unclear photo (live insulin test 2026-12-19)
    missingIdeas: cited.filter((p) => p.awarded === 0 && p.refused !== 'second examiner did not find it').map((p) => ({ pointId: p.id, text: p.text, cite: p.cite ?? null })),
    models: { reader: read.model, judge: judged.model, second },
  };
  return { kind: 'done', report, calls };
}
