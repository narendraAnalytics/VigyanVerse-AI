// Mock-exam marking, shared by the mock-exam function (typed papers, the browser asks again until done) and the
// exam-scan worker (paper mode, background). Moved unchanged in logic out of functions/mock-exam (Scan Exam Paper
// Task 4, 2026-12-15).
//   markPending: written answers still 'pending' -> the examiner (agents/exam-mark.ts) judges each scheme point
//     (explained / partial / wrong / missing), CODE counts the marks (writtenMarks: 1, ½ for partial); numeric points
//     (Physics final answers) are checked by CODE.
//     An answer the marker fails MAX_TRIES times scores 0 ("not checked"). Stops starting new answers after budgetMs.
//   finishAttempt: the single place that computes score, summary and counted (first finished attempt of that paper; for
//     chapter written tests the first per chapter); sets 'done' only from 'marking'.
// The caller checks ownership: db is the admin client. Models get only question text, scheme points and answer text.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { KeyPoint } from '../agents/class-check.ts';
import { markExamAnswer, type ExamJudge } from '../agents/exam-mark.ts';
import {
  finalAnswerFound, schemeOf, summarise, tooShortToMark, writtenMarks, type MarkedAnswer, type MockKind, type NumericPoint,
} from './mock-exams.ts';

export const PARALLEL = 5;
export const MAX_TRIES = 3;
/** A judge call started just before budgetMs may run this much longer (typed papers: 19 s + 9 s inside the 30 s request). */
export const CALL_GRACE_MS = 9_000;

export interface UsageRow {
  agent: string; model: string | null; inputTokens: number; outputTokens: number; reasoningTokens: number | null; costInr: number;
  latencyMs: number; usedFallback: boolean; error: string | null;
}

export interface MarkingDeps {
  db: SupabaseClient;
  logUsage(row: UsageRow): Promise<void>;
  /** The examiner (default: agents/exam-mark.ts markExamAnswer, Haiku 5.5 then Sarvam 105B). */
  judge?: ExamJudge;
  now?: () => number;
}

export type SchemePoint = KeyPoint & { ref?: string; numeric?: NumericPoint };
export interface MockItem {
  id: string; chapter_id: string; kind: MockKind; marks: number; stem: string; answer_index: number | null;
  points: SchemePoint[] | null; parts: { label: string; question: string; marks: number; points: SchemePoint[] }[] | null;
  chapters: { number: number; title_en: string } | null;
}
interface AttemptRow {
  id: string; student_id: string; paper: string; chapter_id: string | null; status: string; items: { n: number; item: string }[];
  score: number | null; max_score: number | null;
}
interface AnswerRow { item_id: string; part: string; status: string; max_marks: number; marks_awarded: number | null; point_marks: { id: string; status: string }[] | null }

export async function loadMockItems(db: SupabaseClient, ids: string[]): Promise<Map<string, MockItem>> {
  const r = await db.from('mock_items')
    .select('id, chapter_id, kind, marks, stem, answer_index, points, parts, chapters(number, title_en)').in('id', ids);
  if (r.error) throw new Error('items');
  return new Map(((r.data as unknown as MockItem[]) ?? []).map((i) => [i.id, i]));
}

export interface AnswerScheme {
  question: string;
  /** All scheme points, ids p1..pN by order. */
  scheme: KeyPoint[];
  /** The points the AI marker judges. */
  concept: KeyPoint[];
  /** Numeric points (Physics final answer with its unit), checked by CODE in the answer text. */
  calc: { id: string; status: 'explained' | 'missing'; studentQuote: null }[];
}

/** The question text and scheme of one written answer (a case question: its part). null = no scheme (cannot be marked). */
export function answerScheme(it: MockItem, partLabel: string, answerText: string | null): AnswerScheme | null {
  const part = it.kind === 'case' ? it.parts?.find((p) => p.label === partLabel) : null;
  const points = part ? part.points : it.points;
  if (!points?.length) return null;
  const question = part ? `${it.stem}\n${partLabel}. ${part.question}` : it.stem;
  // Physics numericals (2026-12-09): the working points go to the marker; a point with `numeric` (the final answer
  // with its unit) is checked by CODE in the student's text (calculator, unit conversion). Ids stay p1..pN by order.
  const scheme = schemeOf(points);
  const concept = scheme.filter((_, i) => !points[i].numeric);
  const calc: AnswerScheme['calc'] = scheme
    .map((p, i) => ({ p, src: points[i] }))
    .filter((x) => x.src.numeric)
    .map((x) => ({ id: x.p.id, status: finalAnswerFound(answerText, x.src.numeric!.answer) ? 'explained' : 'missing', studentQuote: null }));
  return { question, scheme, concept, calc };
}

