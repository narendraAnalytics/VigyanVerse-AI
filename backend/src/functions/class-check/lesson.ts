// Bindu's Class chapter lessons (owner 2026-12-02): the teacher teaches a part (recorded), then:
//   POST { action: 'teach', topicId }
//        -> class_teach Rs 2, ONCE per section per student (owner 2026-12-04), before the lesson plays. The row in
//           class_lesson_paid is claimed first (primary key), so a double tap or a second device never pays twice;
//           a failed charge gives the claim back. Already paid -> { paid: true, charged: false } (free replays / resume).
//   POST { action: 'doubt', topicId, question, voice? = true }
//        -> charge class_doubt Rs 0.50 -> class-doubt agent (only this part's NCERT text) -> Bindu's spoken answer.
//           (Speaking the doubt is charged by voice-transcribe as voice_input Rs 0.50: Rs 1 for a spoken doubt.)
//   POST { action: 'learned', topicId }
//        -> FREE, no AI: the part is learned when its first two questions were answered right ('first'), or after the
//           re-teach the third question was answered ('reteach'). Sets class_entries.learned_at / learned_how, which
//           opens the next part and gives the gold star. Checked from class_answers rows, never from the request.
import { z } from 'zod';
import { MAX_DOUBT, MIN_DOUBT, runClassDoubt } from '../../agents/class-doubt.ts';
import { MAX_SPOKEN } from '../../agents/class-check.ts';
import { adminBackend } from '../../shared/backend.ts';
import { parsePoints, type TopicRow } from '../../shared/class-entry.ts';
import { json, type authenticate } from '../../shared/http.ts';
import { speak, speakableText } from '../../shared/speech.ts';
import { chargeFailed, chargeTask, refundCharge } from '../../shared/wallet.ts';
import { voiceForTopic } from '../../shared/class-teachers.ts';

const FUNCTION_SLUG = 'class-check';
/** Given back when Bindu's voice could not be made (most of the doubt's cost is her voice). */
const VOICE_PART_PAISE = 20;
/** Answers count for "learned" for 7 days (a student may "Stop here" between questions and continue another day). */
const ANSWER_WINDOW_MS = 7 * 86400_000;

type User = NonNullable<Awaited<ReturnType<typeof authenticate>>>;
type Guards = { studentChecks: (u: User) => Promise<Response | null>; reserve: (u: User) => Promise<Response | null> };

const DoubtBody = z.object({
  action: z.literal('doubt'), topicId: z.uuid(),
  question: z.string().trim().min(MIN_DOUBT).max(MAX_DOUBT), voice: z.boolean().default(true),
});
const LearnedBody = z.object({ action: z.literal('learned'), topicId: z.uuid() });
const TeachBody = z.object({ action: z.literal('teach'), topicId: z.uuid() });

export async function teach(user: User, raw: unknown, guards: Pick<Guards, 'studentChecks'>): Promise<Response> {
  const parsed = TeachBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const blocked = await guards.studentChecks(user);
  if (blocked) return blocked;
  const admin = adminBackend().database;
  const t = await admin.from('class_key_points').select('id, lesson').eq('id', parsed.data.topicId).limit(1);
  if (t.error) return json({ error: 'topic_failed' }, 500);
  const topic = ((t.data as { id: string; lesson: string | null }[] | null) ?? [])[0];
  if (!topic) return json({ error: 'topic_not_found' }, 404);
  if (!topic.lesson) return json({ paid: true, charged: false }); // no lesson to teach: nothing to pay

  const mine = { student_id: user.userId, topic_id: topic.id };
  // Sections worked on before the price (a class_entries row exists) count as paid: never charge for old work.
  const before = await admin.from('class_entries').select('topic_id').eq('student_id', user.userId).eq('topic_id', topic.id).limit(1);
  if (before.error) return json({ error: 'entry_failed' }, 500);
  if (((before.data as unknown[] | null) ?? []).length) {
    await admin.from('class_lesson_paid').upsert([mine], { onConflict: 'student_id,topic_id', ignoreDuplicates: true }).select('topic_id');
    return json({ paid: true, charged: false });
  }
  // Claim first: only the request that creates the row charges (the primary key makes "once" hold).
  const claim = await admin.from('class_lesson_paid').upsert([mine], { onConflict: 'student_id,topic_id', ignoreDuplicates: true }).select('topic_id');
  if (claim.error) return json({ error: 'entry_failed' }, 500);
  if (!((claim.data as unknown[] | null) ?? []).length) return json({ paid: true, charged: false });

  const charge = await chargeTask(user.client.database, 'class_teach', topic.id);
  if (!charge.ok) {
    await admin.from('class_lesson_paid').delete().eq('student_id', user.userId).eq('topic_id', topic.id);
    return chargeFailed(charge);
  }
  await admin.from('class_lesson_paid').update({ charge_id: charge.chargeId }).eq('student_id', user.userId).eq('topic_id', topic.id);
  return json({ paid: true, charged: true, balancePaise: charge.balancePaise });
}

