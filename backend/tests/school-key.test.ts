import { describe, expect, it } from 'vitest';
import { bohrOf, byId, checkKey, drawingShown, fixShells, distillationNote, fitPartMarks, fixPartTotals, partMarksOf, isClass10, marksNote, readKeyPaper, solveKey, tidyPoints, wrongSums, type KeyCall, type KeyQuestion, type KeySolution } from '../src/agents/school-key.ts';
import type { AicChatFn } from '../src/shared/aicredits.ts';
import type { ChunkHit } from '../src/shared/retrieval.ts';

const HAIKU = 'anthropic/claude-haiku-5.5';
const head = { className: 'X', subject: 'Biology', chapter: 'Life Processes' };
const q = (over: Partial<KeyQuestion>): KeyQuestion => ({ id: '1', type: 'written', marks: 1, passage: '', text: 'Why do villi help absorption?', options: [], hasOr: false, figure: false, ...over });
const s = (over: Partial<KeySolution>): KeySolution => ({ id: '1', option: '', why: '', points: [], diagram: '', atom: null, ...over });
const abcd = ['a', 'b', 'c', 'd'].map((letter) => ({ letter, text: `Option ${letter}` }));

/** Replies by job (told from the system prompt) and model; undefined = the call fails. */
interface Replies { read?: unknown; solve?: (model: string) => unknown; compare?: unknown; review?: (model: string) => unknown; settle?: (model: string) => unknown }
function aic(replies: Replies, seen: string[] = []): AicChatFn {
  return async (model, messages) => {
    const sys = String(messages[0].content);
    seen.push(JSON.stringify(messages[1].content));
    const out = sys.startsWith('You read') ? replies.read
      : sys.startsWith('Two teachers') ? replies.compare
        : sys.startsWith('Draft answers') ? replies.settle?.(model)
        : sys.startsWith('You are a strict') ? (replies.review ? replies.review(model) : { problems: [] })
          : replies.solve?.(model);
    if (out === undefined) throw new Error('aicredits: HTTP 500');
    return { content: JSON.stringify(out), model, inputTokens: 1, outputTokens: 1, costInr: 0.1, latencyMs: 5 };
  };
}
const check = (questions: KeyQuestion[], a: KeySolution[], b: KeySolution[], d: AicChatFn, retrieve?: () => Promise<ChunkHit[]>, h = head) =>
  checkKey(h, questions, a, b, { aic: d, retrieve }, [], 1000);

