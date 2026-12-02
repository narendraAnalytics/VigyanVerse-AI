// Bindu's Class "go deeper" round (owner 2026-12-01): 3 questions per topic, made offline (class_questions; the answer
// and quote are secret and read here with the admin client only).
//   POST { action: 'ask', questionId }  -> Bindu SPEAKS the question (free; counted by the limiter)
//   POST { action: 'answer', questionId, answer, voice? = true }
//        -> charge class_answer_voice Rs 0.50 (class_answer Rs 0.30 when Bindu is muted) -> judge -> Bindu's reply and,
//           when the question is done, the NEXT question in the same recording -> class_answers row (numbers only).
import { z } from 'zod';
import { MAX_ANSWER, MIN_ANSWER, runClassAnswer } from '../../agents/class-answer.ts';
import { MAX_SPOKEN } from '../../agents/class-check.ts';
import { adminBackend } from '../../shared/backend.ts';
import { tryNumber } from '../../shared/class-entry.ts';
import { json, type authenticate } from '../../shared/http.ts';
import { speak, speakableText } from '../../shared/speech.ts';
import { chargeFailed, chargeTask, refundCharge } from '../../shared/wallet.ts';
import { voiceForTopic } from '../../shared/class-teachers.ts';

const FUNCTION_SLUG = 'class-check';
const MAX_PER_MINUTE = 12;
const MAX_PER_DAY = 120;
const MAX_COST_INR_PER_DAY = 15;
/** class_answer_voice - class_answer: given back when the voice could not be made. */
const VOICE_PART_PAISE = 20;

type User = NonNullable<Awaited<ReturnType<typeof authenticate>>>;
interface QuestionRow { id: string; topic_id: string; position: number; question: string; answer: string; quote: string; page_start: number; page_end: number }
const QUESTION_COLUMNS = 'id, topic_id, position, question, answer, quote, page_start, page_end';

const AskBody = z.object({ action: z.literal('ask'), questionId: z.uuid() });
const AnswerBody = z.object({
  action: z.literal('answer'), questionId: z.uuid(),
  answer: z.string().trim().min(MIN_ANSWER).max(MAX_ANSWER), voice: z.boolean().default(true),
  /** Chapter lessons ask questions 1-2 (and 3 after a re-teach): no "next question" after this position. */
  lastPosition: z.number().int().min(1).max(3).optional(),
});

export async function studentChecks(user: User): Promise<Response | null> {
  const db = user.client.database;
  const consent = await db.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);
  const student = await db.from('students').select('profile_id').eq('profile_id', user.userId).limit(1);
  if (student.error) return json({ error: 'student_failed' }, 500);
  if (!(student.data as unknown[] | null)?.length) return json({ error: 'students_only' }, 403);
  return null;
}

