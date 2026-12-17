import { describe, expect, it } from 'vitest';
import { joinPages, matchLabel, mcqChoice, type PaperSlot } from '../src/shared/exam-scan-join.ts';
import { UNCLEAR, type ScanSegment } from '../src/agents/exam-scan-read.ts';

const slots: PaperSlot[] = [
  { n: 1, itemId: 'i1', kind: 'mcq', parts: [] },
  { n: 3, itemId: 'i3', kind: 'short2', parts: [] },
  { n: 5, itemId: 'i5', kind: 'short3', parts: [] },
  { n: 7, itemId: 'i7', kind: 'long5', parts: [] },
  { n: 24, itemId: 'i24', kind: 'case', parts: ['A', 'B', 'C'] },
];
const seg = (label: string | null, texts: string[], extra: Partial<ScanSegment> = {}): ScanSegment =>
  ({ label, continues: false, lines: texts.map((text, i) => ({ n: i + 1, text, unsure: false })), diagram: null, ...extra });
const answer = (r: ReturnType<typeof joinPages>, itemId: string, part = '') => r.answers.find((a) => a.itemId === itemId && a.part === part)?.text;

describe('matchLabel', () => {
  it('reads question numbers written in many ways', () => {
    for (const l of ['5', 'Q5', 'Q.5', 'Q 5', '5.', 'Ans 5', 'Ans. 5', 'Answer 5', 'Q-5', '5)']) {
      expect(matchLabel(l, slots), l).toEqual({ itemId: 'i5', part: '' });
    }
    for (const l of ['24 A', '24(a)', '24 (A)', '24a', 'Q24 a)', '24(a)(i)']) {
      expect(matchLabel(l, slots), l).toEqual({ itemId: 'i24', part: 'A' });
    }
    expect(matchLabel('24 (c)', slots)).toEqual({ itemId: 'i24', part: 'C' });
  });
  it('a case question without a part starts at part A; a part letter on a normal question is ignored', () => {
    expect(matchLabel('24', slots)).toEqual({ itemId: 'i24', part: 'A' });
    expect(matchLabel('5(b)', slots)).toEqual({ itemId: 'i5', part: '' });
  });
  it('unknown numbers, a part the case does not have, and words are not matched', () => {
    expect(matchLabel('99', slots)).toBeNull();
    expect(matchLabel('240', slots)).toBeNull();
    expect(matchLabel('24 D', slots)).toBeNull();
    expect(matchLabel('Diagram', slots)).toBeNull();
    expect(matchLabel('', slots)).toBeNull();
  });
});

