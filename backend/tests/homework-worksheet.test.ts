import { describe, expect, it, vi } from 'vitest';
import { runWorksheet, splitWorksheet, type WorksheetPage } from '../src/agents/homework-worksheet.ts';
import type { AicResult } from '../src/shared/aicredits.ts';

const photo = { rotation: 0, blur: 'none', light: 'good', angle: 'straight', handwriting: 'neat', cutOff: false, face: false, otherWorkOnPage: false };
const W = (n: number, text: string, q: number | null, extra: Partial<WorksheetPage['lines'][number]> = {}) => ({ n, text, isQuestion: false, struck: false, unsure: false, q, ...extra });
type Entry = Omit<WorksheetPage['questions'][number], 'subject'> & { subject?: WorksheetPage['questions'][number]['subject'] };
const page = (lines: WorksheetPage['lines'], questions: Entry[] = []): WorksheetPage =>
  ({ readable: true, photo, subject: 'physics', questions: questions.map((e) => ({ subject: 'unknown' as const, ...e })), lines, diagram: { present: false, drawing: '', labels: [] } });

describe('splitWorksheet', () => {
  it('a line without a label carries on the question above it, also onto the next page', () => {
    const p1 = page([W(1, 'Q1. What is the SI unit of current? (1 mark)', 1, { isQuestion: true }), W(2, 'Ans: ampere', null), W(3, 'Q2. State Ohm\'s law. (2 marks)', 2, { isQuestion: true }), W(4, 'The current through a conductor is', null)],
      [{ q: 1, text: 'What is the SI unit of current?', marks: 1 }, { q: 2, text: 'State Ohm\'s law.', marks: 2 }]);
    const p2 = page([W(1, 'directly proportional to the potential difference.', null), W(2, 'Q3. Define resistance.', 3, { isQuestion: true })], [{ q: 3, text: 'Define resistance.', marks: null }]);
    const { questions, labelsFound } = splitWorksheet([p1, p2]);
    expect(labelsFound).toBe(3);
    expect(questions.map((q) => [q.no, q.answered, q.pageIdx])).toEqual([[1, true, [0]], [2, true, [0, 1]], [3, false, [1]]]);
    expect(questions[1].read.lines.map((l) => [l.n, l.page, l.text])).toEqual([[1, 1, 'Q2. State Ohm\'s law. (2 marks)'], [2, 1, 'The current through a conductor is'], [3, 2, 'directly proportional to the potential difference.']]);
    expect(questions[1]).toMatchObject({ question: 'State Ohm\'s law.', marksOnPage: 2 });
  });

  it('plain "1." / "2." labels work like Q1 / Q2', () => {
    const p = page([W(1, '1. What is the SI unit of current? (1 mark)', 1, { isQuestion: true }), W(2, 'ampere', null),
      W(3, '2) State Ohm\'s law. (2 marks)', 2, { isQuestion: true }), W(4, 'V = IR at constant temperature', null)]);
    const { questions, labelsFound } = splitWorksheet([p]);
    expect(labelsFound).toBe(2);
    expect(questions.map((q) => [q.no, q.answered])).toEqual([[1, true], [2, true]]);
  });

  it('numbered points inside an answer stay in that answer (plain-number labels)', () => {
    const p = page([
      W(1, '1. Name two functions of the liver. (2 marks)', 1, { isQuestion: true }),
      W(2, '1. It makes bile.', 1), W(3, '2. It stores glycogen.', 2), // the reader wrongly gave them numbers
      W(4, '2. What is the function of villi? (1 mark)', 2, { isQuestion: true }), W(5, 'They absorb digested food.', null),
      W(6, '3. Define respiration. (2 marks)', 3, { isQuestion: true }),
      W(7, '1. Breaking down food to release energy.', 1), W(8, '2. It happens in the mitochondria.', 2),
    ], [{ q: 1, text: 'Name two functions of the liver.', marks: 2 }, { q: 2, text: 'It stores glycogen.', marks: null },
      { q: 2, text: 'What is the function of villi?', marks: 1 }, { q: 3, text: 'Define respiration.', marks: 2 }]);
    const { questions, labelsFound } = splitWorksheet([p]);
    expect(labelsFound).toBe(3);
    expect(questions.map((q) => [q.no, q.question, q.marksOnPage])).toEqual([
      [1, 'Name two functions of the liver.', 2], [2, 'What is the function of villi?', 1], [3, 'Define respiration.', 2]]);
    expect(questions[0].read.lines.map((l) => l.text)).toEqual(['1. Name two functions of the liver. (2 marks)', '1. It makes bile.', '2. It stores glycogen.']);
    expect(questions[2].read.lines.map((l) => l.text)).toEqual(['3. Define respiration. (2 marks)', '1. Breaking down food to release energy.', '2. It happens in the mitochondria.']);
  });

  it('"Q2" / "Ans 2" labels always start (or go back to) that question', () => {
    const p = page([W(1, 'Q1. Define power. (1 mark)', 1, { isQuestion: true }), W(2, 'Q2. Define work. (1 mark)', 2, { isQuestion: true }),
      W(3, 'Ans 1. Rate of doing work.', 1), W(4, 'Ans 2. Force times distance.', 2)]);
    const { questions } = splitWorksheet([p]);
    expect(questions.map((q) => [q.no, q.read.lines.map((l) => l.text)])).toEqual([
      [1, ['Q1. Define power. (1 mark)', 'Ans 1. Rate of doing work.']], [2, ['Q2. Define work. (1 mark)', 'Ans 2. Force times distance.']]]);
  });

  it('each question keeps ITS OWN subject, never the page one (owner 2026-12-20: all three showed Biology)', () => {
    const p = { ...page([W(1, 'Q1: What is the role of saliva in digestion?', 1, { isQuestion: true }), W(2, 'It has salivary amylase.', null),
      W(3, 'Q2: Why does carbon form covalent bonds?', 2, { isQuestion: true }), W(4, 'It shares electrons.', null),
      W(5, 'Q3: How do satellites stay in orbit?', 3, { isQuestion: true }), W(6, 'Gravity keeps them moving round.', null),
      W(7, 'Q4: Define power.', 4, { isQuestion: true }), W(8, 'Rate of doing work.', null)],
    [{ q: 1, text: 'What is the role of saliva in digestion?', marks: 2, subject: 'biology' },
      { q: 2, text: 'Why does carbon form covalent bonds?', marks: 2, subject: 'chemistry' },
      { q: 3, text: 'How do satellites stay in orbit?', marks: 2, subject: 'physics' },
      { q: 4, text: 'Define power.', marks: 1, subject: 'unknown' }]), subject: 'biology' as const };
    const { questions } = splitWorksheet([p]);
    // Q4 has no subject of its own: 'unknown' (the textbook search looks in all three books), NOT the page's 'biology'
    expect(questions.map((q) => [q.no, q.read.subject])).toEqual([[1, 'biology'], [2, 'chemistry'], [3, 'physics'], [4, 'unknown']]);
  });

  it('no labels at all -> labelsFound 0 (the check stops, free)', () => {
    expect(splitWorksheet([page([W(1, 'Some answer', null)])]).labelsFound).toBe(0);
  });
});

