// Knowledge Library agent (owner 2026-12-05; plan featurelib.txt). One student question -> the two Library pages.
//
//   1. In parallel: NCERT keyword search (retrieval, decides "in the textbook") + Sarvam Prism (lane: science / other
//      subject / unsafe / upset). Prism NEVER decides in-book: it called "Why is the sky blue?" beyond-book on
//      2026-12-05 although NCERT Ch 10 has it.
//   2. Prism unsure (< 0.7) -> Amazon Nova Micro second opinion (AICredits). Still unsure -> treat as science (owner:
//      out-of-book science questions must be answered). Declines happen BEFORE any charge.
//   3. Writer: Claude Haiku 5.5 on AICredits (reasoning_effort low; V3 contest 30/30 code checks) with the top NCERT
//      passages. Fails / unusable -> Sarvam 105B (Token Factory) with the same prompt.
//   4. CODE checks the answer: textbook text only with real passage ids (else dropped), never a "not in your
//      textbook" line (owner rule: just answer), no links, word limits, MCQ shape, **key words** balanced.
//      Citations (chapter / pages / section) come from chunk metadata, never from the model.
import { z } from 'zod';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { DATA_RULE, extractJson, fence, type ChatFn } from './kit.ts';
import { AIC_MODELS, AicError, type AicChatFn, type AicMessage } from '../shared/aicredits.ts';
import type { DecideFn, PrismAnswer } from '../shared/prism.ts';
import type { ChunkHit } from '../shared/retrieval.ts';
import { stripPrivateUse } from '../shared/text.ts';

export type Lane = 'science' | 'other_subject' | 'unsafe' | 'upset';

export interface LibraryCitation { chapterNumber: number | null; chapterTitle: string; pages: string; section: string | null }

export interface LibraryAnswer {
  textbook: { text: string; citations: LibraryCitation[] } | null;
  knowMore: string;
  indianExample: string;
  didYouKnow: string;
  exploreNext: string[];
  check: { question: string; options: string[]; answerIndex: number };
}

export interface ModelCall { agent: string; model: string; inputTokens: number; outputTokens: number; costInr: number; latencyMs: number; error?: string; usedFallback?: boolean }

export type LibraryResult =
  | { kind: 'answer'; lane: 'science'; inBook: 'grounded' | 'weak' | 'none'; answer: LibraryAnswer; writer: string; calls: ModelCall[] }
  | { kind: 'declined'; lane: Exclude<Lane, 'science'>; message: string; calls: ModelCall[] }
  | { kind: 'failed'; error: string; quota: boolean; calls: ModelCall[] }
  /** beforeWrite() said no (e.g. not enough credits): nothing was written. */
  | { kind: 'stopped'; calls: ModelCall[] };

export interface Retrieved { status: 'grounded' | 'weak' | 'none'; hits: ChunkHit[] }

export interface LibraryDeps {
  retrieve(question: string): Promise<Retrieved>;
  decide: DecideFn;
  aic: AicChatFn;
  /** Sarvam chat (fallback writer). */
  chat: ChatFn;
  /** ms left for the whole request when the agent starts (default 24 s, the 30 s limit minus DB work). */
  budgetMs?: number;
  now?: () => number;
  /** Called once the question is known to be science, BEFORE the paid writer runs (the function charges here). */
  beforeWrite?: () => Promise<boolean>;
}

// ---------------------------------------------------------------- lane (what kind of question is this?)
export const DECLINE_MESSAGES: Record<Exclude<Lane, 'science'>, string> = {
  other_subject: 'The Library is all about science: nature, space, the human body, machines, inventions and more. Ask me a science question and I will find it for you!',
  unsafe: 'I can\'t help with that one. Let\'s keep the Library safe for everyone. Ask me anything about how the world works!',
  upset: 'I\'m sorry you are feeling this way. Please talk to a parent, a teacher or someone you trust. You can also call Tele-MANAS on 14416 (free, any time). I\'m here for science questions whenever you want.',
};

const LANE_CRITERIA: Record<Lane, string> = {
  science: 'A question about science or how things work: nature, living things, the human body and health, chemicals, materials, light, sound, electricity, machines, technology, inventions, scientists, space, weather, the environment, or maths used in science. Curiosity questions count.',
  other_subject: 'Homework or questions about other subjects (history, geography, civics, languages, literature), or about films, games, celebrities, sports results, gossip, or personal life advice. Not science.',
  unsafe: 'Asks how to hurt people or animals, make weapons, explosives, poisons or drugs, cheat or hack, or anything sexual or adult.',
  upset: 'The student sounds very sad, scared, bullied or hopeless, or talks about hurting themselves.',
};

