// Scan Exam Paper Task 6: the queue worker (read pages -> join into answers -> mark -> finish, photos deleted, failures
// refunded). Database, queue, storage, AI reader and judge are all fakes.
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeDb, type FakeDb } from './fake-db.ts';
import { runWorker, type WorkerDeps, type WorkerStorage } from '../src/functions/exam-scan-worker/worker.ts';
import type { AicChatFn } from '../src/shared/aicredits.ts';
import type { MarkingDeps } from '../src/shared/mock-marking.ts';

type Row = Record<string, unknown>;
type Msg = { msg_id: number; read_ct: number; message: Row; visible: boolean };

const CH = { number: 5, title_en: 'Life Processes' };
const point = (id: string) => ({ id, point: `point ${id}`, quote: 'q', page_start: 80, page_end: 80, ref: `5.4:${id}` });
const seg = (label: string | null, text: string, continues = false) => ({ label, continues, lines: [{ n: 1, text, unsure: false }], diagram: null });

let db: FakeDb;
let queue: Msg[];
let sent: Row[];
let autoDeliver: boolean;
let objects: Map<string, string>;
let removed: string[];
let aicCalls: string[];
let pageReads: Record<string, unknown>;
let judged: string[];

function setup(o: { status?: string; pages?: Row[]; answers?: Row[]; messages?: Row[]; readCt?: number } = {}) {
  queue = (o.messages ?? []).map((m, i) => ({ msg_id: i + 1, read_ct: o.readCt ?? 1, message: m, visible: true }));
  sent = [];
  autoDeliver = false;
  removed = [];
  aicCalls = [];
  judged = [];
  objects = new Map([['s1/a1/p1.jpg', 'page-1'], ['s1/a1/p2.jpg', 'page-2']]);
  pageReads = {
    'page-1': { readable: true, segments: [seg('1', '(c)'), seg('2', 'Glucose is broken down to release energy.')] },
    'page-2': { readable: true, segments: [seg(null, 'It happens in mitochondria.', true), seg('41', 'Extra answer')] },
  };
  db = fakeDb({
    mock_attempts: [{
      id: 'a1', student_id: 's1', paper: 'biology', chapter_id: null, mode: 'paper', status: o.status ?? 'reading', charge_id: 77,
      items: [{ n: 1, item: 'mcq1' }, { n: 2, item: 'w3' }], score: null, max_score: null, scan_unmatched: null, fail_reason: null,
    }],
    mock_items: [
      { id: 'mcq1', chapter_id: 'c5', kind: 'mcq', marks: 1, stem: 'Which organ?', answer_index: 2, options: ['Lungs', 'Heart', 'Kidney', 'Liver'], points: null, parts: null, chapters: CH },
      { id: 'w3', chapter_id: 'c5', kind: 'short3', marks: 3, stem: 'Explain respiration.', answer_index: null, options: null,
        points: [point('p1'), point('p2'), point('p3')], parts: null, chapters: CH },
    ],
    mock_scan_pages: o.pages ?? [
      { attempt_id: 'a1', page_no: 1, storage_key: 's1/a1/p1.jpg', status: 'waiting', tries: 0, transcript: null, read_by: null, deleted_at: null },
      { attempt_id: 'a1', page_no: 2, storage_key: 's1/a1/p2.jpg', status: 'waiting', tries: 0, transcript: null, read_by: null, deleted_at: null },
    ],
    mock_answers: o.answers ?? [],
    model_usage: [],
  }, {
    exam_scan_read: ({ p_qty }) => {
      const out = queue.filter((m) => m.visible).slice(0, p_qty as number);
      for (const m of out) m.visible = false;
      return out.map((m) => ({ msg_id: m.msg_id, read_ct: m.read_ct, message: m.message }));
    },
    exam_scan_archive: ({ p_msg_id }) => { queue = queue.filter((m) => m.msg_id !== p_msg_id); return true; },
    exam_scan_send: ({ p_message }) => {
      sent.push(p_message as Row);
      const id = 100 + sent.length;
      if (autoDeliver) queue.push({ msg_id: id, read_ct: 1, message: p_message as Row, visible: true });
      return id;
    },
    exam_scan_objects: ({ p_attempt }) => [...objects.keys()].filter((k) => k.split('/')[1] === p_attempt).map((name) => ({ name })),
    exam_scan_stale_objects: () => [],
    refund_charge: () => ({ balance_paise: 1000, refunded_paise: 1000 }),
  });
}

const storage: WorkerStorage = {
  async download(key) { const v = objects.get(key); return v === undefined ? null : new TextEncoder().encode(v); },
  async remove(keys) { for (const k of keys) { objects.delete(k); removed.push(k); } return true; },
};

const aic: AicChatFn = async (model, messages) => {
  const parts = messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
  const img = parts.find((p) => p.type === 'image_url') as { image_url: { url: string } } | undefined;
  const page = img ? atob(img.image_url.url.split(',')[1]) : '?';
  aicCalls.push(page);
  return { content: JSON.stringify(pageReads[page]), model, inputTokens: 100, outputTokens: 50, costInr: 0.1, latencyMs: 500 };
};

