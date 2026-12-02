// Bindu's Class "go deeper" round (owner 2026-12-01): Bindu asks a question on a topic the student explained at 4 dots;
// the student answers; Bindu replies like a teacher in class. One JSON call (MODEL_ROUTES.class_check, Sarvam 105B).
//
// The MODEL judges right / partly / not_yet against the expected answer (made offline, quote verified), copies the
// student's words, writes one guiding question and one short praise. CODE decides what is shown and said:
//   - "right" / "partly" without the student's words really in the answer becomes "not_yet";
//   - hints go through the strict Socratic answer-leak guard (50%), else a page pointer;
//   - the 2nd try that is still not right shows (and reads) the textbook line, and the question is done;
//   - the spoken reply is built from these checked parts only.
import { z } from 'zod';
import { DATA_RULE, fence, runJsonAgent, type AgentContext, type AgentRun, type JsonAgentSpec } from './kit.ts';
import { stripAnswerLeaks } from './socratic.ts';
import { normalise, pageOf } from './class-check.ts';

export const MIN_ANSWER = 2;
export const MAX_ANSWER = 600;

export interface ClassQuestion {
  question: string;
  /** The expected answer in plain words (secret). */
  answer: string;
  /** NCERT text that supports the answer (verified offline). */
  quote: string;
  page_start: number;
  page_end: number;
}

export interface ClassAnswerInput extends ClassQuestion {
  studentAnswer: string;
  /** 1 = first try at this question in this round. */
  tryNo: number;
}

export type AnswerResult = 'right' | 'partly' | 'not_yet';

export interface ClassAnswerOutput {
  result: AnswerResult;
  praise: string;
  hint: string | null;
  reveal: string | null;
  /** Move on to the next question (right, or the textbook line was shown). */
  done: boolean;
  spoken: string;
  failed: boolean;
}

const ModelOutput = z.object({
  result: z.enum(['right', 'partly', 'not_yet']),
  studentQuote: z.string().max(600).nullish(),
  hint: z.string().max(400).nullish(),
  praise: z.string().max(300),
});
type ModelOutput = z.infer<typeof ModelOutput>;

const PRAISE: Record<AnswerResult, string> = {
  right: 'Exactly right! Well done.',
  partly: 'Good, you are on the right track.',
  not_yet: 'Good try! Let us think about it once more.',
};

function cap(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : cut.trimEnd() + '…';
}

const sayPage = (page: string) => page.replace(/^pp\. (\d+)-(\d+)$/, 'pages $1 to $2').replace(/^p\. /, 'page ');

export function finalizeClassAnswer(out: ModelOutput, input: ClassAnswerInput): ClassAnswerOutput {
  let result: AnswerResult = out.result;
  // Short answers ("fewer", "ohm") are their own quote; longer ones must quote the student's real words.
  const quote = out.studentQuote?.trim() || (input.studentAnswer.trim().length <= 80 ? input.studentAnswer.trim() : '');
  if (result !== 'not_yet') {
    const q = normalise(quote);
    if (!q || !normalise(input.studentAnswer).includes(q)) result = 'not_yet';
  }
  const page = pageOf(input);
  let hint: string | null = null;
  let reveal: string | null = null;
  if (result !== 'right') {
    if (input.tryNo >= 2) {
      reveal = `The textbook says: "${input.quote}" (NCERT ${page})`;
    } else {
      const raw = cap(out.hint ?? '', 200);
      hint = (raw && stripAnswerLeaks(raw, input.answer)) || `Look at NCERT ${page} once more.`;
    }
  }
  let praise = cap(out.praise, 160);
  // Very short praise ("Good try!") cannot give anything away; the guard would only drop it for being short.
  if (result !== 'right' && praise.length >= 15) praise = stripAnswerLeaks(praise, input.answer, 0.75);
  if (!praise) praise = PRAISE[result];
  const done = result === 'right' || reveal !== null;

  const parts = [praise];
  if (hint) parts.push(result === 'partly' ? `Almost! ${hint}` : hint);
  if (reveal) parts.push(`Let us read this together. ${reveal.replace(/\(NCERT (.+)\)$/, (_, p: string) => `That is on ${sayPage(p)}.`)}`);
  return { result, praise, hint, reveal, done, spoken: parts.join(' ').replace(/\s+/g, ' ').trim(), failed: false };
}

export function classAnswerFallback(): ClassAnswerOutput {
  return { result: 'not_yet', praise: '', hint: null, reveal: null, done: false, spoken: '', failed: true };
}

const SYSTEM = [
  'You are Bindu, a kind Class 10 science teacher in India, asking a student a question in class (a viva).',
  'Compare the student\'s answer with the EXPECTED ANSWER (from the NCERT textbook).',
  '- result "right": the student gives the expected idea (own words are fine).',
  '- result "partly": the student gives part of it, or the idea is right but unclear.',
  '- result "not_yet": wrong, off the point, or empty. When unsure between partly and not_yet, choose not_yet.',
  'studentQuote: the student\'s words that carry their answer, copied EXACTLY from the answer (null if nothing fits).',
  'hint: for partly / not_yet, ONE short guiding question that helps the student find the answer themselves. Use an',
  'everyday example if it helps. NEVER state the expected answer. For right, hint is null.',
  'praise: ONE short, warm, SPECIFIC sentence like a real teacher. For right, first revoice the student\'s idea',
  '("Yes, so the current halves because ..."). For partly / not_yet, praise the effort or the part that is right.',
  'For partly / not_yet the praise must not give the answer away. Simple Class 10 English. No page numbers.',
  DATA_RULE,
  '',
  'Reply with JSON only: {"result":"right","studentQuote":"...","hint":null,"praise":"..."}',
].join('\n');

export const classAnswerSpec: JsonAgentSpec<ClassAnswerInput, ClassAnswerOutput, ModelOutput> = {
  name: 'class_answer',
  task: 'class_check',
  schema: ModelOutput,
  buildMessages(input) {
    return [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `QUESTION: ${input.question}\nEXPECTED ANSWER: ${input.answer}\nTEXTBOOK: ${input.quote}\n\nThe student's answer:\n${fence(input.studentAnswer)}`,
      },
    ];
  },
  callOverrides: () => ({ maxTokens: 400 }),
  fallback: classAnswerFallback,
  retryInvalidOnFallback: true,
  postProcess: finalizeClassAnswer,
};

export function runClassAnswer(input: ClassAnswerInput, ctx: AgentContext = {}): Promise<AgentRun<ClassAnswerOutput>> {
  return runJsonAgent(classAnswerSpec, input, ctx);
}

/**
 * End of the "a little more" chat (owner 2026-12-01: NOT an exam, it builds confidence): no score, only what the
 * student answered by themselves and what we worked out together. The frontend's class-store.ts has the same text.
 */
export function roundSummary(right: number, total: number, name: string | null): string {
  const who = name ? `, ${name}` : '';
  const together = total - right;
  if (together === 0) return `Brilliant${who}! You answered every question by yourself.`;
  if (right === 0) return `Well done for trying${who}! We worked out all ${total} together. Read the topic once more and you will know them well.`;
  return `Well done${who}! You answered ${right} by yourself, and we worked out ${together} together.`;
}
