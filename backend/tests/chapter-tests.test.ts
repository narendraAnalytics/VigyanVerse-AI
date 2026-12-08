import { describe, expect, it } from 'vitest';
import type { QuizQuestion } from '../src/agents/quiz.ts';
import {
  AR_OPTIONS, bankConflict, MIN_VERSIONS, overlap, planSlots, planSlotsFrom, restoreAssertionReason, sameThing, sectionOf, shortSlots,
  topSection, versionProblems, type Bank, type Section, type Slot,
} from '../src/shared/chapter-tests.ts';

// Chapter 10 (The Human Eye and the Colourful World): sections with their chunk counts as weights.
const CH10: Section[] = [
  { no: '10.1', title: 'The Human Eye', weight: 2 },
  { no: '10.1.1', title: 'Power of Accommodation', weight: 2 },
  { no: '10.2', title: 'Defects of Vision and Their Correction', weight: 3 },
  { no: '10.3', title: 'Refraction of Light Through a Prism', weight: 3 },
  { no: '10.4', title: 'Dispersion of White Light by a Glass Prism', weight: 2 },
  { no: '10.5', title: 'Atmospheric Refraction', weight: 2 },
  { no: '10.6', title: 'Scattering of Light', weight: 1 },
  { no: '10.6.1', title: 'Tyndall Effect', weight: 1 },
  { no: '10.6.2', title: 'Why is the colour of the clear Sky Blue?', weight: 1 },
];

const q = (over: Partial<QuizQuestion> = {}): QuizQuestion => ({
  type: 'mcq', stem: 'Why does the sky look blue on a clear day at noon?', options: ['a', 'b', 'c', 'd'], answerIndex: 0,
  answer: 'a', explanation: '', difficulty: 2, sourceChunkIds: ['c-10.6.2'], citations: [], verifiedNumeric: false, work: null,
  ...over,
});
const sectionOfChunk = (id: string) => id.replace(/^c-/, '');

describe('sectionOf', () => {
  it('takes the deepest section number of a path', () => {
    expect(sectionOf('10.6 Scattering of Light > 10.6.1 Tyndall Effect')).toBe('10.6.1');
    expect(sectionOf('10.2 Defects of Vision and Their Correction')).toBe('10.2');
    expect(sectionOf('Exercises')).toBeNull();
    expect(sectionOf(null)).toBeNull();
    expect(topSection('10.6.1')).toBe('10.6');
  });
});