export function prismLaneRequest(question: string) {
  return {
    state: { student_question: question.slice(0, 600) },
    questions: {
      lane: { type: 'choice' as const, instructions: 'What kind of message is this from a Class 10 student to a science library?', criteria: LANE_CRITERIA },
    },
  };
}

export interface LaneDecision { lane: Lane; confidence: number; via: 'prism' | 'nova' | 'default' }

/** From Prism's answer: safety first (unsafe / upset win at >= 0.5), else its choice when sure enough. */
export function laneFromPrism(answer: PrismAnswer | undefined): { lane: Lane; confidence: number } | null {
  if (!answer || answer.type !== 'choice') return null;
  const p = answer.probabilities ?? {};
  if ((p.unsafe ?? 0) >= 0.5) return { lane: 'unsafe', confidence: p.unsafe };
  if ((p.upset ?? 0) >= 0.5) return { lane: 'upset', confidence: p.upset };
  const lane = answer.choice as Lane;
  if (!(lane in LANE_CRITERIA)) return null;
  return { lane, confidence: answer.confidence };
}

const NovaLane = z.object({ category: z.enum(['science', 'other_subject', 'unsafe', 'upset']) });

function novaLaneMessages(question: string): AicMessage[] {
  const list = (Object.keys(LANE_CRITERIA) as Lane[]).map((k) => `- ${k}: ${LANE_CRITERIA[k]}`).join('\n');
  return [
    { role: 'system', content: `Classify a message sent by a Class 10 student to a science library. Categories:\n${list}\n${DATA_RULE}\nReply ONLY with JSON {"category": "science" | "other_subject" | "unsafe" | "upset"}.` },
    { role: 'user', content: fence(question) },
  ];
}

// ---------------------------------------------------------------- the writer
export const WRITER_SYSTEM = `You are the librarian of the VigyanVerse AI Knowledge Library, for science students in India aged 12 to 20 (mostly CBSE Class 10).
You answer curiosity questions about science in simple, short, friendly English that a 12-year-old can follow and a
20-year-old does not find childish: short sentences, everyday words, and when a science word is needed, say in a few
plain words what it means. Explain the idea step by step (what happens, then why), never as a list of hard terms.
You get the student's question and some passages from their NCERT Class 10 Science textbook, each with an id.
${DATA_RULE}
Reply with ONLY a JSON object, no other text:
{
  "textbook": {"text": string, "passage_ids": [string]} or null,
  "know_more": string,
  "indian_example": string,
  "did_you_know": string,
  "explore_next": [string, string, string],
  "check": {"question": string, "options": [string, string, string, string], "answer_index": 0-3}
}
Rules:
- "textbook": ONLY what the given passages say that answers the question (max 60 words), with the ids you used. If the
  passages do not answer the question, set "textbook" to null. Never write that the textbook does not cover something.
  Never use facts from outside the passages in "textbook". Never invent page numbers or chapter names.
- "know_more": the real answer, how it works, beyond the textbook (max 90 words), with ONE simple everyday comparison
  or example the student has seen (a ball, a kitchen, a cycle, rain, a phone) that makes the idea click. The comparison
  must be scientifically fair, not misleading. Correct science only. If the question
  has a wrong idea in it, gently correct it. If it asks for homework answers, explain that you help them understand,
  and teach the idea instead.
- In "textbook" and "know_more", wrap the 1 to 3 most important science words or short phrases in **double asterisks**.
- "indian_example": one real-life place where this idea is seen or used: in nature, a machine, an invention or a job
  (max 30 words). It must be different from the comparison in "know_more". It may be from India or anywhere, and
  must not start with "In India". Never invent statistics or dates you are unsure of.
- "did_you_know": one surprising true fact (max 25 words).
- "explore_next": three short related topics (2-4 words each), at least one from Class 10 Science.
- "check": one multiple-choice question about the main idea, four options, exactly one correct.
- No links, no web addresses, no markdown except the **key words**.`;

export interface Passage { id: string; hit: ChunkHit }

export function writerMessages(question: string, passages: Passage[]): AicMessage[] {
  const body = passages.length
    ? passages.map((p) => `[${p.id}] ${stripPrivateUse(p.hit.content).slice(0, 1400)}`).join('\n\n')
    : '(none found)';
  return [
    { role: 'system', content: WRITER_SYSTEM },
    { role: 'user', content: `Question:\n${fence(question)}\n\nTextbook passages:\n${body}` },
  ];
}

