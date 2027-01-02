// Edge Function: one student chat turn (Phase 3g).
// POST { message, conversationId?, mode?: 'tutor' | 'socratic', subject?, newTopic?, title?, documentId? }
// documentId: a question solved from an uploaded image is saved into that image's conversation.
//
//   authenticate -> zod -> consent (ai_tutoring) -> rate limit + daily budget
//   -> load / create conversation + recent turns -> LangGraph turn (src/agents/graph.ts)
//   -> save both messages, Socratic state and one model_usage row per model call
//
// Everything runs AS THE STUDENT (user-scoped client): RLS keeps each student's chats private.
// The student's identity comes only from the session token, never from the body.
import { z } from 'zod';
import { haikuFirst } from '../../agents/card-writer.ts';
import { runTurn, type UsageRow } from '../../agents/graph.ts';
import { retrieveContext } from '../../agents/retrieval.ts';
import { stripPrivateUse } from '../../shared/text.ts';
import { SUBJECTS } from '../../agents/router.ts';
import type { Turn } from '../../agents/tutor.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { closedBook } from '../../shared/closed-book.ts';
import { prismDecide } from '../../shared/prism.ts';
import { chargeFailed, chargeTask, refundCharge } from '../../shared/wallet.ts';
import { CONVERSATION_COLUMNS, findOrCreateImageConversation, type ConversationRow } from '../../shared/image-conversation.ts';

const FUNCTION_SLUG = 'tutor-chat';
/** Edge Functions stop at 30 s: the AI part gets 26 s, the rest is auth and saving. */
const TURN_BUDGET_MS = 26_000;
/**
 * Limits (security reviews 2026-11-14): reserve_turn() checks them and writes an append-only
 * "turn" row in ONE locked step, BEFORE any AI work (fail closed, no race between parallel
 * requests). ~Rs 0.04 per turn -> about Rs 4 per student per day at the turn limit; the rupee
 * cap stops unusually expensive turns. Owner to confirm the numbers.
 */
const MAX_TURNS_PER_DAY = 100;
const MAX_TURNS_PER_MINUTE = 6;
const MAX_COST_INR_PER_DAY = 10;
const HISTORY_MESSAGES = 8;
/** Each earlier message is cut to this before it reaches a model (agents cut further). */
const HISTORY_CHARS = 600;

const Body = z.object({
  message: z.string().trim().min(1).max(1500),
  conversationId: z.string().uuid().optional(),
  mode: z.enum(['tutor', 'socratic']).optional(),
  subject: z.enum(SUBJECTS).optional(),
  /** Socratic mode: drop the open question and start a new one. */
  newTopic: z.boolean().optional(),
  /** Title for a NEW conversation (e.g. 'Image: ...' for a question solved from an uploaded image). Default: the message. */
  title: z.string().trim().min(1).max(80).optional(),
  /** The uploaded image this question was solved from (its conversation is used, or created). */
  documentId: z.string().uuid().optional(),
  /** The Android app's answer card (fuller answer + real-life example). */
  example: z.boolean().optional(),
  /** "Explain more" on an earlier answer: `message` is that question again. */
  explain: z.boolean().optional(),
});


