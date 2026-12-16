// Shared mock-exam marking (Scan Exam Paper Task 4): the written-answer marking loop and the finish step, used by the
// mock-exam function (typed papers) and the exam-scan worker (paper mode). The database is a small in-memory fake of the
// PostgREST chains the module uses; the judge is injected.
import { describe, expect, it } from 'vitest';
import { CALL_GRACE_MS, finishAttempt, markPending, recheckWritten, type MarkingDeps } from '../src/shared/mock-marking.ts';

type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>) {
  return {
    tables,
    from(table: string) {
      const filters: [string, 'eq' | 'in', unknown][] = [];
      let op: 'select' | 'update' = 'select';
      let values: Row = {};
      let returning = false;
      let head = false;
      let limitN: number | null = null;
      const run = () => {
        const all = tables[table] ?? [];
        const rows = all.filter((r) => filters.every(([c, k, v]) => (k === 'eq' ? r[c] === v : (v as unknown[]).includes(r[c]))));
        const picked = limitN === null ? rows : rows.slice(0, limitN);
        if (op === 'update') {
          for (const r of picked) Object.assign(r, values);
          return { data: returning ? picked.map((r) => ({ id: r.id })) : null, error: null, count: null };
        }
        return { data: head ? null : picked.map((r) => ({ ...r })), error: null, count: picked.length };
      };
      const chain = {
        select(_cols?: string, opts?: { count?: string; head?: boolean }) {
          if (op === 'update') returning = true;
          head = opts?.head ?? false;
          return chain;
        },
        update(v: Row) { op = 'update'; values = v; return chain; },
        eq(c: string, v: unknown) { filters.push([c, 'eq', v]); return chain; },
        in(c: string, v: unknown[]) { filters.push([c, 'in', v]); return chain; },
        limit(n: number) { limitN = n; return chain; },
        then<T>(ok: (v: ReturnType<typeof run>) => T, bad?: (e: unknown) => T) {
          try { return Promise.resolve(ok(run())); } catch (e) { return bad ? Promise.resolve(bad(e)) : Promise.reject(e); }
        },
      };
      return chain;
    },
  };
}

const CH = { number: 5, title_en: 'Life Processes' };
const point = (id: string, ref?: string) => ({ id, point: `point ${id}`, quote: 'q', page_start: 80, page_end: 80, ref });

function paper(o: { status?: string; answers?: Row[]; others?: Row[] } = {}) {
  const tables: Record<string, Row[]> = {
    mock_attempts: [
      { id: 'a1', student_id: 's1', paper: 'biology', chapter_id: null, status: o.status ?? 'marking', items: [{ n: 1, item: 'mcq1' }, { n: 2, item: 'w3' }] },
      ...(o.others ?? []),
    ],
    mock_items: [
      { id: 'mcq1', chapter_id: 'c5', kind: 'mcq', marks: 1, stem: 'Which?', answer_index: 2, points: null, parts: null, chapters: CH },
      { id: 'w3', chapter_id: 'c5', kind: 'short3', marks: 3, stem: 'Explain respiration.', answer_index: null,
        points: [point('p1', '5.4:p1'), point('p2', '5.4:p2'), point('p3', '5.4:p3')], parts: null, chapters: CH },
    ],
    mock_answers: o.answers ?? [
      { attempt_id: 'a1', item_id: 'mcq1', part: '', selected_index: 2, answer_text: null, status: 'marked', tries: 0, max_marks: 1, marks_awarded: 1, point_marks: null, nice: null },
      { attempt_id: 'a1', item_id: 'w3', part: '', selected_index: null, answer_text: 'Glucose is broken down to release energy.', status: 'pending', tries: 0, max_marks: 3, marks_awarded: null, point_marks: null, nice: null },
    ],
  };
  return fakeDb(tables);
}

type Judge = NonNullable<MarkingDeps['judge']>;
type Out = { failed?: boolean; noTime?: boolean; marks?: { id: string; status: string; studentQuote: string | null }[]; nice?: string | null };
/** A fake examiner (agents/exam-mark.ts shape); timeLeft records the time each call was given. */
const judgeWith = (out: Out, calls: string[] = [], timeLeft: number[] = []): Judge => (async (input, timeLeftMs) => {
  calls.push(input.answerText);
  timeLeft.push(timeLeftMs);
  const call = { agent: 'mock_mark' as const, model: 'anthropic/claude-haiku-5.5', inputTokens: 10, outputTokens: 5, costInr: 0.01, latencyMs: 50, usedFallback: false, error: null };
  if (out.noTime) return { ok: false, noTime: true, calls: [] };
  if (out.failed) return { ok: false, noTime: false, calls: [call] };
  return { ok: true, marks: (out.marks ?? []) as never, nice: out.nice ?? null, calls: [call] };
}) as Judge;

