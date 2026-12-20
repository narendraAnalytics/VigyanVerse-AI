// Edge Function: "Check my homework" (owner 2026-12-12; design + model bake-off: checkhand.txt). A photo of ONE homework
// answer (question + answer on the page) -> a teacher's report with marks counted by code.
// POST { images: ["data:image/jpeg;base64,...", ...up to 3 pages of ONE answer], marks?: number | null }   -> 202 { id }
//      (the old { image } with one photo still works)
//
//   authenticate -> closed book -> zod -> consent (ai_tutoring) -> limit (reserve_ai_call 'homework_request')
//   -> image checks (type by file signature, size) -> a homework_checks row 'working' (admin client)
//   -> reply 202 at once; the work continues in the background (EdgeRuntime.waitUntil; Free plan wall clock 150 s):
//      agents/homework.ts: read (Haiku 5.5, Muse Ember backup) -> unreadable / turn / face / no question / not
//      science stop FREE -> charge homework_check -> judge + explain -> code checks + marks -> Ember second look at
//      unsure points -> the row becomes 'done' with the report (or 'failed' + refund).
//   The app polls its own row (RLS: read own) until the status is not 'working'.
// The PHOTO IS NEVER STORED (memory only, sent to the models and dropped). Only the photo goes to the models, never the
// student's name, email or id. model_usage gets numbers only.
import { z } from 'zod';
import { MAX_HOMEWORK_PAGES, runHomework, type HomeworkResult } from '../../agents/homework.ts';
import { MAX_WORKSHEET_PAGES } from '../../agents/homework-worksheet.ts';
import { worksheetJob } from './worksheet.ts';
import { retrieveContext } from '../../agents/retrieval.ts';
import { aicChat } from '../../shared/aicredits.ts';
import { adminBackend } from '../../shared/backend.ts';
import { teacherForSubject } from '../../shared/class-teachers.ts';
import { closedBook } from '../../shared/closed-book.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { signatureMatches } from '../../shared/image.ts';
import { prismDecide } from '../../shared/prism.ts';
import { chargeTask, refundCharge, type Charge } from '../../shared/wallet.ts';

const FUNCTION_SLUG = 'homework-check';
const MAX_PER_MINUTE = 3;
const MAX_PER_DAY = 30;
const MAX_COST_INR_PER_DAY = 20;
const MAX_BYTES = 4 * 1024 * 1024;
const JOB_BUDGET_MS = 125_000; // under the 150 s wall clock, with room for the database writes

const DataUrl = z.string().max(Math.ceil((MAX_BYTES * 4) / 3) + 64).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
// images: the pages of ONE answer in order (owner 2026-12-19: up to 3); image: one photo (the app before 2026-12-19)
const Body = z.object({
  images: z.array(DataUrl).min(1).max(MAX_WORKSHEET_PAGES).optional(),
  /** 'worksheet' (owner 2026-12-19): up to 5 photos, up to 3 labelled questions, Rs 4 a question */
  mode: z.enum(['single', 'worksheet']).optional(),
  image: DataUrl.optional(),
  marks: z.number().min(0.5).max(10).multipleOf(0.5).nullable().optional(),
}).refine((b) => !!b.images !== !!b.image, { message: 'images or image' })
  .refine((b) => b.mode === 'worksheet' || (b.images?.length ?? 1) <= MAX_HOMEWORK_PAGES, { message: 'too many pages' });

/** The background-task hook of the Supabase Edge Runtime (absent in tests / Node: the job is awaited instead). */
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

