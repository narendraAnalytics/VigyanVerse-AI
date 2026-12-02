import { describe, expect, it } from 'vitest';
import type { ChatFn } from '../src/agents/kit.ts';
import { roundSummary, runClassAnswer, type ClassAnswerInput } from '../src/agents/class-answer.ts';
import type { ChatResult } from '../src/shared/llm.ts';

const Q: Omit<ClassAnswerInput, 'studentAnswer' | 'tryNo'> = {
  question: 'Why does the beaker feel hot when quick lime is added to water?',
  answer: 'The reaction of calcium oxide with water releases a large amount of heat, so it is exothermic.',
  quote: 'Calcium oxide reacts vigorously with water to produce slaked lime (calcium hydroxide) releasing a large amount of heat.',
  page_start: 6, page_end: 7,
};
const input = (studentAnswer: string, tryNo = 1): ClassAnswerInput => ({ ...Q, studentAnswer, tryNo });

function mockChat(content: string | Error) {
  const calls: { task: string; messages: { role: string; content: unknown }[] }[] = [];
  const chat: ChatFn = async (task, messages) => {
    calls.push({ task, messages: messages as { role: string; content: unknown }[] });
    if (content instanceof Error) throw content;
    return { content, model: 'mock', usedFallback: false, inputTokens: 300, outputTokens: 60, costInr: 0.01, latencyMs: 600 } satisfies ChatResult;
  };
  return { chat, calls };
}
const reply = (o: object) => JSON.stringify(o);

describe('runClassAnswer', () => {
  it('a right answer: praise only, done', async () => {
    const { chat, calls } = mockChat(reply({ result: 'right', studentQuote: 'heat is released', hint: null, praise: 'Yes! You remembered that heat is released.' }));
    const out = (await runClassAnswer(input('Because heat is released in the reaction.'), { chat })).output;
    expect(calls[0].task).toBe('class_check');
    expect(String(calls[0].messages[1].content)).toContain('EXPECTED ANSWER');
    expect(out).toMatchObject({ result: 'right', done: true, hint: null, reveal: null, failed: false });
    expect(out.spoken).toBe('Yes! You remembered that heat is released.');
  });

  it('a short answer counts as its own quote', async () => {
    const { chat } = mockChat(reply({ result: 'right', studentQuote: null, hint: null, praise: 'Correct!' }));
    const out = (await runClassAnswer(input('it is exothermic'), { chat })).output;
    expect(out.result).toBe('right');
  });

  it('"right" with words the student did not write becomes not_yet', async () => {
    const { chat } = mockChat(reply({ result: 'right', studentQuote: 'a large amount of heat is released', hint: null, praise: 'Great.' }));
    const out = (await runClassAnswer(input('Because of the colour of the water and also the beaker becomes warmer, that is what my notes say about this reaction in the lab.'), { chat })).output;
    expect(out.result).toBe('not_yet');
    expect(out.done).toBe(false);
  });

  it('first wrong try: a guiding hint, not done; a hint that gives the answer away becomes a page pointer', async () => {
    const good = (await runClassAnswer(input('Because the water is cold.'), { chat: mockChat(reply({ result: 'not_yet', studentQuote: null, hint: 'When you touch the beaker, is heat going in or coming out?', praise: 'Good try!' })).chat })).output;
    expect(good).toMatchObject({ result: 'not_yet', done: false, hint: 'When you touch the beaker, is heat going in or coming out?' });
    expect(good.spoken).toBe('Good try! When you touch the beaker, is heat going in or coming out?');
    const leaky = (await runClassAnswer(input('Because the water is cold.'), { chat: mockChat(reply({ result: 'not_yet', hint: 'The reaction of calcium oxide with water releases a large amount of heat.', praise: 'Good try!' })).chat })).output;
    expect(leaky.hint).toBe('Look at NCERT pp. 6-7 once more.');
  });

  it('partly: "Almost!" in the spoken reply', async () => {
    const { chat } = mockChat(reply({ result: 'partly', studentQuote: 'it gets hot', hint: 'Where does that heat come from?', praise: 'You noticed it gets hot.' }));
    const out = (await runClassAnswer(input('it gets hot'), { chat })).output;
    expect(out.spoken).toBe('You noticed it gets hot. Almost! Where does that heat come from?');
  });

  it('second try still not right: the textbook line is shown and read, then done', async () => {
    const { chat } = mockChat(reply({ result: 'not_yet', hint: 'Think again?', praise: 'Nice effort.' }));
    const out = (await runClassAnswer(input('Because of sunlight.', 2), { chat })).output;
    expect(out.hint).toBeNull();
    expect(out.done).toBe(true);
    expect(out.reveal).toBe(`The textbook says: "${Q.quote}" (NCERT pp. 6-7)`);
    expect(out.spoken).toContain('Let us read this together. The textbook says:');
    expect(out.spoken).toContain('That is on pages 6 to 7.');
  });

  it('fails closed on a model error (the function refunds)', async () => {
    const run = await runClassAnswer(input('heat'), { chat: mockChat(new Error('timeout')).chat });
    expect(run.source).toBe('fallback');
    expect(run.output.failed).toBe(true);
  });
});

describe('roundSummary', () => {
  it('builds confidence: no score, "by yourself" and "together"', () => {
    expect(roundSummary(3, 3, 'Priya')).toBe('Brilliant, Priya! You answered every question by yourself.');
    expect(roundSummary(2, 3, 'Priya')).toBe('Well done, Priya! You answered 2 by yourself, and we worked out 1 together.');
    expect(roundSummary(0, 3, null)).toBe('Well done for trying! We worked out all 3 together. Read the topic once more and you will know them well.');
  });
});
