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
import { z } from 'zod';
import { runClassCheck, type KeyPoint } from '../../agents/class-check.ts';
import { adminBackend } from '../../shared/backend.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import {
  CASE_PARTS, finalAnswerFound, schemeOf, summarise, tooShortToMark, writtenMarks, type MarkedAnswer, type MockKind, type NumericPoint,
} from '../../shared/mock-exams.ts';

const FUNCTION_SLUG = 'mock-exam';
/** Marking stops starting new answers after this (the request budget is ~30 s). */
const MARK_BUDGET_MS = 19_000;
const PARALLEL = 5;
const MAX_TRIES = 3;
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

interface Attempt { id: string; student_id: string; paper: string; status: string; items: { n: number; item: string }[]; started_at: string; limit_seconds: number }
type SchemePoint = KeyPoint & { ref?: string; numeric?: NumericPoint };
interface Item {
  id: string; chapter_id: string; kind: MockKind; marks: number; stem: string; answer_index: number | null;
  points: SchemePoint[] | null; parts: { label: string; question: string; marks: number; points: SchemePoint[] }[] | null;
  chapters: { number: number; title_en: string } | null;
}
interface AnswerRow { item_id: string; part: string; selected_index: number | null; answer_text: string | null; status: string; tries: number; max_marks: number; marks_awarded: number | null; point_marks: { id: string; status: string }[] | null }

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
  return json({ error: 'Invalid request' }, 400);
});

async function loadAttempt(user: User, id: string): Promise<Attempt | null> {
  const r = await adminBackend().database.from('mock_attempts').select('id, student_id, paper, status, items, started_at, limit_seconds')
    .eq('id', id).eq('student_id', user.userId).limit(1);
  return ((r.data as Attempt[] | null) ?? [])[0] ?? null;
}

async function loadItems(ids: string[]): Promise<Map<string, Item>> {
  const r = await adminBackend().database.from('mock_items')
    .select('id, chapter_id, kind, marks, stem, answer_index, points, parts, chapters(number, title_en)').in('id', ids);
  if (r.error) throw new Error('items');
  return new Map(((r.data as unknown as Item[]) ?? []).map((i) => [i.id, i]));
}

