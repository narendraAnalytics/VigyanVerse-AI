// AICredits (aicredits.in): an Indian, OpenAI-compatible API gateway paid in rupees (owner 2026-12-05). Used ONLY by the
// Knowledge Library (Claude Haiku 5.5 writes, Amazon Nova Micro gives a second opinion on the question's lane).
// Checked live 2026-12-05 (featurelib.txt V2 / V3):
//   POST {base}/chat/completions, Authorization: Bearer <key>, response_format json_object works.
//   usage.cost is in RUPEES and matches the balance drop exactly (so no price table is needed here).
//   Errors: 400 bad model, 401 bad key, 402 {"type":"insufficient_quota"} key budget / balance used up, 429 rate limit;
//   5xx are not billed. Haiku 5.5 reasons by default (~2.5x billed output, 6 s): send reasoning_effort 'low'.
//   Nova runs in US regions; requests and replies are logged by AICredits for 7 days (Privacy page must say so).
// 2026-12-08 (chapter test bank): Haiku 5.5 here ALWAYS thinks, even with reasoning_effort 'low' or reasoning
//   {enabled:false}; a long JSON job with max_tokens 4,400 stopped at finish_reason "length" with empty / cut content
//   (billed). Give long jobs ~4-6k tokens of headroom for the thinking. A whole-chapter call (~26 questions) got HTTP 500.
// Secrets (Supabase function secrets only): AICREDITS_API_KEY, AICREDITS_BASE_URL (default https://aicredits.in/v1).
// Never send a student's name, email or id: only the question text and NCERT passages.
import { readEnv, requireEnv } from './env.ts';

export const AIC_MODELS = {
  writer: 'anthropic/claude-haiku-5.5',
  check: 'amazon/nova-micro-v1',
  // Homework check (owner 2026-12-12, bake-off in checkhand.txt): Haiku 5.5 main, Muse Ember backup + second reader.
  // Ember on AICredits ignores every reasoning control (3-10k hidden tokens): give it max_tokens ~14000.
  homeworkMain: 'anthropic/claude-haiku-5.5',
  homeworkBackup: 'meta/muse-ember',
  // Scan Exam Paper (scanexam.txt, 2026-12-13): the same pair reads handwritten exam pages; Ember also second-reads
  // the lines the main reader was unsure of. examRecheck re-judges one answer's saved text (no image).
  examRead: 'anthropic/claude-haiku-5.5',
  examSecond: 'meta/muse-ember',
  examRecheck: 'anthropic/claude-haiku-5.5',
  // Mock exams: the examiner that marks each written answer (agents/exam-mark.ts; Sarvam 105B is its backup).
  examMark: 'anthropic/claude-haiku-5.5',
  // Answer keys for other schools (agents/school-key.ts, scankey.txt): Haiku reads and writes the key; the second examiner
  // solves the paper on its own, compares and looks for mistakes. Pilot 2026-12-21: Rs 1.30-1.59 a paper.
  keyMain: 'anthropic/claude-haiku-5.5',
  keySecond: 'deepseek/deepseek-v4.1-flash-1214',
} as const;

/** OpenAI-style content parts: text, an image as a data URL (homework-check), or a PDF as a data URL (school-key). */
export type AicPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  | { type: 'file'; file: { filename: string; file_data: string } };
export interface AicMessage { role: 'system' | 'user' | 'assistant'; content: string | AicPart[] }

export interface AicResult {
  content: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costInr: number;
  latencyMs: number;
}

/** A failed AICredits call. `kind` lets the caller decide: refund + fall back, and alert on 'quota'. */
export class AicError extends Error {
  constructor(public kind: 'quota' | 'rate' | 'auth' | 'bad_request' | 'server' | 'timeout' | 'network', message: string, public status?: number) {
    super(message);
  }
}

export interface AicOptions {
  maxTokens: number;
  temperature?: number;
  json?: boolean;
  reasoningEffort?: 'low' | 'medium' | 'high';
  timeoutMs: number;
}

export type AicChatFn = (model: string, messages: AicMessage[], opts: AicOptions) => Promise<AicResult>;

export function classifyStatus(status: number, body: string): AicError['kind'] {
  if (status === 402 || /insufficient_quota|budget exceeded/i.test(body)) return 'quota';
  if (status === 429) return 'rate';
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500) return 'server';
  return 'bad_request';
}

/** One chat call. Throws AicError on any failure (never returns partial content). */
export const aicChat: AicChatFn = async (model, messages, opts) => {
  const base = (readEnv('AICREDITS_BASE_URL') ?? 'https://aicredits.in/v1').replace(/\/+$/, '');
  const key = requireEnv('AICREDITS_API_KEY');
  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(Math.max(1000, opts.timeoutMs)),
      body: JSON.stringify({
        model, messages, max_tokens: opts.maxTokens, temperature: opts.temperature ?? 0.3,
        ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
      }),
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new AicError(timeout ? 'timeout' : 'network', timeout ? `aicredits ${model}: timeout` : `aicredits ${model}: network error`);
  }
  const latencyMs = Date.now() - started;
  const text = await res.text();
  if (!res.ok) throw new AicError(classifyStatus(res.status, text), `aicredits ${model}: HTTP ${res.status}`, res.status);
  let body: { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number }; model?: string };
  try { body = JSON.parse(text); } catch { throw new AicError('server', `aicredits ${model}: unreadable reply`); }
  const content = body.choices?.[0]?.message?.content ?? '';
  if (!content.trim()) throw new AicError('server', `aicredits ${model}: empty reply`);
  return {
    content,
    model,
    inputTokens: body.usage?.prompt_tokens ?? 0,
    outputTokens: body.usage?.completion_tokens ?? 0,
    costInr: typeof body.usage?.cost === 'number' ? body.usage.cost : 0,
    latencyMs,
  };
};