type Mark = { id: string; status: string; studentQuote: string | null };
/** One mark per scheme point: the marker's, else the code check's, else missing. */
export function combineMarks(scheme: KeyPoint[], model: Mark[], calc: AnswerScheme['calc']): Mark[] {
  return scheme.map((p) => model.find((m) => m.id === p.id) ?? calc.find((m) => m.id === p.id) ?? { id: p.id, status: 'missing', studentQuote: null });
}

async function loadAttempt(db: SupabaseClient, id: string): Promise<AttemptRow | null> {
  const r = await db.from('mock_attempts').select('id, student_id, paper, chapter_id, status, items, score, max_score').eq('id', id).limit(1);
  return ((r.data as AttemptRow[] | null) ?? [])[0] ?? null;
}

async function pendingCount(db: SupabaseClient, attemptId: string): Promise<number> {
  const left = await db.from('mock_answers').select('item_id', { count: 'exact', head: true }).eq('attempt_id', attemptId).eq('status', 'pending');
  return left.count ?? 0;
}

/** Mark the pending written answers of a paper being marked, until done or budgetMs is used; returns what is left. */
export async function markPending(attemptId: string, deps: MarkingDeps, budgetMs: number): Promise<{ pending: number }> {
  const { db } = deps;
  const now = deps.now ?? Date.now;
  const judge: ExamJudge = deps.judge ?? ((input, timeLeftMs) => markExamAnswer(input, timeLeftMs, { now }));
  const started = now();
  const a = await loadAttempt(db, attemptId);
  if (!a || a.status !== 'marking') return { pending: await pendingCount(db, attemptId) };
  const items = await loadMockItems(db, a.items.map((x) => x.item));

  const pendingRes = await db.from('mock_answers').select('item_id, part, answer_text, tries, max_marks')
    .eq('attempt_id', a.id).eq('status', 'pending');
  const pending = (pendingRes.data as { item_id: string; part: string; answer_text: string | null; tries: number; max_marks: number }[] | null) ?? [];
  const queue = [...pending];
  const save = (row: { item_id: string; part: string }, v: Record<string, unknown>) =>
    db.from('mock_answers').update(v).eq('attempt_id', a.id).eq('item_id', row.item_id).eq('part', row.part);
  const work = async () => {
    while (queue.length && now() - started < budgetMs) {
      const row = queue.shift()!;
      const it = items.get(row.item_id);
      const sch = it ? answerScheme(it, row.part, row.answer_text) : null;
      if (!sch) {
        await save(row, { status: 'failed', marks_awarded: 0 });
        continue;
      }
      const { question, scheme, concept, calc } = sch;
      let modelMarks: { id: string; status: string; studentQuote: string | null }[] = [];
      let nice: string | null = null;
      if (concept.length) {
        const run = await judge({ question, points: concept, answerText: row.answer_text ?? '' }, budgetMs + CALL_GRACE_MS - (now() - started));
        for (const c of run.calls) {
          await deps.logUsage({
            agent: c.agent, model: c.model, inputTokens: c.inputTokens, outputTokens: c.outputTokens, reasoningTokens: null,
            costInr: Number(c.costInr.toFixed(5)), latencyMs: Math.round(c.latencyMs), usedFallback: c.usedFallback, error: c.error,
          });
        }
        if (!run.ok) {
          // No time to start: the answer simply waits for the next round (not a failed try).
          if (run.noTime) continue;
          const tries = row.tries + 1;
          await save(row, tries >= MAX_TRIES ? { status: 'failed', tries, marks_awarded: 0 } : { tries });
          continue;
        }
        modelMarks = run.marks;
        nice = run.nice;
      }
      const allMarks = combineMarks(scheme, modelMarks, calc);
      await save(row, { status: 'marked', tries: row.tries + 1, marks_awarded: writtenMarks(allMarks, row.max_marks), point_marks: allMarks, nice });
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, work));
  return { pending: await pendingCount(db, a.id) };
}

/**
 * Score + summary + counted, status marking -> done. A paper already done returns its saved score (two finishers at
 * once). null = not being marked, or the save failed.
 */
export async function finishAttempt(attemptId: string, deps: MarkingDeps): Promise<{ score: number; maxScore: number } | null> {
  const { db } = deps;
  const a = await loadAttempt(db, attemptId);
  if (!a) return null;
  if (a.status === 'done') return { score: Number(a.score ?? 0), maxScore: Number(a.max_score ?? 0) };
  if (a.status !== 'marking') return null;
  const result = await computeResult(db, a);
  if (!result) return null;
  const { score, maxScore, summary } = result;
  // counted = the first finished attempt of this paper (chapter written tests: of this chapter).
  let prior = db.from('mock_attempts').select('id', { count: 'exact', head: true })
    .eq('student_id', a.student_id).eq('paper', a.paper).eq('status', 'done');
  if (a.chapter_id) prior = prior.eq('chapter_id', a.chapter_id);
  const priorRes = await prior;
  const upd = await db.from('mock_attempts').update({ status: 'done', score, max_score: maxScore, summary, counted: (priorRes.count ?? 0) === 0 })
    .eq('id', a.id).eq('status', 'marking');
  if (upd.error) return null;
  return { score, maxScore };
}