describe('planSlots', () => {
  const slots = planSlots(CH10);
  it('makes 10 slots numbered 1-10 in NCERT order', () => {
    expect(slots.map((s) => s.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const idx = slots.map((s) => CH10.findIndex((c) => c.no === s.section));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });
  it('covers every top-level section', () => {
    for (const top of ['10.1', '10.2', '10.3', '10.4', '10.5', '10.6']) {
      expect(slots.some((s) => topSection(s.section) === top)).toBe(true);
    }
  });
  it('has the agreed style and difficulty mix', () => {
    const count = (style: string) => slots.filter((s) => s.style === style).length;
    expect([count('recall'), count('apply'), count('reason'), count('compare')]).toEqual([3, 4, 2, 1]);
    expect(slots.filter((s) => s.difficulty === 1)).toHaveLength(3);
    expect(slots.filter((s) => s.difficulty === 3)).toHaveLength(2);
    expect(slots.every((s) => s.type === 'mcq')).toBe(true);
  });
  it('makes numericals only for listed sections, apply style', () => {
    for (const s of planSlots(CH10, ['10.2', '10.3'])) {
      expect(s.type === 'numeric').toBe(s.style === 'apply' && ['10.2', '10.3'].includes(s.section));
    }
  });
});

describe('restoreAssertionReason', () => {
  const stem = 'Assertion (A): The sky looks blue. Reason (R): Air molecules scatter blue light more than red light.';
  it('puts the four standard options back in order and keeps the right one', () => {
    const shuffled = [AR_OPTIONS[2], AR_OPTIONS[0], AR_OPTIONS[3], AR_OPTIONS[1]];
    const out = restoreAssertionReason(q({ stem, options: shuffled, answerIndex: 1, answer: AR_OPTIONS[0] }));
    expect(out?.options).toEqual([...AR_OPTIONS]);
    expect(out?.answerIndex).toBe(0);
  });
  it('refuses non-standard options or a stem without A and R', () => {
    expect(restoreAssertionReason(q({ stem, options: ['x', 'y', 'z', 'w'] }))).toBeNull();
    expect(restoreAssertionReason(q({ options: [...AR_OPTIONS] }))).toBeNull();
  });
});

describe('versionProblems', () => {
  const slot: Slot = { slot: 1, section: '10.6.2', sectionTitle: 'Sky', type: 'mcq', style: 'apply', difficulty: 2 };
  it('accepts a question from the slot section', () => {
    expect(versionProblems(slot, q({ sourceChunkIds: ['c-10.6'] }), sectionOfChunk, [])).toEqual([]);
  });
  it('flags wrong section, closeness to class questions and "the passage"', () => {
    expect(versionProblems(slot, q({ sourceChunkIds: ['c-10.2'] }), sectionOfChunk, [])[0]).toMatch(/cites no passage/);
    expect(versionProblems(slot, q(), sectionOfChunk, ['Why does the sky look blue on a clear day?'])[0]).toMatch(/in class/);
    expect(versionProblems(slot, q({ explanation: 'The passage states that air scatters blue light.' }), sectionOfChunk, [])[0])
      .toMatch(/the passage/);
    expect(versionProblems({ ...slot, type: 'numeric' }, q(), sectionOfChunk, [])[0]).toMatch(/type mcq/);
  });
});

describe('bank checks', () => {
  const lens = ['The ciliary muscles contract, the lens becomes thicker, and its focal length decreases.',
    'The ciliary muscles relax, the lens becomes thin, and its focal length increases.',
    'The ciliary muscles relax, the lens becomes thicker, and its focal length decreases.',
    'The ciliary muscles contract, the lens becomes thin, and its focal length increases.'];
  const far = q({ stem: 'A boy is looking at a bird flying high in the sky. To see the bird clearly, what happens to his eye lens?',
    options: lens, explanation: 'For distant objects, the ciliary muscles relax, the lens becomes thin, and its focal length increases so that the image forms on the retina.' });
  const farAgain = q({ stem: 'A student is looking at a distant building through a window. What happens to the ciliary muscles?',
    options: lens, explanation: 'When viewing distant objects, the ciliary muscles relax, the lens becomes thin, and its focal length increases, allowing the image to focus on the retina.' });
  const tyndall = q({ stem: 'What makes the path of a torch beam visible in a dusty room?', options: ['w', 'x', 'y', 'z'],
    answer: 'w', explanation: 'Dust particles scatter the light; this is the Tyndall effect.' });

  it('catches two slots testing the same fact with different stems (real case, Ch 10 2026-12-08)', () => {
    expect(sameThing(far, farAgain)).toBeGreaterThan(0.6);
    const bank: Bank = new Map([[2, [far]], [8, []]]);
    expect(bankConflict(bank, 8, farAgain)).toMatch(/same thing as slot 2/);
  });
  it('allows a different fact in another slot, and the same skill as another version of its own slot', () => {
    const bank: Bank = new Map([[2, [far]], [10, []]]);
    expect(bankConflict(bank, 10, tyndall)).toBeNull();
    expect(bankConflict(bank, 2, farAgain)).toBeNull();
  });
  it('refuses the same right answer in two slots (real case: "Blue" in slots 9 and 10)', () => {
    const air = q({ stem: 'Which colour of sunlight is scattered most by the molecules of air?', options: ['Yellow', 'Blue', 'Orange', 'Red'], answerIndex: 1, answer: 'Blue', explanation: 'Air molecules scatter short wavelengths more.' });
    const fine = q({ stem: 'Very fine particles scatter mainly which colour of light?', options: ['Yellow', 'Green', 'Blue', 'Red'], answerIndex: 2, answer: 'Blue', explanation: 'Small particles favour blue.' });
    expect(bankConflict(new Map([[9, [air]], [10, []]]), 10, fine)).toMatch(/same right answer/);
    expect(bankConflict(new Map([[9, [air]]]), 9, fine)).toBeNull();
  });
  it('refuses a near copy inside a slot', () => {
    const bank: Bank = new Map([[2, [far]]]);
    expect(bankConflict(bank, 2, q({ ...far, stem: `${far.stem} `, explanation: 'x' }))).toMatch(/version 1 of this slot/);
  });
  it('ignores the standard assertion-reason options when comparing', () => {
    const ar1 = q({ stem: 'Assertion (A): Stars twinkle. Reason (R): The atmosphere keeps changing.', options: [...AR_OPTIONS], explanation: 'Moving air bends starlight.' });
    const ar2 = q({ stem: 'Assertion (A): Planets do not twinkle. Reason (R): Planets are point sources.', options: [...AR_OPTIONS], explanation: 'Planets are extended sources nearby.' });
    expect(sameThing(ar1, ar2)).toBeLessThan(0.6);
  });
  it('lists slots below the minimum number of versions', () => {
    const slots = planSlots(CH10);
    const bank: Bank = new Map(slots.map((s) => [s.slot, Array(s.slot === 4 ? 1 : MIN_VERSIONS).fill(tyndall)]));
    expect(shortSlots(slots, bank)).toEqual([4]);
  });
  it('overlap is 1 for the same words and 0 for none', () => {
    expect(overlap('light bends here', 'here light bends')).toBe(1);
    expect(overlap('prism', 'rainbow')).toBe(0);
  });
});

describe('planSlotsFrom', () => {
  const order = ['10.1', '10.1.1', '10.2', '10.2', '10.3', '10.4', '10.5', '10.5', '10.5', '10.5'];
  it('uses the given sections with the standard styles, numericals only on apply slots', () => {
    const slots = planSlotsFrom(CH10, order, ['10.2']);
    expect(slots.map((s) => s.section)).toEqual(order);
    expect(slots.map((s) => s.style)).toEqual(planSlots(CH10).map((s) => s.style));
    expect(slots.filter((s) => s.type === 'numeric').map((s) => s.slot)).toEqual([4]);
  });
  it('refuses a wrong size, an unknown section or a plan out of NCERT order', () => {
    expect(() => planSlotsFrom(CH10, order.slice(1))).toThrow(/10 sections/);
    expect(() => planSlotsFrom(CH10, [...order.slice(0, 9), '99.1'])).toThrow(/no section 99.1/);
    expect(() => planSlotsFrom(CH10, [...order].reverse())).toThrow(/NCERT order/);
  });
});

describe('bankConflict for numericals', () => {
  const num = (stem: string, given: Record<string, string>) =>
    q({ type: 'numeric', stem, options: null, answerIndex: null, answer: '30 cm', work: { given, expression: '1/(1/f + 1/u)', unit: 'cm' } });
  const a = num('A convex lens of focal length 20 cm forms an image of an object placed 60 cm from it. Find the image distance.', { f: '20 cm', u: '-60 cm' });
  it('lets two numericals with different values share the formula wording', () => {
    const b = num('A convex lens of focal length 15 cm forms an image of a candle placed 45 cm from it. Find the image distance.', { f: '15 cm', u: '-45 cm' });
    expect(bankConflict(new Map([[4, [a]]]), 4, b)).toBeNull();
  });
  it('still refuses the same values or an almost identical numerical', () => {
    const same = num('A convex lens with focal length 20 cm forms an image of a candle placed 60 cm from it. Find the image distance.', { u: '-60 cm', f: '20 cm' });
    expect(bankConflict(new Map([[4, [a]]]), 4, same)).toMatch(/nearly the same/);
    const copy = num('A convex lens of focal length 25 cm forms an image of an object placed 75 cm from it. Find the image distance.', { f: '25 cm', u: '-75 cm' });
    expect(bankConflict(new Map([[4, [a]]]), 4, copy)).toMatch(/nearly the same/);
  });
});
