// Edge Function: Bindu's Class check (owner 2026-12-01).
// POST { topicId, explanation, confidence?: 1-4, voice?: boolean = true }
//
//   authenticate -> zod -> consent (ai_tutoring) -> students row -> topic + key points (verified, read-only) ->
//   limit (reserve_ai_call) -> charge (class_check Rs 1, or class_check_voice Rs 1.50) -> class-check agent ->
//   [Bindu's voice: Bulbul speaks the code-built feedback; on failure the voice part is refunded] ->
//   save (class_entries + class_attempts with the admin client, after every student-scoped check) -> reply.
// The explanation is saved as the student's rough copy (and fair copy at 4 dots). Logs carry ids and counts only.
import { z } from 'zod';
import { runClassCheck } from '../../agents/class-check.ts';
import { adminBackend } from '../../shared/backend.ts';
import { greetingText, nextEntry, parsePoints, partOfDayIST, priorStatuses, type EntryRow, type TopicRow } from '../../shared/class-entry.ts';
import { answer, ask, reserve, studentChecks } from './viva.ts';
import { clueVoice, step } from './steps.ts';
import { doubt, learned, teach } from './lesson.ts';
import { exam } from './exam.ts';
import { voiceForTopic } from '../../shared/class-teachers.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { closedBook } from '../../shared/closed-book.ts';
import { speak, speakableText } from '../../shared/speech.ts';
import { chargeFailed, chargeTask, refundCharge } from '../../shared/wallet.ts';
import { MAX_EXPLANATION, MAX_SPOKEN, MIN_EXPLANATION } from '../../agents/class-check.ts';

const FUNCTION_SLUG = 'class-check';
const MAX_PER_MINUTE = 6;
const MAX_PER_DAY = 60;
const MAX_COST_INR_PER_DAY = 15;
/** class_check_voice - class_check: given back when the voice could not be made. */
const VOICE_PART_PAISE = 50;

const Body = z.object({
  topicId: z.uuid(),
  explanation: z.string().trim().min(MIN_EXPLANATION).max(MAX_EXPLANATION),
  confidence: z.number().int().min(1).max(4).optional(),
  voice: z.boolean().default(true),
  /** Chapter lessons: the explanation is the student's SPOKEN "what I understood" (Dictate). Checked on the server. */
  spoken: z.boolean().default(false),
});
/** A spoken "what I understood" is priced class_understood_voice only when Dictate was really paid just before. */
const SPOKEN_WINDOW_MS = 5 * 60_000;