/** Score, max and summary of an attempt from its saved answers (CODE only). */
async function computeResult(db: SupabaseClient, a: AttemptRow) {
  const items = await loadMockItems(db, a.items.map((x) => x.item));
  const res = await db.from('mock_answers').select('item_id, part, selected_index, answer_text, status, tries, max_marks, marks_awarded, point_marks')
    .eq('attempt_id', a.id);
  if (res.error) return null;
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
  const maxScore = marked.reduce((n, m) => n + m.maxMarks, 0);
  return { score, maxScore, summary };
}

/** Re-judges one answer's saved text (agents/exam-recheck.ts recheckAnswer). null = the model failed. */
export type RecheckFn = (input: { question: string; scheme: KeyPoint[]; answerText: string }) =>
  Promise<{ marks: { id: string; status: string; studentQuote: string | null }[] } | null>;

export type RecheckOutcome =
  | { status: 'rechecked'; marksBefore: number; marksAfter: number }
  | { error: 'already_rechecked' | 'not_written' | 'not_done' | 'try_again' };

/**
 * RE-CHECK one written answer of a finished paper (free, once per answer; scanexam.txt 6.3 step 5). Claims the answer
 * first (rechecked false -> true) so a double tap re-checks once; a model failure gives the claim back (try_again).
 * Numeric points keep their code check; CODE counts (writtenMarks); the old mark is kept in marks_before_recheck; the
 * new mark may go up or down. Then score + summary are recomputed; counted never changes.
 */
export async function recheckWritten(attemptId: string, itemId: string, part: string, deps: MarkingDeps & { recheck: RecheckFn }): Promise<RecheckOutcome> {
  const { db } = deps;
  const a = await loadAttempt(db, attemptId);
  if (!a || a.status !== 'done') return { error: 'not_done' };
  if (!a.items.some((x) => x.item === itemId)) return { error: 'not_written' };
  const it = (await loadMockItems(db, [itemId])).get(itemId);
  if (!it || it.kind === 'mcq' || it.kind === 'ar') return { error: 'not_written' };
  const rowRes = await db.from('mock_answers').select('item_id, part, answer_text, max_marks, marks_awarded, rechecked')
    .eq('attempt_id', a.id).eq('item_id', itemId).eq('part', part).limit(1);
  const row = ((rowRes.data as { item_id: string; part: string; answer_text: string | null; max_marks: number; marks_awarded: number | null; rechecked: boolean }[] | null) ?? [])[0];
  if (!row || tooShortToMark(row.answer_text ?? '')) return { error: 'not_written' };
  if (row.rechecked) return { error: 'already_rechecked' };
  const sch = answerScheme(it, part, row.answer_text);
  if (!sch) return { error: 'not_written' };

  const claim = await db.from('mock_answers').update({ rechecked: true }).eq('attempt_id', a.id).eq('item_id', itemId).eq('part', part)
    .eq('rechecked', false).select('item_id');
  if (claim.error) return { error: 'try_again' };
  if (!(claim.data as unknown[] | null)?.length) return { error: 'already_rechecked' };

  let modelMarks: { id: string; status: string; studentQuote: string | null }[] = [];
  if (sch.concept.length) {
    const r = await deps.recheck({ question: sch.question, scheme: sch.concept, answerText: row.answer_text ?? '' });
    if (!r) {
      await db.from('mock_answers').update({ rechecked: false }).eq('attempt_id', a.id).eq('item_id', itemId).eq('part', part);
      return { error: 'try_again' };
    }
    modelMarks = r.marks;
  }
  const all = combineMarks(sch.scheme, modelMarks, sch.calc);
  const marksBefore = Number(row.marks_awarded ?? 0);
  const marksAfter = writtenMarks(all, row.max_marks);
  // The first marker's praise line may name a point the re-check now finds missing: it is cleared.
  await db.from('mock_answers').update({ status: 'marked', marks_awarded: marksAfter, point_marks: all, nice: null, marks_before_recheck: marksBefore })
    .eq('attempt_id', a.id).eq('item_id', itemId).eq('part', part);
  const result = await computeResult(db, a);
  if (result) {
    await db.from('mock_attempts').update({ score: result.score, max_score: result.maxScore, summary: result.summary }).eq('id', a.id).eq('status', 'done');
  }
  return { status: 'rechecked', marksBefore, marksAfter };
}