describe('school key: code checks', () => {
  it('wrongSums finds wrong arithmetic', () => {
    expect(wrongSums('(40 / 340) × 100 = 12.8')).toHaveLength(1);
    expect(wrongSums('n = 35 − 17 = 16')).toEqual(['35 − 17 = 18, not 16']);
    expect(wrongSums('62 x 50 / 100 = 32')).toEqual(['62 × 50 / 100 = 31, not 32']);
    expect(wrongSums('Mass is 2 + 2 = 5 u')).toEqual(['2 + 2 = 4, not 5']);
  });
  it.each(['Mass % = (40 / 340) × 100 = 11.76', '35 × 0.75 + 37 × 0.25 = 35.5 u', 'n = 35 − 17 = 18', '40 g / 340 g = 0.118', 'Cl-35 has 35 - 17 = 18',
    '2, 8, 2 = 12', 'H2 + 3 = 5', '6 × 10^23', '2 × 3 = 2 × 10^3', '1/12 = 0.08', '5 = 5', '40/340 × 100 = 11.8%', 'x = 10 (since 5 + 5 = 10)', 'mass needed = 62 x 50 / 100 = 31 g', 'i. mass % = 20 / (20 + 100) x 100 = 16.7 %.', '20 g + 60 / 100 = 5', 'from Cl-35 - 17 = 18', '(35 x 75 + 37 x 25) / 100 = (2625 + 925) / 100 = 3550 / 100 = 35.5'])('wrongSums leaves "%s" alone', (t) => {
    expect(wrongSums(t)).toEqual([]);
  });
  it('bohrOf works out the shells from the atomic number', () => {
    expect(bohrOf({ z: 12, a: 24, charge: 0 })).toEqual({ symbol: 'Mg', p: 12, n: 12, shells: [2, 8, 2] });
    expect(bohrOf({ z: 11, a: 23, charge: 1 })).toEqual({ symbol: 'Na+', p: 11, n: 12, shells: [2, 8] });
    expect(bohrOf({ z: 20, a: null, charge: 0 })).toEqual({ symbol: 'Ca', p: 20, n: null, shells: [2, 8, 8, 2] });
    expect(bohrOf(null)).toBeNull();
  });
  it('fixShells puts a neutral atom right and leaves ions alone (Set 5 Q21)', () => {
    expect(fixShells('(a) X (Z = 12): 2,8; Y (Z = 17): 2,8,7.')).toBe('(a) X (Z = 12): 2,8,2; Y (Z = 17): 2,8,7.');
    expect(fixShells('X (magnesium, Z=12): 2, 8')).toBe('X (magnesium, Z=12): 2, 8, 2');
    expect(fixShells('Atomic number 19: 2,8,9')).toBe('Atomic number 19: 2,8,8,1');
    expect(fixShells('Sodium (2,8) and Cl (2,8,8) atoms')).toBe('Sodium (2,8,1) and Cl (2,8,7) atoms');
    for (const same of ['Mg2+ (Z = 12): 2,8', 'Mg2+ (2,8) and Cl- (2,8,8)', 'the sodium ion (2,8)', 'Magnesium ion (Z = 12): 2,8', 'X (Z = 12): 2,8 after losing two electrons', 'Mg (Z = 12) loses two electrons and becomes 2,8', 'Na (2,8,1), O (2,6), K: 2,8,8,1', 'CO2: 2,3 points', 'Z = 26: 2,8,14,2']) expect(fixShells(same)).toBe(same);
  });
  it('fixShells stays fast on long runs of spaces', () => {
    const t = performance.now();
    for (const lead of ['Z=1', 'atomic number', 'Na', 'Z=12: 2', 'Z=12: 2,8,2']) expect(fixShells(`${lead}${' '.repeat(790)}x`)).toBe(`${lead}${' '.repeat(790)}x`);
    expect(performance.now() - t).toBeLessThan(500);
  });
  it('marksNote adds up each side of an OR', () => {
    const p = (text: string, marks: number) => ({ text, marks });
    expect(marksNote({ marks: 2 }, [p('a', 1), p('b', 1), p('OR: c', 1), p('d', 1)])).toBeNull();
    expect(marksNote({ marks: 2 }, [p('a', 1), p('b', 1), p('OR: c', 1)])).toMatch(/add up to 1,/);
    expect(marksNote({ marks: 1 }, [])).toMatch(/No marking points/);
  });
  it('tidyPoints: no "(1 mark)" at the end, one OR per side', () => {
    const t = tidyPoints(['Valency 1 (1 mark)', 'Valency 2 (0.5 marks).', 'OR: Draw', 'OR: Gains 2 electrons'].map((text) => ({ text, marks: 1 })));
    expect(t.map((p) => p.text)).toEqual(['Valency 1', 'Valency 2', 'OR: Draw', 'Gains 2 electrons']);
    expect(marksNote({ marks: 2 }, t)).toBeNull();
  });
  it('distillationNote: the printed boiling points decide', () => {
    const acetone = 'acetone (boiling point 56 °C) and water (boiling point 100 °C). Table: 293 K (20 °C), 313 K (40 °C)';
    expect(distillationNote(acetone, 'Method: fractional distillation')).toMatch(/differ by 44 degrees/);
    expect(distillationNote(acetone, 'Method: simple distillation')).toBeNull();
    expect(distillationNote('A (boiling point 78 °C) and B (boiling point 100 °C)', 'Simple distillation')).toMatch(/only 22/);
    expect(distillationNote('Separate salt and water', 'fractional distillation')).toBeNull();
  });
  it('isClass10', () => {
    expect(['X', '10', 'Class X', '10th', 'x'].every(isClass10)).toBe(true);
    expect(['IX', '9', 'XI', '', '100'].some(isClass10)).toBe(false);
  });
});