function deps(db: ReturnType<typeof fakeDb>, judge: Judge, extra: Partial<MarkingDeps> = {}) {
  const usage: Row[] = [];
  const d: MarkingDeps = { db: db as unknown as MarkingDeps['db'], judge, logUsage: async (r) => { usage.push(r as unknown as Row); }, ...extra };
  return { d, usage };
}

describe('markPending', () => {
  it('marks pending written answers with the judge and counts by code', async () => {
    const db = paper();
    const calls: string[] = [];
    const { d, usage } = deps(db, judgeWith({
      failed: false, nice: 'Good start.',
      marks: [
        { id: 'p1', status: 'explained', studentQuote: 'Glucose is broken down' },
        { id: 'p2', status: 'explained', studentQuote: 'release energy' },
        { id: 'p3', status: 'missing', studentQuote: null },
      ],
    }, calls));
    const r = await markPending('a1', d, 10_000);
    expect(r).toEqual({ pending: 0 });
    expect(calls).toEqual(['Glucose is broken down to release energy.']);
    const w = db.tables.mock_answers.find((x) => x.item_id === 'w3')!;
    expect(w).toMatchObject({ status: 'marked', marks_awarded: 2, tries: 1, nice: 'Good start.' });
    expect((w.point_marks as { id: string }[]).map((m) => m.id)).toEqual(['p1', 'p2', 'p3']);
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ agent: 'mock_mark', model: 'anthropic/claude-haiku-5.5', inputTokens: 10 });
  });

  it('three failures -> failed, 0', async () => {
    const db = paper();
    db.tables.mock_answers[1].tries = 2;
    const { d } = deps(db, judgeWith({ failed: true, marks: [], nice: null }));
    expect(await markPending('a1', d, 10_000)).toEqual({ pending: 0 });
    expect(db.tables.mock_answers[1]).toMatchObject({ status: 'failed', tries: 3, marks_awarded: 0 });
  });

  it('a failure before the third try stays pending with one more try', async () => {
    const db = paper();
    const { d } = deps(db, judgeWith({ failed: true, marks: [], nice: null }));
    expect(await markPending('a1', d, 10_000)).toEqual({ pending: 1 });
    expect(db.tables.mock_answers[1]).toMatchObject({ status: 'pending', tries: 1 });
  });

  it('no time to start a call: the answer waits, no try is counted', async () => {
    const db = paper();
    const { d } = deps(db, judgeWith({ noTime: true }));
    expect(await markPending('a1', d, 10_000)).toEqual({ pending: 1 });
    expect(db.tables.mock_answers[1]).toMatchObject({ status: 'pending', tries: 0 });
  });

  it('the examiner gets the budget plus the call grace as its time', async () => {
    const db = paper();
    const timeLeft: number[] = [];
    const { d } = deps(db, judgeWith({ marks: [] }, [], timeLeft), { now: () => 1_000 });
    await markPending('a1', d, 19_000);
    expect(timeLeft).toEqual([19_000 + CALL_GRACE_MS]);
  });

  it('budget stops new work', async () => {
    const db = paper();
    const calls: string[] = [];
    let t = 0;
    const { d } = deps(db, judgeWith({ failed: false, marks: [], nice: null }, calls), { now: () => (t += 5_000) });
    expect(await markPending('a1', d, 1_000)).toEqual({ pending: 1 });
    expect(calls).toEqual([]);
  });

  it('only a paper being marked is touched', async () => {
    const db = paper({ status: 'done' });
    const calls: string[] = [];
    const { d } = deps(db, judgeWith({ failed: false, marks: [], nice: null }, calls));
    expect(await markPending('a1', d, 10_000)).toEqual({ pending: 1 });
    expect(calls).toEqual([]);
  });
});

describe('finishAttempt', () => {
  const marked = (): Row[] => [
    { attempt_id: 'a1', item_id: 'mcq1', part: '', selected_index: 2, answer_text: null, status: 'marked', tries: 0, max_marks: 1, marks_awarded: 1, point_marks: null },
    { attempt_id: 'a1', item_id: 'w3', part: '', selected_index: null, answer_text: 'x', status: 'marked', tries: 1, max_marks: 3, marks_awarded: 2,
      point_marks: [{ id: 'p1', status: 'explained' }, { id: 'p2', status: 'explained' }, { id: 'p3', status: 'missing' }] },
  ];

  it('sets done with score, summary and counted for the first finished attempt', async () => {
    const db = paper({ answers: marked() });
    const { d } = deps(db, judgeWith({}));
    expect(await finishAttempt('a1', d)).toEqual({ score: 3, maxScore: 4 });
    const a = db.tables.mock_attempts[0];
    expect(a).toMatchObject({ status: 'done', score: 3, max_score: 4, counted: true });
    expect((a.summary as { weak: { number: number; sections: string[] }[] }).weak).toEqual([]);
  });

  it('finish sets counted only for the first done attempt', async () => {
    const db = paper({ answers: marked(), others: [{ id: 'a0', student_id: 's1', paper: 'biology', chapter_id: null, status: 'done', items: [] }] });
    const { d } = deps(db, judgeWith({}));
    await finishAttempt('a1', d);
    expect(db.tables.mock_attempts[0]).toMatchObject({ status: 'done', counted: false });
  });

  it('chapter tests count per chapter', async () => {
    const db = paper({
      answers: marked(),
      others: [{ id: 'a0', student_id: 's1', paper: 'chapter', chapter_id: 'c6', status: 'done', items: [] }],
    });
    Object.assign(db.tables.mock_attempts[0], { paper: 'chapter', chapter_id: 'c5' });
    const { d } = deps(db, judgeWith({}));
    await finishAttempt('a1', d);
    expect(db.tables.mock_attempts[0]).toMatchObject({ status: 'done', counted: true });
  });

  it('does not finish a paper that is not being marked', async () => {
    const db = paper({ status: 'reading', answers: marked() });
    const { d } = deps(db, judgeWith({}));
    expect(await finishAttempt('a1', d)).toBeNull();
    expect(db.tables.mock_attempts[0].status).toBe('reading');
  });
});

