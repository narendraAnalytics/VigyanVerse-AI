// Online Class EXAM CORNER (owner 2026-12-02).
//   POST { action: 'exam', examId, answer, voice? = true }
//     -> charge class_exam_voice Rs 2 (class_exam Rs 1.50 when the teacher is muted) -> the class-check agent marks
//        the answer against the question's marking scheme (3 or 5 VERIFIED key points) -> score = points explained
//        (code) -> the subject teacher speaks the result -> class_exam_attempts row (numbers only).
//   After an attempt the missed points are returned WITH their NCERT pages: exam practice teaches by showing the scheme.
import { z } from 'zod';
import { MAX_EXPLANATION, MAX_SPOKEN, MIN_EXPLANATION, runClassCheck, pageOf } from '../../agents/class-check.ts';
import { adminBackend } from '../../shared/backend.ts';
import { parsePoints } from '../../shared/class-entry.ts';
import { examFeedback, examScore } from '../../shared/class-exams.ts';
import { teacherForSubject } from '../../shared/class-teachers.ts';
import { json, type authenticate } from '../../shared/http.ts';
import { speak, speakableText } from '../../shared/speech.ts';
import { chargeFailed, chargeTask, refundCharge } from '../../shared/wallet.ts';

const FUNCTION_SLUG = 'class-check';
/** class_exam_voice - class_exam: given back when the voice could not be made. */
const VOICE_PART_PAISE = 50;

type User = NonNullable<Awaited<ReturnType<typeof authenticate>>>;
type Guards = { studentChecks: (u: User) => Promise<Response | null>; reserve: (u: User) => Promise<Response | null> };

const ExamBody = z.object({
  action: z.literal('exam'), examId: z.uuid(),
  answer: z.string().trim().min(MIN_EXPLANATION).max(MAX_EXPLANATION), voice: z.boolean().default(true),
});

export async function exam(user: User, raw: unknown, guards: Guards): Promise<Response> {
  const parsed = ExamBody.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const body = parsed.data;
  const blocked = (await guards.studentChecks(user)) ?? (await guards.reserve(user));
  if (blocked) return blocked;
  const admin = adminBackend().database;
  const res = await admin.from('class_exams').select('id, marks, question, points, chapters(subject_code)').eq('id', body.examId).limit(1);
  const row = ((res.data as unknown as { id: string; marks: 3 | 5; question: string; points: unknown; chapters: { subject_code: string } | null }[] | null) ?? [])[0];
  if (!row) return json({ error: 'topic_not_found' }, 404);
  const points = parsePoints(row.points);
  if (!points) return json({ error: 'topic_not_ready' }, 503);

  const charge = await chargeTask(user.client.database, body.voice ? 'class_exam_voice' : 'class_exam', row.id);
  if (!charge.ok) return chargeFailed(charge);
  const run = await runClassCheck({ topicTitle: row.question, points, explanation: body.answer, prior: [] });
  await user.client.database.from('model_usage').insert([{
    function_slug: FUNCTION_SLUG, agent: 'class_exam', model: run.usage?.model ?? null,
    input_tokens: run.usage?.inputTokens ?? 0, output_tokens: run.usage?.outputTokens ?? 0,
    reasoning_tokens: run.usage?.reasoningTokens ?? null, cost_inr: Number((run.usage?.costInr ?? 0).toFixed(5)),
    latency_ms: Math.round(run.usage?.latencyMs ?? 0), used_fallback: run.source === 'fallback',
    error: run.error ? run.error.slice(0, 300) : null,
  }]);
  const out = run.output;
  if (out.failed) return json({ error: 'try_again', balancePaise: await refundCharge(charge) }, 503);

  const score = Math.min(examScore(out.marks), row.marks);
  const feedback = examFeedback(score, row.marks);
  // Every point with the student's result; the missed ones carry the scheme text + NCERT page (after the attempt).
  const scheme = points.map((p) => {
    const m = out.marks.find((x) => x.id === p.id);
    const status = m?.status ?? 'missing';
    return { id: p.id, status, point: status === 'explained' ? null : p.point, page: pageOf(p), studentQuote: m?.studentQuote ?? null };
  });
  const spoken = `${out.nice ? `${out.nice} ` : ''}${feedback}`;

  let audio: { audioBase64: string; mime: string } | null = null;
  let balancePaise = charge.balancePaise;
  if (body.voice) {
    try {
      const speech = await speak(speakableText(spoken, MAX_SPOKEN), 'en', { speaker: teacherForSubject(row.chapters?.subject_code).voice });
      audio = { audioBase64: speech.audioBase64, mime: speech.mime };
      await user.client.database.from('model_usage').insert([{
        function_slug: FUNCTION_SLUG, agent: 'tts', model: 'bulbul:v4-flash', input_tokens: 0, output_tokens: 0,
        cost_inr: Number(speech.costInr.toFixed(5)), latency_ms: speech.latencyMs, used_fallback: false,
      }]);
    } catch {
      balancePaise = await refundCharge(charge, VOICE_PART_PAISE);
    }
  }
  const saved = await admin.from('class_exam_attempts').insert([{ student_id: user.userId, exam_id: row.id, score, marks: row.marks }]);
  if (saved.error) console.error(`${FUNCTION_SLUG}: exam attempt save failed for ${row.id}`);
  return json({ score, outOf: row.marks, feedback, nice: out.nice, scheme, spoken, audio, balancePaise });
}