export async function doubt(user: User, raw: unknown, guards: Guards): Promise<Response> {
  const parsed = DoubtBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const body = parsed.data;
  const blocked = (await guards.studentChecks(user)) ?? (await guards.reserve(user));
  if (blocked) return blocked;
  const t = await adminBackend().database.from('class_key_points').select('id, chapter_id, section_no, title, points, lesson').eq('id', body.topicId).limit(1);
  const topic = ((t.data as (TopicRow & { lesson: string | null })[] | null) ?? [])[0];
  if (!topic) return json({ error: 'topic_not_found' }, 404);
  const points = parsePoints(topic.points);
  if (!points) return json({ error: 'topic_not_ready' }, 503);

  const charge = await chargeTask(user.client.database, 'class_doubt', topic.id);
  if (!charge.ok) return chargeFailed(charge);
  const run = await runClassDoubt({ topicTitle: topic.title, points, lesson: topic.lesson, question: body.question });
  await user.client.database.from('model_usage').insert([{
    function_slug: FUNCTION_SLUG, agent: 'class_doubt', model: run.usage?.model ?? null,
    input_tokens: run.usage?.inputTokens ?? 0, output_tokens: run.usage?.outputTokens ?? 0,
    reasoning_tokens: run.usage?.reasoningTokens ?? null, cost_inr: Number((run.usage?.costInr ?? 0).toFixed(5)),
    latency_ms: Math.round(run.usage?.latencyMs ?? 0), used_fallback: run.source === 'fallback',
    error: run.error ? run.error.slice(0, 300) : null,
  }]);
  const out = run.output;
  if (out.failed) return json({ error: 'try_again', balancePaise: await refundCharge(charge) }, 503);

  let audio: { audioBase64: string; mime: string } | null = null;
  let balancePaise = charge.balancePaise;
  if (body.voice) {
    try {
      const speech = await speak(speakableText(out.spoken, MAX_SPOKEN), 'en', { speaker: await voiceForTopic(topic.id) });
      audio = { audioBase64: speech.audioBase64, mime: speech.mime };
      await user.client.database.from('model_usage').insert([{
        function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
        cost_inr: Number(speech.costInr.toFixed(5)), latency_ms: speech.latencyMs, used_fallback: false,
      }]);
    } catch {
      balancePaise = await refundCharge(charge, VOICE_PART_PAISE);
    }
  }
  return json({ answer: out.answer, inScope: out.inScope, spoken: out.spoken, audio, balancePaise });
}

/** Pure: how a part was learned from the latest answers per question position (null = not finished yet). */
export function learnedHow(results: { position: number; result: string }[]): 'first' | 'reteach' | null {
  const has = (pos: number, right: boolean) => results.some((r) => r.position === pos && (!right || r.result === 'right'));
  if (has(1, true) && has(2, true)) return 'first';
  // After the re-teach the third question is asked; answering it (with Bindu's help when needed) completes the part.
  if (has(1, false) && has(2, false) && has(3, false)) return 'reteach';
  return null;
}

export async function learned(user: User, raw: unknown, guards: Pick<Guards, 'studentChecks'>): Promise<Response> {
  const parsed = LearnedBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const blocked = await guards.studentChecks(user);
  if (blocked) return blocked;
  const admin = adminBackend().database;
  const qs = await admin.from('class_questions').select('id, position').eq('topic_id', parsed.data.topicId);
  if (qs.error) return json({ error: 'topic_failed' }, 500);
  const questions = (qs.data as { id: string; position: number }[] | null) ?? [];
  if (!questions.length) return json({ error: 'topic_not_ready' }, 503);
  const since = new Date(Date.now() - ANSWER_WINDOW_MS).toISOString();
  const ans = await admin.from('class_answers').select('question_id, result')
    .eq('student_id', user.userId).in('question_id', questions.map((q) => q.id)).gte('created_at', since);
  if (ans.error) return json({ error: 'entry_failed' }, 500);
  const pos = new Map(questions.map((q) => [q.id, q.position]));
  const how = learnedHow(((ans.data as { question_id: string; result: string }[] | null) ?? []).map((a) => ({ position: pos.get(a.question_id) ?? 0, result: a.result })));
  if (!how) return json({ error: 'not_finished' }, 409);

  const entry = await admin.from('class_entries').select('learned_how').eq('student_id', user.userId).eq('topic_id', parsed.data.topicId).limit(1);
  const prev = ((entry.data as { learned_how: string | null }[] | null) ?? [])[0];
  if (!prev) return json({ error: 'explain_first' }, 409); // "what I understood" makes the notebook page first
  // A part once learned at the first try stays 'first'.
  const keep = prev.learned_how === 'first' ? 'first' : how;
  const up = await admin.from('class_entries').update({ learned_at: new Date().toISOString(), learned_how: keep, updated_at: new Date().toISOString() })
    .eq('student_id', user.userId).eq('topic_id', parsed.data.topicId);
  if (up.error) return json({ error: 'entry_failed' }, 500);
  return json({ learned: true, how: keep });
}