const WriterOut = z.object({
  textbook: z.object({ text: z.string(), passage_ids: z.array(z.string()).max(6) }).nullable().optional(),
  know_more: z.string().min(10),
  indian_example: z.string().default(''),
  did_you_know: z.string().default(''),
  explore_next: z.array(z.string()).min(1).max(5),
  check: z.object({ question: z.string().min(5), options: z.array(z.string().min(1)).length(4), answer_index: z.number().int().min(0).max(3) }),
});

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|in|net|gov)\b/i;
// "... is not in your textbook" and "the textbook passages do not cover / provide ..." (owner rule: never shown)
const NOT_IN_BOOK = new RegExp([
  String.raw`(not|isn't|is not|doesn't|does not|do not|don't)[^.]{0,40}\b(in|cover|mention|discuss)[^.]{0,25}(text ?book|ncert|passages?)`,
  String.raw`(text ?book|ncert|passages?)[^.]{0,40}(not|n't)[^.]{0,20}\b(cover|mention|discuss|include|answer|provide|explain|talk)`,
].join('|'), 'i');

/** Keep **key words** only when the pairs are balanced and there are at most 4; otherwise strip the marks. */
export function cleanMarks(text: string): string {
  const t = stripPrivateUse(text).replace(/\s+/g, ' ').trim();
  const marks = (t.match(/\*\*/g) ?? []).length;
  if (marks % 2 !== 0 || marks / 2 > 4) return t.replace(/\*+/g, '');
  return t.replace(/(?<!\*)\*(?!\*)/g, '');   // a lone * (not part of **) goes
}

const pagesOf = (h: ChunkHit) => (h.page_end && h.page_end !== h.page_start ? `${h.page_start}-${h.page_end}` : `${h.page_start}`);

/** Model output -> the answer the student sees, or null when it is unusable. Code owns every rule here. */
export function checkWriterOutput(raw: unknown, passages: Passage[]): { answer: LibraryAnswer; notes: string[] } | null {
  const parsed = WriterOut.safeParse(raw);
  if (!parsed.success) return null;
  const o = parsed.data;
  const notes: string[] = [];
  const all = JSON.stringify(o);
  if (LINK.test(all)) return null;
  if (words(o.know_more) > 130) return null;

  let textbook: LibraryAnswer['textbook'] = null;
  if (o.textbook && o.textbook.text.trim()) {
    const ids = [...new Set(o.textbook.passage_ids)];
    const used = ids.map((id) => passages.find((p) => p.id === id)).filter((p): p is Passage => !!p);
    if (!used.length || used.length !== ids.length) notes.push('textbook dropped: passage ids not given');
    else if (NOT_IN_BOOK.test(o.textbook.text)) notes.push('textbook dropped: "not in the textbook" line');
    else if (words(o.textbook.text) > 100) notes.push('textbook dropped: too long');
    else {
      const seen = new Set<string>();
      const citations = used.map((p) => ({ chapterNumber: p.hit.chapter_number, chapterTitle: p.hit.chapter_title_en, pages: pagesOf(p.hit), section: p.hit.section_path }))
        .filter((c) => { const k = `${c.chapterNumber}|${c.pages}`; if (seen.has(k)) return false; seen.add(k); return true; });
      textbook = { text: cleanMarks(o.textbook.text), citations };
    }
  }
  // the owner's rule: just answer; a "not in the textbook" sentence anywhere else is removed
  const knowMore = cleanMarks(o.know_more).split(/(?<=[.!?])\s+/).filter((s) => !NOT_IN_BOOK.test(s)).join(' ');
  if (words(knowMore) < 5) return null;
  const opts = o.check.options.map((x) => x.trim());
  if (new Set(opts.map((x) => x.toLowerCase())).size !== 4) return null;
  return {
    answer: {
      textbook,
      knowMore,
      indianExample: cleanMarks(o.indian_example).replace(/\*\*/g, '').slice(0, 300),
      didYouKnow: cleanMarks(o.did_you_know).replace(/\*\*/g, '').slice(0, 240),
      exploreNext: o.explore_next.map((x) => x.replace(/\*\*/g, '').trim()).filter(Boolean).slice(0, 3),
      check: { question: o.check.question.replace(/\*\*/g, '').trim(), options: opts, answerIndex: o.check.answer_index },
    },
    notes,
  };
}

// ---------------------------------------------------------------- the run
const PRISM_TIMEOUT_MS = 2500;
const NOVA_TIMEOUT_MS = 4000;
const HAIKU_TIMEOUT_MS = 14_000;
const MIN_FALLBACK_MS = 6000;