async function submit(user: User, body: z.infer<typeof Submit>, started: number): Promise<Response> {
  const admin = adminBackend().database;
  const a = await loadAttempt(user, body.attemptId);
  if (!a) return json({ error: 'attempt_not_found' }, 404);
  if (a.status !== 'started') return markAndReport(user, a.id, started);
  const items = await loadItems(a.items.map((x) => x.item));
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
  const admin = adminBackend().database;
  const a = await loadAttempt(user, attemptId);
  if (!a) return json({ error: 'attempt_not_found' }, 404);
  if (a.status === 'done') return json({ status: 'done', attemptId: a.id });
  if (a.status !== 'marking') return json({ error: 'not_handed_in' }, 409);
  const items = await loadItems(a.items.map((x) => x.item));

  const pendingRes = await admin.from('mock_answers').select('item_id, part, answer_text, tries, max_marks')
    .eq('attempt_id', a.id).eq('status', 'pending');
  const pending = (pendingRes.data as { item_id: string; part: string; answer_text: string | null; tries: number; max_marks: number }[] | null) ?? [];
  const queue = [...pending];
  const work = async () => {
    while (queue.length && Date.now() - started < MARK_BUDGET_MS) {
      const row = queue.shift()!;
      const it = items.get(row.item_id);
      const part = it?.kind === 'case' ? it.parts?.find((p) => p.label === row.part) : null;
      const points = part ? part.points : it?.points;
      const question = part ? `${it!.stem}\n${row.part}. ${part.question}` : it?.stem ?? '';
      if (!it || !points?.length) {
        await admin.from('mock_answers').update({ status: 'failed', marks_awarded: 0 }).eq('attempt_id', a.id).eq('item_id', row.item_id).eq('part', row.part);
        continue;
      }
      // Physics numericals (2026-12-09): the working points go to the marker; a point with `numeric` (the final answer
      // with its unit) is checked by CODE in the student's text (calculator, unit conversion). Ids stay p1..pN by order.
      const scheme = schemeOf(points);
      const concept = scheme.filter((_, i) => !points[i].numeric);
      const calc: { id: string; status: 'explained' | 'missing'; studentQuote: null }[] = scheme
        .map((p, i) => ({ p, src: points[i] }))
        .filter((x) => x.src.numeric)
        .map((x) => ({ id: x.p.id, status: finalAnswerFound(row.answer_text, x.src.numeric!.answer) ? 'explained' : 'missing', studentQuote: null }));
      let modelMarks: { id: string; status: string; studentQuote: string | null }[] = [];
      let nice: string | null = null;
      if (concept.length) {
        const run = await runClassCheck({ topicTitle: question.slice(0, 1500), points: concept, explanation: row.answer_text ?? '', prior: [] });
        await user.client.database.from('model_usage').insert([{
          function_slug: FUNCTION_SLUG, agent: 'mock_mark', model: run.usage?.model ?? null,
          input_tokens: run.usage?.inputTokens ?? 0, output_tokens: run.usage?.outputTokens ?? 0,
          reasoning_tokens: run.usage?.reasoningTokens ?? null, cost_inr: Number((run.usage?.costInr ?? 0).toFixed(5)),
          latency_ms: Math.round(run.usage?.latencyMs ?? 0), used_fallback: run.source === 'fallback',
          error: run.error ? run.error.slice(0, 300) : null,
        }]);
        const out = run.output;
        if (out.failed) {
          const tries = row.tries + 1;
          await admin.from('mock_answers').update(tries >= MAX_TRIES ? { status: 'failed', tries, marks_awarded: 0 } : { tries })
            .eq('attempt_id', a.id).eq('item_id', row.item_id).eq('part', row.part);
          continue;
        }
        modelMarks = out.marks.map((m) => ({ id: m.id, status: m.status, studentQuote: m.studentQuote }));
        nice = out.nice ? out.nice.slice(0, 400) : null;
      }
      const allMarks = scheme.map((p) => modelMarks.find((m) => m.id === p.id) ?? calc.find((m) => m.id === p.id) ?? { id: p.id, status: 'missing', studentQuote: null });
      await admin.from('mock_answers').update({
        status: 'marked', tries: row.tries + 1, marks_awarded: writtenMarks(allMarks, row.max_marks), point_marks: allMarks, nice,
      }).eq('attempt_id', a.id).eq('item_id', row.item_id).eq('part', row.part);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, work));

  const left = await admin.from('mock_answers').select('item_id', { count: 'exact', head: true }).eq('attempt_id', a.id).eq('status', 'pending');
  const pendingLeft = left.count ?? 0;
  if (pendingLeft > 0) return json({ status: 'marking', attemptId: a.id, pending: pendingLeft });
  return finish(a, items);
}

async function finish(a: Attempt, items: Map<string, Item>): Promise<Response> {
  const admin = adminBackend().database;
  const res = await admin.from('mock_answers').select('item_id, part, selected_index, answer_text, status, tries, max_marks, marks_awarded, point_marks')
    .eq('attempt_id', a.id);
  const rows = (res.data as AnswerRow[] | null) ?? [];
  const marked: MarkedAnswer[] = [];
  for (const r of rows) {
    const it = items.get(r.item_id);
    if (!it) continue;
    const part = it.kind === 'case' ? it.parts?.find((p) => p.label === r.part) : null;
    const points = part ? part.points : it.points;
    // Missed scheme points -> the NCERT sections to revise (refs like "5.2.1:p2").
    const missedRefs = (points ?? []).filter((_, i) => (r.point_marks?.find((m) => m.id === `p${i + 1}`)?.status ?? 'missing') !== 'explained')
      .map((p) => p.ref ?? '').filter(Boolean);
    marked.push({
      itemId: r.item_id, part: r.part, kind: it.kind, chapterId: it.chapter_id, chapterNumber: it.chapters?.number ?? 0,
      chapterTitle: it.chapters?.title_en ?? '', maxMarks: r.max_marks, marks: Number(r.marks_awarded ?? 0),
      missedRefs: it.kind === 'mcq' || it.kind === 'ar' ? [] : missedRefs,
    });
  }
  const summary = summarise(marked, rows.filter((r) => r.status === 'failed').length);
  const score = marked.reduce((n, m) => n + m.marks, 0);
  const max = marked.reduce((n, m) => n + m.maxMarks, 0);
  const prior = await admin.from('mock_attempts').select('id', { count: 'exact', head: true })
    .eq('student_id', a.student_id).eq('paper', a.paper).eq('status', 'done');
  const upd = await admin.from('mock_attempts').update({ status: 'done', score, max_score: max, summary, counted: (prior.count ?? 0) === 0 })
    .eq('id', a.id).eq('status', 'marking');
  if (upd.error) return json({ error: 'save_failed' }, 500);
  return json({ status: 'done', attemptId: a.id, score, maxScore: max });
}
