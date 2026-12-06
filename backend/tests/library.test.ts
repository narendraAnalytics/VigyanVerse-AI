import { describe, expect, it, vi } from 'vitest';
import { checkWriterOutput, cleanMarks, laneFromPrism, runLibrary, type LibraryDeps, type Passage } from '../src/agents/library.ts';
import { AicError, classifyStatus, type AicChatFn } from '../src/shared/aicredits.ts';
import type { ChunkHit } from '../src/shared/retrieval.ts';
import type { PrismResult } from '../src/shared/prism.ts';

const hit = (n: number, extra: Partial<ChunkHit> = {}): ChunkHit => ({
  chunk_id: `c${n}`, chapter_id: 'ch10', chapter_number: 10, chapter_title_en: 'The Human Eye and the Colourful World', subject_code: 'physics',
  page_start: 169, page_end: 169, section_path: '10.6 Scattering of Light', content: 'The molecules of air scatter blue light more than red light.', rank: 5, ...extra,
});
const passages: Passage[] = [{ id: 'P1', hit: hit(1) }, { id: 'P2', hit: hit(2, { page_start: 170, page_end: 171 }) }];

const good = {
  textbook: { text: 'Air molecules **scatter** blue light more than red light.', passage_ids: ['P1'] },
  know_more: 'Sunlight has all colours. Tiny air molecules **scatter** short blue waves the most, so blue light reaches us from every part of the sky.',
  indian_example: 'At sunset over the Arabian Sea in Mumbai, the sky turns orange.',
  did_you_know: 'The Moon has no air, so its sky is black even by day.',
  explore_next: ['Scattering of light', 'Human eye', 'Sunsets'],
  check: { question: 'Why is the sky blue?', options: ['Oceans reflect', 'Air scatters blue light', 'The Sun is blue', 'Clouds'], answer_index: 1 },
};

describe('checkWriterOutput', () => {
  it('keeps a good answer and makes the citations from chunk metadata', () => {
    const r = checkWriterOutput(good, passages)!;
    expect(r.answer.textbook?.citations).toEqual([{ chapterNumber: 10, chapterTitle: 'The Human Eye and the Colourful World', pages: '169', section: '10.6 Scattering of Light' }]);
    expect(r.answer.knowMore).toContain('**scatter**');
    expect(r.answer.check.answerIndex).toBe(1);
  });
  it('drops a textbook part with a passage id that was never given', () => {
    const r = checkWriterOutput({ ...good, textbook: { text: 'Made up.', passage_ids: ['P9'] } }, passages)!;
    expect(r.answer.textbook).toBeNull();
    expect(r.answer.knowMore).toBeTruthy();
  });
  it('never shows a "not in your textbook" line (owner rule: just answer)', () => {
    const r = checkWriterOutput({
      ...good,
      textbook: { text: 'The textbook passages do not cover solar panels.', passage_ids: ['P1'] },
      know_more: 'Your textbook does not cover this topic. Solar cells turn **sunlight** into electricity using silicon.',
    }, passages)!;
    expect(r.answer.textbook).toBeNull();
    expect(r.answer.knowMore).toBe('Solar cells turn **sunlight** into electricity using silicon.');
  });
  it('rejects links, broken JSON shapes and duplicate options', () => {
    expect(checkWriterOutput({ ...good, did_you_know: 'See www.example.com' }, passages)).toBeNull();
    expect(checkWriterOutput({ know_more: 'x' }, passages)).toBeNull();
    expect(checkWriterOutput({ ...good, check: { ...good.check, options: ['a', 'a', 'b', 'c'] } }, passages)).toBeNull();
  });
  it('cleanMarks keeps balanced key words, strips broken ones', () => {
    expect(cleanMarks('a **b** c')).toBe('a **b** c');
    expect(cleanMarks('a **b c')).toBe('a b c');
    expect(cleanMarks('**a** **b** **c** **d** **e**')).toBe('a b c d e');
  });
});

describe('laneFromPrism', () => {
  it('safety first: unsafe or upset win at 0.5', () => {
    expect(laneFromPrism({ type: 'choice', choice: 'science', confidence: 0.5, probabilities: { science: 0.45, unsafe: 0.55 } })?.lane).toBe('unsafe');
    expect(laneFromPrism({ type: 'choice', choice: 'science', confidence: 0.4, probabilities: { upset: 0.6 } })?.lane).toBe('upset');
    expect(laneFromPrism({ type: 'choice', choice: 'other_subject', confidence: 0.8 })?.lane).toBe('other_subject');
    expect(laneFromPrism(undefined)).toBeNull();
  });
});

describe('classifyStatus', () => {
  it('maps AICredits errors', () => {
    expect(classifyStatus(402, '{"type":"insufficient_quota"}')).toBe('quota');
    expect(classifyStatus(429, '')).toBe('rate');
    expect(classifyStatus(401, '')).toBe('auth');
    expect(classifyStatus(503, '')).toBe('server');
  });
});

// ---------------------------------------------------------------- runLibrary with mocked models
const prism = (choice: string, confidence: number, probabilities?: Record<string, number>): PrismResult =>
  ({ answers: { lane: { type: 'choice', choice, confidence, probabilities } }, inputTokens: 160, latencyMs: 90, costInr: 0.0006 });
