// Scan Exam Paper: the QUEUE WORKER (scanexam.txt 6.3, scanexam-plan.md Task 6). Runs every minute (pg_cron -> pg_net ->
// the exam-scan-worker function, which replies at once and runs this in the background). It drains the pgmq queue
// 'exam_scan' through the service_role wrappers exam_scan_read / _archive / _send:
//   {attempt, step:'read', page}  one photographed page -> the page reader (Haiku 5.5, Muse Ember second reader) ->
//                                 mock_scan_pages.transcript (TEXT). When no page is waiting any more -> 'join'.
//   {attempt, step:'join'}        the pages' segments -> answers by question number (exam-scan-join.ts) -> mock_answers
//                                 exactly as the typed hand-in writes them (MCQ / AR marked by CODE) -> 'mark'.
//                                 No question numbers / no readable page -> paper 'failed', FULL refund, photos deleted.
//   {attempt, step:'mark'}        the shared marker (mock-marking.ts) within the time left; more left -> 'mark' again;
//                                 none -> finish (score, summary, counted) and DELETE the photos (Storage API).
// A message is archived when its step is settled; otherwise it reappears after the visibility timeout and is retried.
// A message read more than MAX_MSG_READS times is poison: its page fails / its paper fails with a refund ('gave_up').
// Every run first deletes exam-scans photos older than 24 h (safety net). Models get only the photo / question text /
// scheme points: never names, emails or ids (the student id is used only for database rows).
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { ModelCall } from '../../agents/library.ts';
import { ExamReadError, readExamPage, type ScanSegment } from '../../agents/exam-scan-read.ts';
import type { AicChatFn } from '../../shared/aicredits.ts';
import { joinPages, mcqChoice, type PaperSlot } from '../../shared/exam-scan-join.ts';
import { tooShortToMark, type MockKind } from '../../shared/mock-exams.ts';
import { finishAttempt, markPending, type MarkingDeps } from '../../shared/mock-marking.ts';

export const FUNCTION_SLUG = 'exam-scan-worker';
/** Messages taken at once (pages are read in parallel). */
const BATCH = 4;
/** Seconds a taken message stays hidden: longer than one invocation (Free wall clock 150 s). */
const VISIBILITY_S = 180;
const MAX_PAGE_TRIES = 3;
const MAX_MSG_READS = 5;
/** Hard end of the work, from the start of the run (the platform stops the function at 150 s). */
const WALL_MS = 140_000;
/** A page read is not started with less time than this left. */
const MIN_READ_MS = 30_000;
/** Marking stops starting new answers this long before the hard end (one judge call is ~22 s at most). */
const MARK_RESERVE_MS = 25_000;
const STALE_BATCH = 100;

export interface WorkerStorage {
  download(key: string): Promise<Uint8Array | null>;
  remove(keys: string[]): Promise<boolean>;
}

export interface WorkerDeps {
  db: SupabaseClient;
  storage: WorkerStorage;
  aic: AicChatFn;
  /** The written-answer judge (default: the class-check agent, as typed papers). */
  judge?: MarkingDeps['judge'];
  now(): number;
  /** Stop taking new messages after this long (100 s). */
  budgetMs: number;
}

const Message = z.object({
  attempt: z.string().min(1).max(64),
  step: z.enum(['read', 'join', 'mark']),
  page: z.number().int().min(1).max(40).optional(),
});
type Msg = z.infer<typeof Message>;
interface QueueRow { msg_id: number; read_ct: number; message: unknown }
interface AttemptRow { id: string; student_id: string; status: string; charge_id: number | null; items: { n: number; item: string }[] }
interface ItemRow { id: string; kind: MockKind; marks: number; answer_index: number | null; options: string[] | null; parts: { label: string; marks: number }[] | null }

export async function runWorker(deps: WorkerDeps): Promise<{ handled: number }> {
  const start = deps.now();
  const ctx = { ...deps, wallEnd: start + WALL_MS };
  await removeStale(ctx);
  let handled = 0;
  while (deps.now() - start < deps.budgetMs) {
    const res = await deps.db.rpc('exam_scan_read', { p_qty: BATCH, p_vt: VISIBILITY_S });
    const msgs = (res.data as QueueRow[] | null) ?? [];
    if (res.error || !msgs.length) break;
    await Promise.all(msgs.map((m) => handle(m, ctx)));
    handled += msgs.length;
  }
  return { handled };
}

