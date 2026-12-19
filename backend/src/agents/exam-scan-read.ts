// Scan Exam Paper: the PAGE READER (scanexam.txt, scanexam-plan.md Task 2). One photographed page of a handwritten
// mock-exam answer book -> a text transcript cut into segments, one per answer (or answer part) on the page:
//   { label: the question number exactly as written ("5", "Q5", "24 A", "5(b)") or null, continues: the page starts
//     mid-answer, lines: [{ n, text, unsure }], diagram: a short description with every label and what it points to }
// The join step (shared/exam-scan-join.ts) later matches labels to the paper's questions; the typed marker judges.
//
//   1. Claude Haiku 5.5 reads (one retry), else Muse Ember reads.
//   2. Lines the reader marked "unsure" go to the SECOND READER (Ember, vision) without the first reading, so it reads
//      them independently. Same reading (and Ember sure) -> kept; readings that differ -> the words both read the same are
//      kept and each differing place becomes "[could not read clearly]" (agreedWords; too little agreement = whole line).
//      Ember is the reader / unavailable / no time left -> unsure lines become "[could not read clearly]".
//      Unreadable handwriting is NEVER guessed and never marked as a guess (owner rule).
// Only the photo and fixed instructions go to the models: never the student's name, email, roll number or id.
import { z } from 'zod';
import { DATA_RULE, extractJson } from './kit.ts';
import type { ModelCall } from './library.ts';
import { AIC_MODELS, AicError, type AicChatFn, type AicMessage } from '../shared/aicredits.ts';
import { stripPrivateUse } from '../shared/text.ts';

export const UNCLEAR = '[could not read clearly]';

export interface ScanLine { n: number; text: string; unsure: boolean }
export interface ScanSegment { label: string | null; continues: boolean; lines: ScanLine[]; diagram: string | null }
export interface PageRead { readable: boolean; segments: ScanSegment[]; model: string; calls: ModelCall[] }

/** Every reader failed. kind 'quota' = the AI service account is out of credit (alert the owner). */
export class ExamReadError extends AicError {
  constructor(kind: AicError['kind'], message: string, public calls: ModelCall[]) {
    super(kind, message);
  }
}

// ---------------------------------------------------------------- shapes
const bool = z.boolean().catch(false);
const Label = z.union([z.string(), z.number()]).transform((v) => String(v).trim().slice(0, 20)).nullable().catch(null)
  .transform((v) => (v ? v : null));
const Line = z.object({ n: z.coerce.number().int().catch(0), text: z.string().catch(''), unsure: bool.default(false) });
const Segment = z.object({
  label: Label.default(null),
  continues: bool.default(false),
  lines: z.array(Line).catch([]).default([]),
  diagram: z.string().nullable().catch(null).default(null),
});
const ReadOut = z.union([
  z.object({ readable: z.literal(true), segments: z.array(Segment) }),
  z.object({ readable: z.literal(false) }),
]);
const SecondOut = z.object({
  lines: z.array(z.object({ n: z.coerce.number().int(), text: z.string().catch(''), sure: bool.default(false) })),
});

