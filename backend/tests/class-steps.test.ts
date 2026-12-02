import { describe, expect, it } from 'vitest';
import { appendAnswer, nextOpen } from '../src/functions/class-check/steps.ts';

describe('appendAnswer', () => {
  it('adds the answer as one more sentence in the student’s own words', () => {
    expect(appendAnswer('', 'products are new substances')).toBe('Products are new substances.');
    expect(appendAnswer('Reactants change.', 'an arrow goes between them')).toBe('Reactants change. An arrow goes between them.');
    expect(appendAnswer('Reactants change', 'it burns with a white flame!')).toBe('Reactants change. It burns with a white flame!');
  });
  it('never grows past the notebook limit', () => {
    expect(appendAnswer('x'.repeat(1490), 'one more idea here').length).toBeLessThanOrEqual(1500);
  });
});

describe('nextOpen', () => {
  const order = ['p1', 'p2', 'p3', 'p4'];
  it('goes to the next idea not explained yet, in book order, wrapping round', () => {
    expect(nextOpen(order, { p1: 'explained', p2: 'missing', p3: 'wrong', p4: 'missing' }, 'p2')).toBe('p3');
    expect(nextOpen(order, { p1: 'missing', p2: 'explained', p3: 'explained', p4: 'missing' }, 'p4')).toBe('p1');
  });
  it('returns null when every other idea is explained', () => {
    expect(nextOpen(order, { p1: 'explained', p2: 'explained', p3: 'explained', p4: 'missing' }, 'p4')).toBeNull();
  });
});