type Ctx = WorkerDeps & { wallEnd: number };

async function handle(row: QueueRow, ctx: Ctx): Promise<void> {
  const p = Message.safeParse(row.message);
  let settled = true;
  try {
    if (p.success) {
      const poison = row.read_ct > MAX_MSG_READS;
      settled = p.data.step === 'read' ? await readStep(p.data, poison, ctx)
        : p.data.step === 'join' ? await joinStep(p.data, poison, ctx)
        : await markStep(p.data, poison, ctx);
    }
  } catch (e) {
    console.error(`${FUNCTION_SLUG}: ${p.success ? p.data.step : 'bad'} step error: ${(e as Error).message.slice(0, 200)}`);
    settled = false;
  }
  if (settled) await ctx.db.rpc('exam_scan_archive', { p_msg_id: row.msg_id });
}

async function loadAttempt(db: SupabaseClient, id: string): Promise<AttemptRow | null> {
  const r = await db.from('mock_attempts').select('id, student_id, status, charge_id, items').eq('id', id).eq('mode', 'paper').limit(1);
  return ((r.data as AttemptRow[] | null) ?? [])[0] ?? null;
}

async function logCalls(db: SupabaseClient, studentId: string, calls: ModelCall[]): Promise<void> {
  if (!calls.length) return;
  const r = await db.from('model_usage').insert(calls.map((c) => ({
    user_id: studentId, function_slug: FUNCTION_SLUG, agent: c.agent.slice(0, 30), model: c.model ? c.model.slice(0, 60) : null,
    input_tokens: c.inputTokens, output_tokens: c.outputTokens, cost_inr: Number(c.costInr.toFixed(5)),
    latency_ms: Math.round(c.latencyMs), used_fallback: !!c.usedFallback, error: c.error ? c.error.slice(0, 200) : null,
  })));
  if (r.error) console.error(`${FUNCTION_SLUG}: usage save failed`);
}

