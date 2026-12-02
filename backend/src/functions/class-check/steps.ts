// Bindu's Class STEP-BY-STEP guiding (owner 2026-12-01: go through the topic one idea at a time, never stuck).
//   POST { action: 'step', topicId, pointId, answer, draft, tryNo: 1 | 2, voice? = true }
// Bindu asked the clue question of ONE key point (class_key_points.clues, made offline, never states the point). The
// student's short answer is judged against that point (class-answer agent: right / partly / not_yet, hint, textbook line
// on the 2nd miss). A right answer is ADDED to the student's notebook (their own words), the point becomes "explained",
// the dots are recomputed by code, and at 4 dots the explanation becomes the fair copy with a gold star. Bindu then asks
// the NEXT open idea's clue in the same recording, or says the topic is complete.
// Charged like a "little more" answer: class_answer_voice Rs 0.50 (class_answer Rs 0.30 muted).
import { z } from 'zod';
import { MAX_ANSWER, MIN_ANSWER, runClassAnswer } from '../../agents/class-answer.ts';
import { dotsFor, MAX_EXPLANATION, MAX_SPOKEN, type PointStatus } from '../../agents/class-check.ts';
import { adminBackend } from '../../shared/backend.ts';
import { parsePoints, type EntryRow } from '../../shared/class-entry.ts';
import { json, type authenticate } from '../../shared/http.ts';
import { speak, speakableText } from '../../shared/speech.ts';
import { chargeFailed, chargeTask, refundCharge } from '../../shared/wallet.ts';
import { voiceForTopic } from '../../shared/class-teachers.ts';

const FUNCTION_SLUG = 'class-check';
const VOICE_PART_PAISE = 20;
type User = NonNullable<Awaited<ReturnType<typeof authenticate>>>;

const StepBody = z.object({
  action: z.literal('step'),
  topicId: z.uuid(),
  pointId: z.string().regex(/^p[1-5]$/),
  answer: z.string().trim().min(MIN_ANSWER).max(MAX_ANSWER),
  draft: z.string().max(MAX_EXPLANATION).default(''),
  tryNo: z.number().int().min(1).max(2).default(1),
  voice: z.boolean().default(true),
});

export interface Clue { id: string; clue: string }

/** The student's notebook after a right step: their current text + their answer, as one more sentence. */
export function appendAnswer(draft: string, answer: string): string {
  const base = draft.trim();
  let a = answer.trim().replace(/\s+/g, ' ');
  a = a[0].toUpperCase() + a.slice(1);
  if (!/[.!?]$/.test(a)) a += '.';
  const joined = base ? `${base}${/[.!?]$/.test(base) ? '' : '.'} ${a}` : a;
  return joined.slice(0, MAX_EXPLANATION);
}

/** The next idea to ask after `current` (book order, wrapping round), skipping explained points. */
export function nextOpen(order: string[], statuses: Record<string, PointStatus>, current: string): string | null {
  const i = order.indexOf(current);
  for (let k = 1; k <= order.length; k++) {
    const id = order[(i + k) % order.length];
    if (id !== current && statuses[id] !== 'explained') return id;
  }
  return null;
}

