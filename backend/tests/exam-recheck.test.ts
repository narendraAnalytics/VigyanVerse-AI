// Scan Exam Paper Task 5: re-check one written answer (free, once). Haiku 5.5 re-judges the SAVED text against the
// same scheme; CODE counts. The aic call is faked.
import { describe, expect, it } from 'vitest';
import { recheckAnswer, recheckMessages } from '../src/agents/exam-recheck.ts';
import { AicError, type AicChatFn } from '../src/shared/aicredits.ts';
import { writtenMarks } from '../src/shared/mock-exams.ts';

const scheme = [
  { id: 'p1', point: 'Glucose is broken down in cells', quote: 'q1', page_start: 100, page_end: 100 },
  { id: 'p2', point: 'Energy is released', quote: 'q2', page_start: 100, page_end: 100 },
  { id: 'p3', point: 'It happens in mitochondria', quote: 'q3', page_start: 101, page_end: 101 },
];
const answerText = 'In respiration glucose is broken down in the cells.\nThis releases energy.\nIt takes place in the mitochondria.';
const input = { question: 'What is respiration? (3 marks)', scheme, answerText };

const aicReturning = (content: unknown, seen: unknown[] = []): AicChatFn => async (model, messages, opts) => {
  seen.push({ model, messages, opts });
  return { content: typeof content === 'string' ? content : JSON.stringify(content), model, inputTokens: 300, outputTokens: 80, costInr: 0.05, latencyMs: 900 };
};

describe('recheckAnswer', () => {
  it('the re-check may give half a mark (partial) too; code counts it as ½', async () => {
    const r = await recheckAnswer(input, { aic: aicReturning({ marks: [
      { id: 'p1', status: 'explained', studentQuote: 'glucose is broken down in the cells' },
      { id: 'p2', status: 'partial', studentQuote: 'This releases energy.', lacks: 'ATP' },
      { id: 'p3', status: 'missing', studentQuote: null },
    ] }) });
    expect(r!.marks.map((m) => m.status)).toEqual(['explained', 'partial', 'missing']);
    expect(writtenMarks(r!.marks, 3)).toBe(1.5);
    expect(r!.marks[1].lacks).toBe('ATP');
  });

  it('re-judge counts by code', async () => {
    const seen: { model: string; opts: { json?: boolean } }[] = [];
    const r = await recheckAnswer(input, { aic: aicReturning({ marks: [
      { id: 'p1', status: 'explained', studentQuote: 'glucose is broken down in the cells' },
      { id: 'p2', status: 'explained', studentQuote: 'This releases energy.' },
      { id: 'p3', status: 'explained', studentQuote: 'It takes place in the mitochondria' },
    ] }, seen) });
    expect(r).not.toBeNull();
    expect(r!.model).toBe('anthropic/claude-haiku-5.5');
    expect(r!.marks.map((m) => m.status)).toEqual(['explained', 'explained', 'explained']);
    expect(writtenMarks(r!.marks, 3)).toBe(3);
    expect(seen[0].model).toBe('anthropic/claude-haiku-5.5');
    expect(seen[0].opts.json).toBe(true);
    expect(r!.call).toMatchObject({ agent: 'mock_recheck', inputTokens: 300, outputTokens: 80 });
  });

  it('a quote not in the answer text is dropped', async () => {
    const r = await recheckAnswer(input, { aic: aicReturning({ marks: [
      { id: 'p1', status: 'explained', studentQuote: 'glucose is broken down in the cells' },
      { id: 'p2', status: 'explained', studentQuote: 'ATP is made in large amounts' },
      { id: 'p3', status: 'wrong', studentQuote: 'it happens in the chloroplast' },
    ] }) });
    expect(r!.marks).toEqual([
      { id: 'p1', status: 'explained', studentQuote: 'glucose is broken down in the cells' },
      { id: 'p2', status: 'missing', studentQuote: null },
      { id: 'p3', status: 'missing', studentQuote: null },
    ]);
  });

  it('points the model left out are missing; unknown ids are ignored', async () => {
    const r = await recheckAnswer(input, { aic: aicReturning({ marks: [
      { id: 'p9', status: 'explained', studentQuote: 'This releases energy.' },
      { id: 'p2', status: 'explained', studentQuote: 'This releases energy.' },
    ] }) });
    expect(r!.marks.map((m) => `${m.id}:${m.status}`)).toEqual(['p1:missing', 'p2:explained', 'p3:missing']);
  });

  it('model failure returns null', async () => {
    const down: AicChatFn = async () => { throw new AicError('server', 'boom', 502); };
    const calls: { error?: string }[] = [];
    expect(await recheckAnswer(input, { aic: down, onCall: (c) => calls.push(c) })).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].error).toContain('boom');
  });

  it('an unreadable reply returns null', async () => {
    expect(await recheckAnswer(input, { aic: aicReturning('sorry, I cannot') })).toBeNull();
    expect(await recheckAnswer(input, { aic: aicReturning({ marks: [] }) })).toBeNull();
  });

  it('the prompt has the question, scheme and fenced answer only, and never guesses unclear words', () => {
    const msgs = recheckMessages(input);
    const all = msgs.map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n');
    expect(all).toContain('What is respiration?');
    expect(all).toContain('p3: It happens in mitochondria');
    expect(all).toContain('"""\nIn respiration glucose');
    expect(all).toContain('[could not read clearly]');
    expect(all).not.toMatch(/student_id|email|roll/i);
  });
});
