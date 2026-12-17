// Mock board exams: the EXAMINER that marks one written answer (typed papers, scanned papers, chapter written tests).
// Owner 2026-12-15 (error.txt): the first marker reused Bindu's class explain-back prompt ("contradicts the textbook" =
// wrong) on Sarvam 105B without reasoning; it marked true statements wrong (a more precise fact, an extra correct
// reason) and missed ideas the student wrote. This examiner judges each scheme point by what the QUESTION asks, accepts
// any correct wording or a more precise true fact, and calls a point "wrong" only for a real science error.
// Model: Claude Haiku 5.5 on AICredits (reasoning low); backup: Sarvam 105B with the SAME prompt (MODEL_ROUTES.exam_mark).
// The MODEL only says explained / partial / wrong / missing per point with the student's own words + one praise line.
// CODE drops a point whose quote is not in the answer (it becomes "missing") and counts the marks (writtenMarks:
// explained 1, partial ½; owner 2026-12-16).
// Only the question, the scheme points and the answer text go to the models: never names, emails or ids.
import { z } from 'zod';
import { normalise, quoteIsFrom, type KeyPoint, type PointStatus } from './class-check.ts';
import { DATA_RULE, extractJson } from './kit.ts';
import { UNCLEAR } from './exam-scan-read.ts';
import { AIC_MODELS, aicChat, type AicChatFn, type AicMessage } from '../shared/aicredits.ts';
import { chat } from '../shared/llm.ts';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';

/** Answers are saved up to 3000 chars (mock_answers); the whole answer is judged. */
const MAX_ANSWER = 3000;
export const MAX_NICE = 400;
/** Haiku gets at most this long, so a hung call still leaves time for the backup inside the 30 s request. */
export const MAIN_TIMEOUT_MS = 15_000;
/** Below this much time a model call is not started (the answer stays pending for the next round). */
export const MIN_CALL_MS = 5_000;
/** Haiku 5.5 always thinks on AICredits: leave headroom for the hidden reasoning (homework-check lesson). */
const MAIN_OPTS = { maxTokens: 4000, reasoningEffort: 'low' as const, temperature: 0, json: true };

/** The examiner's marking rules: shared with the re-check (agents/exam-recheck.ts). */
export const EXAMINER_RULES = [
  'Judge each key point by what the QUESTION asks. A key point is often a whole textbook sentence: the answer needs only',
  'the part of it that the question asks for.',
  'Judge each key point ON ITS OWN, against the part of the answer about the same thing (when the question asks about',
  'two organisms, processes or parts, match each key point to the one it describes). A mistake about one thing never',
  'costs a key point about another thing that the answer got right.',
  '',
  'For EACH key point return one mark:',
  '- "explained": the answer gives this idea correctly, in any wording. A statement that is more precise or more complete',
  '  than the key point, and true in science, also counts. Extra correct detail never costs a point.',
  '- "partial" (half a mark): RARE. What the answer writes about this idea is TRUE and on the right idea, but it leaves',
  '  out a part that the QUESTION itself asks for (e.g. question "What does iron need to rust?", key point "iron rusts',
  '  when it reacts with oxygen and water", answer "air": true, but the question asks for both and water is left out).',
  '  First compare the answer with the QUESTION: when it gives what the question asks about this idea, the point is',
  '  "explained", even if the key point sentence says more than the question asked (e.g. the question asks only to name',
  '  a response and the answer names it). Correct extra words (like "positive") never make a point partial, and the',
  '  answer never needs to repeat a fact that the question itself already states. For "partial", set "lacks" to the',
  '  missing fact in AT MOST 8 words (e.g. "water"); if you cannot name a missing fact the question asks for in a few',
  '  words, the point is "explained". When unsure between "explained" and "partial", choose "explained". Never',
  '  "partial" for a science error about this idea (that is "wrong"), and never for a vague or merely related sentence',
  '  (that is "missing"). When the question asks WHY and the reason the answer gives is false, the point is "wrong",',
  '  even if the answer also writes a true fact or repeats what the question says (e.g. "the poles change because the',
  '  core gets hotter": the reason is false, so "wrong"). In the same way, a wrong formula, a wrong or unbalanced equation',
  '  or a wrong calculation step for this idea is "wrong", never "partial" (e.g. "heat = I x R x t" for H = VIt or I²Rt).',
  '- "wrong": the answer states something about this idea that is false in science (an error a CBSE examiner would cut',
  '  marks for). Different wording, a more precise fact or extra correct detail is NOT wrong.',
  '- "missing": the answer does not give this idea, or you are not sure. When unsure, choose "missing", never "wrong".',
  'Before you choose "wrong", ask: is the student\'s statement really false by NCERT Class 10 science? If it is true,',
  'the point is "explained" (when it gives the idea), "partial" (when it gives only part of it) or "missing".',
  'For "explained", "partial" and "wrong", set studentQuote to the student\'s words that cover the point, copied EXACTLY',
  'from the answer (a short phrase or sentence). For "missing", studentQuote is null.',
  `The answer may have been read from handwriting. "${UNCLEAR}" marks words nobody could read: never guess what they`,
  'said and never give a point for them. A line starting "[Diagram]" describes the student\'s drawing and its labels.',
  'Do not total marks.',
];