const reply = (content: unknown): AicResult => ({ content: JSON.stringify(content), model: 'anthropic/claude-haiku-5.5', inputTokens: 10, outputTokens: 10, costInr: 0.01, latencyMs: 5 });
const prism = { answers: { lane: { type: 'choice', choice: 'science', confidence: 0.95, probabilities: { science: 0.95 } } }, inputTokens: 5, latencyMs: 5, costInr: 0 } as never;
const judge = { totalMarks: 1, scheme: [{ id: 'p1', marks: 1, text: 'the right answer', source: 'teacher' }], points: [{ pointId: 'p1', found: true, line: 2, quote: 'answer' }],
  feedback: { overall: 'Good answer.', steps: [] } };

describe('runWorksheet', () => {
  it('4 questions: only Q1-Q3 are checked, an empty one is free, Rs 4 charged per marked question', async () => {
    const lines = [1, 2, 3, 4].flatMap((q) => [W(q * 2 - 1, `Q${q}. Question number ${q} about current?`, q, { isQuestion: true }), ...(q === 2 ? [] : [W(q * 2, `my answer ${q}`, null)])]);
    const sheet = page(lines, [1, 2, 3, 4].map((q) => ({ q, text: `Question number ${q} about current?`, marks: 1 })));
    const queue = [reply(sheet), reply(judge), reply(judge)];
    const charged: number[] = [];
    const r = await runWorksheet(['data:image/png;base64,A'], {
      aic: vi.fn(async () => { const x = queue.shift(); if (!x) throw new Error('no more replies'); return x; }),
      decide: vi.fn(async () => prism),
      retrieve: vi.fn(async () => ({ status: 'none' as const, hits: [] })),
      chargeQuestion: vi.fn(async (no: number) => { charged.push(no); return true; }),
    });
    if (r.kind !== 'worksheet') throw new Error(r.kind);
    expect(r.report.items.map((x) => [x.no, x.status])).toEqual([[1, 'done'], [2, 'not_answered'], [3, 'done'], [4, 'not_checked']]);
    expect(r.report).toMatchObject({ found: 4, answered: 2, checked: 2, marks: 2, totalMarks: 2 });
    expect(charged.sort()).toEqual([1, 3]);
  });
});
