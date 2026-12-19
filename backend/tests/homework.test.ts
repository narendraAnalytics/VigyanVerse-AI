import { describe, expect, it, vi } from 'vitest';
import { checkArithmetic, checkEquations, findQuote, fixCutWords, judgeMessages, linkPassages, readMessages, lostMarksOf, schemeKey, runHomework, schemeOk, scoreHomework, type HomeworkDeps, type HomeworkJudge, type HomeworkRead } from '../src/agents/homework.ts';
import type { AicResult } from '../src/shared/aicredits.ts';

const L = (n: number, text: string, extra: Partial<HomeworkRead['lines'][number]> = {}) => ({ n, text, isQuestion: false, struck: false, unsure: false, ...extra });
const photo = { rotation: 0, blur: 'none', light: 'good', angle: 'straight', handwriting: 'neat', cutOff: false, face: false, otherWorkOnPage: false };

// the planted-mistake page from the bake-off (checkhand.txt): 220 x 0.5 written as 11 W
const bulb: HomeworkRead = {
  readable: true, photo, subject: 'physics', marksOnPage: 3,
  question: 'A small electric bulb is connected to a 220 V supply and draws a current of 0.5 A. Calculate the power of the bulb. (3 marks)',
  lines: [L(1, 'Q. A small electric bulb ... (3 marks)', { isQuestion: true }), L(2, 'Given : V = 220 V'), L(3, 'I = 0.5 A'), L(4, 'Formula : P = V x I'), L(5, 'P = 220 x 0.5'), L(6, 'P = 11 W'), L(7, '∴ Power of the bulb = 11 W')],
  diagram: { present: false, drawing: '', labels: [] },
};
const feedback = { overall: 'Good method, one slip.', steps: [], mistakeExplained: '', correctWorking: [], checkYourself: '', conceptNote: '', photoNote: '', unclearWords: [], nextTime: [], watchOut: [] };
const bulbJudge = (p3Found: boolean, p3Line = 6): HomeworkJudge => ({
  totalMarks: 3,
  scheme: [{ id: 'p1', marks: 1, text: 'P = VI', source: 'P1' }, { id: 'p2', marks: 1, text: 'P = 220 x 0.5', source: 'teacher' }, { id: 'p3', marks: 1, text: 'P = 110 W', source: 'teacher' }],
  points: [
    { pointId: 'p1', found: true, line: 4, labelId: null, quote: 'P = V x I', unsure: false, why: '', partial: false, lacks: '' },
    { pointId: 'p2', found: true, line: 5, labelId: null, quote: 'P = 220 × 0·5', unsure: false, why: '', partial: false, lacks: '' },
    { pointId: 'p3', found: p3Found, line: p3Line, labelId: null, quote: 'P = 11 W', unsure: false, why: '', partial: false, lacks: '' },
  ],
  labelVerdicts: [], drawingIssues: [], firstWrongStep: null, mistakeType: 'calculation', feedback,
});