export default withCors(async function (req: Request): Promise<Response> {
  const started = Date.now();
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
  const body = parsed.data;
  const db = user.client.database;

  // 1. A linked parent must have allowed AI tutoring.
  const consent = await db.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);

  // 2. Limits: check and count this turn in one locked step, before any AI work (fail closed).
  const reserved = await db.rpc('reserve_turn', {
    p_conversation: body.conversationId ?? null, p_max_per_minute: MAX_TURNS_PER_MINUTE,
    p_max_per_day: MAX_TURNS_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);

  // 3. The conversation (RLS: only the student's own) and its recent turns.
  let conversation: ConversationRow;
  if (body.conversationId) {
    const { data, error } = await db.from('conversations').select(CONVERSATION_COLUMNS).eq('id', body.conversationId).limit(1);
    if (error) return json({ error: 'conversation_failed' }, 500);
    if (!(data as ConversationRow[] | null)?.length) return json({ error: 'conversation_not_found' }, 404);
    conversation = (data as ConversationRow[])[0];
  } else if (body.documentId) {
    // RLS: only the student's own image can have (or get) a conversation.
    const found = await findOrCreateImageConversation(db, body.documentId, body.title);
    if (!found) return json({ error: 'conversation_failed' }, 403);
    conversation = found;
  } else {
    const { data, error } = await db.from('conversations')
      .insert([{ mode: body.mode ?? 'tutor', subject_code: body.subject ?? null, title: body.title ?? body.message.slice(0, 80) }])
      .select(CONVERSATION_COLUMNS);
    // Fails for accounts without a students row (only students chat).
    if (error || !(data as ConversationRow[] | null)?.length) return json({ error: 'conversation_failed' }, 403);
    conversation = (data as ConversationRow[])[0];
  }
  const mode = body.mode ?? conversation.mode;
  const socratic = mode === 'socratic' && !body.newTopic
    ? { topic: conversation.socratic_topic, hints: conversation.socratic_hints }
    : { topic: null, hints: 0 };

  const recent = await db.from('messages').select('role, content').eq('conversation_id', conversation.id)
    .order('id', { ascending: false }).limit(HISTORY_MESSAGES);
  const history: Turn[] = ((recent.data as { role: Turn['role']; content: string }[] | null) ?? [])
    .reverse().map((m) => ({ role: m.role, text: m.content.slice(0, HISTORY_CHARS) }));

  // 4. Pay for the turn (Rs 0.50, task_prices) before any model call; refunded if the turn fails.
  const charge = await chargeTask(db, 'tutor_turn', conversation.id);
  if (!charge.ok) return chargeFailed(charge);

  // 5. The turn (LangGraph): router -> fixed reply | retrieval -> tutor | socratic | math.
  let turn: Awaited<ReturnType<typeof runTurn>>;
  try {
    turn = await runTurn(
      { message: body.message, mode, subject: body.subject ?? (conversation.subject_code as (typeof SUBJECTS)[number] | null) ?? undefined, history, socratic, example: body.example, explain: body.explain },
      // decide: Sarvam Prism routes first (fast); the DeepSeek router is the backup (agents/prism-router.ts).
      { retrieve: (input) => retrieveContext(user.client, input), timeLeft: () => TURN_BUDGET_MS - (Date.now() - started), decide: prismDecide, cardChat: haikuFirst() },
    );
  } catch (e) {
    console.error(`${FUNCTION_SLUG}: turn failed: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`);
    const balancePaise = await refundCharge(charge);
    return json({ error: 'tutor_failed', balancePaise }, 500);
  }

  // 6. Save. The student still gets the answer if saving fails (logged, flagged in the reply).
  const usageRows = turn.usage.map((u: UsageRow) => ({
    conversation_id: conversation.id, function_slug: FUNCTION_SLUG, agent: u.agent, model: u.model ?? null,
    input_tokens: u.inputTokens ?? 0, output_tokens: u.outputTokens ?? 0, reasoning_tokens: u.reasoningTokens ?? null,
    cost_inr: Number((u.costInr ?? 0).toFixed(5)), latency_ms: Math.round(u.latencyMs ?? 0), used_fallback: u.usedFallback,
    error: u.error ?? null,
  }));
  // Marked on both rows, so the app can put a reopened "Explain more" back on its own answer card.
  const explained = body.explain ? { explain: true } : {};
  const writes = await Promise.all([
    db.from('messages').insert([
      { conversation_id: conversation.id, role: 'student', content: body.message, citations: [], meta: explained },
      { conversation_id: conversation.id, role: 'tutor', content: stripPrivateUse(turn.reply).slice(0, 6000), agent: turn.agent, citations: turn.citations, meta: { ...turn.meta, ...explained, label: turn.label, related: turn.related } },
    ]).select('id, role'),
    db.from('conversations').update({ mode, language: turn.language, socratic_topic: turn.socratic.topic, socratic_hints: turn.socratic.hints }).eq('id', conversation.id),
    usageRows.length ? db.from('model_usage').insert(usageRows) : Promise.resolve({ error: null }),
  ]);
  const saveErrors = writes.filter((w) => w.error).length;
  // The saved tutor answer's id: the app links a "Bindu explains" lesson to it (voice-speak `lesson.messageId`).
  const savedRows = (writes[0].data ?? []) as { id: number; role: string }[];
  const messageId = savedRows.find((r) => r.role === 'tutor')?.id ?? null;
  // Logs carry no conversation text (child-data rule): counts and ids only.
  if (saveErrors) console.error(`${FUNCTION_SLUG}: ${saveErrors} save(s) failed for conversation ${conversation.id}`);

  return json({
    conversationId: conversation.id,
    reply: stripPrivateUse(turn.reply),
    agent: turn.agent,
    language: turn.language,
    citations: turn.citations,
    label: turn.label,
    related: turn.related,
    meta: turn.meta,
    mode,
    socraticOpen: turn.socratic.topic !== null,
    saved: saveErrors === 0,
    messageId,
    balancePaise: charge.balancePaise,
  });
});
