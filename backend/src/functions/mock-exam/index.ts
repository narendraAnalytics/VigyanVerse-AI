// MOCK BOARD EXAMS (owner 2026-12-09; featur-final.txt): hand in a paper and mark it.
//   POST { action: 'submit', attemptId, answers: [{ itemId, part?, selectedIndex?, answerText? }] }
//     -> own open paper only -> every answer row saved (blank = 0) -> MCQ / assertion-reason marked by CODE ->
//        written answers (2 / 3 / 5 marks, case parts) marked against their SCHEME of verified NCERT key points:
//        the class-check agent judges each point (explained / wrong / missing), CODE counts the marks.
//   POST { action: 'mark', attemptId }  -> continue marking (a paper has up to ~25 written answers; one call marks what
//        fits in ~20 s, the app calls again until done). An answer the marker fails 3 times scores 0 ("not checked").
//   Done -> score, summary (by kind, by chapter, weak chapters with their NCERT sections; numbers only), counted = the
//   first finished attempt of that paper.
// No closed-book check here: the student IS in the paper. Fee: charged by start_mock_paper (Rs 0 while testing).
// Marking + finish live in shared/mock-marking.ts (also used by the exam-scan worker). Paper-mode attempts (Scan Exam
// Paper) are handed in by photos and marked in the background: submit / mark refuse them ('paper_mode').
//   POST { action: 'recheck', attemptId, itemId, part } (Scan Exam Paper, scanexam.txt 6.3 step 5): free, once per
//     written answer of a finished paper (either mode). Claude Haiku 5.5 re-judges the SAVED text against the same
//     scheme, CODE counts; the mark may go up or down; score + summary are recomputed (counted unchanged).
//     -> { status: 'rechecked', marksBefore, marksAfter } | { error: 'already_rechecked' | 'not_written' | 'not_done' | 'try_again' }
import { z } from 'zod';
import { recheckAnswer } from '../../agents/exam-recheck.ts';
import type { ModelCall } from '../../agents/library.ts';
import { aicChat } from '../../shared/aicredits.ts';
import { adminBackend } from '../../shared/backend.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { tooShortToMark } from '../../shared/mock-exams.ts';
import { finishAttempt, loadMockItems, markPending, recheckWritten, type MarkingDeps } from '../../shared/mock-marking.ts';

const FUNCTION_SLUG = 'mock-exam';
/** Marking stops starting new answers after this (the request budget is ~30 s). */
const MARK_BUDGET_MS = 19_000;
/** Hand-in is accepted this long after the time is up (slow networks); later = overtime, still marked. */
const GRACE_SECONDS = 30;

const Answer = z.object({
  itemId: z.uuid(),
  part: z.enum(['', 'A', 'B', 'C', 'D']).default(''),
  selectedIndex: z.number().int().min(0).max(3).optional(),
  answerText: z.string().max(3000).optional(),
});
const Submit = z.object({ action: z.literal('submit'), attemptId: z.uuid(), answers: z.array(Answer).max(80) });
const Mark = z.object({ action: z.literal('mark'), attemptId: z.uuid() });
const Recheck = z.object({ action: z.literal('recheck'), attemptId: z.uuid(), itemId: z.uuid(), part: z.enum(['', 'A', 'B', 'C', 'D']).default('') });
const RECHECK_HTTP = { already_rechecked: 409, not_written: 400, not_done: 409, try_again: 503 } as const;

interface Attempt { id: string; student_id: string; paper: string; mode: string; status: string; items: { n: number; item: string }[]; started_at: string; limit_seconds: number }

type User = NonNullable<Awaited<ReturnType<typeof authenticate>>>;

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const started = Date.now();
  const user = await authenticate(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  const raw: unknown = await req.json().catch(() => null);
  const action = raw && typeof raw === 'object' ? (raw as { action?: unknown }).action : undefined;

  const consent = await user.client.database.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);

  if (action === 'submit') {
    const p = Submit.safeParse(raw);
    if (!p.success) return json({ error: 'Invalid request' }, 400);
    return submit(user, p.data, started);
  }
  if (action === 'mark') {
    const p = Mark.safeParse(raw);
    if (!p.success) return json({ error: 'Invalid request' }, 400);
    return markAndReport(user, p.data.attemptId, started);
  }
  if (action === 'recheck') {
    const p = Recheck.safeParse(raw);
    if (!p.success) return json({ error: 'Invalid request' }, 400);
    return recheck(user, p.data);
  }
  return json({ error: 'Invalid request' }, 400);
});

async function loadAttempt(user: User, id: string): Promise<Attempt | null> {
  const r = await adminBackend().database.from('mock_attempts').select('id, student_id, paper, mode, status, items, started_at, limit_seconds')
    .eq('id', id).eq('student_id', user.userId).limit(1);
  return ((r.data as Attempt[] | null) ?? [])[0] ?? null;
}

