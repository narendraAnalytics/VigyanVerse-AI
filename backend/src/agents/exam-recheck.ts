// Scan Exam Paper: RE-CHECK one written answer (scanexam.txt 6.3 step 5; scanexam-plan.md Task 5). Free, once per answer.
// The photos are gone by then, so Claude Haiku 5.5 (text, a second examiner) re-judges the SAVED answer text against the
// SAME scheme points. Like the first marker it only says explained / partial / wrong / missing per point with the student's own
// words; CODE drops any point whose quote is not in the answer and counts the marks (writtenMarks). The new mark replaces
// the old one and may go up or down. A misread cannot be fixed here: unread words stay "[could not read clearly]".
// Only the question, the scheme points and the answer text go to the model: never names, emails or ids.
import { z } from 'zod';
import type { KeyPoint } from './class-check.ts';
import { DATA_RULE, extractJson } from './kit.ts';
import type { ModelCall } from './library.ts';
import { EXAMINER_RULES, finalizePoint, ModelPointMark, type ExamPointMark } from './exam-mark.ts';
import { AIC_MODELS, type AicChatFn, type AicMessage } from '../shared/aicredits.ts';

export interface RecheckInput { question: string; scheme: KeyPoint[]; answerText: string }
export type RecheckMark = ExamPointMark;
export interface RecheckResult { marks: RecheckMark[]; model: string; call: ModelCall }

/** Answers are saved up to 3000 chars (mock_answers); the whole answer is judged. */
const MAX_ANSWER = 3000;
/** Haiku 5.5 always thinks on AICredits: leave headroom for the hidden reasoning (homework-check lesson). */
// The re-check thinks more than the first marker (medium): a real second look, not the same call again.
const OPTS = { maxTokens: 6000, reasoningEffort: 'medium' as const, temperature: 0, json: true, timeoutMs: 22_000 };

const SYSTEM = [
  'You are a careful second examiner for a CBSE Class 10 Science mock board exam. A student asked for their written',
  'answer to be checked again. Mark the answer against the KEY POINTS of the marking scheme, fairly and independently.',
  ...EXAMINER_RULES,
  DATA_RULE,
  '',
  'Reply with JSON only: {"marks":[{"id":"p1","status":"explained","studentQuote":"..."},{"id":"p2","status":"partial","studentQuote":"...","lacks":"..."}]}',

].join('\n');

const Out = z.object({
  marks: z.array(ModelPointMark).min(1),
});

export function recheckMessages(input: RecheckInput): AicMessage[] {
  const points = input.scheme.map((p) => `${p.id}: ${p.point}`).join('\n');
  const answer = input.answerText.slice(0, MAX_ANSWER).replace(/"""/g, '"');
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `QUESTION:\n${input.question.slice(0, 1500)}\n\nKEY POINTS:\n${points}\n\nSTUDENT ANSWER:\n"""\n${answer}\n"""` },
  ];
}

/** Re-judge one answer. null = the model failed or replied with nothing usable (nothing is changed; try again). */
export async function recheckAnswer(input: RecheckInput, deps: { aic: AicChatFn; onCall?: (c: ModelCall) => void }): Promise<RecheckResult | null> {
  const model = AIC_MODELS.examRecheck;
  let content: string;
  let call: ModelCall;
  try {
    const r = await deps.aic(model, recheckMessages(input), OPTS);
    content = r.content;
    call = { agent: 'mock_recheck', model: r.model || model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs };
  } catch (e) {
    deps.onCall?.({ agent: 'mock_recheck', model, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: (e as Error).message.slice(0, 300) });
    return null;
  }
  const parsed = Out.safeParse(extractJson(content));
  if (!parsed.success) {
    call.error = 'mock_recheck: invalid output';
    deps.onCall?.(call);
    return null;
  }
  deps.onCall?.(call);
  const byId = new Map(parsed.data.marks.map((m) => [m.id, m]));
  // Same code rules as the first marker: quotes must be the student's words; a partial must name what is left out.
  const marks = input.scheme.map((p) => finalizePoint(p.id, byId.get(p.id), input.answerText));
  return { marks, model: call.model, call };
}