export async function step(user: User, raw: unknown, guards: { studentChecks: (u: User) => Promise<Response | null>; reserve: (u: User) => Promise<Response | null> }): Promise<Response> {
  const parsed = StepBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const body = parsed.data;
  const blocked = await guards.studentChecks(user);
  if (blocked) return blocked;

  const admin = adminBackend().database;
  const t = await admin.from('class_key_points').select('id, title, points, clues').eq('id', body.topicId).limit(1);
  const topic = ((t.data as { id: string; title: string; points: unknown; clues: unknown }[] | null) ?? [])[0];
  const points = topic ? parsePoints(topic.points) : null;
  const clues = (Array.isArray(topic?.clues) ? topic!.clues : []) as Clue[];
  const point = points?.find((p) => p.id === body.pointId);
  const clue = clues.find((c) => c.id === body.pointId)?.clue;
  if (!topic || !points || !point || !clue) return json({ error: 'topic_not_ready' }, 503);

  const limited = await guards.reserve(user);
  if (limited) return limited;
  const charge = await chargeTask(user.client.database, body.voice ? 'class_answer_voice' : 'class_answer', topic.id);
  if (!charge.ok) return chargeFailed(charge);

  const run = await runClassAnswer({
    question: clue, answer: point.point, quote: point.quote, page_start: point.page_start, page_end: point.page_end,
    studentAnswer: body.answer, tryNo: body.tryNo,
  });
  await user.client.database.from('model_usage').insert([{
    function_slug: FUNCTION_SLUG, agent: 'class_step', model: run.usage?.model ?? null,
    input_tokens: run.usage?.inputTokens ?? 0, output_tokens: run.usage?.outputTokens ?? 0,
    reasoning_tokens: run.usage?.reasoningTokens ?? null, cost_inr: Number((run.usage?.costInr ?? 0).toFixed(5)),
    latency_ms: Math.round(run.usage?.latencyMs ?? 0), used_fallback: run.source === 'fallback',
    error: run.error ? run.error.slice(0, 300) : null,
  }]);
  const out = run.output;
  if (out.failed) return json({ error: 'try_again', balancePaise: await refundCharge(charge) }, 503);

  // The student's notebook page: statuses per point, their text (+ this answer when right), dots by code.
  const e = await admin.from('class_entries').select('rough_text, fair_text, dots, best_dots, statuses, attempts, starred_at')
    .eq('student_id', user.userId).eq('topic_id', topic.id).limit(1);
  const prev = ((e.data as EntryRow[] | null) ?? [])[0] ?? null;
  const statuses: Record<string, PointStatus> = Object.fromEntries(points.map((p) => [p.id, 'missing' as PointStatus]));
  for (const s of prev?.statuses ?? []) if (s && statuses[s.id] !== undefined) statuses[s.id] = s.status;
  const base = body.draft.trim() || prev?.rough_text || '';
  let rough = base;
  if (out.result === 'right') {
    statuses[point.id] = 'explained';
    rough = appendAnswer(base, body.answer);
  }
  const explained = Object.values(statuses).filter((s) => s === 'explained').length;
  const dots = dotsFor(explained, points.length);
  const now = new Date().toISOString();
  const complete = dots === 4;
  // What Bindu says next, in the same breath.
  const nextId = out.done ? nextOpen(points.map((p) => p.id), statuses, point.id) : null;
  // A finished guided walk counts as one try (chapter lessons, owner 2026-12-02: the next part opens at 4 dots or after
  // 2 tries, so no student is stuck on one part).
  const walkDone = out.done && !nextId;
  const entry = {
    student_id: user.userId, topic_id: topic.id,
    rough_text: rough || body.answer.slice(0, MAX_EXPLANATION),
    fair_text: complete ? (rough || body.answer) : (prev?.fair_text ?? null),
    dots, best_dots: Math.max(dots, prev?.best_dots ?? 0),
    statuses: points.map((p) => ({ id: p.id, status: statuses[p.id], fails: statuses[p.id] === 'explained' ? 0 : 1 })),
    attempts: (prev?.attempts ?? 0) + (walkDone ? 1 : 0),
    starred_at: complete ? (prev?.starred_at ?? now) : (prev?.starred_at ?? null),
    updated_at: now,
  };
  if (!entry.fair_text) entry.starred_at = null; // the table requires both or neither
  const saved = await admin.from('class_entries').upsert([entry], { onConflict: 'student_id,topic_id' });
  if (saved.error) console.error(`${FUNCTION_SLUG}: step save failed for topic ${topic.id}`);

  const next = nextId ? { pointId: nextId, clue: clues.find((c) => c.id === nextId)?.clue ?? '' } : null;
  const added = out.result === 'right' ? ' I have added that to your notebook.' : '';
  const tail = !out.done ? ' Try once more.'
    : next?.clue ? ` Next idea: ${next.clue}`
      : complete ? ' That is every idea! Your explanation is complete, and it goes into your fair copy with a gold star.'
        : ' We went through every idea. Read your notebook once more and write the ones we read together in your own words, then tap Check.';
  const spoken = `${out.spoken}${added}${tail}`;

  let audio: { audioBase64: string; mime: string } | null = null;
  let balancePaise = charge.balancePaise;
  if (body.voice) {
    try {
      const speech = await speak(speakableText(spoken, MAX_SPOKEN), 'en', { speaker: await voiceForTopic(topic.id) });
      audio = { audioBase64: speech.audioBase64, mime: speech.mime };
      await user.client.database.from('model_usage').insert([{
        function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
        cost_inr: Number(speech.costInr.toFixed(5)), latency_ms: speech.latencyMs, used_fallback: false,
      }]);
    } catch {
      balancePaise = await refundCharge(charge, VOICE_PART_PAISE);
    }
  }

  return json({
    result: out.result, praise: out.praise, hint: out.hint, reveal: out.reveal, done: out.done,
    next: next?.clue ? next : null, complete, roughText: entry.rough_text, dots, bestDots: entry.best_dots,
    starred: entry.starred_at !== null, fairCopy: entry.fair_text, spoken, audio, balancePaise,
  });
}

/** POST { action: 'clue', topicId, pointId } -> Bindu SPEAKS the first clue of a guided topic (free; limiter counts it). */
const ClueBody = z.object({ action: z.literal('clue'), topicId: z.uuid(), pointId: z.string().regex(/^p[1-5]$/) });
export async function clueVoice(user: User, raw: unknown, guards: { studentChecks: (u: User) => Promise<Response | null>; reserve: (u: User) => Promise<Response | null> }): Promise<Response> {
  const parsed = ClueBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const blocked = (await guards.studentChecks(user)) ?? (await guards.reserve(user));
  if (blocked) return blocked;
  const t = await adminBackend().database.from('class_key_points').select('clues').eq('id', parsed.data.topicId).limit(1);
  const clues = ((((t.data as { clues: unknown }[] | null) ?? [])[0]?.clues ?? []) as Clue[]);
  const clue = clues.find((c) => c.id === parsed.data.pointId)?.clue;
  if (!clue) return json({ error: 'topic_not_ready' }, 503);
  try {
    const speech = await speak(speakableText(`Let us build it together, one idea at a time. ${clue}`, MAX_SPOKEN), 'en', { speaker: await voiceForTopic(parsed.data.topicId) });
    await user.client.database.from('model_usage').insert([{
      function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
      cost_inr: Number(speech.costInr.toFixed(5)), latency_ms: speech.latencyMs, used_fallback: false,
    }]);
    return json({ audio: { audioBase64: speech.audioBase64, mime: speech.mime } });
  } catch {
    return json({ audio: null });
  }
}