export async function reserve(user: User): Promise<Response | null> {
  const reserved = await user.client.database.rpc('reserve_ai_call', {
    p_agent: 'class_request', p_function: FUNCTION_SLUG,
    p_max_per_minute: MAX_PER_MINUTE, p_max_per_day: MAX_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);
  return null;
}

async function loadQuestion(id: string): Promise<QuestionRow | null> {
  const res = await adminBackend().database.from('class_questions').select(QUESTION_COLUMNS).eq('id', id).limit(1);
  return ((res.data as QuestionRow[] | null) ?? [])[0] ?? null;
}

async function voiceUsage(user: User, costInr: number, latencyMs: number): Promise<void> {
  await user.client.database.from('model_usage').insert([{
    function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
    cost_inr: Number(costInr.toFixed(5)), latency_ms: latencyMs, used_fallback: false,
  }]);
}

export async function ask(user: User, raw: unknown): Promise<Response> {
  const parsed = AskBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const blocked = (await studentChecks(user)) ?? (await reserve(user));
  if (blocked) return blocked;
  const q = await loadQuestion(parsed.data.questionId);
  if (!q) return json({ error: 'topic_not_found' }, 404);
  try {
    const speech = await speak(speakableText(`Question ${q.position}. ${q.question}`, MAX_SPOKEN), 'en', { speaker: await voiceForTopic(q.topic_id) });
    await voiceUsage(user, speech.costInr, speech.latencyMs);
    return json({ audio: { audioBase64: speech.audioBase64, mime: speech.mime } });
  } catch {
    return json({ audio: null }); // the chalkboard still shows the question
  }
}

export async function answer(user: User, raw: unknown): Promise<Response> {
  const parsed = AnswerBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const body = parsed.data;
  const blocked = await studentChecks(user);
  if (blocked) return blocked;
  const q = await loadQuestion(body.questionId);
  if (!q) return json({ error: 'topic_not_found' }, 404);

  const admin = adminBackend().database;
  const since = new Date(Date.now() - 3 * 3600_000).toISOString();
  const recent = await admin.from('class_answers').select('result')
    .eq('student_id', user.userId).eq('question_id', q.id).gte('created_at', since)
    .order('created_at', { ascending: false }).limit(10);
  const tryNo = tryNumber((recent.data as { result: string }[] | null) ?? []);

  const limited = await reserve(user);
  if (limited) return limited;
  const charge = await chargeTask(user.client.database, body.voice ? 'class_answer_voice' : 'class_answer', q.id);
  if (!charge.ok) return chargeFailed(charge);

  const run = await runClassAnswer({ ...q, studentAnswer: body.answer, tryNo });
  await user.client.database.from('model_usage').insert([{
    function_slug: FUNCTION_SLUG, agent: 'class_answer', model: run.usage?.model ?? null,
    input_tokens: run.usage?.inputTokens ?? 0, output_tokens: run.usage?.outputTokens ?? 0,
    reasoning_tokens: run.usage?.reasoningTokens ?? null, cost_inr: Number((run.usage?.costInr ?? 0).toFixed(5)),
    latency_ms: Math.round(run.usage?.latencyMs ?? 0), used_fallback: run.source === 'fallback',
    error: run.error ? run.error.slice(0, 300) : null,
  }]);
  const out = run.output;
  if (out.failed) return json({ error: 'try_again', balancePaise: await refundCharge(charge) }, 503);

  // When this question is done, Bindu moves on in the same breath: the next question, or the end of the round.
  let next: { id: string; position: number; question: string } | null = null;
  if (out.done && (body.lastPosition === undefined || q.position < body.lastPosition)) {
    const n = await admin.from('class_questions').select('id, position, question')
      .eq('topic_id', q.topic_id).eq('position', q.position + 1).limit(1);
    next = ((n.data as { id: string; position: number; question: string }[] | null) ?? [])[0] ?? null;
  }
  const spoken = out.done
    ? `${out.spoken} ${next ? `Next question. ${next.question}` : 'That was the last question.'}`
    : `${out.spoken} Try once more.`;

  let audio: { audioBase64: string; mime: string } | null = null;
  let balancePaise = charge.balancePaise;
  if (body.voice) {
    try {
      const speech = await speak(speakableText(spoken, MAX_SPOKEN), 'en', { speaker: await voiceForTopic(q.topic_id) });
      audio = { audioBase64: speech.audioBase64, mime: speech.mime };
      await voiceUsage(user, speech.costInr, speech.latencyMs);
    } catch {
      balancePaise = await refundCharge(charge, VOICE_PART_PAISE);
    }
  }
  const saved = await admin.from('class_answers').insert([{ student_id: user.userId, question_id: q.id, result: out.result, try_no: tryNo }]);
  if (saved.error) console.error(`${FUNCTION_SLUG}: answer save failed for question ${q.id}`);

  return json({
    result: out.result, praise: out.praise, hint: out.hint, reveal: out.reveal, done: out.done, tryNo,
    next, spoken, audio, balancePaise,
  });
}