describe('school key: read', () => {
  const read = {
    isQuestionPaper: true, school: 'Green Valley School', faculty: 'A. Teacher', test: 'Revision Test', class: 'CLASS IX', subject: 'Chemistry', chapter: 'Atom', maxMarks: '25',
    passages: [{ id: '20', text: 'Read the case.' }],
    questions: [
      { id: 1, type: 'mcq', marks: 0.5, passageId: '', text: 'Who?', options: abcd },
      { id: '20(i)', type: 'written', marks: 1, passageId: '20', text: 'Why?', options: null },
      { id: '20(i)', type: 'written', marks: 1, text: 'How?' },
    ],
  };
  it('keeps the heading, gives parts their passage, makes ids unique', async () => {
    const r = await readKeyPaper(['data:application/pdf;base64,AA'], { aic: aic({ read }) }, [], 1000);
    if (r.kind !== 'ok') throw new Error(r.kind);
    expect(r.paper).toMatchObject({ school: 'Green Valley School', faculty: 'A. Teacher', className: 'IX', maxMarks: 25 });
    expect(r.paper.questions.map((x) => [x.id, x.passage])).toEqual([['1', ''], ['20(i)', 'Read the case.'], ['20(i)-2', '']]);
  });
  it('not a paper / a failed call', async () => {
    expect((await readKeyPaper(['x'], { aic: aic({ read: { ...read, isQuestionPaper: false } }) }, [], 1000)).kind).toBe('not_a_paper');
    const calls: KeyCall[] = [];
    expect((await readKeyPaper(['x'], { aic: aic({}) }, calls, 1000)).kind).toBe('failed');
    expect(calls[0].error).toMatch(/500/);
  });
});

describe('school key: solve', () => {
  it('asks both examiners the same thing, without any school or teacher name; one may fail', async () => {
    const seen: string[] = [];
    const withNames = { ...head, school: 'Green Valley', faculty: 'A. Teacher' };
    const solve = (m: string) => (m === HAIKU ? { answers: [s({ points: [{ text: 'x', marks: 1 }] })] } : undefined);
    const r = await solveKey(withNames, [q({})], { aic: aic({ solve }, seen) }, [], 1000);
    expect(r.first).toHaveLength(1);
    expect(r.second).toEqual([]);
    expect(seen).toHaveLength(2);
    expect(seen.join()).not.toMatch(/Green Valley|A\. Teacher/);
  });
});