async function submit(user: User, body: z.infer<typeof Submit>, started: number): Promise<Response> {
  const admin = adminBackend().database;
  const a = await loadAttempt(user, body.attemptId);
  if (!a) return json({ error: 'attempt_not_found' }, 404);
  if (a.mode === 'paper') return json({ error: 'paper_mode' }, 409);
  if (a.status !== 'started') return markAndReport(user, a.id, started);
  const items = await loadMockItems(admin, a.items.map((x) => x.item));
  const given = new Map(body.answers.map((x) => [`${x.itemId}|${x.part}`, x]));

  // One row per question (per part for a case question); blanks score 0 at once.
  const rows: Record<string, unknown>[] = [];
  for (const { item: id } of a.items) {
    const it = items.get(id);
    if (!it) continue;
    if (it.kind === 'mcq' || it.kind === 'ar') {
      const g = given.get(`${id}|`);
      const sel = g?.selectedIndex ?? null;
      rows.push({ attempt_id: a.id, item_id: id, part: '', selected_index: sel, answer_text: null, status: 'marked', tries: 0,
        max_marks: it.marks, marks_awarded: sel !== null && sel === it.answer_index ? it.marks : 0, point_marks: null, nice: null });
      continue;
    }
    const parts = it.kind === 'case' ? (it.parts ?? []).map((p) => ({ label: p.label, marks: p.marks })) : [{ label: '', marks: it.marks }];
    for (const part of parts) {
      const text = given.get(`${id}|${part.label}`)?.answerText?.trim() ?? '';
      const blank = tooShortToMark(text);
      rows.push({ attempt_id: a.id, item_id: id, part: part.label, selected_index: null, answer_text: text || null,
        status: blank ? 'marked' : 'pending', tries: 0, max_marks: part.marks, marks_awarded: blank ? 0 : null, point_marks: null, nice: null });
    }
  }
  const limitEnd = new Date(a.started_at).getTime() + (a.limit_seconds + GRACE_SECONDS) * 1000;
  // Claim the hand-in first (status started -> marking) so a double tap never saves twice.
  const claim = await admin.from('mock_attempts').update({ status: 'marking', submitted_at: new Date().toISOString(), overtime: Date.now() > limitEnd })
    .eq('id', a.id).eq('status', 'started').select('id');
  if (claim.error) return json({ error: 'save_failed' }, 500);
  if (!(claim.data as unknown[] | null)?.length) return markAndReport(user, a.id, started);
  const saved = await admin.from('mock_answers').upsert(rows, { onConflict: 'attempt_id,item_id,part' });
  if (saved.error) {
    console.error(`${FUNCTION_SLUG}: answers save failed for ${a.id}`);
    await admin.from('mock_attempts').update({ status: 'started', submitted_at: null, overtime: null }).eq('id', a.id);
    return json({ error: 'save_failed' }, 500);
  }
  return markAndReport(user, a.id, started);
}


/** Mark what fits in the time left, finish the paper when nothing is pending, report progress. */
async function markAndReport(user: User, attemptId: string, started: number): Promise<Response> {
  const a = await loadAttempt(user, attemptId);
  if (!a) return json({ error: 'attempt_not_found' }, 404);
  if (a.mode === 'paper') return json({ error: 'paper_mode' }, 409);
  if (a.status === 'done') return json({ status: 'done', attemptId: a.id });
  if (a.status !== 'marking') return json({ error: 'not_handed_in' }, 409);
  const deps = markingDeps(user);
  const { pending } = await markPending(a.id, deps, MARK_BUDGET_MS - (Date.now() - started));
  if (pending > 0) return json({ status: 'marking', attemptId: a.id, pending });
  const done = await finishAttempt(a.id, deps);
  if (!done) return json({ error: 'save_failed' }, 500);
  return json({ status: 'done', attemptId: a.id, score: done.score, maxScore: done.maxScore });
}

/** Marking runs with the admin client (ownership is checked above); usage rows are written as the student. */
function markingDeps(user: User): MarkingDeps {
  return {
    db: adminBackend().database,
    logUsage: async (u) => {
      await user.client.database.from('model_usage').insert([{
        function_slug: FUNCTION_SLUG, agent: u.agent, model: u.model, input_tokens: u.inputTokens, output_tokens: u.outputTokens,
        reasoning_tokens: u.reasoningTokens, cost_inr: u.costInr, latency_ms: u.latencyMs, used_fallback: u.usedFallback, error: u.error,
      }]);
    },
  };
}

/** Re-check one written answer of the student's own finished paper (free, once). */
async function recheck(user: User, body: z.infer<typeof Recheck>): Promise<Response> {
  const a = await loadAttempt(user, body.attemptId);
  if (!a) return json({ error: 'attempt_not_found' }, 404);
  const deps = markingDeps(user);
  const calls: ModelCall[] = [];
  const out = await recheckWritten(a.id, body.itemId, body.part, {
    ...deps,
    recheck: (input) => recheckAnswer(input, { aic: aicChat, onCall: (c) => calls.push(c) }),
  });
  await Promise.all(calls.map((c) => deps.logUsage({
    agent: c.agent, model: c.model, inputTokens: c.inputTokens, outputTokens: c.outputTokens, reasoningTokens: null,
    costInr: Number(c.costInr.toFixed(5)), latencyMs: Math.round(c.latencyMs), usedFallback: false, error: c.error ?? null,
  })));
  if ('error' in out) return json({ error: out.error }, RECHECK_HTTP[out.error]);
  return json(out);
}