describe('joinPages', () => {
  it('continuation across pages joins to the last answered question, page order kept', () => {
    const r = joinPages([[seg('3', ['Two marks answer']), seg('7', ['Start of long answer'])], [seg(null, ['end of long answer'], { continues: true })]], slots);
    expect(answer(r, 'i7')).toBe('Start of long answer\nend of long answer');
    expect(answer(r, 'i3')).toBe('Two marks answer');
    expect(r.labelsFound).toBe(2);
  });

  it('the label repeated at the start of the first line is dropped (live 2026-12-15: "1. (b)" scored 0)', () => {
    const r = joinPages([[
      seg('1', ['1. (b)']),
      seg('Q3', ['Q3: Plants make food.', 'They need light.']),
      seg('24 A', ['24 A. Stomata exchange gases.']),
      seg('24(b)', ['24(b) Guard cells.']),
    ]], slots);
    expect(answer(r, 'i1')).toBe('(b)');
    expect(answer(r, 'i3')).toBe('Plants make food.\nThey need light.');
    expect(answer(r, 'i24', 'A')).toBe('Stomata exchange gases.');
    expect(answer(r, 'i24', 'B')).toBe('Guard cells.');
    expect(mcqChoice(answer(r, 'i1')!, ['w', 'x', 'y', 'z'])).toBe(1);
  });

  it('the MCQ letter inside the label is read (live 2026-12-15 Chemistry: label "1 (b)", line "1. (b) ...", 8 MCQs scored 0)', () => {
    const opts = ['Physical, it spreads', 'Chemical, a gas is evolved', 'Chemical, shape', 'Physical, size'];
    const r = joinPages([[
      seg('1 (b)', ['1. (b) Gas comes out, so a new substance is formed.']),
      seg('3 (c)', ['Plants make food.']),
      seg('5 (a)', ['5 (a) Lustre.', '(b) Malleable.']),
      seg('Q7(d)', ['d']),
    ]], slots);
    expect(answer(r, 'i1')).toBe('(b) Gas comes out, so a new substance is formed.');
    expect(mcqChoice(answer(r, 'i1')!, opts)).toBe(1);
    // the letter only in the label: it is put back in front of the text
    expect(answer(r, 'i3')).toBe('(c) Plants make food.');
    expect(answer(r, 'i5')).toBe('(a) Lustre.\n(b) Malleable.');
    expect(answer(r, 'i7')).toBe('d');
  });

  it('the printed answer paper: labels "Answer 1" / "Answer 24 A", only handwriting in lines (owner 2026-12-15)', () => {
    const r = joinPages([[
      seg('Answer 1', ['(b)']),
      seg('Answer 3', ['Plants make food.']),
      seg('Answer 24 A', ['Stomata.']),
      seg('Answer 24 B', ['Guard cells.']),
    ]], slots);
    expect(r.labelsFound).toBe(4);
    expect(mcqChoice(answer(r, 'i1')!, ['w', 'x', 'y', 'z'])).toBe(1);
    expect(answer(r, 'i3')).toBe('Plants make food.');
    expect(answer(r, 'i24', 'A')).toBe('Stomata.');
    expect(answer(r, 'i24', 'B')).toBe('Guard cells.');
    expect(mcqChoice('(b) (d)', ['w', 'x', 'y', 'z'])).toBeNull();
  });

  it('a number that only looks like the label stays in the answer', () => {
    const r = joinPages([[seg('5', ['5 kg of water was heated.']), seg('7', ['70 degrees'])]], slots);
    expect(answer(r, 'i5')).toBe('5 kg of water was heated.');
    expect(answer(r, 'i7')).toBe('70 degrees');
  });

  it('an unnumbered block later on a page also belongs to the answer above it', () => {
    const r = joinPages([[seg('5', ['first']), seg(null, ['more'])]], slots);
    expect(answer(r, 'i5')).toBe('first\nmore');
    expect(r.unmatched).toEqual([]);
  });

  it('duplicate labels join in page order, separated by a blank line', () => {
    const r = joinPages([[seg('3', ['first try'])], [seg('5', ['x'])], [], [seg('Q3', ['added later'])]], slots);
    expect(answer(r, 'i3')).toBe('first try\n\nadded later');
    expect(r.answers.filter((a) => a.itemId === 'i3')).toHaveLength(1);
  });

  it('unmatched labels are kept aside with their continuation, never in answers', () => {
    const r = joinPages([[seg('41', ['stray answer'])], [seg(null, ['still stray'], { continues: true })]], slots);
    expect(r.answers).toEqual([]);
    expect(r.unmatched).toEqual([{ label: '41', text: 'stray answer\nstill stray' }]);
    expect(r.labelsFound).toBe(0);
  });

  it('no labels at all -> nothing found (the worker fails the paper with a refund)', () => {
    const r = joinPages([[seg(null, ['a']), seg(null, ['b'])], [seg(null, ['c'])]], slots);
    expect(r.labelsFound).toBe(0);
    expect(r.answers).toEqual([]);
    expect(r.unmatched).toEqual([{ label: '', text: 'a\nb\n\nc' }]);
  });

  it('case parts: the number alone starts part A, then "(b)" / "c)" switch parts', () => {
    const r = joinPages([[seg('24', ['part a text']), seg('(b)', ['part b text']), seg('c)', ['part c text'])]], slots);
    expect(answer(r, 'i24', 'A')).toBe('part a text');
    expect(answer(r, 'i24', 'B')).toBe('part b text');
    expect(answer(r, 'i24', 'C')).toBe('part c text');
  });

  it('case parts written as lines under one number are split into the parts (live reader shape, 2026-12-16)', () => {
    const r = joinPages([[
      seg('24', ['(a) Hydrogen gas and a salt.', '(b) Fe > Zn > Al > Mg', '(c) The reactivity series is a list of metals']),
    ], [
      seg(null, ['in decreasing order of reactivity.'], { continues: true }),
      seg('7', ['next answer']),
    ]], slots);
    expect(answer(r, 'i24', 'A')).toBe('Hydrogen gas and a salt.');
    expect(answer(r, 'i24', 'B')).toBe('Fe > Zn > Al > Mg');
    expect(answer(r, 'i24', 'C')).toBe('The reactivity series is a list of metals\nin decreasing order of reactivity.');
    expect(answer(r, 'i7')).toBe('next answer');
  });

  it('case part lines: "b)" style, a skipped part, and a diagram stays with the last part', () => {
    const r = joinPages([[seg('24', ['b) only part b', 'more of b', 'c) part c'], { diagram: 'a cell' })]], slots);
    expect(answer(r, 'i24', 'A')).toBeUndefined();
    expect(answer(r, 'i24', 'B')).toBe('only part b\nmore of b');
    expect(answer(r, 'i24', 'C')).toBe('part c\n[Diagram] a cell');
  });

  it('a line starting with a letter the case does not have, or a plain word, stays in the part', () => {
    const r = joinPages([[seg('24', ['(a) first', '(d) not a part here', 'a list of metals'])]], slots);
    expect(answer(r, 'i24', 'A')).toBe('first\n(d) not a part here\na list of metals');
  });

  it('a normal answer keeps its (a) / (b) lines together', () => {
    const r = joinPages([[seg('5', ['(a) Iodine', '(b) Ductility', '(c) Malleability'])]], slots);
    expect(answer(r, 'i5')).toBe('(a) Iodine\n(b) Ductility\n(c) Malleability');
  });

  it('a letter label inside a normal answer is its own sub-part, kept in that answer', () => {
    const r = joinPages([[seg('7', ['intro']), seg('(a)', ['first point'])]], slots);
    expect(answer(r, 'i7')).toBe('intro\n(a) first point');
  });

  it('a diagram is appended to the answer text', () => {
    const r = joinPages([[seg('5', ['A leaf.'], { diagram: 'Leaf section; label "stomata" points to the lower pores.' })]], slots);
    expect(answer(r, 'i5')).toBe('A leaf.\n[Diagram] Leaf section; label "stomata" points to the lower pores.');
  });

  it('UNCLEAR is kept verbatim in the joined text', () => {
    const r = joinPages([[seg('5', [`The ${UNCLEAR} absorbs light`])]], slots);
    expect(answer(r, 'i5')).toBe(`The ${UNCLEAR} absorbs light`);
  });

  it('a very long answer is cut to fit the 3000-character answer box', () => {
    const r = joinPages([[seg('7', ['x'.repeat(2000), 'y'.repeat(2000)])]], slots);
    expect(answer(r, 'i7')!.length).toBe(3000);
  });
});