type Status = 'done' | 'unreadable' | 'turn' | 'face' | 'no_question' | 'declined' | 'no_credits' | 'failed';

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await authenticate(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);
  const testLock = await closedBook(user.userId, FUNCTION_SLUG);
  if (testLock) return testLock;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const images = parsed.data.images ?? [parsed.data.image!];
  const studentMarks = parsed.data.marks ?? null;
  const db = user.client.database;

  // the bytes of EVERY page must really be the image type the data URL claims, and not too big
  for (const image of images) {
    const mime = image.slice(5, image.indexOf(';'));
    let bytes: Uint8Array;
    try {
      const bin = atob(image.slice(image.indexOf(',') + 1));
      bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    } catch {
      return json({ error: 'bad_image' }, 400);
    }
    if (bytes.length > MAX_BYTES) return json({ error: 'image_too_large' }, 413);
    if (!signatureMatches(mime, bytes)) return json({ error: 'bad_image' }, 400);
  }

  const consent = await db.rpc('has_consent', { p_student: user.userId, p_consent_type: 'ai_tutoring' });
  if (consent.error) return json({ error: 'consent_check_failed' }, 500);
  if (consent.data !== true) return json({ error: 'consent_required' }, 403);

  const reserved = await db.rpc('reserve_ai_call', {
    p_agent: 'homework_request', p_function: FUNCTION_SLUG,
    p_max_per_minute: MAX_PER_MINUTE, p_max_per_day: MAX_PER_DAY, p_max_cost_inr: MAX_COST_INR_PER_DAY,
  });
  if (reserved.error) return json({ error: 'usage_failed' }, 500);
  if (reserved.data === 'slow_down' || reserved.data === 'daily_limit') return json({ error: reserved.data }, 429);
  if (reserved.data !== 'ok') return json({ error: 'usage_failed' }, 500);

  const admin = adminBackend().database;
  const row = await admin.from('homework_checks').insert([{ student_id: user.userId, status: 'working', marks_asked: studentMarks }]).select('id').limit(1);
  const id = (row.data as { id: string }[] | null)?.[0]?.id;
  if (row.error || !id) return json({ error: 'save_failed' }, 500);

  if (parsed.data.mode === 'worksheet') {
    const job = worksheetJob({ id, images, userId: user.userId, client: user.client, admin, budgetMs: JOB_BUDGET_MS });
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(job);
    else await job;
    return json({ id }, 202);
  }

  const job = (async () => {
    let charge: Charge | null = null;
    let result: HomeworkResult;
    try {
      result = await runHomework(images, studentMarks, {
        aic: aicChat,
        decide: prismDecide,
        retrieve: async (q, subject) => {
          const r = await retrieveContext(user.client, { question: q, routerSubject: subject }, { board: 'CBSE', limit: 5 });
          return { status: r.status, hits: r.hits };
        },
        beforeCharge: async () => {
          charge = await chargeTask(db, 'homework_check', id);
          return charge.ok;
        },
        // one marking scheme per question FOR THIS STUDENT (owner 2026-12-19; never shared across students: security review)
        getScheme: async (key) => {
          const { data } = await admin.from('homework_schemes').select('total_marks,scheme').eq('student_id', user.userId).eq('question_key', key).maybeSingle();
          return data ? { totalMarks: Number(data.total_marks), scheme: data.scheme } : null;
        },
        saveScheme: async (key, scheme) => {
          await admin.from('homework_schemes').upsert({ student_id: user.userId, question_key: key, total_marks: scheme.totalMarks, scheme: scheme.scheme }, { onConflict: 'student_id,question_key', ignoreDuplicates: true });
        },
        budgetMs: JOB_BUDGET_MS,
      });
    } catch (e) {
      result = { kind: 'failed', error: (e as Error).message.slice(0, 200), quota: false, charged: !!charge, calls: [] };
    }

    // cost log: one row per model call, numbers only
    if (result.calls.length) {
      const usage = await db.from('model_usage').insert(result.calls.map((c) => ({
        function_slug: FUNCTION_SLUG, agent: c.agent, model: c.model.slice(0, 60),
        input_tokens: c.inputTokens, output_tokens: c.outputTokens, cost_inr: Number(c.costInr.toFixed(5)),
        latency_ms: Math.round(c.latencyMs), used_fallback: !!c.usedFallback, error: c.error ? c.error.slice(0, 200) : null,
      })));
      if (usage.error) console.error(`${FUNCTION_SLUG}: usage save failed`);
    }

    const paid = charge as Charge | null;
    let status: Status;
    let message: string | null = null;
    let detail: Record<string, unknown> = {};
    let balancePaise: number | null = paid?.ok ? paid.balancePaise : null;
    switch (result.kind) {
      case 'done': status = 'done'; break;
      case 'unreadable': status = 'unreadable'; message = result.reason; detail = { tip: result.tip, ...(result.page ? { page: result.page } : {}) }; break;
      case 'turn': status = 'turn'; detail = { rotation: result.rotation, page: result.page }; break;
      case 'face': status = 'face'; break;
      case 'no_question': status = 'no_question'; break;
      case 'declined': status = 'declined'; message = result.message; detail = { lane: result.lane }; break;
      case 'stopped':
        status = paid && !paid.ok && paid.error === 'no_credits' ? 'no_credits' : 'failed';
        if (paid && !paid.ok && paid.error === 'no_credits') { balancePaise = paid.balancePaise; detail = { pricePaise: paid.pricePaise }; }
        break;
      default:
        status = 'failed';
        if (result.quota) console.error(`${FUNCTION_SLUG}: AICREDITS QUOTA / BUDGET USED UP: top up or raise the key budget`);
        console.error(`${FUNCTION_SLUG}: failed: ${result.error}`);
        if (paid?.ok) balancePaise = await refundCharge(paid);
        detail = { refunded: !!paid?.ok };
    }

    const report = result.kind === 'done' ? result.report : null;
    const teacher = report ? teacherForSubject(report.subject) : null;
    const saved = await admin.from('homework_checks').update({
      status,
      message,
      detail,
      subject: report?.subject ?? null,
      teacher: teacher?.id ?? null,
      question: report ? report.question.slice(0, 600) : null,
      total_marks: report?.totalMarks ?? null,
      marks: report?.marks ?? null,
      in_book: report?.inBook ?? null,
      report,
      balance_paise: balancePaise,
      price_paise: paid?.ok ? paid.pricePaise : null,
      finished_at: new Date().toISOString(),
    }).eq('id', id);
    if (saved.error) {
      console.error(`${FUNCTION_SLUG}: result save failed`);
      if (paid?.ok && status === 'done') await refundCharge(paid); // the student cannot see it: give the money back
    }
  })();

  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(job);
  else await job;

  return json({ id }, 202);
});
