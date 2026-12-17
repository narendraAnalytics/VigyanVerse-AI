// Mock exams: the examiner that marks one written answer (agents/exam-mark.ts). Haiku 5.5 first, Sarvam 105B backup
// with the same prompt; CODE drops quotes that are not the student's words. Both model calls are faked.
import { describe, expect, it } from 'vitest';
import { examMarkMessages, markExamAnswer, MIN_CALL_MS, type ExamMarkDeps } from '../src/agents/exam-mark.ts';
import type { AicChatFn } from '../src/shared/aicredits.ts';
import { writtenMarks } from '../src/shared/mock-exams.ts';

const points = [
  { id: 'p1', point: 'Catenation is the ability of carbon to bond with other carbon atoms.', quote: 'q1', page_start: 62, page_end: 62 },
  { id: 'p2', point: 'The carbon-carbon bond is very strong and hence stable.', quote: 'q2', page_start: 62, page_end: 62 },
];
const answerText = 'Catenation is the ability of carbon atoms to bond with other carbon atoms.\nC-C bonds are strong because carbon atoms are small.';
const input = { question: 'Name this property of carbon. Why are there so many compounds?', points, answerText };
const good = {
  marks: [
    { id: 'p1', status: 'explained', studentQuote: 'Catenation is the ability of carbon atoms to bond with other carbon atoms' },
    { id: 'p2', status: 'explained', studentQuote: 'C-C bonds are strong because carbon atoms are small' },
  ],
  nice: 'You named catenation and gave a good reason.',
};

const aicReturning = (content: unknown, seen: unknown[] = []): AicChatFn => async (model, messages, opts) => {
  seen.push({ model, messages, opts });
  return { content: typeof content === 'string' ? content : JSON.stringify(content), model, inputTokens: 400, outputTokens: 90, costInr: 0.02, latencyMs: 4000 };
};
const aicDown: AicChatFn = async () => { throw new Error('timeout'); };
const sarvamReturning = (content: unknown, seen: unknown[] = []) => (async (task: string, messages: unknown, overrides: unknown) => {
  seen.push({ task, messages, overrides });
  return { content: JSON.stringify(content), model: 'sarvam-105b', usedFallback: false, inputTokens: 300, outputTokens: 60, costInr: 0.01, latencyMs: 2000 };
}) as unknown as NonNullable<ExamMarkDeps['sarvam']>;

describe('examMarkMessages', () => {
  it('sends the question, the scheme points and the fenced answer; the examiner rules are in the system prompt', () => {
    const [sys, user] = examMarkMessages(input);
    expect(sys.content).toMatch(/Judge each key point by what the QUESTION asks/);
    expect(sys.content).toMatch(/more precise fact or extra correct detail is NOT wrong/);
    expect(user.content).toContain('p2: The carbon-carbon bond is very strong and hence stable.');
    expect(user.content).toContain('"""\nCatenation is');
    expect(user.content).not.toContain('q1'); // the textbook quote is not sent
  });
});

describe('partial credit (owner 2026-12-16)', () => {
  it('the rules explain "partial" = half a mark for a true but incomplete point, never for a science error', () => {
    const [sys] = examMarkMessages(input);
    expect(sys.content).toContain('"partial" (half a mark)');
    expect(sys.content).toContain('"partial" for a science error about this idea (that is "wrong")');
    expect(sys.content).toContain('the reason the answer gives is false, the point is "wrong"');
    expect(sys.content).toContain('a wrong formula, a wrong or unbalanced equation');
    expect(sys.content).toContain('When unsure between "explained" and "partial", choose "explained"');
  });

  it('a partial point keeps its quote and counts ½; the praise line stays', async () => {
    const out = { marks: [
      { id: 'p1', status: 'partial', studentQuote: 'Catenation is the ability of carbon atoms to bond with other carbon atoms', lacks: '  long   chains ' },
      { id: 'p2', status: 'missing', studentQuote: null },
    ], nice: 'You named catenation.' };
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning(out), sarvam: sarvamReturning({}) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.marks.map((m) => m.status)).toEqual(['partial', 'missing']);
    expect(r.marks[0].studentQuote).toMatch(/^Catenation/);
    expect(r.marks[0].lacks).toBe('long chains');
    expect(writtenMarks(r.marks, 2)).toBe(0.5);
    expect(r.nice).toBe('You named catenation.');
  });

  it('a partial point that names nothing left out is a full mark (explained)', async () => {
    const out = { marks: [
      { id: 'p1', status: 'partial', studentQuote: 'Catenation is the ability of carbon atoms to bond with other carbon atoms', lacks: '  ' },
      { id: 'p2', status: 'partial', studentQuote: 'C-C bonds are strong because carbon atoms are small' },
    ], nice: 'Good.' };
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning(out), sarvam: sarvamReturning({}) });
    expect(r.ok && r.marks.map((m) => m.status)).toEqual(['explained', 'explained']);
    expect(r.ok && r.marks.every((m) => m.lacks === undefined)).toBe(true);
  });

  it('a partial whose "lacks" argues in more than 12 words is a full mark (benefit of the doubt)', async () => {
    const long = 'a statement that the arrow sits between the reactants and the products to show their change';
    const out = { marks: [
      { id: 'p1', status: 'partial', studentQuote: 'Catenation is the ability of carbon atoms to bond with other carbon atoms', lacks: long },
      { id: 'p2', status: 'partial', studentQuote: 'C-C bonds are strong because carbon atoms are small', lacks: 'that the bond is stable' },
    ], nice: 'Good.' };
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning(out), sarvam: sarvamReturning({}) });
    expect(r.ok && r.marks.map((m) => m.status)).toEqual(['explained', 'partial']);
    expect(r.ok && writtenMarks(r.marks, 2)).toBe(1.5);
  });

  it('a partial point whose quote is not the student words becomes missing (0)', async () => {
    const out = { marks: [{ id: 'p1', status: 'partial', studentQuote: 'carbon makes chains' }, { id: 'p2', status: 'missing' }], nice: 'Nice.' };
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning(out), sarvam: sarvamReturning({}) });
    expect(r.ok && r.marks.map((m) => m.status)).toEqual(['missing', 'missing']);
    expect(r.ok && r.nice).toBeNull();
  });
});

