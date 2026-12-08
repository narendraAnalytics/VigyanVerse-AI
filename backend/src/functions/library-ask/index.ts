// Edge Function: the Knowledge Library (owner 2026-12-05; plan featurelib.txt). One science question -> two book pages.
// POST { question, spoken?: boolean }
//
//   authenticate -> zod -> consent (ai_tutoring) -> limit (reserve_ai_call 'library_request')
//   -> agents/library.ts: NCERT search + Prism lane (Nova Micro second opinion) -> declined questions stop here, FREE
//   -> charge library_ask (Rs 1) -> writer (Claude Haiku 5.5 on AICredits; Sarvam 105B if it fails) -> code checks
//   -> saved to library_questions (the student's own, deletable) -> reply.
// A failed answer is refunded. Spoken questions were already paid in voice-transcribe (voice_input), like the tutor.
// Only the question text and NCERT passages go to the models: never the student's name, email or id.
import { z } from 'zod';
import { runLibrary, type LibraryResult } from '../../agents/library.ts';
import { retrieveContext } from '../../agents/retrieval.ts';
import { aicChat } from '../../shared/aicredits.ts';
import { chat } from '../../shared/llm.ts';
import { prismDecide } from '../../shared/prism.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { closedBook } from '../../shared/closed-book.ts';
import { chargeFailed, chargeTask, refundCharge, type Charge } from '../../shared/wallet.ts';

const FUNCTION_SLUG = 'library-ask';
const MAX_PER_MINUTE = 6;
const MAX_PER_DAY = 60;
const MAX_COST_INR_PER_DAY = 15;

const Body = z.object({
  question: z.string().trim().min(3).max(400),
  spoken: z.boolean().default(false),
});

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await authenticate(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  // Closed book: no AI help while a chapter pre / post test is open (featur1.txt).
  const testLock = await closedBook(user.userId, FUNCTION_SLUG);
  if (testLock) return testLock;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid request', issues: parsed.error.issues }, 400);
  const { question, spoken } = parsed.data;
  const db = user.client.database;

  const consent = await db.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);

  const reserved = await db.rpc('reserve_ai_call', {
    p_agent: 'library_request', p_function: FUNCTION_SLUG,
    p_max_per_minute: MAX_PER_MINUTE, p_max_per_day: MAX_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);

  let charge: Charge | null = null;
  const result: LibraryResult = await runLibrary(question, {
    retrieve: async (q) => {
      const r = await retrieveContext(user.client, { question: q }, { board: 'CBSE', limit: 5 });
      return { status: r.status, hits: r.hits };
    },
    decide: prismDecide,
    aic: aicChat,
    chat,
    beforeWrite: async () => {
      charge = await chargeTask(db, 'library_ask');
      return charge.ok;
    },
  });

  // cost log (one row per model call; numbers only, never the question or the answer)
  if (result.calls.length) {
    const rows = result.calls.map((c) => ({
      function_slug: FUNCTION_SLUG, agent: c.agent, model: c.model.slice(0, 60),
      input_tokens: c.inputTokens, output_tokens: c.outputTokens, cost_inr: Number(c.costInr.toFixed(5)),
      latency_ms: Math.round(c.latencyMs), used_fallback: !!c.usedFallback, error: c.error ? c.error.slice(0, 200) : null,
    }));
    const usage = await db.from('model_usage').insert(rows);
    if (usage.error) console.error(`${FUNCTION_SLUG}: usage save failed`);
  }

  const paid = charge as Charge | null;
  if (result.kind === 'stopped') {
    return paid && !paid.ok ? chargeFailed(paid) : json({ error: 'wallet_failed' }, 500);
  }
  if (result.kind === 'declined') {
    return json({ kind: 'declined', lane: result.lane, message: result.message });
  }
  if (result.kind === 'failed') {
    if (result.quota) console.error(`${FUNCTION_SLUG}: AICREDITS QUOTA / BUDGET USED UP: top up or raise the key budget`);
    const balancePaise = paid?.ok ? await refundCharge(paid) : undefined;
    return json({ error: 'try_again', balancePaise }, 503);
  }

  // save to the student's library shelf (they can delete it). The student still gets the answer if this fails.
  const saved = await db.from('library_questions').insert([{
    student_id: user.userId, question, spoken, in_book: result.inBook, answer: result.answer, writer: result.writer.slice(0, 60),
  }]).select('id').limit(1);
  if (saved.error) console.error(`${FUNCTION_SLUG}: save failed`);
  const id = (saved.data as { id: string }[] | null)?.[0]?.id ?? null;

  return json({
    kind: 'answer',
    id,
    inBook: result.inBook,
    answer: result.answer,
    balancePaise: paid?.ok ? paid.balancePaise : undefined,
    pricePaise: paid?.ok ? paid.pricePaise : undefined,
  });
});
