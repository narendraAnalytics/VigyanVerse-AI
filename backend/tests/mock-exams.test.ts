import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS, blueprintMarks, finalAnswerFound, PAPER_MARKS, refSection, schemeOf, summarise, tooShortToMark, writtenMarks, type MarkedAnswer,
} from '../src/shared/mock-exams.ts';

describe('numerical final answers (Physics, checked by code)', () => {
  it.each([
    ['V = IR so I = V/R = 12/4 = 3 A', '3 A', true],
    ['I = 3000 mA', '3 A', true],
    ['the current is 3', '3 A', false],
    ['R = 4 + 6 = 10 ohm, so current 1.2 A', '1.2 A', true],
    ['R = 10 Ω, I = 1.2A.', '1.2 A', true],
    ['heat H = 2 x 10^3 J', '2000 J', true],
    ['H = 2,000 J', '2000 J', true],
    ['power is 60 W', '100 W', false],
    ['total resistance 10 ohm', '10 Ω', true],
    ['', '3 A', false],
  ])('%s -> %s', (text, expected, want) => {
    expect(finalAnswerFound(text, expected)).toBe(want);
  });
  it('the numerical slots are Physics Ch 11 questions 6 and 10', () => {
    expect(BLUEPRINTS.physics.filter((x) => x.numeric).map((x) => [x.slot, x.chapter])).toEqual([[6, 11], [10, 11]]);
  });
});

describe('mock exam blueprints (CBSE 2026-27 sample paper)', () => {
  it('match the official sections: Biology 16 / 30, Chemistry 13 / 25, Physics 10 / 25, 39 / 80 in all', () => {
    expect(BLUEPRINTS.biology).toHaveLength(16);
    expect(BLUEPRINTS.chemistry).toHaveLength(13);
    expect(BLUEPRINTS.physics).toHaveLength(10);
    expect(blueprintMarks(BLUEPRINTS.biology)).toBe(PAPER_MARKS.biology);
    expect(blueprintMarks(BLUEPRINTS.chemistry)).toBe(PAPER_MARKS.chemistry);
    expect(blueprintMarks(BLUEPRINTS.physics)).toBe(PAPER_MARKS.physics);
    expect(PAPER_MARKS.biology + PAPER_MARKS.chemistry + PAPER_MARKS.physics).toBe(PAPER_MARKS.final);
  });
  it('slots are numbered 1..n and use only the subject\'s chapters', () => {
    const chapters = { biology: [5, 6, 7, 8, 13], chemistry: [1, 2, 3, 4], physics: [9, 10, 11, 12] };
    for (const [subject, bp] of Object.entries(BLUEPRINTS)) {
      expect(bp.map((x) => x.slot)).toEqual(bp.map((_, i) => i + 1));
      for (const x of bp) expect(chapters[subject as keyof typeof chapters]).toContain(x.chapter);
    }
  });
});

describe('marking by code', () => {
  it('written marks = points explained, capped at the question marks', () => {
    expect(writtenMarks([{ status: 'explained' }, { status: 'wrong' }, { status: 'explained' }], 3)).toBe(2);
    expect(writtenMarks([{ status: 'explained' }, { status: 'explained' }, { status: 'explained' }], 2)).toBe(2);
    expect(writtenMarks([], 5)).toBe(0);
  });

  it('writtenMarks: a partial point is half a mark (owner 2026-12-16), still capped at the question marks', () => {
    expect(writtenMarks([{ status: 'partial' }], 1)).toBe(0.5);
    expect(writtenMarks([{ status: 'explained' }, { status: 'partial' }, { status: 'wrong' }, { status: 'missing' }], 4)).toBe(1.5);
    expect(writtenMarks([{ status: 'explained' }, { status: 'explained' }, { status: 'partial' }], 2)).toBe(2);
  });
  it('blank answers are not sent to the marker', () => {
    expect(tooShortToMark('')).toBe(true);
    expect(tooShortToMark('  \n ')).toBe(true);
    expect(tooShortToMark('x')).toBe(true);
    expect(tooShortToMark('Producer')).toBe(false);
  });
  it('schemes are renamed p1..pN for the marker, pages kept', () => {
    const s = schemeOf([{ id: 'p4', point: 'a', quote: 'q', page_start: 80, page_end: 81, ref: '5.2.1:p4' }, { id: 'p1', point: 'b', quote: 'r', page_start: 90, page_end: 90 }]);
    expect(s.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(s[0]).toMatchObject({ point: 'a', page_start: 80, page_end: 81 });
    expect(s[0]).not.toHaveProperty('ref');
  });
  it('section numbers come from point refs', () => {
    expect(refSection('5.2.1:p2')).toBe('5.2.1');
    expect(refSection('13.1:p1')).toBe('13.1');
    expect(refSection('nonsense')).toBeNull();
    expect(refSection(null)).toBeNull();
  });
});

describe('summary', () => {
  const a = (o: Partial<MarkedAnswer>): MarkedAnswer => ({
    itemId: 'i', part: '', kind: 'mcq', chapterId: 'c5', chapterNumber: 5, chapterTitle: 'Life Processes', maxMarks: 1, marks: 1, missedRefs: [], ...o,
  });
  it('adds marks by kind and chapter, weak chapters (< 60%) first with the sections to revise', () => {
    const s = summarise([
      a({}), a({ marks: 0 }),
      a({ kind: 'long5', maxMarks: 5, marks: 1, missedRefs: ['5.3.2:p1', '5.3.1:p2', '5.3.2:p3'] }),
      a({ chapterId: 'c13', chapterNumber: 13, chapterTitle: 'Our Environment', kind: 'short3', maxMarks: 3, marks: 3 }),
      a({ chapterId: 'c8', chapterNumber: 8, chapterTitle: 'Heredity', kind: 'case', maxMarks: 2, marks: 0, missedRefs: ['8.1:p1'] }),
    ], 1);
    expect(s.byKind).toEqual([
      { kind: 'mcq', got: 1, max: 2 }, { kind: 'short3', got: 3, max: 3 }, { kind: 'case', got: 0, max: 2 }, { kind: 'long5', got: 1, max: 5 },
    ]);
    expect(s.byChapter.map((c) => [c.number, c.got, c.max])).toEqual([[5, 2, 7], [8, 0, 2], [13, 3, 3]]);
    expect(s.weak.map((w) => [w.number, w.pct])).toEqual([[8, 0], [5, 29]]);
    expect(s.weak[1].sections).toEqual(['5.3.1', '5.3.2']);
    expect(s.unchecked).toBe(1);
  });
  it('no weak chapters when everything is at least 60%', () => {
    expect(summarise([a({}), a({ marks: 1 })]).weak).toEqual([]);
  });
});