describe('recheckWritten (free, once per written answer)', () => {
  const done = () => {
    const db = paper({
      status: 'done',
      answers: [
        { attempt_id: 'a1', item_id: 'mcq1', part: '', selected_index: 2, answer_text: null, status: 'marked', tries: 0, max_marks: 1, marks_awarded: 1, point_marks: null, nice: null, rechecked: false, marks_before_recheck: null },
        { attempt_id: 'a1', item_id: 'w3', part: '', selected_index: null, answer_text: 'Glucose is broken down to release energy in mitochondria.', status: 'marked', tries: 1, max_marks: 3, marks_awarded: 1,
          point_marks: [{ id: 'p1', status: 'explained' }, { id: 'p2', status: 'missing' }, { id: 'p3', status: 'missing' }], nice: 'Good.', rechecked: false, marks_before_recheck: null },
      ],
    });
    Object.assign(db.tables.mock_attempts[0], { score: 2, max_score: 4, counted: false, summary: {} });
    return db;
  };
  const allExplained = { marks: [
    { id: 'p1', status: 'explained' as const, studentQuote: 'Glucose is broken down' },
    { id: 'p2', status: 'explained' as const, studentQuote: 'release energy' },
    { id: 'p3', status: 'explained' as const, studentQuote: 'in mitochondria' },
  ] };

  it('re-judges, counts by code, keeps the old mark and rescores without touching counted', async () => {
    const db = done();
    const seen: { question: string; answerText: string; scheme: { id: string }[] }[] = [];
    const { d } = deps(db, judgeWith({}));
    const r = await recheckWritten('a1', 'w3', '', { ...d, recheck: async (i) => { seen.push(i); return allExplained; } });
    expect(r).toEqual({ status: 'rechecked', marksBefore: 1, marksAfter: 3 });
    expect(seen[0]).toMatchObject({ question: 'Explain respiration.', answerText: 'Glucose is broken down to release energy in mitochondria.' });
    expect(seen[0].scheme.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(db.tables.mock_answers[1]).toMatchObject({ rechecked: true, marks_before_recheck: 1, marks_awarded: 3, status: 'marked' });
    expect(db.tables.mock_attempts[0]).toMatchObject({ status: 'done', score: 4, max_score: 4, counted: false });
  });

  it('only once', async () => {
    const db = done();
    let n = 0;
    const { d } = deps(db, judgeWith({}));
    const dd = { ...d, recheck: async () => { n++; return allExplained; } };
    await recheckWritten('a1', 'w3', '', dd);
    expect(await recheckWritten('a1', 'w3', '', dd)).toEqual({ error: 'already_rechecked' });
    expect(n).toBe(1);
  });

  it('model failure -> try_again, nothing changed, the re-check stays available', async () => {
    const db = done();
    const { d } = deps(db, judgeWith({}));
    expect(await recheckWritten('a1', 'w3', '', { ...d, recheck: async () => null })).toEqual({ error: 'try_again' });
    expect(db.tables.mock_answers[1]).toMatchObject({ rechecked: false, marks_awarded: 1, marks_before_recheck: null });
    expect(db.tables.mock_attempts[0]).toMatchObject({ score: 2 });
  });

  it('refuses MCQs, blanks and papers not done', async () => {
    const db = done();
    const { d } = deps(db, judgeWith({}));
    const dd = { ...d, recheck: async () => allExplained };
    expect(await recheckWritten('a1', 'mcq1', '', dd)).toEqual({ error: 'not_written' });
    db.tables.mock_answers[1].answer_text = null;
    expect(await recheckWritten('a1', 'w3', '', dd)).toEqual({ error: 'not_written' });
    db.tables.mock_attempts[0].status = 'marking';
    expect(await recheckWritten('a1', 'w3', '', dd)).toEqual({ error: 'not_done' });
  });
});
