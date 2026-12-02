// Bindu's Class (owner 2026-12-01): the student explains an NCERT topic in their own words; Bindu, the teacher, marks
// every key point and guides. One JSON call per check (MODEL_ROUTES.class_check, Sarvam 105B).
//
// The MODEL only judges each key point (explained / wrong / missing), copies the student's words that cover it, writes
// one guiding question for a wrong point, and one short teacher line. CODE owns everything that must be right:
//   - a mark without the student's words actually present in the explanation becomes "missing" (never a false
//     "explained" or "wrong" from words the student did not write);
//   - hints go through the Socratic answer-leak guard; a leaking or empty hint becomes a page pointer;
//   - the SECOND failed attempt on the same point shows the textbook line (key-point quote + page) instead of a hint;
//   - pages come from the key-point rows (verified textbook chunks), never from the model;
//   - dots = round(4 x explained / points).
import { z } from 'zod';
import { DATA_RULE, fence, runJsonAgent, type AgentContext, type AgentRun, type JsonAgentSpec } from './kit.ts';
import { LEAK_SHARE, stripAnswerLeaks } from './socratic.ts';

export const MIN_EXPLANATION = 20;
export const MAX_EXPLANATION = 1500;
export const MAX_TEACHER_LINE = 240;
export const MAX_HINT = 200;
export const MAX_LINE = 180;
/** Praise / next-step lines may NAME an idea ("think about what resistance does"); they leak only when they repeat
 * most of a point (75% of its key words). Hints keep the stricter Socratic 50%. */