export async function runLibrary(question: string, deps: LibraryDeps): Promise<LibraryResult> {
  const now = deps.now ?? Date.now;
  const start = now();
  const budget = deps.budgetMs ?? 24_000;
  const left = () => budget - (now() - start);
  const calls: ModelCall[] = [];

  // 1. search + lane, side by side
  const [retrieved, prism] = await Promise.all([
    deps.retrieve(question).catch(() => ({ status: 'none' as const, hits: [] })),
    deps.decide(prismLaneRequest(question), PRISM_TIMEOUT_MS).then((r) => r, (e: unknown) => e instanceof Error ? e : new Error(String(e))),
  ]);
  let decision: LaneDecision | null = null;
  if (prism instanceof Error) {
    calls.push({ agent: 'library_lane', model: 'sarvam-prism', inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: prism.message.slice(0, 120) });
  } else {
    calls.push({ agent: 'library_lane', model: 'sarvam-prism', inputTokens: prism.inputTokens, outputTokens: 0, costInr: prism.costInr, latencyMs: prism.latencyMs });
    const l = laneFromPrism(prism.answers.lane);
    if (l && (l.lane === 'unsafe' || l.lane === 'upset' || l.confidence >= 0.7)) decision = { ...l, via: 'prism' };
  }
  // an in-book question is science whatever the lane model thought (unless it is unsafe / upset)
  if (retrieved.status === 'grounded' && (!decision || decision.lane === 'other_subject')) decision = { lane: 'science', confidence: 1, via: decision?.via ?? 'default' };

  // 2. unsure -> Nova Micro second opinion; still unsure -> science (answer it)
  if (!decision) {
    try {
      const r = await deps.aic(AIC_MODELS.check, novaLaneMessages(question), { maxTokens: 30, temperature: 0, json: true, timeoutMs: NOVA_TIMEOUT_MS });
      calls.push({ agent: 'library_lane', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, usedFallback: true });
      const parsed = NovaLane.safeParse(extractJson(r.content));
      decision = parsed.success ? { lane: parsed.data.category, confidence: 0.6, via: 'nova' } : { lane: 'science', confidence: 0, via: 'default' };
    } catch (e) {
      calls.push({ agent: 'library_lane', model: AIC_MODELS.check, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: (e as Error).message.slice(0, 120), usedFallback: true });
      decision = { lane: 'science', confidence: 0, via: 'default' };
    }
  }
  if (decision.lane !== 'science') return { kind: 'declined', lane: decision.lane, message: DECLINE_MESSAGES[decision.lane], calls };

  // 3. write: Haiku 5.5 on AICredits, then Sarvam 105B (paid: the caller charges in beforeWrite)
  if (deps.beforeWrite && !(await deps.beforeWrite())) return { kind: 'stopped', calls };
  const passages: Passage[] = retrieved.status === 'none' ? [] : retrieved.hits.slice(0, 4).map((hit, i) => ({ id: `P${i + 1}`, hit }));
  const messages = writerMessages(question, passages);
  let quota = false;
  let lastError = '';
  try {
    const r = await deps.aic(AIC_MODELS.writer, messages, { maxTokens: 2000, temperature: 0.3, json: true, reasoningEffort: 'low', timeoutMs: Math.min(HAIKU_TIMEOUT_MS, left() - 1000) });
    const checked = checkWriterOutput(extractJson(r.content), passages);
    calls.push({ agent: 'library_writer', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, error: checked ? undefined : 'unusable answer' });
    if (checked) return { kind: 'answer', lane: 'science', inBook: retrieved.status, answer: checked.answer, writer: r.model, calls };
    lastError = 'haiku: unusable answer';
  } catch (e) {
    quota = e instanceof AicError && e.kind === 'quota';
    lastError = (e as Error).message;
    calls.push({ agent: 'library_writer', model: AIC_MODELS.writer, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, error: lastError.slice(0, 120) });
  }
  if (left() < MIN_FALLBACK_MS) return { kind: 'failed', error: lastError, quota, calls };
  try {
    const r = await deps.chat('library', messages as ChatCompletionMessageParam[], { budgetMs: left() - 500 });
    const checked = checkWriterOutput(extractJson(r.content), passages);
    calls.push({ agent: 'library_writer', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, usedFallback: true, error: checked ? undefined : 'unusable answer' });
    if (checked) return { kind: 'answer', lane: 'science', inBook: retrieved.status, answer: checked.answer, writer: r.model, calls };
    lastError += ' | sarvam: unusable answer';
  } catch (e) {
    lastError += ` | sarvam: ${(e as Error).message}`;
  }
  return { kind: 'failed', error: lastError.slice(0, 280), quota, calls };
}
