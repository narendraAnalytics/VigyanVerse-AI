import { describe, expect, it } from 'vitest';
import { examFeedback, examProblem, examScore, schemeFor } from '../src/shared/class-exams.ts';

const known = new Set(['1.1:p1', '1.1:p2', '1.2.1:p1', '1.2.2:p1', '1.3.1:p1', '1.3.2:p1']);
describe('examProblem', () => {
  it('accepts a clean question with exactly the right number of known points', () => {
    expect(examProblem('What is a balanced chemical equation? Why should chemical equations be balanced?', 3, ['1.1:p1', '1.1:p2', '1.2.1:p1'], known)).toBeNull();
  });
  it('rejects wrong counts, unknown or repeated points, numbering and markup', () => {
    expect(examProblem('Explain corrosion and rancidity with one example each.', 5, ['1.1:p1', '1.1:p2', '1.2.1:p1'], known)).toBe('needs exactly 5 points');
    expect(examProblem('Explain corrosion and rancidity with an example.', 3, ['1.1:p1', '9.9:p1', '1.2.1:p1'], known)).toBe('unknown point 9.9:p1');
    expect(examProblem('Explain corrosion and rancidity with an example.', 3, ['1.1:p1', '1.1:p1', '1.2.1:p1'], known)).toBe('repeated point');
    expect(examProblem('Explain what is given on page 12 about corrosion.', 3, ['1.1:p1', '1.1:p2', '1.2.1:p1'], known)).toBe('numbering');
    expect(examProblem('Explain **corrosion** with one example please.', 3, ['1.1:p1', '1.1:p2', '1.2.1:p1'], known)).toBe('markup');
  });
});
describe('schemeFor / examScore / examFeedback', () => {
  it('renames points p1..pN and keeps pages', () => {
    const kp = (id: string) => ({ id, point: `point ${id}`, quote: 'q', page_start: 5, page_end: 6 });
    const byRef = new Map([['1.1:p2', kp('p2')], ['1.3.1:p1', kp('p1')]]);
    expect(schemeFor(['1.3.1:p1', '1.1:p2'], byRef).map((p) => [p.id, p.point, p.page_start])).toEqual([['p1', 'point p1', 5], ['p2', 'point p2', 5]]);
  });
  it('scores only explained points and words the feedback honestly', () => {
    expect(examScore([{ status: 'explained' }, { status: 'wrong' }, { status: 'missing' }])).toBe(1);
    expect(examFeedback(3, 3)).toContain('Full marks');
    expect(examFeedback(2, 5)).toContain('2 of 5');
    expect(examFeedback(0, 3)).toContain('0 out of 3');
  });
});
