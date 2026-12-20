// "Check a worksheet" job (owner 2026-12-19): runs in the background after the 202 reply, like the one-question check.
// Rs 4 a question, charged per question by runWorksheet only once that question is readable science; at most 3 questions
// (Rs 12). A question whose marking failed after its charge gets its Rs 4 back. The row ends 'done' with a worksheet
// report when at least one question was marked; else the first free stop (no labels / unreadable / turn / not answered).
import { runWorksheet, type WorksheetResult } from '../../agents/homework-worksheet.ts';
import { retrieveContext } from '../../agents/retrieval.ts';
import { aicChat } from '../../shared/aicredits.ts';
import type { Backend } from '../../shared/backend.ts';
import { teacherForSubject } from '../../shared/class-teachers.ts';
import { prismDecide } from '../../shared/prism.ts';
import { chargeTask, refundCharge, type Charge } from '../../shared/wallet.ts';

const FUNCTION_SLUG = 'homework-check';

export async function worksheetJob(o: { id: string; images: string[]; userId: string; client: Backend; admin: Backend['database']; budgetMs: number }): Promise<void> {
  const { id, admin } = o;
  const db = o.client.database;
  const charges = new Map<number, Extract<Charge, { ok: true }>>();
  let lastCharge: Charge | null = null;
  let result: WorksheetResult;
  try {
    result = await runWorksheet(o.images, {
      aic: aicChat,
      decide: prismDecide,
      retrieve: async (q, subject) => {
        const r = await retrieveContext(o.client, { question: q, routerSubject: subject }, { board: 'CBSE', limit: 5 });
        return { status: r.status, hits: r.hits };
      },
      chargeQuestion: async (no) => {
        const c = await chargeTask(db, 'worksheet_check', id); // own receipt line "Worksheet checks" (owner 2026-12-20)
        lastCharge = c;
        if (c.ok) charges.set(no, c);
        return c.ok;
      },
      getScheme: async (key) => {
        const { data } = await admin.from('homework_schemes').select('total_marks,scheme').eq('student_id', o.userId).eq('question_key', key).maybeSingle();
        return data ? { totalMarks: Number(data.total_marks), scheme: data.scheme } : null;
      },
      saveScheme: async (key, scheme) => {
        await admin.from('homework_schemes').upsert({ student_id: o.userId, question_key: key, total_marks: scheme.totalMarks, scheme: scheme.scheme }, { onConflict: 'student_id,question_key', ignoreDuplicates: true });
      },
      budgetMs: o.budgetMs,
    });
  } catch (e) {
    result = { kind: 'failed', error: (e as Error).message.slice(0, 200), quota: false, calls: [] };
  }

  if (result.calls.length) {
    const usage = await db.from('model_usage').insert(result.calls.map((c) => ({
      function_slug: FUNCTION_SLUG, agent: c.agent, model: c.model.slice(0, 60),
      input_tokens: c.inputTokens, output_tokens: c.outputTokens, cost_inr: Number(c.costInr.toFixed(5)),
      latency_ms: Math.round(c.latencyMs), used_fallback: !!c.usedFallback, error: c.error ? c.error.slice(0, 200) : null,
    })));
    if (usage.error) console.error(`${FUNCTION_SLUG}: usage save failed`);
  }

  // refunds: every charged question that was not marked (failed after its charge), or all of them if the job broke
  let balance: number | null = null;
  for (const [no, c] of charges) {
    const r = result.kind === 'worksheet' ? result.results.get(no) : null;
    if (r?.kind !== 'done') balance = await refundCharge(c);
    else balance = balance ?? c.balancePaise;
  }
  const charged = result.kind === 'worksheet' ? [...charges.keys()].filter((no) => result.kind === 'worksheet' && result.results.get(no)?.kind === 'done').length : 0;
  const last = [...charges.values()].pop();
  if (last && balance == null) balance = last.balancePaise;
  const lc = lastCharge as Charge | null;
  const noCredits = lc && !lc.ok && lc.error === 'no_credits' ? lc : null;

  let update: Record<string, unknown>;
  if (result.kind === 'worksheet') {
    const rep = result.report;
    const done = rep.items.filter((x) => x.report);
    const first = done[0]?.report ?? null;
    if (first) {
      const teacher = teacherForSubject(first.subject);
      update = {
        status: 'done', message: null, detail: { worksheet: true, charged },
        subject: first.subject, teacher: teacher.id,
        question: `Worksheet: ${done.map((x) => `Q${x.no}`).join(', ')} · ${done[0].question}`.slice(0, 600),
        total_marks: rep.totalMarks, marks: rep.marks, in_book: first.inBook, report: rep,
      };
    } else {
      // nothing was marked: say why with the first question's note (all free or refunded)
      const why = rep.items.find((x) => x.status !== 'not_checked') ?? rep.items[0];
      const status = why?.status === 'declined' ? 'declined' : why?.status === 'no_credits' ? 'no_credits' : why?.status === 'failed' ? 'failed' : 'no_question';
      update = { status, message: why?.message ?? null, detail: { worksheet: true, ...(noCredits ? { pricePaise: noCredits.pricePaise } : {}), refunded: charges.size > 0 } };
      if (noCredits) balance = noCredits.balancePaise;
    }
  } else if (result.kind === 'unreadable') update = { status: 'unreadable', message: result.reason, detail: { worksheet: true, tip: result.tip, page: result.page } };
  else if (result.kind === 'turn') update = { status: 'turn', detail: { worksheet: true, rotation: result.rotation, page: result.page } };
  else if (result.kind === 'face') update = { status: 'face', detail: { worksheet: true } };
  else if (result.kind === 'no_labels') update = { status: 'no_question', message: 'I could not find Q1, Q2, Q3 on your pages. Write the question number before each answer (Q1, Q2, Q3) and take the photos again. Nothing was charged.', detail: { worksheet: true, noLabels: true } };
  else {
    if (result.quota) console.error(`${FUNCTION_SLUG}: AICREDITS QUOTA / BUDGET USED UP: top up or raise the key budget`);
    console.error(`${FUNCTION_SLUG}: worksheet failed: ${result.error}`);
    update = { status: 'failed', detail: { worksheet: true, refunded: charges.size > 0 } };
  }
  const saved = await admin.from('homework_checks').update({
    ...update, balance_paise: balance, price_paise: charged ? charged * 400 : null, finished_at: new Date().toISOString(),
  }).eq('id', id);
  if (saved.error) {
    console.error(`${FUNCTION_SLUG}: worksheet save failed`);
    for (const [no, c] of charges) if (result.kind === 'worksheet' && result.results.get(no)?.kind === 'done') await refundCharge(c);
  }
}