describe('homework code checks', () => {
  it('recomputes arithmetic across two lines and on one line', () => {
    expect(checkArithmetic(bulb.lines.slice(1))).toEqual([{ line: 6, expr: '220 x 0.5', computed: 110, written: 11, ok: false }]);
    expect(checkArithmetic([L(1, 'R = 12 / 4 = 3 ohm')])[0].ok).toBe(true);
  });

  it('atom-counts equations, skips crossed-out and word equations, checks formulas against the question', () => {
    const lines = [L(1, 'Fe + H2O -> Fe3O4 + H2', { isQuestion: true }), L(2, 'Ans: Fe + 2H₂O → Fe₃O₄ + H₂', { struck: true }), L(3, '3Fe + 4H2O -> Fe3O4 + 4H2'), L(4, 'Iron + steam -> iron oxide + hydrogen'), L(5, '3Fe + 4H2O(g) -> Fe2O3 + 4H2')];
    const r = checkEquations(lines, 'Balance: Fe + H2O -> Fe3O4 + H2 (3 marks)');
    expect(r.map((e) => [e.line, e.ok])).toEqual([[3, true], [5, false]]);
    expect(r[1].formulasOk).toBe(false);
  });

  it('code refuses a point the model gave on a line with a wrong calculation, and names the first wrong step', () => {
    const s = scoreHomework(bulb, bulbJudge(true));
    expect(s.points.map((p) => p.awarded)).toEqual([1, 1, 0]);
    expect(s.points[2].refused).toBe('code found a mistake on that line');
    expect(s.firstWrongStep).toMatchObject({ line: 6, confirmedByCode: true });
  });

  it('refuses quotes from the question, crossed-out lines and quotes that are not on the line', () => {
    const page = { ...bulb, lines: [...bulb.lines.slice(0, 4), L(5, 'P = 220 x 0.5', { struck: true }), ...bulb.lines.slice(5)] };
    const j = bulbJudge(false);
    j.points[0] = { ...j.points[0], line: 1, quote: 'Q. A small' };
    const s = scoreHomework(page, j);
    expect(s.points.map((p) => p.refused)).toEqual(['quote is from the question', 'crossed out', '']);
  });

  it('a quote may run on to the next lines (wrapped handwriting) but must start on the named line (owner test 2026-12-12)', () => {
    const page: HomeworkRead = {
      ...bulb, subject: 'biology', marksOnPage: 3, question: 'Why can a person with damaged pancreatic cells develop high blood sugar? (3 marks)',
      lines: [L(1, 'Q. Why can a person ... (3 marks)', { isQuestion: true }), L(2, 'Ans:- Pancreas is a gland in our body. It'), L(3, 'produces a hormone called insulin. Insulin'),
        L(4, 'helps cells take up glucose. If the pan-'), L(5, 'creatic cells are damaged, less insulin', { struck: true }), L(6, 'glucose is not absorbed by the cells'), L(7, 'and it remains in the blood.')],
    };
    const j: HomeworkJudge = {
      ...bulbJudge(true), totalMarks: 3,
      scheme: [{ id: 'p1', marks: 1, text: 'pancreas makes insulin', source: 'teacher' }, { id: 'p2', marks: 1, text: 'less insulin', source: 'teacher' }, { id: 'p3', marks: 1, text: 'glucose stays in blood', source: 'teacher' }],
      points: [
        { pointId: 'p1', found: true, line: 2, labelId: null, quote: 'Pancreas is a gland in our body. It produces a hormone called insulin.', unsure: false, why: '', partial: false, lacks: '' },
        { pointId: 'p2', found: true, line: 4, labelId: null, quote: 'If the pancreatic cells are damaged', unsure: false, why: '', partial: false, lacks: '' },
        { pointId: 'p3', found: true, line: 6, labelId: null, quote: 'glucose is not absorbed by the cells and it remains in the blood.', unsure: false, why: '', partial: false, lacks: '' },
      ],
    };
    const s = scoreHomework(page, j);
    expect(s.points.map((p) => [p.awarded, p.refused, p.where])).toEqual([[1, '', 'lines 2-3'], [0, 'crossed out', 'lines 4-5'], [1, '', 'lines 6-7']]);
    // the quote must START on the named line
    const late = scoreHomework(page, { ...j, points: [{ ...j.points[0], line: 3 }, j.points[1], j.points[2]] });
    expect(late.points[0]).toMatchObject({ awarded: 0, refused: 'quote not on that line' });
  });

  it('labels: wrong place and missing labels earn nothing, the drawing needs a diagram', () => {
    const page: HomeworkRead = { ...bulb, question: 'Draw a labelled diagram of the human heart. (2 marks)', lines: [L(1, 'Draw a labelled diagram of the human heart.', { isQuestion: true })], diagram: { present: true, drawing: 'a heart', labels: [{ id: 'L1', text: 'Aorta', pointsTo: 'arch', unsure: false }, { id: 'L2', text: 'Pulmonary vein', pointsTo: 'right side', unsure: false }] } };
    const j: HomeworkJudge = {
      ...bulbJudge(false), totalMarks: 2,
      scheme: [{ id: 'p1', marks: 1, text: 'drawing', source: 'teacher' }, { id: 'p2', marks: 0.5, text: 'Aorta', source: 'teacher' }, { id: 'p3', marks: 0.5, text: 'Pulmonary vein', source: 'teacher' }],
      points: [
        { pointId: 'p1', found: true, line: 0, labelId: null, quote: '', unsure: false, why: '', partial: false, lacks: '' },
        { pointId: 'p2', found: true, line: null, labelId: 'L1', quote: 'Aorta', unsure: false, why: '', partial: false, lacks: '' },
        { pointId: 'p3', found: true, line: null, labelId: 'L2', quote: 'Pulmonary vein', unsure: false, why: '', partial: false, lacks: '' },
      ],
      labelVerdicts: [{ labelId: 'L1', correctPlace: true, why: '' }, { labelId: 'L2', correctPlace: false, why: 'left atrium side' }],
    };
    expect(scoreHomework(page, j).points.map((p) => p.awarded)).toEqual([1, 0.5, 0]);
  });

  it('half a point (owner 2026-12-19): right but leaves out a part the question asks for; code checks it is a named, short gap', () => {
    const page: HomeworkRead = {
      ...bulb, subject: 'chemistry', marksOnPage: 2, question: 'What does iron need to rust? Why is a bicycle chain oiled? (2 marks)',
      lines: [L(1, 'Q. What does iron need to rust? ...', { isQuestion: true }), L(2, 'Iron needs air to rust.'), L(3, 'Oil keeps air and moisture away from the chain.')],
    };
    const j: HomeworkJudge = {
      ...bulbJudge(true), totalMarks: 2,
      scheme: [{ id: 'p1', marks: 1, text: 'Iron rusts with oxygen and water', source: 'P1' }, { id: 'p2', marks: 1, text: 'Oil keeps air and moisture away', source: 'P1' }],
      points: [
        { pointId: 'p1', found: true, line: 2, labelId: null, quote: 'Iron needs air to rust.', unsure: false, why: 'Water is also needed.', partial: true, lacks: 'water' },
        { pointId: 'p2', found: true, line: 3, labelId: null, quote: 'Oil keeps air and moisture away', unsure: false, why: '', partial: false, lacks: '' },
      ],
    };
    const s = scoreHomework(page, j);
    expect(s.points.map((p) => [p.awarded, p.half ?? false, p.lacks ?? ''])).toEqual([[0.5, true, 'water'], [1, false, '']]);
    // no named gap, or an argument instead of a gap = the full point
    const noGap = scoreHomework(page, { ...j, points: [{ ...j.points[0], lacks: '' }, j.points[1]] });
    expect(noGap.points[0].awarded).toBe(1);
    const essay = scoreHomework(page, { ...j, points: [{ ...j.points[0], lacks: 'a statement that says the iron also needs water vapour from the air around it to rust' }, j.points[1]] });
    expect(essay.points[0].awarded).toBe(1);
  });

  it('half points never apply to labels or the drawing; lost marks and missing ideas are made by code', () => {
    const page: HomeworkRead = { ...bulb, question: 'Draw the heart. (2 marks)', lines: [L(1, 'Draw the heart.', { isQuestion: true })], diagram: { present: true, drawing: 'a heart', labels: [{ id: 'L1', text: 'Aorta', pointsTo: 'arch', unsure: false }] } };
    const j: HomeworkJudge = {
      ...bulbJudge(false), totalMarks: 2,
      scheme: [{ id: 'p1', marks: 1, text: 'drawing', source: 'teacher' }, { id: 'p2', marks: 0.5, text: 'Aorta', source: 'teacher' }, { id: 'p3', marks: 0.5, text: 'Vena cava', source: 'teacher' }],
      points: [
        { pointId: 'p1', found: true, line: 0, labelId: null, quote: '', unsure: false, why: '', partial: true, lacks: 'chambers' },
        { pointId: 'p2', found: true, line: null, labelId: 'L1', quote: 'Aorta', unsure: false, why: '', partial: true, lacks: 'arrow' },
        { pointId: 'p3', found: false, line: null, labelId: null, quote: '', unsure: false, why: 'Label the vena cava too.', partial: false, lacks: '' },
      ],
    };
    const pts = scoreHomework(page, j).points;
    expect(pts.map((p) => p.awarded)).toEqual([1, 0.5, 0]);
    expect(lostMarksOf(pts)).toEqual([{ pointId: 'p3', lost: 0.5, reason: 'Label the vena cava too.' }]);
    // the bulb: a code-refused point and a half point
    const bulbPts = scoreHomework(bulb, bulbJudge(true)).points;
    expect(lostMarksOf(bulbPts)).toEqual([{ pointId: 'p3', lost: 1, reason: 'The working on this line has a mistake (our calculator check agrees).' }]);
    expect(lostMarksOf([{ ...bulbPts[0], awarded: 0.5, half: true, lacks: 'the unit W' }])).toEqual([{ pointId: 'p1', lost: 0.5, reason: 'Half a mark: you left out the unit W.' }]);
  });

  it('NCERT link by code (owner 2026-12-19: the badge must never go missing): key words match a found passage', () => {
    const hit = (content: string) => ({ content, chapter_number: 5, page_start: 85, page_end: 85 }) as never;
    const passages = [
      { id: 'P1', hit: hit('Respiration: glucose is broken down in the cytoplasm into pyruvate.') },
      { id: 'P2', hit: hit('The small intestine is the longest part of the alimentary canal fitted into a compact space because of extensive coiling. The inner lining of the small intestine has numerous finger-like projections called villi which increase the surface area for absorption. The villi are richly supplied with blood vessels which take the absorbed food to each and every cell of the body.') },
    ];
    const scheme = [
      { text: 'Small intestine is long and coiled, giving a large internal surface area for absorption', source: 'teacher' },
      { text: 'Inner wall has many finger-like villi that increase surface area for absorption of digested food', source: 'teacher' },
      { text: 'Villi are richly supplied with blood vessels that carry absorbed food to cells', source: 'P1, P2' },
      { text: 'Bile from the liver emulsifies fats', source: 'teacher' },
      { text: 'Glucose breaks into pyruvate', source: 'P1' },
      { text: 'Villi have a rich blood supply to carry the absorbed food away', source: 'teacher' },
    ];
    linkPassages(scheme, passages);
    expect(scheme.map((x) => x.source)).toEqual(['P2', 'P2', 'P1', 'teacher', 'P1', 'P2']);
  });

  it('a word the judge cut short is put back by code (live arteries report 2026-12-19: "Arte walls ARE elastic")', () => {
    const hit = (content: string) => ({ content, chapter_number: 5, page_start: 93, page_end: 93 }) as never;
    const passages = [{ id: 'P1', hit: hit('It can lead to the rupture of an artery. Arteries are the vessels which carry blood away from the heart. Since the blood emerges from the heart under high pressure, the arteries have thick, elastic walls.') }];
    const judge: HomeworkJudge = {
      ...bulbJudge(false),
      scheme: [{ id: 'p1', marks: 1, text: 'Arteries have thick, elastic walls to withstand high pressure', source: 'P1' }],
      points: [{ pointId: 'p1', found: false, line: 8, labelId: null, quote: '', unsure: false, why: 'Arte walls ARE elastic. The pressure is high, not low.', partial: false, lacks: '' }],
      feedback: { ...feedback, overall: 'Check the photo and plan your answer: the walls form a thick layer.', nextTime: ['Think about the heart and the pressure.'], unclearWords: ['Arte'] },
    };
    const fixes = fixCutWords(judge, { question: 'Why do arteries have thick walls? [3 marks]', lines: [L(2, 'Arteries carry blood from all parts of the body to the heart.')], passages });
    expect(judge.points[0].why).toBe('Artery walls ARE elastic. The pressure is high, not low.');
    expect(fixes).toEqual(['Arte -> Artery']);
    // real words stay, and the student's own words (unclearWords) are never touched
    expect(judge.feedback.overall).toBe('Check the photo and plan your answer: the walls form a thick layer.');
    expect(judge.feedback.nextTime).toEqual(['Think about the heart and the pressure.']);
    expect(judge.feedback.unclearWords).toEqual(['Arte']);
    // without the passage, the question word itself is used
    const j2: HomeworkJudge = { ...judge, points: [{ ...judge.points[0], why: 'Arte walls are thick.' }], feedback: { ...feedback } };
    fixCutWords(j2, { question: 'Why do arteries have thick walls?', lines: [], passages: [] });
    expect(j2.points[0].why).toBe('Arteries walls are thick.');
    // real words that start a marking-point word or a question word stay (older reports: main -> maintain, label -> labelled)
    const j3: HomeworkJudge = { ...judge, scheme: [{ id: 'p1', marks: 1, text: 'Elastic walls maintain blood flow', source: 'teacher' }], points: [{ ...judge.points[0], why: 'The main idea is missing; label the left ventricle.' }], feedback: { ...feedback } };
    expect(fixCutWords(j3, { question: 'Draw a neat labelled diagram of the human heart.', lines: [], passages: [] })).toEqual([]);
  });

  it('watch out names EVERY false claim in a sentence (live small-intestine check 2026-12-19: who makes bile was missed)', () => {
    const sys = judgeMessages('data:image/png;base64,x', bulb, [], 3).map((m) => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join(' ');
    expect(sys).toContain('Check EACH claim inside a sentence on its own');
    expect(sys).toContain('the liver makes bile, not the small intestine');
  });

  it('one crossed-out word does not cross out the whole line (live small-intestine check 2026-12-19: coiled refused)', () => {
    const sys = readMessages('data:image/png;base64,x').map((m) => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join(' ');
    expect(sys).toContain('A WHOLE line crossed out');
    expect(sys).toContain('leave only those words out of');
  });

  it('quote check on a real student page (small intestine 2026-12-19): end of the line before + spelling slips', () => {
    const page = [L(1, 'Q: Explain how the small intestine is adapted (3marks)', { isQuestion: true }), L(3, 'Ans: The Small intestine is a long'),
      L(4, 'and coiled tube. Its'), L(5, 'inner war has many finger like'), L(6, 'projections called villi. They'), L(7, 'increase the surface area to'),
      L(8, 'absorb digested food. The villi'), L(9, 'have thin walls. So food can'), L(10, 'pass through them easily. The')];
    // the sentence starts at the END of line 8, the model named line 9
    expect(findQuote(page, 9, 'The villi have thin walls. So food can pass through them easily.')).toEqual([8, 9, 10]);
    // the model wrote "wall" for the student's "war"
    expect(findQuote(page, 5, 'inner wall has many finger like projections called villi')).toEqual([5, 6]);
    expect(findQuote(page, 3, 'The Small intestine is a long and coiled tube.')).toEqual([3, 4]);
    // still refused: words that are not there, a different number, a quote far from the named line, the question
    expect(findQuote(page, 5, 'inner wall has many hair like projections')).toBeNull();
    expect(findQuote([L(2, 'P = 220 x 0.5 = 11 W')], 2, 'P = 220 x 0.5 = 110 W')).toBeNull();
    expect(findQuote([L(2, 'Carbon is reduced')], 2, 'Carbon is oxidised')).toBeNull();
    expect(findQuote(page, 10, 'The villi have thin walls')).toBeNull();
    expect(findQuote(page, 3, 'Explain how the small intestine')).toBeNull();
  });

  it('the scheme must add up to the total in half marks', () => {
    expect(schemeOk(bulbJudge(false), 3)).toBe(true);
    expect(schemeOk(bulbJudge(false), 5)).toBe(false);
    expect(schemeOk({ ...bulbJudge(false), scheme: [{ id: 'p1', marks: 0.3, text: 'xxx', source: 't' }], totalMarks: 0.3 }, null)).toBe(false);
  });
});

// ---------------------------------------------------------------- the run, with fake models
const reply = (content: unknown, model = 'anthropic/claude-haiku-5.5'): AicResult => ({ content: JSON.stringify(content), model, inputTokens: 10, outputTokens: 10, costInr: 0.01, latencyMs: 5 });
const prismScience = { answers: { lane: { type: 'choice', choice: 'science', confidence: 0.95, probabilities: { science: 0.95 } } }, inputTokens: 5, latencyMs: 5, costInr: 0 } as never;

function deps(over: Partial<HomeworkDeps> & { replies: AicResult[] }): HomeworkDeps & { charges: number } {
  const queue = [...over.replies];
  const d = {
    charges: 0,
    aic: vi.fn(async () => { const r = queue.shift(); if (!r) throw new Error('no more replies'); return r; }),
    decide: vi.fn(async () => prismScience),
    retrieve: vi.fn(async () => ({ status: 'none' as const, hits: [] })),
    beforeCharge: vi.fn(async () => { d.charges++; return true; }),
    ...over,
  };
  return d;
}

describe('runHomework', () => {
  it('a turned photo stops before any charge', async () => {
    const d = deps({ replies: [reply({ ...bulb, photo: { ...photo, rotation: 180 } })] });
    const r = await runHomework('data:image/png;base64,AA', null, d);
    expect(r).toMatchObject({ kind: 'turn', rotation: 180 });
    expect(d.charges).toBe(0);
  });

  it('an unreadable photo and a non-science page are free', async () => {
    const d1 = deps({ replies: [reply({ readable: false, reason: 'too blurry', retakeTip: 'more light' })] });
    expect(await runHomework('x', null, d1)).toMatchObject({ kind: 'unreadable', tip: 'more light' });
    const d2 = deps({ replies: [reply({ ...bulb, subject: 'other', question: 'Write a letter to your friend about your holidays.' })], decide: vi.fn(async () => { throw new Error('prism down'); }) });
    expect(await runHomework('x', null, d2)).toMatchObject({ kind: 'declined', lane: 'other_subject' });
    expect(d1.charges + d2.charges).toBe(0);
  });

  it('a science question beyond the book (Mars) is marked, not declined: teacher points, no textbook (owner 2026-12-12)', async () => {
    const d = deps({ replies: [reply({ ...bulb, subject: 'physics', question: 'Why does Mars look red? (3 marks)' }), reply(bulbJudge(true))] });
    const r = await runHomework('x', null, d);
    expect(r.kind).toBe('done');
    if (r.kind !== 'done') return;
    expect(r.report).toMatchObject({ subject: 'physics', inBook: 'none', citations: [] });
    expect(d.charges).toBe(1);
  });

  it('reads, charges once, judges, and code counts 2 of 3', async () => {
    const d = deps({ replies: [reply(bulb), reply(bulbJudge(true))] });
    const r = await runHomework('x', null, d);
    expect(r.kind).toBe('done');
    if (r.kind !== 'done') return;
    expect(r.report).toMatchObject({ marks: 2, totalMarks: 3, marksFrom: 'page', subject: 'physics', inBook: 'none' });
    expect(d.charges).toBe(1);
  });

  it('one marking scheme per question per student (owner 2026-12-19): the first good scheme is saved, later checks reuse it exactly', async () => {
    const saved = new Map<string, unknown>();
    const store = { getScheme: vi.fn(async (k: string) => (saved.get(k) as never) ?? null), saveScheme: vi.fn(async (k: string, sc: unknown) => { saved.set(k, sc); }) };
    // run 1: no saved scheme -> the judge's scheme is kept
    const r1 = await runHomework('x', null, deps({ replies: [reply(bulb), reply(bulbJudge(true))], ...store }));
    expect(store.saveScheme).toHaveBeenCalledTimes(1);
    // run 2: the judge writes DIFFERENT points (2 easy ones), but the saved 3-point scheme wins
    const other = { ...bulbJudge(true), totalMarks: 3, scheme: [{ id: 'p1', marks: 2, text: 'any formula', source: 'teacher' }, { id: 'p2', marks: 1, text: 'any number', source: 'teacher' }] };
    const d2 = deps({ replies: [reply(bulb), reply(other)], ...store });
    const r2 = await runHomework('x', null, d2);
    if (r1.kind !== 'done' || r2.kind !== 'done') throw new Error('not done');
    expect(r2.report.points.map((p) => [p.id, p.marks, p.text])).toEqual(r1.report.points.map((p) => [p.id, p.marks, p.text]));
    expect(r2.report.marks).toBe(r1.report.marks);
    expect(store.saveScheme).toHaveBeenCalledTimes(1);
    // the judge was shown the fixed points
    const judgeText = JSON.stringify((d2.aic as ReturnType<typeof vi.fn>).mock.calls[1][1]);
    expect(judgeText).toContain('FIXED MARKING SCHEME');
    expect(judgeText).toContain('P = 110 W');
  });

  it('schemeKey: the same question from two photos gives one key; another total gives another', async () => {
    const a = await schemeKey('Q. Explain how the small intestine is adapted for absorption of digested food. (3 marks)', 3);
    const b = await schemeKey('explain how the Small Intestine is adapted for absorption of digested food?', 3);
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await schemeKey('Explain how the small intestine is adapted for absorption of digested food.', 5)).not.toBe(a);
  });

  it('an unusable judge reply falls back to Muse Ember; both failing is "failed" after the charge', async () => {
    const bad = reply({ totalMarks: 5, scheme: [], points: [] });
    const ok = await runHomework('x', null, deps({ replies: [reply(bulb), bad, reply(bulbJudge(true), 'meta/muse-ember')] }));
    expect(ok.kind === 'done' && ok.report.models.judge).toBe('meta/muse-ember');
    const failed = await runHomework('x', null, deps({ replies: [reply(bulb), bad, bad] }));
    expect(failed).toMatchObject({ kind: 'failed', charged: true });
  });

  it('ONE answer over 2 pages (owner 2026-12-19): both pages read, lines numbered on, the judge sees both photos, one charge', async () => {
    const p1: HomeworkRead = { ...bulb, lines: bulb.lines.slice(0, 4) };
    const p2: HomeworkRead = { ...bulb, question: '', marksOnPage: null, lines: [L(1, 'P = 220 x 0.5'), L(2, 'P = 11 W'), L(3, '∴ Power of the bulb = 11 W')] };
    const d = deps({ replies: [reply(p1), reply(p2), reply(bulbJudge(true))] });
    const r = await runHomework(['data:image/png;base64,P1', 'data:image/png;base64,P2'], null, d);
    if (r.kind !== 'done') throw new Error(r.kind);
    // the same marks as the one-page bulb answer: line 6 (page 2, line 2) has the wrong 11 W
    expect(r.report).toMatchObject({ marks: 2, totalMarks: 3, pages: 2 });
    expect(r.report.lines.map((l) => [l.n, l.page])).toEqual([[1, 1], [2, 1], [3, 1], [4, 1], [5, 2], [6, 2], [7, 2]]);
    expect(d.charges).toBe(1);
    const calls = (d.aic as ReturnType<typeof vi.fn>).mock.calls;
    expect(JSON.stringify(calls[1][1])).toContain('page 2 of 2 of ONE answer');
    const judge = JSON.stringify(calls[2][1]);
    expect(judge).toContain('P1');
    expect(judge).toContain('P2');
    expect(judge).toContain('--- Page 2 ---');
  });

  it('a turned or unreadable SECOND page stops the check free and says which page', async () => {
    const d1 = deps({ replies: [reply(bulb), reply({ ...bulb, photo: { ...photo, rotation: 90 } })] });
    expect(await runHomework(['a', 'b'], null, d1)).toMatchObject({ kind: 'turn', rotation: 90, page: 2 });
    const d2 = deps({ replies: [reply(bulb), reply(bulb), reply({ readable: false, reason: 'Too dark.', retakeTip: 'more light' })] });
    expect(await runHomework(['a', 'b', 'c'], null, d2)).toMatchObject({ kind: 'unreadable', reason: 'Page 3: Too dark.', page: 3 });
    expect(d1.charges + d2.charges).toBe(0);
  });

  it('never more than 3 pages', async () => {
    const d = deps({ replies: [reply(bulb), reply(bulb), reply(bulb), reply(bulbJudge(true))] });
    const r = await runHomework(['a', 'b', 'c', 'd'], null, d);
    expect(r.kind === 'done' && r.report.pages).toBe(3);
  });

  it('an unsure earned point is dropped when the second examiner (Ember) does not find it', async () => {
    const j = bulbJudge(false);
    j.points[0].unsure = true;
    const r = await runHomework('x', null, deps({ replies: [reply(bulb), reply(j), reply({ points: [{ pointId: 'p1', found: false }] }, 'meta/muse-ember')] }));
    expect(r.kind === 'done' && r.report.points[0]).toMatchObject({ awarded: 0, secondOpinion: 'disagreed' });
  });
});

describe('mergePages', () => {
  it('question + marks from the page that has them, labels renumbered, diagram from any page', async () => {
    const { mergePages } = await import('../src/agents/homework.ts');
    const a: HomeworkRead = { ...bulb, subject: 'unknown', lines: [L(1, 'Q. Draw the heart (5 marks)', { isQuestion: true }), L(2, 'The heart has four chambers.')], diagram: { present: false, drawing: '', labels: [] } };
    const b: HomeworkRead = { ...bulb, subject: 'biology', question: '', marksOnPage: null, photo: { ...photo, cutOff: true }, lines: [L(1, 'Blood goes to the lungs.')],
      diagram: { present: true, drawing: 'a heart', labels: [{ id: 'L1', text: 'Aorta', pointsTo: 'top vessel', unsure: false }] } };
    const m = mergePages([a, b]);
    expect(m).toMatchObject({ subject: 'biology', marksOnPage: 3, question: bulb.question, photo: { cutOff: true } });
    expect(m.lines.map((l) => [l.n, l.page, l.text])).toEqual([[1, 1, 'Q. Draw the heart (5 marks)'], [2, 1, 'The heart has four chambers.'], [3, 2, 'Blood goes to the lungs.']]);
    expect(m.diagram).toMatchObject({ present: true, drawing: 'Page 2: a heart', labels: [{ id: 'L1', page: 2, text: 'Aorta' }] });
    // one page: unchanged (no page numbers added)
    expect(mergePages([bulb])).toBe(bulb);
  });
});

describe('homeworkSearchText', () => {
  it('drops "Q.", "(3 marks)" and drawing instructions, and adds the start of the answer (owner test 2026-12-12)', async () => {
    const { homeworkSearchText } = await import('../src/agents/homework.ts');
    const insulin = homeworkSearchText({
      question: 'Q. Why can a person with damaged pancreatic cells develop high blood sugar ? (3 marks)',
      lines: [L(1, 'Q. Why can ...', { isQuestion: true }), L(2, 'Ans:- Pancreas is a gland in our body. It'), L(3, 'produces a hormone called insulin.'), L(4, 'wrong line', { struck: true })],
    });
    expect(insulin).toBe('. Why can a person with damaged pancreatic cells develop high blood sugar ? - Pancreas is a gland in our body. It produces a hormone called insulin.');
    const heart = homeworkSearchText({ question: 'Draw a neat labelled diagram of the human heart. (5 marks)', lines: [L(1, 'Aorta')] });
    expect(heart).toBe('a of the human heart. Aorta');
  });
});