describe('markExamAnswer', () => {
  it('Haiku marks; the quotes are the student\'s words; the praise is kept', async () => {
    const seen: { model: string; opts: { timeoutMs: number } }[] = [];
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning(good, seen), sarvam: sarvamReturning({}) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.marks.map((m) => m.status)).toEqual(['explained', 'explained']);
    expect(r.nice).toBe('You named catenation and gave a good reason.');
    expect(seen[0].model).toBe('anthropic/claude-haiku-5.5');
    expect(seen[0].opts.timeoutMs).toBe(15_000);
    expect(r.calls).toEqual([expect.objectContaining({ agent: 'mock_mark', usedFallback: false, error: null })]);
  });

  it('a quote that is not in the answer becomes missing (also for "wrong")', async () => {
    const out = { marks: [
      { id: 'p1', status: 'explained', studentQuote: 'carbon makes long chains' },
      { id: 'p2', status: 'wrong', studentQuote: 'ionic bonds' },
    ], nice: 'Nice.' };
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning(out), sarvam: sarvamReturning({}) });
    expect(r.ok && r.marks).toEqual([
      { id: 'p1', status: 'missing', studentQuote: null },
      { id: 'p2', status: 'missing', studentQuote: null },
    ]);
    expect(r.ok && r.nice).toBeNull(); // nothing really explained: no praise line
  });

  it('a point the model left out is missing', async () => {
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning({ marks: [good.marks[0]], nice: 'Good.' }), sarvam: sarvamReturning({}) });
    expect(r.ok && r.marks.map((m) => m.status)).toEqual(['explained', 'missing']);
  });

  it('Haiku down -> Sarvam 105B with the same messages and the time left', async () => {
    const seen: { task: string; messages: unknown; overrides: { budgetMs: number } }[] = [];
    let t = 0;
    const r = await markExamAnswer(input, 28_000, { aic: aicDown, sarvam: sarvamReturning(good, seen), now: () => (t += 3_000) });
    expect(r.ok).toBe(true);
    expect(seen[0].task).toBe('exam_mark');
    expect(seen[0].messages).toEqual(examMarkMessages(input));
    // the clock reads: start 3 s, Haiku error 6 s, before Sarvam 9 s -> 6 s used
    expect(seen[0].overrides.budgetMs).toBe(28_000 - 6_000 - 500);
    expect(r.calls.map((c) => [c.usedFallback, c.error === null])).toEqual([[false, false], [true, true]]);
  });

  it('Haiku replies with junk -> Sarvam', async () => {
    const r = await markExamAnswer(input, 28_000, { aic: aicReturning('sorry'), sarvam: sarvamReturning(good) });
    expect(r.ok).toBe(true);
    expect(r.calls[0].error).toBe('mock_mark: invalid output');
  });

  it('both fail -> not ok (a try is counted by the caller)', async () => {
    const r = await markExamAnswer(input, 28_000, { aic: aicDown, sarvam: sarvamReturning('nope') });
    expect(r).toMatchObject({ ok: false, noTime: false });
  });

  it('no Sarvam call when Haiku used up the time', async () => {
    const seen: unknown[] = [];
    let t = 0;
    const r = await markExamAnswer(input, 10_000, { aic: aicDown, sarvam: sarvamReturning(good, seen), now: () => (t += 6_000) });
    expect(r).toMatchObject({ ok: false, noTime: false });
    expect(seen).toEqual([]);
  });

  it('too little time: no call at all (noTime)', async () => {
    const seen: unknown[] = [];
    const r = await markExamAnswer(input, MIN_CALL_MS - 1, { aic: aicReturning(good, seen), sarvam: sarvamReturning(good, seen) });
    expect(r).toEqual({ ok: false, noTime: true, calls: [] });
    expect(seen).toEqual([]);
  });
});

describe('short one-word answers (live 2026-12-17: "ATP" refused 3 of 3 runs)', () => {
  const one = [{ id: 'p5', point: 'The energy from respiration is used to synthesize ATP for cellular activities.', quote: 'q', page_start: 1, page_end: 1 }];
  const ask = (studentQuote: string, answer: string) =>
    markExamAnswer({ question: 'Name the energy-carrying molecule.', points: one, answerText: answer }, 28_000,
      { aic: aicReturning({ marks: [{ id: 'p5', status: 'explained', studentQuote }], nice: 'Good.' }), sarvam: sarvamReturning({}) });
  it('a 2-3 letter answer that is a whole word of the student\'s text counts (ATP, DNA, CO2, pH)', async () => {
    for (const [q, a] of [['ATP', '(c) twice.\nATP'], ['DNA', '(a) DNA'], ['CO2', 'gas: CO2.'], ['pH', 'pH of 7']]) {
      const r = await ask(q, a);
      expect(r.ok && r.marks[0].status, q).toBe('explained');
    }
  });
  it('a short quote that is not in the answer, only inside a word, or a filler word does not count', async () => {
    for (const [q, a] of [['ATP', 'energy'], ['ATP', 'ATPase'], ['is', 'it is made'], ['yes', 'yes it can']]) {
      const r = await ask(q, a);
      expect(r.ok && r.marks[0].status, `${q} in "${a}"`).toBe('missing');
    }
  });
});