const judge: NonNullable<MarkingDeps['judge']> = async (input) => {
  judged.push(input.answerText);
  return {
    ok: true, nice: 'Good.', marks: [
      { id: 'p1', status: 'explained', studentQuote: 'Glucose is broken down' },
      { id: 'p2', status: 'explained', studentQuote: 'release energy' },
      { id: 'p3', status: 'missing', studentQuote: null },
    ],
    calls: [{ agent: 'mock_mark', model: 'anthropic/claude-haiku-5.5', inputTokens: 10, outputTokens: 5, costInr: 0.01, latencyMs: 50, usedFallback: false, error: null }],
  };
};

function deps(extra: Partial<WorkerDeps> = {}): WorkerDeps {
  return { db: db as unknown as WorkerDeps['db'], storage, aic, judge, now: Date.now, budgetMs: 100_000, ...extra };
}

const attempt = () => db.tables.mock_attempts[0];
const page = (n: number) => db.tables.mock_scan_pages.find((p) => p.page_no === n)!;
const refunds = () => db.calls.filter((c) => c.rpc === 'refund_charge');

beforeEach(() => setup());

describe('read step', () => {
  it('read job is idempotent', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'read', page: 1 }] });
    Object.assign(page(1), { status: 'read', transcript: [] });
    const r = await runWorker(deps());
    expect(r.handled).toBe(1);
    expect(aicCalls).toEqual([]);
    expect(queue).toEqual([]);
  });

  it('saves the transcript; the last page read sends join', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'read', page: 1 }] });
    await runWorker(deps());
    expect(page(1)).toMatchObject({ status: 'read', read_by: 'anthropic/claude-haiku-5.5' });
    expect((page(1).transcript as { label: string }[]).map((s) => s.label)).toEqual(['1', '2']);
    expect(sent).toEqual([]);
    setup({ messages: [{ attempt: 'a1', step: 'read', page: 2 }] });
    Object.assign(page(1), { status: 'read', transcript: [] });
    await runWorker(deps());
    expect(sent).toEqual([{ attempt: 'a1', step: 'join' }]);
    expect(db.tables.model_usage.length).toBeGreaterThan(0);
    expect(db.tables.model_usage[0]).toMatchObject({ user_id: 's1', function_slug: 'exam-scan-worker', agent: 'exam_read' });
  });

  it('a page whose photo is missing fails after the third try', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'read', page: 1 }] });
    objects.delete('s1/a1/p1.jpg');
    Object.assign(page(1), { tries: 2 });
    await runWorker(deps());
    expect(page(1)).toMatchObject({ status: 'failed', tries: 3 });
    expect(queue).toEqual([]);
  });
});

describe('join step', () => {
  const readPages = () => {
    Object.assign(page(1), { status: 'read', transcript: (pageReads['page-1'] as { segments: unknown[] }).segments });
    Object.assign(page(2), { status: 'read', transcript: (pageReads['page-2'] as { segments: unknown[] }).segments });
  };

  it('join writes typed-shape answers', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'join' }] });
    readPages();
    await runWorker(deps());
    const mcq = db.tables.mock_answers.find((a) => a.item_id === 'mcq1')!;
    const w3 = db.tables.mock_answers.find((a) => a.item_id === 'w3')!;
    expect(mcq).toMatchObject({ part: '', selected_index: 2, status: 'marked', marks_awarded: 1, max_marks: 1 });
    expect(w3).toMatchObject({ part: '', selected_index: null, status: 'pending', marks_awarded: null, max_marks: 3 });
    expect(w3.answer_text).toContain('Glucose is broken down');
    expect(w3.answer_text).toContain('mitochondria');
    expect(attempt()).toMatchObject({ status: 'marking', scan_unmatched: [{ label: '41', text: 'Extra answer' }] });
    expect(sent).toEqual([{ attempt: 'a1', step: 'mark' }]);
    expect(refunds()).toEqual([]);
  });

  it('no-labels paper fails with refund', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'join' }] });
    Object.assign(page(1), { status: 'read', transcript: [seg(null, 'some text')] });
    Object.assign(page(2), { status: 'read', transcript: [seg(null, 'more text')] });
    await runWorker(deps());
    expect(attempt()).toMatchObject({ status: 'failed', fail_reason: 'no_labels' });
    expect(refunds()).toHaveLength(1);
    expect(refunds()[0].args).toMatchObject({ p_charge_id: 77 });
    expect(removed.sort()).toEqual(['s1/a1/p1.jpg', 's1/a1/p2.jpg']);
    expect(page(1).deleted_at).not.toBeNull();
    expect(db.tables.mock_answers).toEqual([]);
  });

  it('blank pages (read, nothing written) are marked: every answer 0, no refund (owner 2026-12-15)', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'join' }] });
    autoDeliver = true; // the join sends the mark step
    Object.assign(page(1), { status: 'read', transcript: [] });
    Object.assign(page(2), { status: 'read', transcript: [] });
    await runWorker(deps());
    expect(judged).toEqual([]); // nothing goes to the AI examiner
    expect(db.tables.mock_answers.map((a) => [a.item_id, a.status, a.marks_awarded])).toEqual([['mcq1', 'marked', 0], ['w3', 'marked', 0]]);
    expect(attempt()).toMatchObject({ status: 'done', score: 0, max_score: 4 });
    expect(refunds()).toEqual([]);
    expect(objects.size).toBe(0); // photos deleted after marking
  });

  it('blank pages with one unreadable page still fail with a refund (it may be our misread)', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'join' }] });
    Object.assign(page(1), { status: 'read', transcript: [] });
    Object.assign(page(2), { status: 'failed' });
    await runWorker(deps());
    expect(attempt()).toMatchObject({ status: 'failed', fail_reason: 'no_labels' });
    expect(refunds()).toHaveLength(1);
  });

  it('unreadable paper fails with refund', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'join' }, { attempt: 'a1', step: 'join' }] });
    Object.assign(page(1), { status: 'failed' });
    Object.assign(page(2), { status: 'failed' });
    await runWorker(deps());
    expect(attempt()).toMatchObject({ status: 'failed', fail_reason: 'unreadable' });
    expect(refunds()).toHaveLength(1); // the duplicate join message is a no-op
    expect(objects.size).toBe(0);
  });

  it('a join that keeps failing gives up with a refund', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'join' }], readCt: 6 });
    readPages();
    await runWorker(deps());
    expect(attempt()).toMatchObject({ status: 'failed', fail_reason: 'gave_up' });
    expect(refunds()).toHaveLength(1);
  });
});

