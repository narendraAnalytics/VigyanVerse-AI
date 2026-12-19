import { describe, expect, it } from 'vitest';
import { agreedWords, pageReadMessages, parsePageRead, readExamPage, UNCLEAR } from '../src/agents/exam-scan-read.ts';
import { AIC_MODELS, AicError, type AicChatFn, type AicMessage, type AicResult } from '../src/shared/aicredits.ts';

const IMG = 'data:image/jpeg;base64,AAAA';
const res = (model: string, content: unknown): AicResult => ({
  content: typeof content === 'string' ? content : JSON.stringify(content),
  model, inputTokens: 100, outputTokens: 50, costInr: 0.1, latencyMs: 10,
});

const page = {
  readable: true,
  segments: [
    { label: null, continues: true, lines: [{ n: 1, text: 'so the plant makes food.', unsure: false }], diagram: null },
    {
      label: '5', continues: false,
      lines: [
        { n: 2, text: 'Leaves have stomata.', unsure: false },
        { n: 3, text: 'photosynthesis', unsure: true },
      ],
      diagram: 'A leaf section; label "stomata" points to the lower pores.',
    },
  ],
};

/** A fake AICredits: answers per model from a queue (an Error = that call throws). */
function fakeAic(plan: Record<string, (unknown | Error)[]>) {
  const seen: { model: string; messages: AicMessage[] }[] = [];
  const aic: AicChatFn = async (model, messages) => {
    seen.push({ model, messages });
    const next = plan[model]?.shift();
    if (next === undefined) throw new AicError('server', `no more answers for ${model}`, 500);
    if (next instanceof Error) throw next;
    return res(model, next);
  };
  return { aic, seen };
}

const textOf = (m: AicMessage[]) => m.map((x) => (typeof x.content === 'string' ? x.content : x.content.map((p) => (p.type === 'text' ? p.text : `[${p.type}]`)).join(' '))).join('\n');