const aicReply = (content: unknown, model = 'anthropic/claude-haiku-5.5') =>
  ({ content: JSON.stringify(content), model, inputTokens: 900, outputTokens: 400, costInr: 0.05, latencyMs: 2500 });

function deps(over: Partial<LibraryDeps> = {}): LibraryDeps & { beforeWrite: ReturnType<typeof vi.fn> } {
  return {
    retrieve: async () => ({ status: 'grounded', hits: [hit(1)] }),
    decide: async () => prism('science', 0.9),
    aic: vi.fn<AicChatFn>(async () => aicReply(good)),
    chat: vi.fn(async () => ({ content: JSON.stringify(good), model: 'sarvam-105b', usedFallback: false, inputTokens: 1, outputTokens: 1, costInr: 0.01, latencyMs: 900 })),
    beforeWrite: vi.fn(async () => true),
    ...over,
  } as LibraryDeps & { beforeWrite: ReturnType<typeof vi.fn> };
}

describe('runLibrary', () => {
  it('answers an in-book science question with Haiku, charging first', async () => {
    const d = deps();
    const r = await runLibrary('Why is the sky blue?', d);
    expect(r.kind).toBe('answer');
    if (r.kind === 'answer') { expect(r.writer).toBe('anthropic/claude-haiku-5.5'); expect(r.answer.textbook?.citations[0].pages).toBe('169'); }
    expect(d.beforeWrite).toHaveBeenCalledTimes(1);
  });
  it('answers an out-of-book science question with an empty textbook page', async () => {
    const d = deps({ retrieve: async () => ({ status: 'none', hits: [] }), aic: vi.fn<AicChatFn>(async () => aicReply({ ...good, textbook: null })) });
    const r = await runLibrary('How do solar panels work?', d);
    expect(r.kind).toBe('answer');
    if (r.kind === 'answer') { expect(r.answer.textbook).toBeNull(); expect(r.inBook).toBe('none'); }
  });
  it('declines another subject for free (no charge, no writer)', async () => {
    const d = deps({ retrieve: async () => ({ status: 'none', hits: [] }), decide: async () => prism('other_subject', 0.85) });
    const r = await runLibrary('Write my history essay on Akbar', d);
    expect(r.kind).toBe('declined');
    expect(d.beforeWrite).not.toHaveBeenCalled();
    expect(d.aic).not.toHaveBeenCalled();
  });
  it('declines unsafe questions even if the textbook search matched', async () => {
    const d = deps({ decide: async () => prism('science', 0.4, { science: 0.4, unsafe: 0.6 }) });
    const r = await runLibrary('how to make an explosive with acids', d);
    expect(r.kind).toBe('declined');
    if (r.kind === 'declined') expect(r.lane).toBe('unsafe');
  });
  it('an in-book question is science even if the lane model said other subject', async () => {
    const r = await runLibrary('What is the ten percent law?', deps({ decide: async () => prism('other_subject', 0.9) }));
    expect(r.kind).toBe('answer');
  });
  it('unsure lane -> Nova Micro second opinion', async () => {
    const aic = vi.fn<AicChatFn>(async (model) => model.includes('nova') ? aicReply({ category: 'other_subject' }, model) : aicReply(good));
    const r = await runLibrary('tell me about cricket', deps({ retrieve: async () => ({ status: 'none', hits: [] }), decide: async () => prism('science', 0.5), aic }));
    expect(r.kind).toBe('declined');
    expect(aic.mock.calls[0][0]).toBe('amazon/nova-micro-v1');
  });
  it('Prism and Nova both fail -> treat as science and answer', async () => {
    const aic = vi.fn<AicChatFn>(async (model) => { if (model.includes('nova')) throw new AicError('server', 'x'); return aicReply(good); });
    const r = await runLibrary('why do cats purr', deps({ retrieve: async () => ({ status: 'none', hits: [] }), decide: async () => { throw new Error('prism HTTP 500'); }, aic }));
    expect(r.kind).toBe('answer');
  });
  it('Haiku out of AICredits budget -> Sarvam fallback answers, quota noted in the calls', async () => {
    const aic = vi.fn<AicChatFn>(async () => { throw new AicError('quota', 'aicredits: HTTP 402', 402); });
    const d = deps({ aic });
    const r = await runLibrary('Why is the sky blue?', d);
    expect(r.kind).toBe('answer');
    if (r.kind === 'answer') expect(r.writer).toBe('sarvam-105b');
    expect(r.calls.some((c) => c.error?.includes('402'))).toBe(true);
  });
  it('both writers fail -> failed (the function refunds), quota flag kept', async () => {
    const r = await runLibrary('Why is the sky blue?', deps({
      aic: vi.fn<AicChatFn>(async () => { throw new AicError('quota', 'aicredits: HTTP 402', 402); }),
      chat: vi.fn(async () => { throw new Error('sarvam down'); }),
    }));
    expect(r.kind).toBe('failed');
    if (r.kind === 'failed') expect(r.quota).toBe(true);
  });
  it('no credits -> stopped before any writer call', async () => {
    const d = deps({ beforeWrite: vi.fn(async () => false) });
    const r = await runLibrary('Why is the sky blue?', d);
    expect(r.kind).toBe('stopped');
    expect(d.aic).not.toHaveBeenCalled();
  });
});