const SYSTEM = [
  'You are a fair examiner for a CBSE Class 10 Science board exam. Mark the student\'s written answer against the KEY',
  'POINTS of the marking scheme, the way a careful CBSE examiner would.',
  ...EXAMINER_RULES,
  'nice: ONE short sentence in simple Class 10 English that praises something the student got RIGHT (specific, warm).',
  'If nothing is right, praise the effort. No marks, no page numbers.',
  DATA_RULE,
  '',
  'Reply with JSON only: {"marks":[{"id":"p1","status":"explained","studentQuote":"..."},{"id":"p2","status":"partial","studentQuote":"...","lacks":"..."}],"nice":"..."}',
].join('\n');

/** The examiner's verdict on one scheme point ("partial" = half a mark, exam marking only; class checks have no halves). */
export type ExamPointStatus = PointStatus | 'partial';
export const EXAM_POINT_STATUS = ['explained', 'partial', 'wrong', 'missing'] as const;
/** The words a partial answer left out, shown to the student ("half a mark: it leaves out water"). */
export const MAX_LACKS = 160;
/**
 * The prompt asks for at most 8 words. A longer "lacks" was, in every live case (2026-12-16), the examiner arguing over
 * a full answer ("a statement that the arrow sits between reactants and products..."): above this it is a full mark.
 */
export const MAX_LACKS_WORDS = 12;

/** One point as the model returns it (shared with the re-check). */
export const ModelPointMark = z.object({
  id: z.string(),
  status: z.enum(EXAM_POINT_STATUS),
  studentQuote: z.string().max(600).nullish(),
  lacks: z.string().max(400).nullish(),
});
const Out = z.object({
  marks: z.array(ModelPointMark).min(1),
  nice: z.string().nullish(),
});

export interface ExamMarkInput { question: string; points: KeyPoint[]; answerText: string }
/** lacks: only on "partial" (the part of the question the answer left out). */
export interface ExamPointMark { id: string; status: ExamPointStatus; studentQuote: string | null; lacks?: string }

/** Short words that never prove a point on their own (a 2-3 letter quote must be a real term like ATP, DNA, CO2, pH). */
const FILLER = new Set(['is', 'it', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'by', 'so', 'and', 'or', 'no', 'yes', 'not', 'as',
  'be', 'are', 'was', 'has', 'its', 'we', 'he', 'she', 'you', 'can', 'do', 'for', 'but', 'if', 'up', 'one', 'two', 'all']);

/**
 * The quote is the student's own words. Exam answers are often one short term ("(e) ATP": live 2026-12-17 the 4-letter
 * minimum of class checks refused it 3 of 3 runs), so a 2-3 letter quote also counts when it is a WHOLE word of the
 * answer and not a filler word. Class checks keep quoteIsFrom unchanged.
 */
export function examQuoteIsFrom(quote: string | null, answerText: string): boolean {
  if (quoteIsFrom(quote, answerText)) return true;
  const q = quote ? normalise(quote) : '';
  if (q.length < 2 || q.length > 3 || q.includes(' ') || FILLER.has(q)) return false;
  return ` ${normalise(answerText)} `.includes(` ${q} `);
}

/**
 * CODE rules for one point (marker and re-check): a quote that is not the student's own words = "missing"; a "partial"
 * that names nothing left out, or argues it in more than MAX_LACKS_WORDS words, = "explained" (owner 2026-12-16: live
 * runs gave ½ to full answers; the student gets the benefit of the doubt).
 */
