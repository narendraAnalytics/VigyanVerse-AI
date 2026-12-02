// Bindu's Class "Any doubts?" (owner 2026-12-02: Bindu teaches a part first, then asks for doubts). The student asks
// about the part just taught (spoken or typed); Bindu answers like a teacher in class, in 1-3 short sentences, ONLY
// from this part's NCERT key points + quotes and her own lesson. One JSON call (MODEL_ROUTES.class_check, Sarvam 105B).
//
// CODE decides what is said: an answer outside the part (inScope false) becomes a fixed, kind pointer to the AI Tutor
// (never an invented fact); markup / page numbers are removed; the answer is capped; Bindu always ends her turn with
// "Any other doubt?" so the class never goes silent.
import { z } from 'zod';
import { DATA_RULE, fence, runJsonAgent, type AgentContext, type AgentRun, type JsonAgentSpec } from './kit.ts';
import type { KeyPoint } from './class-check.ts';

export const MIN_DOUBT = 3;
export const MAX_DOUBT = 400;
export const OUT_OF_PART = 'That is a good question, but it goes beyond this section of the chapter. You can ask it in the AI Tutor, and I will be happy to help you there.';
export const DOUBT_TAIL = 'Any other doubt? If not, tap "No more doubts" and we will go on.';

export interface ClassDoubtInput {
  topicTitle: string;
  points: KeyPoint[];
  /** Bindu's lesson for this part (what the student just heard), when it exists. */
  lesson: string | null;
  question: string;
}

export interface ClassDoubtOutput {
  answer: string;
  inScope: boolean;
  spoken: string;
  failed: boolean;
}

const ModelOutput = z.object({ inScope: z.boolean(), answer: z.string().max(900) });
type ModelOutput = z.infer<typeof ModelOutput>;

function cap(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

export function finalizeClassDoubt(out: ModelOutput): ClassDoubtOutput {
  const clean = cap(
    out.answer
      .replace(/[*#_`]/g, '')
      .replace(/\(?\b(NCERT\s*)?(page|pages|pp?\.)\s*\d+(\s*[-–]\s*\d+)?\)?/gi, '')
      .replace(/\s+([.,!?])/g, '$1'),
    380,
  );
  const inScope = out.inScope && clean.length >= 10;
  const answer = inScope ? clean : OUT_OF_PART;
  return { answer, inScope, spoken: `${answer} ${DOUBT_TAIL}`, failed: false };
}

export function classDoubtFallback(): ClassDoubtOutput {
  return { answer: '', inScope: false, spoken: '', failed: true };
}

const SYSTEM = [
  'You are Bindu, a kind, cheerful Class 10 science teacher in India. You just taught one section of a chapter, and a',
  'student asks a doubt about it. Answer like a good teacher in class:',
  '- 1 to 3 short sentences, simple Class 10 English, warm. An everyday example is welcome if it is correct.',
  '- Use ONLY the facts in THIS PART\'S KEY POINTS, the NCERT text and your lesson below. Never add other facts.',
  '- inScope false when the doubt is about something not covered by this section (another topic, not science, or',
  '  anything you cannot answer from the text below). Then answer is "".',
  '- No page numbers, no markdown. Say formulas in words.',
  DATA_RULE,
  '',
  'Reply with JSON only: {"inScope":true,"answer":"..."}',
].join('\n');

export const classDoubtSpec: JsonAgentSpec<ClassDoubtInput, ClassDoubtOutput, ModelOutput> = {
  name: 'class_doubt',
  task: 'class_check',
  schema: ModelOutput,
  buildMessages(input) {
    const points = input.points.map((p) => `- ${p.point} [NCERT: "${p.quote}"]`).join('\n');
    return [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `THIS PART: ${input.topicTitle}\nKEY POINTS:\n${points}\n${input.lesson ? `\nYOUR LESSON:\n${input.lesson}\n` : ''}\nThe student's doubt:\n${fence(input.question)}`,
      },
    ];
  },
  callOverrides: () => ({ maxTokens: 350 }),
  fallback: classDoubtFallback,
  retryInvalidOnFallback: true,
  postProcess: finalizeClassDoubt,
};

export function runClassDoubt(input: ClassDoubtInput, ctx: AgentContext = {}): Promise<AgentRun<ClassDoubtOutput>> {
  return runJsonAgent(classDoubtSpec, input, ctx);
}