describe('school key: check', () => {
  const mcq = q({ type: 'mcq', options: abcd });
  const written = s({ points: [{ text: 'Villi increase the surface area for absorption of digested food', marks: 1 }] });
  const agree = { results: [{ id: '1', agree: true, note: '' }] };

  it('ok only when both agree and nobody found a mistake', async () => {
    expect((await check([mcq], [s({ option: '(B)' })], [s({ option: 'b' })], aic({})))[0]).toMatchObject({ option: 'b', status: 'ok', notes: [] });
    expect((await check([mcq], [s({ option: 'b' })], [s({ option: 'c', why: 'Because.' })], aic({})))[0]).toMatchObject({ status: 'check', notes: ['The second examiner chose (c): Because.'] });
    expect((await check([q({})], [written], [written], aic({ compare: agree })))[0].status).toBe('ok');
    expect((await check([q({})], [written], [written], aic({ compare: { results: [{ id: '1', agree: false, note: 'Different method.' }] } })))[0]).toMatchObject({ status: 'check', notes: ['Different method.'] });
  });
  it('two agreeing examiners are still flagged when a reviewer finds a mistake (the acetone + water case)', async () => {
    const review = (m: string) => ({ problems: m === HAIKU ? [] : [{ id: '1', problem: 'The gap is more than 25 K.', fix: 'Simple distillation.' }] });
    expect((await check([q({})], [written], [written], aic({ compare: agree, review })))[0])
      .toMatchObject({ status: 'check', notes: ['The gap is more than 25 K. Suggested: Simple distillation.'] });
  });
  it('an objection goes away only when BOTH models clear it on the second look', async () => {
    const compare = { results: [{ id: '1', agree: false, note: 'One key gives more detail.' }] };
    const look = (keyWrong: boolean) => ({ results: [{ id: '1', keyWrong, problem: keyWrong ? 'Wrong unit.' : '', fix: keyWrong ? 'Write nm.' : '' }] });
    const run = async (settle: (m: string) => unknown) => (await check([q({})], [written], [written], aic({ compare, settle })))[0];
    expect(await run(() => look(false))).toMatchObject({ status: 'ok', notes: [] });
    expect(await run((m) => look(m !== HAIKU))).toMatchObject({ status: 'check', notes: ['Wrong unit. Suggested: Write nm.'] });
    // a look that failed, or did not mention the question, clears nothing
    expect(await run((m) => (m === HAIKU ? look(false) : undefined))).toMatchObject({ status: 'check', notes: ['One key gives more detail.'] });
    expect(await run((m) => (m === HAIKU ? look(false) : { results: [] }))).toMatchObject({ status: 'check', notes: ['One key gives more detail.'] });
  });
  it('the second look never clears a code check, and is not asked when nobody objected', async () => {
    const k = s({ points: [{ text: 'n = 35 − 17 = 16', marks: 1 }] });
    const clear = () => ({ results: [{ id: '1', keyWrong: false, problem: '', fix: '' }] });
    const review = () => ({ problems: [{ id: '1', problem: 'Wrong sum.', fix: '18' }] });
    expect((await check([q({})], [k], [k], aic({ compare: agree, review, settle: clear })))[0].notes).toEqual(['Calculator check: 35 − 17 = 18, not 16.']);
    const calls: KeyCall[] = [];
    await checkKey(head, [q({})], [written], [written], { aic: aic({ compare: agree }) }, calls, 1000);
    expect(calls.some((c) => c.agent === 'school_key_settle')).toBe(false);
  });
  it('the live acetone answer (both agreed, no reviewer objected) is flagged by code', async () => {
    const k = s({ points: [{ text: 'Method: fractional distillation (simple distillation also acceptable for this difference).', marks: 1 }] });
    const [i] = await check([q({ passage: 'acetone (boiling point 56 °C) and water (boiling point 100 °C)' })], [k], [k], aic({ compare: agree }));
    expect(i).toMatchObject({ status: 'check' });
    expect(i.notes).toHaveLength(2);
  });
  it('a missing atom or mass is filled from the other examiner; a different atom is flagged', async () => {
    const at = (atom: KeySolution['atom']) => s({ points: written.points, atom });
    const run = async (x: KeySolution['atom'], y: KeySolution['atom']) => (await check([q({})], [at(x)], [at(y)], aic({ compare: agree })))[0];
    expect(await run({ z: 8, a: null, charge: 0 }, { z: 8, a: 16, charge: 0 })).toMatchObject({ status: 'ok', bohr: { symbol: 'O', n: 8 } });
    expect((await run({ z: 8, a: 16, charge: 0 }, { z: 9, a: 19, charge: 0 })).status).toBe('check');
  });
  it('a step that did not run never looks ok', async () => {
    expect((await check([q({})], [written], [written], aic({})))[0].notes).toEqual(['The two answers could not be compared.']);
    expect((await check([q({})], [written], [], aic({ compare: agree })))[0].notes).toEqual(['Only one examiner answered this question.']);
    expect((await check([mcq], [s({ option: 'a' })], [s({ option: 'a' })], aic({ review: () => undefined })))[0].status).toBe('check');
    expect((await check([q({})], [], [], aic({})))[0]).toMatchObject({ status: 'check', points: [], notes: ['No answer was written for this question.'] });
  });
  it('unreadable, picture, missing marks and wrong sums are flagged', async () => {
    const k = s({ points: [{ text: 'n = 35 − 17 = 16', marks: 1 }] });
    const [i] = await check([q({ text: 'Find [unreadable]', figure: true, marks: 0 })], [k], [k], aic({ compare: agree }));
    expect(i.notes).toHaveLength(4); // unreadable, no marks, the points do not add up, calculator
  });
  it('part marks come from the paper (owner 2026-12-22)', async () => {
    const text = 'The diagram shows refining. [DC supply: + on the left (a) and - on the right.] (a) Identify P and Q. [1] (b) Name R. [1] (c) What happens to impurities? [1]';
    const q19 = q({ marks: 3, text, figure: true });
    expect(partMarksOf(q19)).toEqual([{ part: 'a', marks: 1 }, { part: 'b', marks: 1 }, { part: 'c', marks: 1 }]);
    expect(partMarksOf({ ...q19, marks: 4 })).toBeNull(); // printed marks must add up
    expect(partMarksOf({ ...q19, text: '(a) Identify P. [1] (b) Name R.' })).toBeNull(); // every part needs its marks
    expect(partMarksOf({ ...q19, hasOr: true })).toBeNull();
    expect(partMarksOf(q({ marks: 2, text: 'Why do villi help absorption? [2]' }))).toBeNull();
    const P = (t: string, m: number) => ({ text: t, marks: m });
    // the live slip: no labels, one point per part, (a) got ½
    const plain = fitPartMarks(partMarksOf(q19), [P('P is impure copper, Q pure copper.', 0.5), P('R is acidified CuSO4.', 1), P('Anode mud.', 1)]);
    expect(plain).toEqual({ notes: [], points: [P('(a) P is impure copper, Q pure copper.', 1), P('(b) R is acidified CuSO4.', 1), P('(c) Anode mud.', 1)] });
    // labelled: a one-point part is fixed, a many-point part that does not add up is named
    const parts = [{ part: 'a', marks: 2 }, { part: 'b', marks: 1 }];
    expect(fitPartMarks(parts, [P('(a) Roasting', 0.5), P('(a) Excess air', 0.5), P('(b) ZnCO3 -> ZnO + CO2', 2)])).toEqual({
      points: [P('(a) Roasting', 0.5), P('(a) Excess air', 0.5), P('(b) ZnCO3 -> ZnO + CO2', 1)],
      notes: ['Part (a): the points add up to 1, but the paper gives 2.'],
    });
    expect(fitPartMarks(parts, [P('(a) Roasting', 1), P('Excess air', 1), P('(b) Calcination', 1)]).notes).toEqual([]); // unlabelled line carries on in (a)
    expect(fitPartMarks(parts, [P('one', 1), P('two', 1), P('three', 1)]).points[0].text).toBe('one'); // counts differ: left alone
    expect(fitPartMarks(parts, [P('(a) x', 2), P('OR: y', 2)]).points[1].text).toBe('OR: y');
    const [item] = await check([q19], [s({ points: [P('P is impure copper.', 0.5), P('R is CuSO4.', 1), P('Anode mud.', 1)] })], [s({ points: [P('x', 3)] })], aic({ compare: agree }));
    expect(item).toMatchObject({ status: 'ok', notes: [] });
    expect(item.points.map((x) => x.marks)).toEqual([1, 1, 1]);
  });
  it('a total read wrong is fixed from the printed part marks only when the paper then adds up', () => {
    const q18 = q({ id: '18', marks: 2, text: '(a) Term? [1] (b) Property? [1] (c) Explain. [1]' });
    const rest = q({ id: '17', marks: 22, text: 'Other questions' });
    expect(fixPartTotals([rest, q18], 25).map((x) => x.marks)).toEqual([22, 3]);
    expect(fixPartTotals([rest, q18], 24).map((x) => x.marks)).toEqual([22, 2]); // the paper would not add up: unchanged
    expect(fixPartTotals([rest, q18], 0).map((x) => x.marks)).toEqual([22, 3]); // no printed total
    expect(fixPartTotals([rest, q({ marks: 3, text: '(a) x [2] (b) y [1]' })], 25).map((x) => x.marks)).toEqual([22, 3]);
  });
  it('the mistake hunt and the second look see the drawing line (owner 2026-12-22)', async () => {
    const seen: string[] = [];
    const k = s({ points: [{ text: 'Na loses one electron', marks: 1 }], diagram: 'Na+ with no dots; O2- with eight dots in brackets' });
    const objection = { problems: [{ id: '1', problem: 'No dot structures', fix: 'Draw them' }] };
    await check([q({ text: 'Draw the electron-dot structures. [1]' })], [k], [k], aic({ compare: agree, review: () => objection, settle: () => ({ results: [{ id: '1', keyWrong: false, problem: '', fix: '' }] }) }, seen));
    expect(seen.filter((x) => x.includes('eight dots in brackets')).length).toBeGreaterThanOrEqual(4); // 2 reviews + 2 second looks
  });
  it('the checker judges the picture on the page, not the hidden drawing note (Set 4 Q18)', async () => {
    const na2o = q({ text: 'Draw the electron-dot structures of sodium and oxygen. Show how sodium oxide forms.' });
    const k = s({ points: [{ text: 'Two Na give one electron each to O, forming Na2O.', marks: 1 }], diagram: 'Draw two arrows from each Na atom.' });
    const words = drawingShown(na2o, k);
    expect(words).toContain('1 from each Na, 2 in all, to O');
    expect(words).toContain('2 Na+ with no dots, labelled cation, and 1 O2- in square brackets with 8 dots, labelled anion');
    const seen: string[] = [];
    await check([na2o], [k], [k], aic({ compare: agree, review: () => ({ problems: [{ id: '1', problem: 'x', fix: '' }] }), settle: () => ({ results: [] }) }, seen));
    expect(seen).toHaveLength(5); // compare, 2 reviews, 2 second looks
    for (const x of seen) { expect(x).toContain('FINISHED PICTURE'); expect(x).not.toContain('two arrows from each'); }
    // nothing drawn by code: the note is what the teacher sees, so it is judged
    expect(drawingShown(q({ text: 'Draw the action of steam on a metal.' }), s({ diagram: 'A tube with wet glass wool.' }))).toBe('A tube with wet glass wool.');
    expect(drawingShown(q({}), s({ diagram: 'x', atom: { z: 12, a: 24, charge: 0 } }))).toBe('FINISHED PICTURE: Bohr diagram of Mg: 12 protons, 12 neutrons, electrons in shells 2, 8, 2.');
  });
  it('a caught mistake with no other answer is written again, and used only when BOTH models pass it (Set 5 Q21)', async () => {
    const bad = s({ points: [{ text: 'Mg gives one electron in all.', marks: 1 }] });
    const run = async (secondLook: (m: string) => boolean, marks = 1) => {
      let looks = 0;
      const wrong = (keyWrong: boolean) => ({ results: [{ id: '1', keyWrong, problem: keyWrong ? 'Mg gives two electrons.' : '', fix: '' }] });
      const d = aic({
        review: () => ({ problems: [{ id: '1', problem: 'Mg gives two.', fix: '' }] }),
        settle: (m) => wrong((looks += 1) <= 2 ? true : secondLook(m)),
        solve: () => ({ answers: [s({ points: [{ text: 'Mg gives two electrons.', marks }] })] }),
      });
      return (await checkKey(head, [q({})], [bad], [], { aic: d }, [], 60_000))[0];
    };
    const fixed = await run(() => false);
    expect(fixed.points[0].text).toBe('Mg gives two electrons.');
    expect(fixed.notes).toEqual(['Corrected after a second look. The first draft was wrong: Mg gives two electrons.', 'Only one examiner answered this question.']);
    for (const kept of [await run((m) => m === HAIKU), await run(() => false, 3)]) { // one model still says wrong; marks do not add up
      expect(kept.points[0].text).toBe('Mg gives one electron in all.');
      expect(kept.notes[0]).toBe('Mg gives two electrons.'); // the mistake first
    }
  });
  it('a failed service call is tried once more, only with time to spare', async () => {
    let n = 0;
    const flaky: AicChatFn = async (model, messages, o) => {
      n += 1;
      if (n === 1) throw new Error('aicredits deepseek: HTTP 500');
      return aic({ solve: () => ({ answers: [written] }) })(model, messages, o);
    };
    const calls: KeyCall[] = [];
    const out = await solveKey(head, [q({})], { aic: flaky }, calls, 20_000);
    expect(n).toBe(3); // 1 failed + 1 retry + the other examiner
    expect([out.first.length, out.second.length]).toEqual([1, 1]);
    expect(calls.filter((c) => c.error?.includes('tried again'))).toHaveLength(1);
    let m = 0;
    const down: AicChatFn = async () => { m += 1; throw new Error('aicredits: HTTP 401'); };
    await solveKey(head, [q({})], { aic: down }, [], 20_000);
    expect(m).toBe(2); // not a service hiccup: no retry
  });
  it('MCQ correction: the second letter wins only when BOTH second looks name it (owner 2026-12-22)', async () => {
    const k2 = s({ option: 'd', why: 'Potassium is 2,8,8,1: four shells.' });
    const look = (o1: string, o2: string) => (m: string) => ({ results: [{ id: '1', keyWrong: true, problem: 'K is 2,8,8,1, so four shells.', fix: 'Answer d.', option: m === HAIKU ? o1 : o2 }] });
    const [fixed] = await check([mcq], [s({ option: 'c', why: 'Three shells.' })], [k2], aic({ settle: look('d', '(D)') }));
    expect(fixed).toMatchObject({ option: 'd', why: 'Potassium is 2,8,8,1: four shells.', status: 'check', notes: ['Corrected from (c) to (d) after a second look: K is 2,8,8,1, so four shells.'] });
    // the looks name different letters, or only one says wrong: the key is not changed
    expect((await check([mcq], [s({ option: 'c' })], [k2], aic({ settle: look('d', 'b') })))[0].option).toBe('c');
    const half = (m: string) => ({ results: [{ id: '1', keyWrong: m === HAIKU, problem: 'x', fix: '', option: m === HAIKU ? 'd' : '' }] });
    expect((await check([mcq], [s({ option: 'c' })], [k2], aic({ settle: half })))[0].option).toBe('c');
    // both looks back the key: it stays, the code note about the other letter stays too
    const keep = () => ({ results: [{ id: '1', keyWrong: false, problem: '', fix: '', option: '' }] });
    expect((await check([mcq], [s({ option: 'c' })], [k2], aic({ settle: keep })))[0]).toMatchObject({ option: 'c', notes: ['The second examiner chose (d): Potassium is 2,8,8,1: four shells.'] });
  });
  it('written correction: the other answer wins only when BOTH second looks say the key is wrong and it is right (Set 3 Q17)', async () => {
    const lead = q({ text: 'Carbon can reduce lead oxide but not magnesium oxide. Explain.' });
    const bad = s({ points: [{ text: 'Carbon is less reactive than lead.', marks: 1 }] });
    const good = s({ points: [{ text: 'Carbon is more reactive than lead but less reactive than magnesium.', marks: 1 }] });
    const compare = { results: [{ id: '1', agree: false, note: 'They differ on lead.' }] };
    const look = (keyWrong: boolean, otherRight: boolean) => ({ results: [{ id: '1', keyWrong, problem: keyWrong ? 'Carbon is more reactive than lead.' : '', fix: '', otherRight }] });
    const run = async (settle: (m: string) => unknown, b = good, seen: string[] = []) => (await check([lead], [bad], [b], aic({ compare, settle }, seen)))[0];
    const seen: string[] = [];
    const fixed = await run(() => look(true, true), good, seen);
    expect(fixed.points[0].text).toBe(good.points[0].text);
    expect(fixed).toMatchObject({ status: 'check', notes: ['Corrected after a second look. The first draft was wrong: Carbon is more reactive than lead.'] });
    expect(seen.at(-1)).toContain('otherAnswer');
    // one look not sure of the other answer, one look backs the key, or a failed look: the key stays, flagged
    for (const settle of [(m: string) => look(true, m === HAIKU), (m: string) => look(m === HAIKU, true), (m: string) => (m === HAIKU ? look(true, true) : undefined)]) {
      const kept = await run(settle);
      expect(kept.points[0].text).toBe(bad.points[0].text);
      expect(kept).toMatchObject({ status: 'check', notes: ['Carbon is more reactive than lead.'] });
    }
    // an other answer whose marks do not add up is never offered
    expect((await run(() => look(true, true), s({ points: [{ text: 'More reactive.', marks: 3 }] }))).points[0].text).toBe(bad.points[0].text);
  });
  it('parts sent as separate answers under one id are merged, never lost', async () => {
    const pa = s({ id: '17', points: [{ text: '(a) Anode: impure silver.', marks: 1 }] });
    const pb = s({ id: '17', points: [{ text: '(b) Anode mud: insoluble impurities.', marks: 1 }], diagram: 'x' });
    expect(byId([pa, pb]).get('17')).toMatchObject({ points: [pa.points[0], pb.points[0]], diagram: 'x' });
    const [i] = await check([q({ id: '17', marks: 2, text: '(a) Anode? [1] (b) Anode mud? [1]' })], [pa, pb], [pa, pb], aic({ compare: { results: [{ id: '17', agree: true, note: '' }] } }));
    expect(i).toMatchObject({ status: 'ok', notes: [] });
    expect(i.points.map((x) => x.text)).toEqual(['(a) Anode: impure silver.', '(b) Anode mud: insoluble impurities.']);
  });
  it('a first answer that leaves parts out gives way to a second answer that adds up', async () => {
    const short = s({ points: [{ text: '(a) X is a carbonate ore.', marks: 1 }] });
    const full = s({ points: [{ text: '(a) X is a carbonate ore.', marks: 1 }, { text: '(b) Calcination.', marks: 2 }, { text: '(c) Roasting.', marks: 2 }] });
    const [i] = await check([q({ marks: 5 })], [short], [full], aic({ compare: agree }));
    expect(i.points).toHaveLength(3);
    expect(i.notes).toEqual([]);
  });
  it('a described picture is shown, not flagged (owner 2026-12-22)', async () => {
    const pic = q({ figure: true, text: 'The diagram shows refining of copper. [DC supply: + on the left, - on the right; electrodes P (left) and Q (right) in electrolyte R.] (c) What happens to the impurities? [1]' });
    const [i] = await check([pic], [written], [written], aic({ compare: agree }));
    expect(i).toMatchObject({ status: 'ok', notes: [], picture: 'DC supply: + on the left, - on the right; electrodes P (left) and Q (right) in electrolyte R.' });
    expect((await check([q({ text: 'Name the part X. [1]' })], [written], [written], aic({ compare: agree })))[0].picture).toBe('');
    const scheme = q({ figure: true, text: 'Copper is extracted as shown: Cu2S --Heat in air--> Oxide X --Heat with Cu2S--> Copper. Write the formula of X.' });
    expect((await check([scheme], [written], [written], aic({ compare: agree })))[0]).toMatchObject({ status: 'ok', notes: [] });
    expect((await check([q({ figure: true, text: 'Name the part X.' })], [written], [written], aic({ compare: agree })))[0].status).toBe('ok'); // copied into the question
    // the student draws, nothing is printed (Set 4 Q19 (a))
    expect((await check([q({ figure: true, text: 'Draw a labelled diagram of the apparatus used to refine copper.' })], [written], [written], aic({ compare: agree })))[0]).toMatchObject({ status: 'ok', notes: [] });
  });
  it('NCERT badge: set by code for a Class 10 paper, never for another class', async () => {
    const hit = { content: 'The villi increase the surface area for absorption of digested food.', chapter_number: 5, page_start: 86, page_end: 86 } as unknown as ChunkHit;
    const get = async () => [hit];
    expect((await check([q({})], [written], [written], aic({ compare: agree }), get))[0].points[0].cite).toBe('NCERT Ch 5 · p. 86');
    expect((await check([mcq], [s({ option: 'a', why: 'Villi increase surface area for absorption.' })], [s({ option: 'a' })], aic({}), get))[0].cite).toBe('NCERT Ch 5 · p. 86');
    expect((await check([q({})], [written], [written], aic({ compare: agree }), get, { ...head, className: 'IX' }))[0].points[0].cite).toBeNull();
  });
});