describe('mcqChoice', () => {
  const options = ['Iron', 'Copper', 'Rusting of iron', 'Silver'];
  it('reads a letter written in many ways', () => {
    for (const t of ['(b)', 'b', 'B)', 'Option B', 'Ans: (b)', 'b.', '(b) Copper', ' (B) ']) expect(mcqChoice(t, options), t).toBe(1);
  });
  it('matches the option text itself', () => {
    expect(mcqChoice('rusting  of Iron', options)).toBe(2);
    expect(mcqChoice('(c) rusting of iron', options)).toBe(2);
  });
  it('two answers, a letter that contradicts its text, unreadable or blank -> no answer', () => {
    expect(mcqChoice('a and c', options)).toBeNull();
    expect(mcqChoice('(b) or (d)', options)).toBeNull();
    expect(mcqChoice('(a) Silver', options)).toBeNull();
    expect(mcqChoice(UNCLEAR, options)).toBeNull();
    expect(mcqChoice('', options)).toBeNull();
    expect(mcqChoice('(e)', options)).toBeNull();
  });
  it('the word "a" in a written reason is not a second answer (live 2026-12-15)', () => {
    expect(mcqChoice('(b) Gas comes out, so a new substance is formed.', options)).toBe(1);
    expect(mcqChoice('(d) It is a metal, and a good conductor.', options)).toBe(3);
    expect(mcqChoice('b, d', options)).toBeNull();
    expect(mcqChoice('(a) and (c)', options)).toBeNull();
    expect(mcqChoice('b or c', options)).toBeNull();
    // the reason on the next line still counts the letter
    expect(mcqChoice('(b)\nbecause it conducts heat.', options)).toBe(1);
    expect(mcqChoice('(b) It is a metal\nthat conducts heat well.', options)).toBe(1);
  });
});

describe('sub-part letter e (live 2026-12-17: "16 E ATP" on a 5-part long answer lost its letter)', () => {
  it('"7 E" and "7 (e)" on a normal question keep the letter in front of the answer', () => {
    expect(answer(joinPages([[seg('7 A', ['to stop mixing']), seg('7 E', ['ATP'])]], slots), 'i7')).toBe('(a) to stop mixing\n(e) ATP');
    expect(answer(joinPages([[seg('7 (e)', ['ATP'])]], slots), 'i7')).toBe('(e) ATP');
  });
  it('"(e)" alone carries on a normal answer as a sub-point', () => {
    expect(answer(joinPages([[seg('7', ['(a) blood']), seg('(e)', ['ATP'])]], slots), 'i7')).toBe('(a) blood\n(e) ATP');
  });
  it('"e.g." right after the number is not a part letter', () => {
    expect(answer(joinPages([[seg('7 e.g.', ['starch'])]], slots), 'i7')).not.toMatch(/^\(e\)/);
  });
  it('a case question has no part E: "24 E" stays unmatched, never marked as part A', () => {
    const r = joinPages([[seg('24 E', ['extra'])]], slots);
    expect(answer(r, 'i24', 'A')).toBeUndefined();
  });
});