export function finalizePoint(id: string, m: z.infer<typeof ModelPointMark> | undefined, answerText: string): ExamPointMark {
  const quote = m?.studentQuote?.trim() || null;
  if (!m || m.status === 'missing' || !examQuoteIsFrom(quote, answerText)) return { id, status: 'missing', studentQuote: null };
  if (m.status === 'partial') {
    const lacks = m.lacks?.replace(/\s+/g, ' ').trim() ?? '';
    const named = lacks && lacks.split(' ').length <= MAX_LACKS_WORDS;
    return named ? { id, status: 'partial', studentQuote: quote, lacks: lacks.slice(0, MAX_LACKS) } : { id, status: 'explained', studentQuote: quote };
  }
  return { id, status: m.status, studentQuote: quote };
}
/** One model call, for model_usage. */
export interface ExamMarkCall {
  agent: 'mock_mark'; model: string; inputTokens: number; outputTokens: number; costInr: number; latencyMs: number;
  usedFallback: boolean; error: string | null;
}
export type ExamMarkRun =
  | { ok: true; marks: ExamPointMark[]; nice: string | null; calls: ExamMarkCall[] }
  /** noTime: no call was started (not a failed try). */
  | { ok: false; noTime: boolean; calls: ExamMarkCall[] };

export interface ExamMarkDeps {
  aic?: AicChatFn;
  sarvam?: typeof chat;
  now?: () => number;
}
/** What markPending calls (injectable in tests). */
export type ExamJudge = (input: ExamMarkInput, timeLeftMs: number) => Promise<ExamMarkRun>;

export function examMarkMessages(input: ExamMarkInput): AicMessage[] {
  const points = input.points.map((p) => `${p.id}: ${p.point}`).join('\n');
  const answer = input.answerText.slice(0, MAX_ANSWER).replace(/"""/g, '"');
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `QUESTION:\n${input.question.slice(0, 1500)}\n\nKEY POINTS:\n${points}\n\nSTUDENT ANSWER:\n"""\n${answer}\n"""` },
  ];
}

/** CODE: one verdict per scheme point (finalizePoint). */
export function finalizeExamMarks(points: KeyPoint[], out: z.infer<typeof Out>, answerText: string): { marks: ExamPointMark[]; nice: string | null } {
  const byId = new Map(out.marks.map((m) => [m.id, m]));
  const marks = points.map((p) => finalizePoint(p.id, byId.get(p.id), answerText));
  // The praise line names what is right: kept only when at least one point is really (or partly) given.
  const niceText = out.nice?.replace(/\s+/g, ' ').trim() ?? '';
  const nice = niceText && marks.some((m) => m.status === 'explained' || m.status === 'partial') ? niceText.slice(0, MAX_NICE) : null;
  return { marks, nice };
}

function parse(content: string) {
  const parsed = Out.safeParse(extractJson(content));
  return parsed.success ? parsed.data : null;
}

/**
 * Mark one written answer within timeLeftMs: Haiku 5.5 first, then Sarvam 105B (same prompt) if Haiku fails and time
 * is left. ok:false = both failed (the caller counts a try) or no time to start (noTime: the answer waits).
 */
export async function markExamAnswer(input: ExamMarkInput, timeLeftMs: number, deps: ExamMarkDeps = {}): Promise<ExamMarkRun> {
  const aic = deps.aic ?? aicChat;
  const sarvam = deps.sarvam ?? chat;
  const now = deps.now ?? Date.now;
  const started = now();
  const calls: ExamMarkCall[] = [];
  if (timeLeftMs < MIN_CALL_MS) return { ok: false, noTime: true, calls };
  const messages = examMarkMessages(input);

  const main = AIC_MODELS.examMark;
  try {
    const r = await aic(main, messages, { ...MAIN_OPTS, timeoutMs: Math.min(MAIN_TIMEOUT_MS, timeLeftMs - 500) });
    const out = parse(r.content);
    calls.push({ agent: 'mock_mark', model: r.model || main, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr,
      latencyMs: r.latencyMs, usedFallback: false, error: out ? null : 'mock_mark: invalid output' });
    if (out) return { ok: true, ...finalizeExamMarks(input.points, out, input.answerText), calls };
  } catch (e) {
    calls.push({ agent: 'mock_mark', model: main, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: now() - started,
      usedFallback: false, error: (e as Error).message.slice(0, 300) });
  }

  const left = timeLeftMs - (now() - started);
  if (left < MIN_CALL_MS) return { ok: false, noTime: false, calls };
  try {
    const r = await sarvam('exam_mark', messages as ChatCompletionMessageParam[], { budgetMs: left - 500 });
    const out = parse(r.content);
    calls.push({ agent: 'mock_mark', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr,
      latencyMs: r.latencyMs, usedFallback: true, error: out ? null : 'mock_mark: invalid output' });
    if (out) return { ok: true, ...finalizeExamMarks(input.points, out, input.answerText), calls };
  } catch (e) {
    calls.push({ agent: 'mock_mark', model: 'sarvam-105b', inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: now() - started,
      usedFallback: true, error: (e as Error).message.slice(0, 300) });
  }
  return { ok: false, noTime: false, calls };
}