const ENTRY_COLUMNS = 'rough_text, fair_text, dots, best_dots, statuses, attempts, starred_at';

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await authenticate(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  // Closed book: no AI help while a chapter pre / post test is open (featur1.txt).
  const testLock = await closedBook(user.userId, FUNCTION_SLUG);
  if (testLock) return testLock;

  const raw: unknown = await req.json().catch(() => null);
  const action = raw && typeof raw === 'object' ? (raw as { action?: unknown }).action : undefined;
  if (action === 'greet') return greet(user, raw);
  if (action === 'ask') return ask(user, raw);
  if (action === 'answer') return answer(user, raw);
  if (action === 'step') return step(user, raw, { studentChecks, reserve });
  if (action === 'clue') return clueVoice(user, raw, { studentChecks, reserve });
  if (action === 'doubt') return doubt(user, raw, { studentChecks, reserve });
  if (action === 'learned') return learned(user, raw, { studentChecks });
  if (action === 'teach') return teach(user, raw, { studentChecks });
  if (action === 'exam') return exam(user, raw, { studentChecks, reserve });
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request', issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }, 400);
  const body = parsed.data;
  const db = user.client.database;

  const consent = await db.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);

  // Only students (with a bookplate) have a notebook. RLS: own row only.
  const student = await db.from('students').select('profile_id').eq('profile_id', user.userId).limit(1);
  if (student.error) return json({ error: 'student_failed' }, 500);
  if (!(student.data as unknown[] | null)?.length) return json({ error: 'students_only' }, 403);

  // Key points are the answers: students cannot read them (migration class-step-clues), so read them server-side.
  const topicRes = await adminBackend().database.from('class_key_points').select('id, chapter_id, section_no, title, points').eq('id', body.topicId).limit(1);
  if (topicRes.error) return json({ error: 'topic_failed' }, 500);
  const topic = (topicRes.data as TopicRow[] | null)?.[0];
  if (!topic) return json({ error: 'topic_not_found' }, 404);
  const points = parsePoints(topic.points);
  if (!points) {
    console.error(`${FUNCTION_SLUG}: bad key points for topic ${topic.id}`);
    return json({ error: 'topic_not_ready' }, 503);
  }

  const entryRes = await db.from('class_entries').select(ENTRY_COLUMNS).eq('topic_id', topic.id).limit(1);
  if (entryRes.error) return json({ error: 'entry_failed' }, 500);
  const prev = ((entryRes.data as EntryRow[] | null) ?? [])[0] ?? null;

  const reserved = await db.rpc('reserve_ai_call', {
    p_agent: 'class_request', p_function: FUNCTION_SLUG,
    p_max_per_minute: MAX_PER_MINUTE, p_max_per_day: MAX_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);

  // Spoken "what I understood" (chapter lessons): Dictate Rs 1 + this Rs 1 = Rs 2, but only after a real Dictate charge.
  let spokenPaid = false;
  if (body.voice && body.spoken) {
    const recent = await adminBackend().database.from('wallet_ledger').select('id').eq('student_id', user.userId)
      .eq('kind', 'charge').eq('task', 'class_dictate').gte('created_at', new Date(Date.now() - SPOKEN_WINDOW_MS).toISOString()).limit(1);
    spokenPaid = !recent.error && ((recent.data as unknown[] | null) ?? []).length > 0;
  }
  const charge = await chargeTask(db, body.voice ? (spokenPaid ? 'class_understood_voice' : 'class_check_voice') : 'class_check', topic.id);
  if (!charge.ok) return chargeFailed(charge);

  const run = await runClassCheck({ topicTitle: topic.title, points, explanation: body.explanation, prior: priorStatuses(prev, points) });
  const usageRows: Record<string, unknown>[] = [];
  if (run.usage || run.error) {
    usageRows.push({
      function_slug: FUNCTION_SLUG, agent: 'class_check', model: run.usage?.model ?? null,
      input_tokens: run.usage?.inputTokens ?? 0, output_tokens: run.usage?.outputTokens ?? 0,
      reasoning_tokens: run.usage?.reasoningTokens ?? null, cost_inr: Number((run.usage?.costInr ?? 0).toFixed(5)),
      latency_ms: Math.round(run.usage?.latencyMs ?? 0), used_fallback: run.source === 'fallback',
      error: run.error ? run.error.slice(0, 300) : null,
    });
  }
  const out = run.output;
  if (out.failed) {
    if (usageRows.length) await db.from('model_usage').insert(usageRows);
    console.error(`${FUNCTION_SLUG}: check failed for topic ${topic.id}`);
    return json({ error: 'try_again', balancePaise: await refundCharge(charge) }, 503);
  }

  // Bindu's voice (optional). A voice failure never fails the check: the voice part is given back.
  let audio: { audioBase64: string; mime: string } | null = null;
  let balancePaise = charge.balancePaise;
  if (body.voice && out.spoken) {
    try {
      const speech = await speak(speakableText(out.spoken, MAX_SPOKEN), 'en', { speaker: await voiceForTopic(topic.id) });
      audio = { audioBase64: speech.audioBase64, mime: speech.mime };
      usageRows.push({
        function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
        cost_inr: Number(speech.costInr.toFixed(5)), latency_ms: speech.latencyMs, used_fallback: false,
      });
    } catch (e) {
      console.error(`${FUNCTION_SLUG}: voice failed: ${e instanceof Error ? e.message.slice(0, 120) : 'unknown'}`);
      balancePaise = await refundCharge(charge, VOICE_PART_PAISE);
    }
  } else if (body.voice) {
    balancePaise = await refundCharge(charge, VOICE_PART_PAISE);
  }

  // Save with the admin client (students cannot write these tables), only for this student and this topic.
  const admin = adminBackend().database;
  const entry = nextEntry(prev, out, body.explanation, new Date().toISOString());
  const writes = await Promise.all([
    admin.from('class_entries').upsert([{ student_id: user.userId, topic_id: topic.id, ...entry, updated_at: new Date().toISOString() }], { onConflict: 'student_id,topic_id' }),
    admin.from('class_attempts').insert([{
      student_id: user.userId, topic_id: topic.id, confidence: body.confidence ?? null, dots: out.dots,
      points: points.length, explained: out.explained, wrong: out.wrong,
    }]),
    usageRows.length ? db.from('model_usage').insert(usageRows) : Promise.resolve({ error: null }),
  ]);
  const saveErrors = writes.filter((w) => w.error).length;
  if (saveErrors) console.error(`${FUNCTION_SLUG}: ${saveErrors} save(s) failed for topic ${topic.id}`);

  return json({
    marks: out.marks,
    dots: out.dots,
    bestDots: entry.best_dots,
    nice: out.nice,
    improve: out.improve,
    teacher: out.teacher,
    spoken: out.spoken,
    audio,
    starred: entry.starred_at !== null,
    fairCopy: entry.fair_text,
    saved: saveErrors === 0,
    balancePaise,
  });
});

