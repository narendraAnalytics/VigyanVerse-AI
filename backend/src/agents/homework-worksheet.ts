// "Check a worksheet" (owner 2026-12-19): up to 5 photos with SEVERAL questions labelled Q1, Q2, Q3 ... Rs 4 a question,
// at most 3 questions (Rs 12). The pages are read side by side (worksheet reader: every line says which question it
// belongs to), CODE splits them into questions (a line without a label carries on the question above it, also across
// pages), then each of the FIRST 3 questions found is marked by the normal homework marker (runHomework with its pages
// already read), each charging its own Rs 4 only once it is known to be readable science. Questions after the 3rd are
// never checked or charged ("not_checked"); a question with no answer written is free ("not_answered"). No Q labels at
// all -> stop, free. Only photos, question text and NCERT passages go to the models (never names / emails / ids).
import { z } from 'zod';
import { extractJson } from './kit.ts';
import type { ModelCall } from './library.ts';
import { AIC_MODELS, AicError } from '../shared/aicredits.ts';
import { READ_SYSTEM, runHomework, type HomeworkDeps, type HomeworkRead, type HomeworkReport, type HomeworkResult } from './homework.ts';

export const MAX_WORKSHEET_PAGES = 5;
export const MAX_WORKSHEET_QUESTIONS = 3;

const bool = z.boolean().catch(false);
const qNo = z.coerce.number().int().positive().max(99).nullable().catch(null).default(null);
const WsLine = z.object({ n: z.coerce.number().int(), text: z.string().catch(''), isQuestion: bool.default(false), struck: bool.default(false), unsure: bool.default(false), q: qNo });
const WsLabel = z.object({ id: z.string(), text: z.string().catch(''), pointsTo: z.string().catch(''), unsure: bool.default(false), q: qNo });
const WsOk = z.object({
  readable: z.literal(true),
  photo: z.object({
    rotation: z.coerce.number().catch(0).default(0), blur: z.string().catch('none').default('none'), light: z.string().catch('good').default('good'),
    angle: z.string().catch('straight').default('straight'), handwriting: z.string().catch('average').default('average'),
    cutOff: bool.default(false), face: bool.default(false), otherWorkOnPage: bool.default(false),
  }).catch({ rotation: 0, blur: 'none', light: 'good', angle: 'straight', handwriting: 'average', cutOff: false, face: false, otherWorkOnPage: false }),
  subject: z.enum(['physics', 'chemistry', 'biology', 'other', 'unknown']).catch('unknown'),
  questions: z.array(z.object({
    q: z.coerce.number().int().positive().max(99), text: z.string().catch(''), marks: z.coerce.number().positive().max(10).nullable().catch(null).default(null),
    // EACH question's own subject (owner 2026-12-20: a worksheet mixes subjects; the page's one subject made all of them Biology)
    subject: z.enum(['physics', 'chemistry', 'biology', 'other', 'unknown']).catch('unknown').default('unknown'),
  })).catch([]).default([]),
  lines: z.array(WsLine).min(1),
  diagram: z.object({ present: bool.default(false), drawing: z.string().catch(''), labels: z.array(WsLabel).catch([]).default([]) })
    .catch({ present: false, drawing: '', labels: [] }).default({ present: false, drawing: '', labels: [] }),
});
const WsBad = z.object({ readable: z.literal(false), reason: z.string().catch(''), retakeTip: z.string().catch('') });
const WsOut = z.union([WsOk, WsBad]);
export type WorksheetPage = z.infer<typeof WsOk>;

export const WORKSHEET_RULES = `WORKSHEET MODE (this overrides "read only this one homework question"): this page is part of a WORKSHEET that can hold
SEVERAL questions with their answers, labelled by the student like "Q1", "Q.2", "3)", "Ans 2". Read EVERY question and answer on the page,
also printed question text. Still ignore the facing page and doodles.
- On EACH line set "q" to the question number of a label written at the START of that line ("Q2 ..." -> 2), else null (the line carries
  on the question above it, also from the page before). Never guess a number that is not written.
- Numbered POINTS inside an answer ("1. It makes bile.", "2. It stores glycogen.", "(i)", "a)") are NOT question labels: "q" = null.
  Only a label in front of a QUESTION (or "Q2" / "Ans 2") gives "q".
- "questions": one entry per question number seen on this page with its question text as written (join its lines; "" if only the
  answer is here), its marks if written ("(3 marks)" -> 3, else null) and ITS OWN "subject" (same rule as above, decided for
  THAT question alone: one worksheet can mix physics, chemistry and biology, e.g. saliva -> biology, carbon bonds -> chemistry,
  satellites / current -> physics). The top-level "subject" = the first question's.
- A diagram label: "q" = the question number of the answer it belongs to.
- "question" and "marksOnPage" are not needed here.
Reply with ONLY one JSON object, no markdown:
{"readable":true,"photo":{...as above...},"subject":"physics",
 "questions":[{"q":1,"text":"...","marks":3,"subject":"biology"},{"q":2,"text":"...","marks":2,"subject":"chemistry"}],
 "lines":[{"n":1,"text":"...","isQuestion":true,"struck":false,"unsure":false,"q":1}],
 "diagram":{"present":false,"drawing":"","labels":[{"id":"L1","text":"...","pointsTo":"...","unsure":false,"q":2}]}}`;