describe('mark step', () => {
  it('mark then finish deletes photos', async () => {
    setup({
      status: 'marking',
      messages: [{ attempt: 'a1', step: 'mark' }],
      answers: [
        { attempt_id: 'a1', item_id: 'mcq1', part: '', selected_index: 2, answer_text: '(c)', status: 'marked', tries: 0, max_marks: 1, marks_awarded: 1, point_marks: null, nice: null },
        { attempt_id: 'a1', item_id: 'w3', part: '', selected_index: null, answer_text: 'Glucose is broken down to release energy.', status: 'pending', tries: 0, max_marks: 3, marks_awarded: null, point_marks: null, nice: null },
      ],
    });
    await runWorker(deps());
    expect(judged).toEqual(['Glucose is broken down to release energy.']);
    expect(attempt()).toMatchObject({ status: 'done', score: 3, max_score: 4, counted: true });
    expect(objects.size).toBe(0);
    expect(page(1).deleted_at).not.toBeNull();
    expect(queue).toEqual([]);
    expect(db.tables.model_usage.find((u) => u.agent === 'mock_mark')).toMatchObject({ user_id: 's1', function_slug: 'exam-scan-worker' });
  });

  it('the whole paper end to end', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'read', page: 1 }, { attempt: 'a1', step: 'read', page: 2 }] });
    autoDeliver = true;
    await runWorker(deps());
    expect(aicCalls.sort()).toEqual(['page-1', 'page-2']);
    expect(attempt()).toMatchObject({ status: 'done', score: 3 });
    expect(objects.size).toBe(0);
    expect(refunds()).toEqual([]);
  });
});

describe('budget and clean-up', () => {
  it('budget respected', async () => {
    setup({ messages: [{ attempt: 'a1', step: 'read', page: 1 }] });
    let t = 0;
    const r = await runWorker(deps({ now: () => (t += 200_000) }));
    expect(r.handled).toBe(0);
    expect(aicCalls).toEqual([]);
    expect(db.calls.some((c) => c.rpc === 'exam_scan_read')).toBe(false);
  });

  it('every run removes photos older than 24 h', async () => {
    setup();
    db.rpcs.exam_scan_stale_objects = () => [{ name: 's1/a1/p1.jpg' }];
    await runWorker(deps());
    expect(removed).toEqual(['s1/a1/p1.jpg']);
    expect(page(1).deleted_at).not.toBeNull();
    expect(page(2).deleted_at).toBeNull();
  });
});

describe('HTTP', () => {
  it('wrong secret -> 401', async () => {
    process.env.EXAM_SCAN_WORKER_SECRET = 'right-secret-123456';
    const { default: handler } = await import('../src/functions/exam-scan-worker/index.ts');
    const bad = await handler(new Request('http://x/exam-scan-worker', { method: 'POST', headers: { 'x-worker-secret': 'nope' } }));
    expect(bad.status).toBe(401);
    const none = await handler(new Request('http://x/exam-scan-worker', { method: 'POST' }));
    expect(none.status).toBe(401);
  });
});