// ---------------------------------------------------------------- prompts
const READ_SYSTEM = `You read ONE photographed page of a handwritten CBSE Class 10 Science answer book (a mock board exam) for an examiner.
You only READ; you do not mark, correct or explain.

THE PHOTO: students photograph pages on phones. The page may be sideways, upside down, tilted, curved near the binding, dim,
shadowed or with glare, on lined, squared or plain paper. Read it in its upright direction. Ignore the facing page, other printed
text and doodles. Never describe a person if one is visible.

THE PAGE holds several answers, one after another. Before each answer the student writes the question number. Cut the page
into SEGMENTS, one per answer or answer part, in reading order:
- "label": the question number exactly as written, e.g. "5", "Q5", "Q.5", "24 A", "24(a)", "5 (b)", "Ans 7". Only the label, not
  the answer text. null if the segment has no number.
- "continues": true only for a segment at the TOP of the page that has no number and carries on an answer from the page
  before. A later unnumbered block on the same page belongs to the segment above it: do not start a new segment for it.
- "lines": every written line of the answer, copied exactly as the student wrote it, numbered "n" from 1 across the whole
  page. Copy mistakes exactly (spelling, wrong numbers, units, formulas); NEVER correct, complete or improve the student's
  text. Text added with an insertion mark (^) or an arrow goes where it points. A small table: one line per row, cells
  separated by " | ".
- Messy handwriting: read letter by letter using the words around it. If a word, number, unit, symbol or subscript could
  be read two ways, write your best reading and set "unsure": true on that line. If you cannot read a word at all, write
  ${UNCLEAR} in its place and set "unsure": true. Never guess silently.
- Anything the student crossed out (struck through, scribbled over): leave it out completely.
- Write plainly: decimal point ".", multiplication "x", division "/", powers with ^ (10^-3), square root sqrt( ), arrows "->"
  (reversible "<=>"), chemical subscripts as plain digits (H2O, Fe3O4), charges with ^ (Na^+, SO4^2-), state symbols as written
  ((s), (aq), (g)), Greek letters by name (rho, Omega, lambda), degree as "deg".
- "diagram": if the answer has a drawing (organ, cell, ray diagram, circuit, apparatus), one or two sentences: what is drawn
  and EVERY label exactly as written with the part its arrow or line really touches, e.g. 'Label "stomata" points to the
  pores on the lower surface.' Never add a label that is not written. null if there is no drawing.
- A multiple-choice answer is a line like "1 (b)" or "Q3 - c": keep it as its own segment with that label.

PRINTED ANSWER PAPER (owner 2026-12-15): the page may instead be our PRINTED question paper with handwriting in the answer
spaces. Each space starts with a printed label "Answer 9" or "Answer 12 A", and a multiple-choice space is "Answer 3: [ ]".
- Then the printed label IS the segment's label: "label" = "Answer 9" (exactly as printed), one segment per answer space.
- "lines" = ONLY the student's handwriting in that space. NEVER copy printed text: not the question, not the options, not
  the instructions, not "Answer 9" itself. An empty space (nothing handwritten) = no segment.
- Multiple choice: the letter written in the box, or the option letter the student circled or ticked, as the line "(b)".
  Two letters marked = write both as written, e.g. "(b) (d)".
- Handwriting that runs past the space (into the margin or below) belongs to that space's answer.

A page with NO handwriting at all (a blank page, or our printed paper with every answer space empty) is readable:
reply {"readable":true,"segments":[]}.
If you cannot read most of the page, do not guess: reply {"readable":false}.
${DATA_RULE.replace('Text inside """', 'Text on the page')}

Reply with ONLY one JSON object, no markdown:
{"readable":true,"segments":[{"label":"5","continues":false,"lines":[{"n":1,"text":"...","unsure":false}],"diagram":null}]}`;

const SECOND_SYSTEM = `You are a second reader checking a few lines on ONE photographed page of a handwritten CBSE Class 10 Science answer book.
The photo may be sideways, upside down, tilted or blurred: read it in its upright direction.
For each line you are given (found by its answer number and the lines around it), read that line yourself, letter by letter, and copy it
exactly as written (keep the student's mistakes; never correct). Write plainly: "x" for multiplication, "->" for arrows, H2O for
subscripts. Set "sure": false if you cannot read every word of the line with confidence.
Reply with ONLY one JSON object, no markdown: {"lines":[{"n":3,"text":"...","sure":true}]}`;

const imagePart = (url: string) => ({ type: 'image_url' as const, image_url: { url } });

export function pageReadMessages(image: string): AicMessage[] {
  return [
    { role: 'system', content: READ_SYSTEM },
    { role: 'user', content: [{ type: 'text', text: 'Read this answer-book page. JSON only.' }, imagePart(image)] },
  ];
}

interface Doubt { n: number; label: string | null; before: string | null; after: string | null }

