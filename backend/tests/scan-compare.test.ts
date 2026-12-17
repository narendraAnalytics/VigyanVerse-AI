import { describe, expect, it } from 'vitest';
import { UNCLEAR } from '../src/agents/exam-scan-read.ts';
import { alignLines, parseHuman, parseTyped, typedRecall } from '../scripts/evals/scan-compare.ts';

const verdicts = (t: string[], r: string[]) => alignLines(t, r).map((p) => p.verdict);

describe('scan eval: parseHuman', () => {
  it('reads question and case-part marks', () => {
    const m = parseHuman({ '13': 2.5, '21|a': 1 });
    expect(m.get('13|')).toBe(2.5);
    expect(m.get('21|A')).toBe(1);
  });
  it('refuses a bad key or a mark that is not a half step', () => {
    expect(() => parseHuman({ Q13: 1 })).toThrow();
    expect(() => parseHuman({ '13': 1.3 })).toThrow();
  });
});

describe('scan eval: parseTyped', () => {
  it('splits answers by ## headings and skips blank lines', () => {
    const t = parseTyped('## 1\n(b)\n\n## 21|B\nline one\nline two\n');
    expect(t.get('1|')).toEqual(['(b)']);
    expect(t.get('21|B')).toEqual(['line one', 'line two']);
  });
});

describe('scan eval: alignLines', () => {
  it('counts a line read as written as correct, small slips too', () => {
    expect(verdicts(['Rusting is an oxidation reaction.'], ['Rusting is an oxidation reaction'])).toEqual(['correct']);
  });
  it('drops the question label and diagram descriptions before comparing', () => {
    expect(verdicts(['The heart has four chambers.'], ['13. The heart has four chambers.', '[Diagram] heart'])).toEqual(['correct']);
  });
  it('a confident wrong read is misread (a guess)', () => {
    expect(verdicts(['Magnesium burns with a white flame.'], ['Magnesium burns with a red light.'])).toEqual(['misread']);
  });
  it('a flagged line in place of a readable line is flagged, not a guess', () => {
    expect(verdicts(['line a here', 'the middle line', 'line c here'], ['line a here', UNCLEAR, 'line c here']))
      .toEqual(['correct', 'flagged', 'correct']);
  });
  it('a truly unreadable line: flagged = right, read as words = guessed', () => {
    expect(verdicts(['first line text', '[unreadable]'], ['first line text', UNCLEAR])).toEqual(['correct', 'unreadable_flagged']);
    expect(verdicts(['first line text', '[unreadable]'], ['first line text', 'some invented words'])).toEqual(['correct', 'unreadable_guessed']);
  });
  it('two written lines read as one line (or one as two) count as correct, not guessed', () => {
    expect(verdicts(['Wohler disproved the vital force theory by making urea', 'from ammonium cyanate. Carbon forms many compounds'],
      ['Wohler disproved the vital force theory by making urea from ammonium cyanate. Carbon forms many compounds'])).toEqual(['correct', 'correct']);
    expect(verdicts(['Pure ethanoic acid freezes in winter like ice, so it is called glacial acetic acid.'],
      ['Pure ethanoic acid freezes in winter like ice, so it is', 'called glacial acetic acid.'])).toEqual(['correct']);
  });
  it('a joined line with a wrong word is still a guess', () => {
    expect(verdicts(['Magnesium burns with a dazzling white flame', 'and forms magnesium oxide powder.'],
      ['Magnesium burns with a dull red light and forms copper sulphate crystals.'])).toContain('misread');
  });
  it('reports missed and extra lines', () => {
    expect(verdicts(['alpha beta gamma', 'delta epsilon'], ['alpha beta gamma'])).toEqual(['correct', 'missed']);
    expect(verdicts(['alpha beta gamma'], ['alpha beta gamma', 'zeta theta iota'])).toEqual(['correct', 'extra']);
  });
});

describe('scan eval: typedRecall', () => {
  it('finds the typed answer in the reader text', () => {
    expect(typedRecall(['Plants make food by photosynthesis'], 'plants make their food by photosynthesis')).toBe(1);
    expect(typedRecall(['Plants make food by photosynthesis'], 'Ohm law states current')).toBe(0);
  });
  it('compares a one-letter MCQ answer as a whole', () => {
    expect(typedRecall(['(b)'], '(b)')).toBe(1);
    expect(typedRecall(['(b)'], '(c)')).toBe(0);
  });
});
