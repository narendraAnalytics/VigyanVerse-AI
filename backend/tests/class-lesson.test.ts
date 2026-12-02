import { describe, expect, it } from 'vitest';
import { learnedHow } from '../src/functions/class-check/lesson.ts';

describe('learnedHow', () => {
  it('first: both questions right (on any try)', () => {
    expect(learnedHow([{ position: 1, result: 'not_yet' }, { position: 1, result: 'right' }, { position: 2, result: 'right' }])).toBe('first');
  });
  it('reteach: questions 1-2 answered (not both right) and question 3 answered after the re-teach', () => {
    expect(learnedHow([{ position: 1, result: 'right' }, { position: 2, result: 'not_yet' }, { position: 3, result: 'partly' }])).toBe('reteach');
  });
  it('not finished: a question is missing', () => {
    expect(learnedHow([{ position: 1, result: 'right' }])).toBeNull();
    expect(learnedHow([{ position: 1, result: 'right' }, { position: 2, result: 'not_yet' }])).toBeNull();
    expect(learnedHow([])).toBeNull();
  });
});