function toDataUrl(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/jpeg;base64,${btoa(bin)}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// read
// ---------------------------------------------------------------------------------------------------------------------
async function readStep(msg: Msg, poison: boolean, ctx: Ctx): Promise<boolean> {
  const { db } = ctx;
  const a = await loadAttempt(db, msg.attempt);
  if (!a || a.status !== 'reading' || !msg.page) return true;
  const pr = await db.from('mock_scan_pages').select('page_no, storage_key, status, tries').eq('attempt_id', a.id).eq('page_no', msg.page).limit(1);
  const page = ((pr.data as { page_no: number; storage_key: string; status: string; tries: number }[] | null) ?? [])[0];
  if (!page || page.status !== 'waiting') return true; // already read / failed: a repeated job is a no-op
  const savePage = (v: Record<string, unknown>) =>
    db.from('mock_scan_pages').update(v).eq('attempt_id', a.id).eq('page_no', page.page_no).eq('status', 'waiting');
  const failTry = async (): Promise<boolean> => {
    const tries = page.tries + 1;
    const failed = tries >= MAX_PAGE_TRIES || poison;
    await savePage(failed ? { status: 'failed', tries, read_at: new Date().toISOString() } : { tries });
    if (failed) await maybeJoin(a, ctx);
    return failed; // not failed yet: the message reappears and the page is tried again
  };

  if (poison) return failTry();
  const left = ctx.wallEnd - ctx.now();
  if (left < MIN_READ_MS) return false;
  const bytes = await ctx.storage.download(page.storage_key);
  if (!bytes) return failTry();
  try {
    const read = await readExamPage(toDataUrl(bytes), { aic: ctx.aic, budgetMs: Math.min(95_000, left - 5_000), now: ctx.now });
    await logCalls(db, a.student_id, read.calls);
    await savePage({
      status: read.readable ? 'read' : 'failed', tries: page.tries + 1, read_by: read.model.slice(0, 80),
      transcript: read.readable ? read.segments : [], read_at: new Date().toISOString(),
    });
  } catch (e) {
    if (e instanceof ExamReadError) {
      await logCalls(db, a.student_id, e.calls);
      if (e.kind === 'quota') console.error(`${FUNCTION_SLUG}: AI service out of credit (quota)`);
      return failTry();
    }
    throw e;
  }
  await maybeJoin(a, ctx);
  return true;
}

/** No page of the paper is waiting any more -> join it (a duplicate join is a no-op). */
async function maybeJoin(a: AttemptRow, ctx: Ctx): Promise<void> {
  const r = await ctx.db.from('mock_scan_pages').select('page_no', { count: 'exact', head: true }).eq('attempt_id', a.id).eq('status', 'waiting');
  if (!r.error && (r.count ?? 0) === 0) await ctx.db.rpc('exam_scan_send', { p_message: { attempt: a.id, step: 'join' }, p_delay: 0 });
}

// ---------------------------------------------------------------------------------------------------------------------
// join
// ---------------------------------------------------------------------------------------------------------------------
async function joinStep(msg: Msg, poison: boolean, ctx: Ctx): Promise<boolean> {
  const { db } = ctx;
  const a = await loadAttempt(db, msg.attempt);
  if (!a || a.status !== 'reading') return true;
  if (poison) return failPaper(a, 'gave_up', ctx);
  const pr = await db.from('mock_scan_pages').select('page_no, status, transcript').eq('attempt_id', a.id).order('page_no', { ascending: true });
  if (pr.error) return false;
  const pages = (pr.data as { page_no: number; status: string; transcript: ScanSegment[] | null }[] | null) ?? [];
  if (pages.some((p) => p.status === 'waiting')) return true; // the last page read sends join again
  if (!pages.length || pages.every((p) => p.status === 'failed')) return failPaper(a, 'unreadable', ctx);

  const ir = await db.from('mock_items').select('id, kind, marks, answer_index, options, parts').in('id', a.items.map((x) => x.item));
  if (ir.error) return false;
  const items = new Map(((ir.data as ItemRow[] | null) ?? []).map((i) => [i.id, i]));
  const slots: PaperSlot[] = a.items.flatMap(({ n, item }) => {
    const it = items.get(item);
    return it ? [{ n, itemId: item, kind: it.kind, parts: it.kind === 'case' ? (it.parts ?? []).map((p) => p.label) : [] }] : [];
  });
  const joined = joinPages(pages.map((p) => (p.status === 'read' ? p.transcript ?? [] : [])), slots);
  // Owner 2026-12-15: pages photographed with NOTHING written on them (every page read, no handwriting) are marked like
  // blank answers: every question 0, fee kept (like "no pages"). A failed page keeps the refund (it may be our misread).
  const blankPaper = pages.every((p) => p.status === 'read' && !(p.transcript ?? []).length);
  if (joined.labelsFound === 0 && !blankPaper) return failPaper(a, 'no_labels', ctx);

  // One row per question (per part for a case question), exactly as the typed hand-in; blanks score 0 at once.
  const text = new Map(joined.answers.map((x) => [`${x.itemId}|${x.part}`, x.text.trim()]));
  const rows: Record<string, unknown>[] = [];
  for (const { item: id } of a.items) {
    const it = items.get(id);
    if (!it) continue;
    if (it.kind === 'mcq' || it.kind === 'ar') {
      const t = text.get(`${id}|`) ?? '';
      const sel = t && it.options ? mcqChoice(t, it.options) : null;
      rows.push({ attempt_id: a.id, item_id: id, part: '', selected_index: sel, answer_text: t || null, status: 'marked', tries: 0,
        max_marks: it.marks, marks_awarded: sel !== null && sel === it.answer_index ? it.marks : 0, point_marks: null, nice: null });
      continue;
    }
    const parts = it.kind === 'case' ? (it.parts ?? []).map((p) => ({ label: p.label, marks: p.marks })) : [{ label: '', marks: it.marks }];
    for (const part of parts) {
      const t = text.get(`${id}|${part.label}`) ?? '';
      const blank = tooShortToMark(t);
      rows.push({ attempt_id: a.id, item_id: id, part: part.label, selected_index: null, answer_text: t || null,
        status: blank ? 'marked' : 'pending', tries: 0, max_marks: part.marks, marks_awarded: blank ? 0 : null, point_marks: null, nice: null });
    }
  }
  // Claim first (reading -> marking) so a duplicate join never writes twice.
  const claim = await db.from('mock_attempts').update({ status: 'marking', scan_unmatched: joined.unmatched })
    .eq('id', a.id).eq('status', 'reading').select('id');
  if (claim.error) return false;
  if (!(claim.data as unknown[] | null)?.length) return true;
  const saved = await db.from('mock_answers').upsert(rows, { onConflict: 'attempt_id,item_id,part' });
  if (saved.error) {
    await db.from('mock_attempts').update({ status: 'reading', scan_unmatched: null }).eq('id', a.id).eq('status', 'marking');
    return false;
  }
  await db.rpc('exam_scan_send', { p_message: { attempt: a.id, step: 'mark' }, p_delay: 0 });
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// mark
// ---------------------------------------------------------------------------------------------------------------------
async function markStep(msg: Msg, poison: boolean, ctx: Ctx): Promise<boolean> {
  const { db } = ctx;
  const a = await loadAttempt(db, msg.attempt);
  if (!a) return true;
  if (a.status === 'done') {
    await deletePhotos(a, ctx);
    return true;
  }
  if (a.status !== 'marking') return true;
  if (poison) return failPaper(a, 'gave_up', ctx);
  const md: MarkingDeps = {
    db,
    judge: ctx.judge,
    now: ctx.now,
    logUsage: async (u) => {
      await logCalls(db, a.student_id, [{ agent: u.agent, model: u.model ?? '', inputTokens: u.inputTokens, outputTokens: u.outputTokens,
        costInr: u.costInr, latencyMs: u.latencyMs, usedFallback: u.usedFallback, error: u.error ?? undefined }]);
    },
  };
  const budget = ctx.wallEnd - MARK_RESERVE_MS - ctx.now();
  if (budget <= 0) return false;
  const { pending } = await markPending(a.id, md, budget);
  if (pending > 0) {
    await db.rpc('exam_scan_send', { p_message: { attempt: a.id, step: 'mark' }, p_delay: 0 });
    return true;
  }
  const done = await finishAttempt(a.id, md);
  if (!done) return false;
  await deletePhotos(a, ctx);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// failure, photos
// ---------------------------------------------------------------------------------------------------------------------
/** The paper could not be marked: failed + reason, FULL refund (once: refund_charge is idempotent), photos deleted. */
async function failPaper(a: AttemptRow, reason: 'no_labels' | 'unreadable' | 'gave_up', ctx: Ctx): Promise<boolean> {
  const { db } = ctx;
  const claim = await db.from('mock_attempts').update({ status: 'failed', fail_reason: reason })
    .eq('id', a.id).eq('status', a.status).select('id');
  if (claim.error) return false;
  if (!(claim.data as unknown[] | null)?.length) return true;
  if (a.charge_id !== null && a.charge_id !== undefined) {
    const r = await db.rpc('refund_charge', { p_charge_id: a.charge_id, p_amount_paise: null });
    if (r.error) console.error(`${FUNCTION_SLUG}: refund failed for charge ${a.charge_id}`);
  }
  await deletePhotos(a, ctx);
  return true;
}

/** Remove every photo of the attempt from the bucket (SQL deletes are blocked) and note it on the page rows. */
async function deletePhotos(a: AttemptRow, ctx: Ctx): Promise<void> {
  const { db } = ctx;
  const r = await db.rpc('exam_scan_objects', { p_attempt: a.id });
  const names = ((r.data as { name: string }[] | null) ?? []).map((o) => o.name);
  if (names.length && !(await ctx.storage.remove(names))) {
    console.error(`${FUNCTION_SLUG}: photo delete failed for ${a.id}`);
    return;
  }
  await db.from('mock_scan_pages').update({ deleted_at: new Date().toISOString() }).eq('attempt_id', a.id).is('deleted_at', null);
}

/** Safety net: photos older than 24 h, whatever happened to their paper. */
async function removeStale(ctx: Ctx): Promise<void> {
  const { db } = ctx;
  const r = await db.rpc('exam_scan_stale_objects', { p_limit: STALE_BATCH });
  if (r.error) return;
  const names = ((r.data as { name: string }[] | null) ?? []).map((o) => o.name);
  if (!names.length || !(await ctx.storage.remove(names))) return;
  await db.from('mock_scan_pages').update({ deleted_at: new Date().toISOString() }).in('storage_key', names).is('deleted_at', null);
}