// ---------------------------------------------------------------------------------------------------------------
// POST { action: 'greet', firstVisit?: boolean } -> Bindu says "Good evening, Priya! Welcome to Bindu's Class ...".
// FREE for the student (no charge): about Rs 0.10 of voice to us. The name comes ONLY from the student's own
// profiles.display_name (RLS), never from the request. The app caches the audio per name + time of day, so a device
// asks at most a few times; the limiter caps it at 4 a day (marker class_greet, migration class-greet-limit).
// ---------------------------------------------------------------------------------------------------------------
const GreetBody = z.object({ action: z.literal('greet'), firstVisit: z.boolean().default(false) });
const GREETS_PER_MINUTE = 2;
const GREETS_PER_DAY = 4;

async function greet(user: NonNullable<Awaited<ReturnType<typeof authenticate>>>, raw: unknown): Promise<Response> {
  const parsed = GreetBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const db = user.client.database;

  const consent = await db.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);

  const profile = await db.from('profiles').select('display_name, role').eq('id', user.userId).limit(1);
  const row = (profile.data as { display_name: string; role: string }[] | null)?.[0];
  if (profile.error || !row) return json({ error: 'student_failed' }, 500);
  if (row.role !== 'student') return json({ error: 'students_only' }, 403);

  const reserved = await db.rpc('reserve_ai_call', {
    p_agent: 'class_greet', p_function: FUNCTION_SLUG,
    p_max_per_minute: GREETS_PER_MINUTE, p_max_per_day: GREETS_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);

  const part = partOfDayIST();
  const text = greetingText(row.display_name, part, parsed.data.firstVisit);
  try {
    const speech = await speak(text, 'en');
    await db.from('model_usage').insert([{
      function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
      cost_inr: Number(speech.costInr.toFixed(5)), latency_ms: speech.latencyMs, used_fallback: false,
    }]);
    return json({ audioBase64: speech.audioBase64, mime: speech.mime, part, text });
  } catch (e) {
    console.error(`${FUNCTION_SLUG}: greet voice failed ${e instanceof Error ? e.message.slice(0, 120) : ''}`);
    return json({ error: 'try_again' }, 503);
  }
}