export const LINE_LEAK_SHARE = 0.75;
/** Words that introduce handed-over content ("like how ...", "such as ...", "mention that ..."). */
export const GIVEAWAY = /\b(like|such as|for example|e\.g\.|mention that|say that|write that|remember that|add that)\b/i;
const splitLines = (text: string) => text.match(/[^.!?]+[.!?]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
/** Bindu's spoken feedback: about Rs 0.60 of Bulbul voice at most. */
export const MAX_SPOKEN = 600;

export interface KeyPoint {
  id: string;
  point: string;
  /** Exact NCERT text that supports the point (verified when the key points were made). */
  quote: string;
  page_start: number;
  page_end: number;
}

export type PointStatus = 'explained' | 'wrong' | 'missing';

export interface PriorStatus { id: string; status: PointStatus; fails: number }

export interface ClassCheckInput {
  topicTitle: string;
  points: KeyPoint[];
  explanation: string;
  /** Statuses saved after the previous check of this topic (fails = failed checks in a row for that point). */
  prior?: PriorStatus[];
}

export interface PointMark {
  id: string;
  status: PointStatus;
  /** The student's own words that cover the point (explained / wrong only). */
  studentQuote: string | null;
  /** One guiding question (wrong, first failed attempt). */
  hint: string | null;
  /** A short nudge written by code (missing, first failed attempt). */
  nudge: string | null;
  /** The textbook line, shown after a second failed attempt on the same point. */
  reveal: string | null;
  page: string;
  fails: number;
}

export interface ClassCheckOutput {
  marks: PointMark[];
  dots: number;
  explained: number;
  wrong: number;
  missing: number;
  /** What is nice (specific praise), from the model, leak-checked. */
  nice: string;
  /** One next step, from the model, leak-checked (never the answer). */
  improve: string;
  /** nice + improve: the line shown under Bindu's marks. */
  teacher: string;
  /** What Bindu SAYS aloud (built by code from the marks; <= MAX_SPOKEN chars). */
  spoken: string;
  /** true when the model failed: the function refunds and asks the student to try again. */
  failed: boolean;
}

const ModelMark = z.object({
  id: z.string().max(10),
  status: z.enum(['explained', 'wrong', 'missing']),
  studentQuote: z.string().max(600).nullish(),
  hint: z.string().max(400).nullish(),
});
const ModelOutput = z.object({
  marks: z.array(ModelMark).max(8),
  nice: z.string().max(400),
  improve: z.string().max(400),
});
type ModelOutput = z.infer<typeof ModelOutput>;

export const pageOf = (p: Pick<KeyPoint, 'page_start' | 'page_end'>) =>
  p.page_end > p.page_start ? `pp. ${p.page_start}-${p.page_end}` : `p. ${p.page_start}`;

/** Lower case, letters / digits only, single spaces: for "did the student really write this?". */
export function normalise(text: string): string {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** The quote is in the explanation (ignoring case, punctuation and spacing) and is not trivially short. */
export function quoteIsFrom(quote: string | null | undefined, explanation: string): boolean {
  if (!quote) return false;
  const q = normalise(quote);
  return q.length >= 4 && normalise(explanation).includes(q);
}

export const dotsFor = (explained: number, points: number) => (points > 0 ? Math.round((4 * explained) / points) : 0);

function cap(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : cut.trimEnd() + '…';
}

const NICE_TEMPLATE: Record<number, string> = {
  0: 'Good try, and thank you for explaining in your own words!',
  1: 'A good start!',
  2: 'Nice work, you are halfway there!',
  3: 'Very good, you are almost there!',
  4: 'Well explained! You could teach this to the whole class.',
};
const IMPROVE_TEMPLATE: Record<number, string> = {
  0: 'Read the topic once more, then explain it one idea at a time.',
  1: 'Look at my notes in the margin and try again.',
  2: 'Fix the marked line and add what is missing.',
  3: 'Just one more thing to fix.',
  4: '',
};

/** Deterministic part: turn the model's marks into checked marks, hints, reveals and dots. */
export function finalizeClassCheck(out: ModelOutput, input: ClassCheckInput): ClassCheckOutput {
  const byId = new Map(out.marks.map((m) => [m.id, m]));
  const priorFails = new Map((input.prior ?? []).map((p) => [p.id, p.fails]));
  const marks: PointMark[] = input.points.map((p) => {
    const m = byId.get(p.id);
    let status: PointStatus = m?.status ?? 'missing';
    const studentQuote = m?.studentQuote?.trim() || null;
    if (status !== 'missing' && !quoteIsFrom(studentQuote, input.explanation)) status = 'missing';
    const page = pageOf(p);
    const fails = status === 'explained' ? 0 : (priorFails.get(p.id) ?? 0) + 1;
    const mark: PointMark = {
      id: p.id, status, studentQuote: status === 'missing' ? null : studentQuote,
      hint: null, nudge: null, reveal: null, page, fails,
    };
    if (status === 'explained') return mark;
    if (fails >= 2) {
      mark.reveal = `The textbook says: "${p.quote}" (NCERT ${page})`;
      return mark;
    }
    if (status === 'wrong') {
      const raw = cap(m?.hint ?? '', MAX_HINT);
      const safe = raw ? stripAnswerLeaks(raw, `${p.point} ${p.quote}`) : '';
      mark.hint = safe || `Check this line again with NCERT ${page}.`;
    } else {
      // Owner 2026-12-01: "something is missing" alone leaves the student stuck. Like a teacher, give a clue that says
      // WHICH idea is missing (a guiding question), never the idea itself; the page stays as the pointer.
      const raw = cap(m?.hint ?? '', MAX_HINT);
      const clue = raw ? stripAnswerLeaks(raw, `${p.point} ${p.quote}`) : '';
      mark.nudge = clue ? `${clue} (NCERT ${page})` : `Something is missing here. Look at NCERT ${page}.`;
    }
    return mark;
  });
  const explained = marks.filter((m) => m.status === 'explained').length;
  const wrong = marks.filter((m) => m.status === 'wrong').length;
  const dots = dotsFor(explained, input.points.length);
  // Neither line may give away a point the student has not explained yet (checked one point at a time).
  const open = input.points.filter((p) => marks.find((m) => m.id === p.id)?.status !== 'explained');
  const guard = (line: string) => {
    let kept = cap(line, MAX_LINE);
    for (const p of open) {
      if (!kept) break;
      // A sentence that hands over the content ("... like how calcium oxide and water combine ...", "mention that a lens
      // is ...") is held to the strict Socratic share; plain guidance ("think about where the nerves meet") to 75%.
      kept = splitLines(kept)
        .filter((s) => stripAnswerLeaks(s, p.point, GIVEAWAY.test(s) ? LEAK_SHARE : LINE_LEAK_SHARE) !== '' || s.length < 15)
        .join(' ');
    }
    return kept.trim().length >= 15 ? kept.trim() : '';
  };
  const nice = guard(out.nice) || NICE_TEMPLATE[dots];
  const improve = dots === 4 ? '' : guard(out.improve) || IMPROVE_TEMPLATE[dots];
  const teacher = cap([nice, improve].filter(Boolean).join(' '), MAX_TEACHER_LINE);
  const result = { marks, dots, explained, wrong, missing: marks.length - explained - wrong, nice, improve, teacher, spoken: '', failed: false };
  result.spoken = spokenFeedback(result);
  return result;
}

/**
 * What Bindu says aloud, built by CODE from checked marks (so nothing unverified is spoken): what is nice, each point
 * the student got right (their own words), what to check (with the hint), what is missing (with the page), what to
 * improve. Pages are spoken as "page 177". Cut at a sentence end to MAX_SPOKEN characters.
 */
export function spokenFeedback(out: Pick<ClassCheckOutput, 'marks' | 'nice' | 'improve' | 'dots'>): string {
  const say = (page: string) => page.replace(/^pp\. (\d+)-(\d+)$/, 'pages $1 to $2').replace(/^p\. /, 'page ');
  const parts: string[] = [out.nice];
  for (const m of out.marks) {
    if (m.status === 'explained' && m.studentQuote) parts.push(`You said, "${m.studentQuote}". That is correct!`);
  }
  for (const m of out.marks) {
    if (m.status === 'wrong') {
      parts.push(m.reveal
        ? `Check this line: "${m.studentQuote ?? ''}". ${m.reveal.replace(/\(NCERT (.+)\)$/, (_, p: string) => `That is on ${say(p)}.`)}`
        : `Now check this line: "${m.studentQuote ?? ''}". ${m.hint ?? ''}`);
    }
  }
  // A point missed twice in a row: Bindu reads the textbook line (shown on screen too).
  for (const m of out.marks) {
    if (m.status === 'missing' && m.reveal) {
      parts.push(`Let us read this together. ${m.reveal.replace(/\(NCERT (.+)\)$/, (_, p: string) => `That is on ${say(p)}.`)}`);
    }
  }
  const missing = out.marks.filter((m) => m.status === 'missing' && !m.reveal);
  // The clue questions (when the model wrote safe ones) are spoken; the "(NCERT p. N)" tail is said once at the end.
  const clues = missing.map((m) => (m.nudge ?? '').replace(/\s*\(NCERT [^)]*\)$/, '')).filter((c) => c && !c.startsWith('Something is missing'));
  const pages = [...new Set(missing.map((m) => say(m.page)))];
  if (missing.length === 1) {
    parts.push(clues[0] ? `One idea is missing. ${clues[0]}` : `One idea is missing. Look at ${pages[0]} of your NCERT book.`);
  } else if (missing.length > 1) {
    parts.push(`${missing.length} ideas are missing.`);
    if (clues.length) parts.push(clues.map((c, i) => `${i === 0 ? 'First' : i === 1 ? 'Second' : 'Also'}: ${c}`).join(' '));
    parts.push(`Look at ${pages.join(' and ')} of your NCERT book.`);
  }
  if (out.improve) parts.push(out.improve);
  // Owner 2026-12-01: Bindu is never silent. Below 4 dots she hands the turn back to the student; at 4 dots the app
  // plays her "shall we talk a little more, or move to the next topic?" right after this.
  if (out.dots === 4) parts.push('This goes into your fair copy with a gold star!');
  else parts.push('Now it is your turn: fix what I marked and show me again. Or, if you like, we can move to the next topic.');
  const text = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (text.length <= MAX_SPOKEN) return text;
  const cut = text.slice(0, MAX_SPOKEN);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 0 ? cut.slice(0, end + 1) : cut;
}

export function classCheckFallback(input: ClassCheckInput): ClassCheckOutput {
  return {
    marks: input.points.map((p) => ({
      id: p.id, status: 'missing', studentQuote: null, hint: null, nudge: null, reveal: null, page: pageOf(p), fails: 0,
    })),
    dots: 0, explained: 0, wrong: 0, missing: input.points.length, nice: '', improve: '', teacher: '', spoken: '', failed: true,
  };
}

const SYSTEM = [
  'You are Bindu, a kind Class 10 science teacher in India. A student has explained a topic from the NCERT textbook',
  'to the class in their own words. Mark the explanation against the KEY POINTS of the topic.',
  '',
  'For EACH key point return one mark:',
  '- "explained": the student says this idea correctly (own words are fine; exact textbook words are not needed).',
  '- "wrong": the student says something about this idea that contradicts the textbook.',
  '- "missing": the student does not talk about this idea, or you are not sure. When unsure, choose "missing", never "wrong".',
  'For "explained" and "wrong", set studentQuote to the student\'s words that cover the point, copied EXACTLY',
  'from the explanation (a short phrase or sentence). For "missing", studentQuote is null.',
  'For "wrong", set hint to ONE short guiding question that helps the student find the mistake themselves.',
  'For "missing", set hint to ONE short guiding question that tells the student WHICH idea to add, without giving it',
  '(e.g. "What do you see when a magnesium ribbon burns in air?"). A hint must NOT state the correct answer.',
  'Use an everyday example if it helps. For "explained", hint is null.',
  '',
  'Then speak like a real teacher guiding one student in front of the class (warm, specific, never vague):',
  '- nice: ONE short sentence that first REVOICES the student\'s main correct idea like a real teacher ("So you are',
  '  saying that ... Yes!") and praises something specific (a clear example, good order, own words). Revoice only an',
  '  idea the student got RIGHT. If nothing is right yet, praise the effort instead.',
  '- improve: ONE short sentence with the single most useful next step (which idea to rethink or add, or to give',
  '  an everyday example). Say WHICH idea to add or rethink, never WHAT it is: no "like ..." / "such as ..." textbook',
  '  examples and no "mention that ..." facts. NEVER state the correct fact itself. If every point is explained, improve is "".',
  'Do not mention marks, dots or page numbers in nice or improve.',
  'Use simple Class 10 English.',
  DATA_RULE,
  '',
  'Reply with JSON only: {"marks":[{"id":"p1","status":"explained","studentQuote":"...","hint":null}],"nice":"...","improve":"..."}',
].join('\n');

export const classCheckSpec: JsonAgentSpec<ClassCheckInput, ClassCheckOutput, ModelOutput> = {
  name: 'class_check',
  task: 'class_check',
  schema: ModelOutput,
  buildMessages(input) {
    const points = input.points.map((p) => `${p.id}: ${p.point}\n   textbook: ${p.quote}`).join('\n');
    return [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Topic: ${input.topicTitle}\n\nKEY POINTS:\n${points}\n\nThe student's explanation:\n${fence(input.explanation)}`,
      },
    ];
  },
  fallback: classCheckFallback,
  retryInvalidOnFallback: true,
  postProcess: finalizeClassCheck,
};

export function runClassCheck(input: ClassCheckInput, ctx: AgentContext = {}): Promise<AgentRun<ClassCheckOutput>> {
  return runJsonAgent(classCheckSpec, input, ctx);
}
