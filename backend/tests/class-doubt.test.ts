import { describe, expect, it } from 'vitest';
import type { ChatFn } from '../src/agents/kit.ts';
import { DOUBT_TAIL, OUT_OF_PART, runClassDoubt, type ClassDoubtInput } from '../src/agents/class-doubt.ts';
import type { ChatResult } from '../src/shared/llm.ts';

const INPUT: ClassDoubtInput = {
  topicTitle: '1.3.2 Rancidity',
  points: [{ id: 'p1', point: 'Fats and oils get oxidised and become rancid, changing smell and taste.', quote: 'When fats and oils are oxidised, they become rancid and their smell and taste change.', page_start: 13, page_end: 13 }],
  lesson: 'We just saw how iron rusts. Fats and oils can also react with oxygen...',
  question: 'Why do chips packets have gas inside?',
};

function mockChat(content: string | Error) {
  const calls: { task: string; messages: { role: string; content: unknown }[] }[] = [];
  const chat: ChatFn = async (task, messages) => {
    calls.push({ task, messages: messages as { role: string; content: unknown }[] });
    if (content instanceof Error) throw content;
    return { content, model: 'mock', usedFallback: false, inputTokens: 300, outputTokens: 60, costInr: 0.01, latencyMs: 600 } satisfies ChatResult;
  };
  return { chat, calls };
}

describe('runClassDoubt', () => {
  it('answers in scope, cleans page numbers and markup, and ends with the tail', async () => {
    const { chat, calls } = mockChat(JSON.stringify({ inScope: true, answer: 'The gas is **nitrogen**. It keeps oxygen away, so the oil in the chips does not get oxidised (NCERT page 13).' }));
    const out = (await runClassDoubt(INPUT, { chat })).output;
    expect(calls[0].task).toBe('class_check');
    expect(String(calls[0].messages[1].content)).toContain('KEY POINTS');
    expect(String(calls[0].messages[1].content)).toContain('"""');
    expect(out.inScope).toBe(true);
    expect(out.answer).not.toMatch(/\*|page|NCERT/i);
    expect(out.answer).toContain('nitrogen');
    expect(out.spoken.endsWith(DOUBT_TAIL)).toBe(true);
  });
  it('out of scope gives the fixed pointer, never a made-up fact', async () => {
    const { chat } = mockChat(JSON.stringify({ inScope: false, answer: 'Black holes are ...' }));
    const out = (await runClassDoubt({ ...INPUT, question: 'What is a black hole?' }, { chat })).output;
    expect(out.inScope).toBe(false);
    expect(out.answer).toBe(OUT_OF_PART);
  });
  it('a model failure is reported as failed (the function refunds)', async () => {
    const { chat } = mockChat(new Error('timeout'));
    const run = await runClassDoubt(INPUT, { chat });
    expect(run.output.failed).toBe(true);
  });
  it('caps a long answer at a sentence end', async () => {
    const long = 'Oil reacts with oxygen. '.repeat(30);
    const { chat } = mockChat(JSON.stringify({ inScope: true, answer: long }));
    const out = (await runClassDoubt(INPUT, { chat })).output;
    expect(out.answer.length).toBeLessThanOrEqual(381);
    expect(out.answer.endsWith('.')).toBe(true);
  });
});