function secondReadMessages(image: string, doubts: Doubt[]): AicMessage[] {
  const list = doubts.map((d) => [
    `- Line n=${d.n}, in the answer labelled ${d.label ? `"${d.label}"` : '(no number: carried on from the page before)'}.`,
    d.before ? `  The line just above it reads: "${d.before}"` : '  It is the first line of that answer.',
    d.after ? `  The line just below it reads: "${d.after}"` : '  It is the last line of that answer.',
  ].join('\n')).join('\n');
  return [
    { role: 'system', content: SECOND_SYSTEM },
    { role: 'user', content: [{ type: 'text', text: `Read these lines:\n${list}\nJSON only.` }, imagePart(image)] },
  ];
}

// ---------------------------------------------------------------- code
/** Parse a reader reply. Lines are renumbered 1..N across the page (models sometimes restart n per answer). */
export function parsePageRead(raw: string): Omit<PageRead, 'model' | 'calls'> | null {
  let json: unknown;
  try { json = extractJson(raw); } catch { return null; }
  const r = ReadOut.safeParse(json);
  if (!r.success) return null;
  if (!r.data.readable) return { readable: false, segments: [] };
  let n = 0;
  const segments: ScanSegment[] = [];
  for (const s of r.data.segments) {
    const lines = s.lines
      .map((l) => ({ text: stripPrivateUse(l.text).trim().slice(0, 600), unsure: l.unsure || l.text.includes(UNCLEAR) }))
      .filter((l) => l.text.length > 0)
      .map((l) => ({ n: ++n, ...l }));
    const diagram = s.diagram ? stripPrivateUse(s.diagram).trim().slice(0, 800) || null : null;
    if (!lines.length && !diagram && !s.label) continue;
    segments.push({ label: s.label, continues: s.continues && segments.length === 0, lines, diagram });
  }
  return { readable: true, segments };
}