export function worksheetReadMessages(image: string, page: number, of: number) {
  return [
    { role: 'system' as const, content: `${READ_SYSTEM}\n\n${WORKSHEET_RULES}` },
    { role: 'user' as const, content: [{ type: 'text' as const, text: `Read this worksheet page (page ${page} of ${of}). JSON only.` }, { type: 'image_url' as const, image_url: { url: image } }] },
  ];
}

export interface SheetQuestion {
  no: number;
  question: string;
  marksOnPage: number | null;
  answered: boolean;
  /** 0-based photo indexes this question is on */
  pageIdx: number[];
  read: HomeworkRead;
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A line that starts with a "Q" / "Ques" / "Question" / "Ans" label ("Q2", "Q.2", "Ans 2", "(Q3)"), as written by the student. */
export const Q_STYLE_LABEL = /^\s*\(?\s*(?:q(?:ues(?:tion)?)?|ans(?:wer)?)\s*(?:no\.?\s*)?[.:\-]?\s*(\d{1,2})(?!\d)/i;
const qStyleNo = (text: string) => { const m = Q_STYLE_LABEL.exec(text); return m ? Number(m[1]) : null; };

/** CODE: the read pages -> questions in the order they first appear (a line without a label carries on the one above).
 *  The reader's "q" alone never starts a question (owner 2026-12-20: students label "Q1" OR plain "1."): a "Q2" / "Ans 2"
 *  line always does; a plain "2." line only when it is question text AND number 2 has not started a question yet.
 *  So numbered answer points ("1. It makes bile", "2. It stores glycogen") stay inside their answer. */
export function splitWorksheet(pages: WorksheetPage[]): { questions: SheetQuestion[]; labelsFound: number } {
  const byNo = new Map<number, { lines: (HomeworkRead['lines'][number])[]; labels: HomeworkRead['diagram']['labels']; drawing: string[]; pageIdx: Set<number>; text: string; marks: number | null; subject: string }>();
  const order: number[] = [];
  let cur: number | null = null;
  let labelsFound = 0;
  // a question's subject comes ONLY from its own entry in the reader's list, never from the page (the page has one subject
  // for all its questions); none -> 'unknown', so the textbook search looks in all three books and decides
  const slot = (no: number) => {
    if (!byNo.has(no)) { byNo.set(no, { lines: [], labels: [], drawing: [], pageIdx: new Set(), text: '', marks: null, subject: 'unknown' }); order.push(no); }
    return byNo.get(no)!;
  };
  const startsQuestion = (l: WorksheetPage['lines'][number]) =>
    l.q != null && (qStyleNo(l.text) === l.q || (l.isQuestion && !byNo.has(l.q)));
  pages.forEach((p, i) => {
    let lastOnPage: number | null = cur;
    for (const l of [...p.lines].sort((a, b) => a.n - b.n)) {
      if (startsQuestion(l)) { cur = l.q as number; labelsFound++; }
      if (cur == null) continue; // writing before the first label (a name, a date): not part of any answer
      const s = slot(cur);
      s.lines.push({ n: s.lines.length + 1, text: l.text, isQuestion: l.isQuestion, struck: l.struck, unsure: l.unsure, page: i + 1 });
      s.pageIdx.add(i);
      lastOnPage = cur;
    }
    // the reader's question list only adds text / marks to a question a line really started (a numbered answer point
    // listed there as a "question" makes no new question)
    for (const e of p.questions) {
      const s = byNo.get(e.q);
      if (!s) continue;
      const asked = norm(s.lines.filter((l) => l.isQuestion).map((l) => l.text).join(' '));
      const head = norm(e.text).split(' ').slice(0, 4).join(' ');
      if (asked && head && !asked.includes(head)) continue; // e.g. "It stores glycogen." listed as question 2
      if (!s.text && e.text.trim()) s.text = e.text.trim();
      if (s.marks == null && e.marks != null) s.marks = e.marks;
      if (s.subject === 'unknown' && e.subject !== 'unknown') s.subject = e.subject;
    }
    for (const lb of p.diagram.labels) {
      const no = lb.q != null && byNo.has(lb.q) ? lb.q : lastOnPage;
      if (no == null) continue;
      const s = slot(no);
      s.labels.push({ id: `L${s.labels.length + 1}`, text: lb.text, pointsTo: lb.pointsTo, unsure: lb.unsure, page: i + 1 });
      s.pageIdx.add(i);
    }
    if (p.diagram.present && p.diagram.drawing && lastOnPage != null) slot(lastOnPage).drawing.push(p.diagram.drawing);
  });
  const photo = { rotation: 0, blur: 'none', light: 'good', angle: 'straight', handwriting: 'average', cutOff: pages.some((p) => p.photo.cutOff), face: false, otherWorkOnPage: false };
  const questions = order.map((no): SheetQuestion => {
    const s = byNo.get(no)!;
    const qLines = s.lines.filter((l) => l.isQuestion).map((l) => l.text).join(' ');
    const question = (s.text || qLines).trim();
    const answered = s.lines.some((l) => !l.isQuestion && !l.struck && l.text.trim()) || s.labels.length > 0;
    const subject = (['physics', 'chemistry', 'biology', 'other'] as const).find((x) => x === s.subject) ?? 'unknown';
    return {
      no, question, marksOnPage: s.marks, answered, pageIdx: [...s.pageIdx].sort((a, b) => a - b),
      read: {
        readable: true, photo, subject, question, marksOnPage: s.marks,
        // the question text from the entry, so the marker never takes it for an answer line when no line was marked
        lines: s.lines.length ? s.lines : [{ n: 1, text: question, isQuestion: true, struck: false, unsure: false, page: 1 }],
        diagram: { present: s.labels.length > 0 || s.drawing.length > 0, drawing: s.drawing.join(' '), labels: s.labels },
      },
    };
  });
  return { questions, labelsFound };
}

export type WsStatus = 'done' | 'not_answered' | 'not_checked' | 'declined' | 'no_question' | 'no_credits' | 'failed';
export interface WorksheetItem { no: number; question: string; status: WsStatus; message: string | null; pages: number[]; report: HomeworkReport | null }
export interface WorksheetReport {
  kind: 'worksheet';
  pages: number;
  found: number;
  answered: number;
  checked: number;
  marks: number;
  totalMarks: number;
  items: WorksheetItem[];
}

export type WorksheetResult =
  | { kind: 'unreadable'; reason: string; tip: string; page: number; calls: ModelCall[] }
  | { kind: 'turn'; rotation: number; page: number; calls: ModelCall[] }
  | { kind: 'face'; calls: ModelCall[] }
  | { kind: 'no_labels'; calls: ModelCall[] }
  | { kind: 'failed'; error: string; quota: boolean; calls: ModelCall[] }
  | { kind: 'worksheet'; report: WorksheetReport; results: Map<number, HomeworkResult>; calls: ModelCall[] };

export interface WorksheetDeps extends Omit<HomeworkDeps, 'beforeCharge'> {
  /** charge Rs 4 for question `no` (called only once it is readable science); false = not charged (no credits) */
  chargeQuestion(no: number): Promise<boolean>;
}

const READ_MAIN = { maxTokens: 6000, reasoningEffort: 'low' as const };

export async function runWorksheet(images: string[], deps: WorksheetDeps): Promise<WorksheetResult> {
  const imgs = images.slice(0, MAX_WORKSHEET_PAGES);
  const now = deps.now ?? Date.now;
  const start = now();
  const budget = deps.budgetMs ?? 125_000;
  const left = () => budget - (now() - start);
  const calls: ModelCall[] = [];
  let quota = false;

  // 1. READ every page (at most 3 at a time: the AI service limits parallel calls); Haiku, else Muse Ember
  async function readPage(i: number): Promise<{ value: z.infer<typeof WsOut>; model: string } | { error: string }> {
    let lastError = '';
    for (const t of [{ model: AIC_MODELS.homeworkMain, main: true }, { model: AIC_MODELS.homeworkBackup, main: false }]) {
      const timeoutMs = Math.min(t.main ? 45_000 : 60_000, left() - 2000);
      if (timeoutMs < 5000) break;
      try {
        const r = await deps.aic(t.model, worksheetReadMessages(imgs[i], i + 1, imgs.length), t.main ? { ...READ_MAIN, timeoutMs, temperature: 0, json: true } : { maxTokens: 14_000, timeoutMs, temperature: 0 });
        let v: z.infer<typeof WsOut> | null = null;
        try { const p = WsOut.safeParse(extractJson(r.content)); v = p.success ? p.data : null; } catch { v = null; }
        calls.push({ agent: 'homework_read', model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costInr: r.costInr, latencyMs: r.latencyMs, usedFallback: !t.main, error: v ? undefined : 'unusable reply' });
        if (v) return { value: v, model: r.model };
        lastError += ` | ${t.model}: unusable reply`;
      } catch (e) {
        if (e instanceof AicError && e.kind === 'quota') quota = true;
        lastError += ` | ${t.model}: ${(e as Error).message}`;
        calls.push({ agent: 'homework_read', model: t.model, inputTokens: 0, outputTokens: 0, costInr: 0, latencyMs: 0, usedFallback: !t.main, error: (e as Error).message.slice(0, 120) });
      }
    }
    return { error: lastError.slice(3, 280) || 'no time left' };
  }
  const reads: Awaited<ReturnType<typeof readPage>>[] = new Array(imgs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, imgs.length) }, async () => {
    while (next < imgs.length) { const i = next++; reads[i] = await readPage(i); }
  }));
  const pages: WorksheetPage[] = [];
  for (let i = 0; i < reads.length; i++) {
    const r = reads[i];
    if ('error' in r) return { kind: 'failed', error: r.error, quota, calls };
    const p = r.value;
    if (!p.readable) return { kind: 'unreadable', reason: `Page ${i + 1}: ${p.reason}`.trim(), tip: p.retakeTip, page: i + 1, calls };
    const rotation = ((Math.round(p.photo.rotation / 90) * 90) % 360 + 360) % 360;
    if (rotation !== 0) return { kind: 'turn', rotation, page: i + 1, calls };
    if (p.photo.face) return { kind: 'face', calls };
    pages.push(p);
  }
  const readModel = (reads[0] as { model: string }).model;

  // 2. CODE: split into questions, count, keep the first MAX_WORKSHEET_QUESTIONS
  const { questions, labelsFound } = splitWorksheet(pages);
  if (!labelsFound || !questions.length) return { kind: 'no_labels', calls };
  const firstN = questions.slice(0, MAX_WORKSHEET_QUESTIONS);

  // 3. each answered question of the first 3: the normal marker, side by side, its own Rs 4 charge
  const results = new Map<number, HomeworkResult>();
  await Promise.all(firstN.filter((q) => q.answered).map(async (q) => {
    const r = await runHomework(q.pageIdx.map((i) => imgs[i]), null, {
      ...deps,
      beforeCharge: () => deps.chargeQuestion(q.no),
      budgetMs: Math.max(10_000, left()),
    }, { read: q.read, model: readModel });
    results.set(q.no, r);
    calls.push(...r.calls);
  }));

  const items: WorksheetItem[] = questions.map((q, i) => {
    const pagesOf = q.pageIdx.map((x) => x + 1);
    if (i >= MAX_WORKSHEET_QUESTIONS) return { no: q.no, question: q.question.slice(0, 600), status: 'not_checked', message: `Only ${MAX_WORKSHEET_QUESTIONS} questions are checked in one worksheet, so Q${q.no} was not checked or charged. Check it on its own with Check my homework.`, pages: pagesOf, report: null };
    if (!q.answered) return { no: q.no, question: q.question.slice(0, 600), status: 'not_answered', message: `No answer is written for Q${q.no}, so it was not charged.`, pages: pagesOf, report: null };
    const r = results.get(q.no)!;
    const base = { no: q.no, question: q.question.slice(0, 600), pages: pagesOf };
    switch (r.kind) {
      case 'done': return { ...base, status: 'done', message: null, report: r.report };
      case 'declined': return { ...base, status: 'declined', message: r.message, report: null };
      case 'no_question': return { ...base, status: 'no_question', message: `I could not find the question for Q${q.no}. Write the question (or its number) above the answer. Not charged.`, report: null };
      case 'stopped': return { ...base, status: 'no_credits', message: `Not enough credits to check Q${q.no}. Top up and check it on its own. Not charged.`, report: null };
      default: return { ...base, status: 'failed', message: `Q${q.no} could not be checked. ${r.kind === 'failed' && r.charged ? 'Its Rs 4 is refunded.' : 'Not charged.'}`, report: null };
    }
  });
  const done = items.filter((x) => x.report);
  const report: WorksheetReport = {
    kind: 'worksheet', pages: imgs.length, found: questions.length,
    // only among the questions that are checked (the first 3): "4 found · 3 answered · 3 checked" (owner 2026-12-20)
    answered: questions.slice(0, MAX_WORKSHEET_QUESTIONS).filter((q) => q.answered).length,
    checked: done.length,
    marks: done.reduce((s, x) => s + x.report!.marks, 0),
    totalMarks: done.reduce((s, x) => s + x.report!.totalMarks, 0),
    items,
  };
  return { kind: 'worksheet', report, results, calls };
}
