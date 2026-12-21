// Edge Function: answer key for another school's question paper (owner 2026-12-21, scankey.txt; agents/school-key.ts).
// TEACHER accounts only. NOTHING is stored: no paper, no question, no answer (model_usage gets numbers only). The browser
// keeps the paper and the key and calls the steps in order:
//   { step: 'read',  files: ["data:application/pdf;base64,..."] | up to 6 photo data URLs }  -> { paper }
//   { step: 'solve', head, questions (<= 16) }                                               -> { first, second }
//   { step: 'check', head, questions, first, second }                                        -> { items }
// 401, 403 teachers_only, 413 file_too_large, 422 not_a_paper | too_long, 429 slow_down | daily_limit, 503 try_again
import { z } from 'zod';
import { checkKey, KeyHead, KeyQuestion, KeySolution, MAX_KEY_BATCH, readKeyPaper, solveKey, type KeyCall, type KeyDeps } from '../../agents/school-key.ts';
import { retrieveContext } from '../../agents/retrieval.ts';
import { aicChat } from '../../shared/aicredits.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { signatureMatches } from '../../shared/image.ts';

const FUNCTION_SLUG = 'school-key';
// every STEP counts: a 25-mark paper = 1 read + 2 solve + 2 check
const MAX_PER_MINUTE = 20;
const MAX_PER_DAY = 300;
const MAX_COST_INR_PER_DAY = 60;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 110_000; // under the 150 s wall clock; a 25-mark paper takes about 15 s a step

const DataUrl = z.string().max(Math.ceil((MAX_BYTES * 4) / 3) + 64).regex(/^data:(application\/pdf|image\/(jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/);
const Questions = z.array(KeyQuestion).min(1).max(MAX_KEY_BATCH);
const Solutions = z.array(KeySolution).max(MAX_KEY_BATCH * 2);
const Body = z.discriminatedUnion('step', [
  z.object({ step: z.literal('read'), files: z.array(DataUrl).min(1).max(6) }),
  z.object({ step: z.literal('solve'), head: KeyHead, questions: Questions }),
  z.object({ step: z.literal('check'), head: KeyHead, questions: Questions, first: Solutions, second: Solutions }),
]);

/** null = fine; the bytes must really be what the data URL claims, and not too big. */
function fileProblem(files: string[]): { error: string; status: number } | null {
  if (files.length > 1 && files.some((f) => f.startsWith('data:application/pdf'))) return { error: 'one_pdf_only', status: 400 };
  let total = 0;
  for (const f of files) {
    const mime = f.slice(5, f.indexOf(';'));
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(f.slice(f.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    } catch {
      return { error: 'bad_file', status: 400 };
    }
    total += bytes.length;
    if (bytes.length > MAX_BYTES || total > MAX_TOTAL_BYTES) return { error: 'file_too_large', status: 413 };
    const ok = mime === 'application/pdf' ? String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-' : signatureMatches(mime, bytes);
    if (!ok) return { error: 'bad_file', status: 400 };
  }
  return null;
}

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await authenticate(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  const db = user.client.database;
  // an ACTIVE teacher of an approved school, not just the role: a removed teacher keeps the role on the profile
  const school = await db.rpc('school_teacher_school');
  if (school.error) return json({ error: 'try_again' }, 503);
  if (!school.data) return json({ error: 'teachers_only' }, 403);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const body = parsed.data;
  const bad = body.step === 'read' ? fileProblem(body.files) : null;
  if (bad) return json({ error: bad.error }, bad.status);

  const reserved = await db.rpc('reserve_ai_call', {
    p_agent: 'school_key_request', p_function: FUNCTION_SLUG,
    p_max_per_minute: MAX_PER_MINUTE, p_max_per_day: MAX_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);

  const calls: KeyCall[] = [];
  const deps: KeyDeps = {
    aic: aicChat,
    retrieve: async (question) => (await retrieveContext(user.client, { question }, { board: 'CBSE', limit: 5 })).hits,
  };
  let reply: Response;
  if (body.step === 'read') {
    const r = await readKeyPaper(body.files, deps, calls, TIMEOUT_MS);
    reply = r.kind === 'ok' ? json({ paper: r.paper }) : r.kind === 'failed' ? json({ error: 'try_again' }, 503) : json({ error: r.kind }, 422);
  } else if (body.step === 'solve') {
    const r = await solveKey(body.head, body.questions, deps, calls, TIMEOUT_MS);
    reply = r.first.length || r.second.length ? json(r) : json({ error: 'try_again' }, 503);
  } else {
    reply = json({ items: await checkKey(body.head, body.questions, body.first, body.second, deps, calls, TIMEOUT_MS) });
  }

  // cost log: one row per model call, numbers only (the daily cost limit above adds these up)
  if (calls.some((c) => /HTTP 402/.test(c.error ?? ''))) console.error(`${FUNCTION_SLUG}: AICREDITS QUOTA / BUDGET USED UP: top up or raise the key budget`);
  if (calls.length) {
    const usage = await db.from('model_usage').insert(calls.map((c) => ({
      function_slug: FUNCTION_SLUG, agent: c.agent, model: c.model.slice(0, 60),
      input_tokens: c.inputTokens, output_tokens: c.outputTokens, cost_inr: Number(c.costInr.toFixed(5)),
      latency_ms: Math.round(c.latencyMs), used_fallback: false, error: c.error ? c.error.slice(0, 200) : null,
    })));
    if (usage.error) console.error(`${FUNCTION_SLUG}: usage save failed`);
  }
  return reply;
});