describe('exam page reader', () => {
  it('parses segments: a numbered answer and a continuation from the last page', () => {
    const r = parsePageRead(JSON.stringify(page));
    expect(r?.readable).toBe(true);
    expect(r?.segments).toHaveLength(2);
    expect(r?.segments[0]).toMatchObject({ label: null, continues: true });
    expect(r?.segments[1].label).toBe('5');
    expect(r?.segments[1].lines.map((l) => l.text)).toEqual(['Leaves have stomata.', 'photosynthesis']);
    expect(parsePageRead('not json')).toBeNull();
    expect(parsePageRead(JSON.stringify({ readable: true, segments: 'x' }))).toBeNull();
  });

  it('unsure lines go to the second reader: agreement keeps the line, sure', async () => {
    const { aic, seen } = fakeAic({
      [AIC_MODELS.examRead]: [page],
      [AIC_MODELS.examSecond]: [{ lines: [{ n: 3, text: 'Photosynthesis.', sure: true }] }],
    });
    const r = await readExamPage(IMG, { aic });
    const line = r.segments[1].lines[1];
    expect(line).toEqual({ n: 3, text: 'photosynthesis', unsure: false });
    expect(r.model).toBe(AIC_MODELS.examRead);
    expect(seen.map((s) => s.model)).toEqual([AIC_MODELS.examRead, AIC_MODELS.examSecond]);
    // the second reader is NOT shown the first reading of the doubtful line (independent read)
    expect(textOf(seen[1].messages)).not.toContain('photosynthesis');
    expect(r.calls.map((c) => c.agent)).toEqual(['exam_read', 'exam_second']);
  });

  it('disagreement becomes UNCLEAR', async () => {
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [page],
      [AIC_MODELS.examSecond]: [{ lines: [{ n: 3, text: 'respiration', sure: true }] }],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.segments[1].lines[1]).toEqual({ n: 3, text: UNCLEAR, unsure: true });
    expect(r.segments[1].lines[0].text).toBe('Leaves have stomata.');
  });

  it('readers differ on the last word only: the words both read stay, only the gap is marked (owner 2026-12-19)', async () => {
    const q10 = {
      readable: true,
      segments: [{ label: '10 (i)', continues: false, diagram: null,
        lines: [{ n: 1, text: 'It is called glacial acid because it freezes in winter', unsure: true }] }],
    };
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [q10],
      [AIC_MODELS.examSecond]: [{ lines: [{ n: 1, text: 'It is called glacial acid because it freezes in wite', sure: false }] }],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.segments[0].lines[0]).toEqual({ n: 1, text: `It is called glacial acid because it freezes in ${UNCLEAR}`, unsure: true });
  });

  it('agreedWords: keeps only words read the same by both, one mark per differing place, never a guess', () => {
    expect(agreedWords('Ester is formed here', 'Ester was formed here')).toBe(`Ester ${UNCLEAR} formed here`);
    // a word only one reader saw is a difference too
    expect(agreedWords('carbon gains oxygen', 'carbon gains much oxygen')).toBe(`carbon gains ${UNCLEAR} oxygen`);
    expect(agreedWords('It freezes in winter', 'It freezes with')).toBe(`It freezes ${UNCLEAR}`);
    // punctuation and case do not count as a difference
    expect(agreedWords('Methanol is harmful.', 'methanol is harmful')).toBe('Methanol is harmful.');
    // too little agreement = the whole line is unclear
    expect(agreedWords('photosynthesis', 'respiration')).toBeNull();
    expect(agreedWords('the cell wall is made of cellulose', 'the leaf has many stomata pores')).toBeNull();
  });

  it('second reader not sure but reads the same words: the whole line stays UNCLEAR (the doubt cannot be placed)', async () => {
    const one = { readable: true, segments: [{ label: '4', continues: false, diagram: null,
      lines: [{ n: 1, text: 'Zinc is more reactive', unsure: true }] }] };
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [one],
      [AIC_MODELS.examSecond]: [{ lines: [{ n: 1, text: 'Zinc is more reactive', sure: false }] }],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.segments[0].lines[0].text).toBe(UNCLEAR);
  });

  it('second reader not sure either -> UNCLEAR', async () => {
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [page],
      [AIC_MODELS.examSecond]: [{ lines: [{ n: 3, text: 'photosynthesis', sure: false }] }],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.segments[1].lines[1].text).toBe(UNCLEAR);
  });

  it('second reader down -> the unsure line becomes UNCLEAR (never kept as a guess)', async () => {
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [page],
      [AIC_MODELS.examSecond]: [new AicError('server', 'down', 503)],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.segments[1].lines[1].text).toBe(UNCLEAR);
    expect(r.readable).toBe(true);
  });

  it('main fails twice -> the backup reads the page; its unsure lines become UNCLEAR', async () => {
    const { aic, seen } = fakeAic({
      [AIC_MODELS.examRead]: [new AicError('server', 'boom', 500), 'no json here'],
      [AIC_MODELS.examSecond]: [page],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.model).toBe(AIC_MODELS.examSecond);
    expect(seen.map((s) => s.model)).toEqual([AIC_MODELS.examRead, AIC_MODELS.examRead, AIC_MODELS.examSecond]);
    expect(r.segments[1].lines[1].text).toBe(UNCLEAR);
  });

  it('all readers fail -> throws (the worker retries the job later)', async () => {
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [new AicError('server', 'a', 500), new AicError('server', 'b', 500)],
      [AIC_MODELS.examSecond]: [new AicError('server', 'c', 500)],
    });
    await expect(readExamPage(IMG, { aic })).rejects.toThrow(/exam page read failed/);
  });

  it('quota error is reported as quota (the owner must top up)', async () => {
    const { aic } = fakeAic({
      [AIC_MODELS.examRead]: [new AicError('quota', 'no credits', 402)],
      [AIC_MODELS.examSecond]: [new AicError('quota', 'no credits', 402)],
    });
    await expect(readExamPage(IMG, { aic })).rejects.toMatchObject({ kind: 'quota' });
  });

  it('a line with one unreadable word keeps its readable words and skips the second reader', async () => {
    const text = `The ${UNCLEAR} reflects light`;
    const { aic, seen } = fakeAic({
      [AIC_MODELS.examRead]: [{ readable: true, segments: [{ label: '7', lines: [{ n: 1, text, unsure: true }] }] }],
    });
    const r = await readExamPage(IMG, { aic });
    expect(r.segments[0].lines[0]).toEqual({ n: 1, text, unsure: true });
    expect(seen).toHaveLength(1);
  });

  it('unreadable page', async () => {
    const { aic } = fakeAic({ [AIC_MODELS.examRead]: [{ readable: false, reason: 'too dark' }] });
    const r = await readExamPage(IMG, { aic });
    expect(r).toMatchObject({ readable: false, segments: [] });
  });

  it('the prompt asks to read rotated pages, to omit crossed-out work and never to guess', () => {
    const t = textOf(pageReadMessages(IMG));
    expect(t).toMatch(/sideways|upside down/i);
    expect(t).toMatch(/crossed out/i);
    expect(t).toMatch(/unsure/);
    expect(t).toMatch(/question number/i);
  });

  it('no personal data: only fixed text and the image go to the model', () => {
    const m = pageReadMessages(IMG);
    const user = m.find((x) => x.role === 'user')!;
    expect(Array.isArray(user.content)).toBe(true);
    const parts = user.content as Exclude<AicMessage['content'], string>;
    expect(parts.filter((p) => p.type === 'image_url')).toHaveLength(1);
    expect(textOf(m)).not.toMatch(/\{\{|roll|email|student id|name:/i);
  });
});