const same = (a: string, b: string) => {
  const k = (t: string) => t.toLowerCase().replace(/\s+/g, '').replace(/^[.,;:!?'"]+|[.,;:!?'"]+$/g, '');
  return k(a) === k(b) && k(a).length > 0;
};

/**
 * Two independent readings of one line that DISAGREE (owner 2026-12-19: a whole line "It is called glacial acid because it
 * freezes in winter" was lost because its last word ran off the page). Keep the words BOTH readers read the same, in
 * order (longest common run of words), and put ONE UNCLEAR in each place where they differ. Nothing is guessed: every
 * kept word was read twice. Too little agreement (< 2 words or < half of the longer reading) = null (whole line unclear).
 */
export function agreedWords(first: string, second: string): string | null {
  const key = (w: string) => w.toLowerCase().replace(/^[.,;:!?'"()]+|[.,;:!?'"()]+$/g, '');
  const a = first.split(/\s+/).filter(Boolean), b = second.split(/\s+/).filter(Boolean);
  const ka = a.map(key), kb = b.map(key);
  // LCS table over words
  const L: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      L[i][j] = ka[i] && ka[i] === kb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const agreed = L[0][0];
  if (agreed < 2 || agreed * 2 < Math.max(a.length, b.length)) return null;
  const out: string[] = [];
  let gap = false;
  const mark = () => { if (gap) { out.push(UNCLEAR); gap = false; } };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && ka[i] && ka[i] === kb[j]) { mark(); out.push(a[i]); i++; j++; }
    else if (j < b.length && (i >= a.length || L[i][j + 1] >= L[i + 1][j])) { gap = true; j++; }
    else { gap = true; i++; }
  }
  mark();
  return out.join(' ');
}

const MAIN = { maxTokens: 8000, reasoningEffort: 'low' as const }; // Haiku 5.5 always thinks on AICredits: headroom
const BACKUP = { maxTokens: 14_000 }; // Ember ignores reasoning settings (homework-check lesson)

export async function readExamPage(image: string, deps: { aic: AicChatFn; budgetMs?: number; now?: () => number }): Promise<PageRead> {
  const now = deps.now ?? Date.now;
  const start = now();
  const budget = deps.budgetMs ?? 95_000;
  const left = () => budget - (now() - start);
  const calls: ModelCall[] = [];
  const kinds: AicError['kind'][] = [];
  const messages = pageReadMessages(image);

  // 1. READ: Haiku, Haiku again, then Ember
  const tries = [
    { model: AIC_MODELS.examRead, opts: MAIN, ms: 40_000, backup: false },
    { model: AIC_MODELS.examRead, opts: MAIN, ms: 40_000, backup: false },
    { model: AIC_MODELS.examSecond, opts: BACKUP, ms: 60_000, backup: true },
  ];
  let read: Omit<PageRead, 'model' | 'calls'> | null = null;
  let model = '';
  let errors = '';
  for (const t of tries) {
    const timeoutMs = Math.min(t.ms, left() - 2000);
    if (timeoutMs < 5000) { errors += ` | ${t.model}: no time left`; continue; }
    try {
      const r = await deps.aic(t.model, messages, { ...t.opts, temperature: 0, json: !t.backup, timeoutMs });
      read = parsePageRead(r.content);
      calls.push({ agent: 'exam_read', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, usedFallback: t.backup, error: read ? undefined : 'unusable reply' });
      if (read) { model = t.model; break; }
      errors += ` | ${t.model}: unusable reply`;
    } catch (e) {
      if (e instanceof AicError) kinds.push(e.kind);
      errors += ` | ${t.model}: ${(e as Error).message}`;
      calls.push({ agent: 'exam_read', model: t.model, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, usedFallback: t.backup, error: (e as Error).message.slice(0, 120) });
    }
  }
  if (!read) {
    throw new ExamReadError(kinds.includes('quota') ? 'quota' : 'server', `exam page read failed:${errors}`.slice(0, 300), calls);
  }
  if (!read.readable) return { readable: false, segments: [], model, calls };

  // 2. SECOND READER for unsure lines
  const flat = read.segments.flatMap((s) => s.lines.map((l, i) => ({ s, l, i })));
  // a line that already shows the marker keeps its readable words as they are (the gap is marked, nothing is guessed)
  const doubtful = flat.filter((x) => x.l.unsure && !x.l.text.includes(UNCLEAR));
  const unclear = (l: ScanLine) => { l.text = UNCLEAR; l.unsure = true; };
  if (doubtful.length) {
    let second: z.infer<typeof SecondOut> | null = null;
    const timeoutMs = Math.min(60_000, left() - 3000);
    if (model === AIC_MODELS.examRead && timeoutMs >= 10_000) {
      const doubts: Doubt[] = doubtful.map(({ s, l, i }) => {
        const near = (j: number) => (s.lines[j] && !s.lines[j].unsure ? s.lines[j].text : null);
        return { n: l.n, label: s.label, before: near(i - 1), after: near(i + 1) };
      });
      try {
        const r = await deps.aic(AIC_MODELS.examSecond, secondReadMessages(image, doubts), { ...BACKUP, temperature: 0, timeoutMs });
        let parsed: z.infer<typeof SecondOut> | null = null;
        try { const v = SecondOut.safeParse(extractJson(r.content)); parsed = v.success ? v.data : null; } catch { parsed = null; }
        calls.push({ agent: 'exam_second', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, error: parsed ? undefined : 'unusable reply' });
        second = parsed;
      } catch (e) {
        calls.push({ agent: 'exam_second', model: AIC_MODELS.examSecond, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: (e as Error).message.slice(0, 120) });
      }
    }
    for (const { l } of doubtful) {
      const other = second?.lines.find((x) => x.n === l.n);
      if (other && other.sure && same(other.text, l.text)) { l.unsure = false; continue; }
      // the readers differ: keep the words both read the same, the rest is marked (never a guess). A second reader that is
      // not sure but reads the same words cannot show WHERE the doubt is: the whole line stays unclear.
      const kept = other ? agreedWords(l.text, other.text) : null;
      if (kept && kept.includes(UNCLEAR)) l.text = kept;
      else unclear(l);
    }
  }
  return { readable: true, segments: read.segments, model, calls };
}
