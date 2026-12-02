import { describe, expect, it } from 'vitest';
import { greetingText, partOfDayIST, safeFirstName } from '../src/shared/class-entry.ts';

describe('Bindu greeting', () => {
  it('uses India time', () => {
    expect(partOfDayIST(new Date('2026-12-01T02:00:00Z'))).toBe('morning'); // 07:30 IST
    expect(partOfDayIST(new Date('2026-12-01T08:00:00Z'))).toBe('afternoon'); // 13:30 IST
    expect(partOfDayIST(new Date('2026-12-01T15:00:00Z'))).toBe('evening'); // 20:30 IST
    expect(partOfDayIST(new Date('2026-12-01T19:00:00Z'))).toBe('morning'); // 00:30 IST next day
  });
  it('keeps only a clean first name', () => {
    expect(safeFirstName('Priya Sharma')).toBe('Priya');
    expect(safeFirstName('  Ravi  ')).toBe('Ravi');
    expect(safeFirstName('<script>alert(1)</script>')).toBe('scriptalertscript'.slice(0, 24));
    expect(safeFirstName('1234')).toBeNull();
    expect(safeFirstName('')).toBeNull();
    expect(safeFirstName(null)).toBeNull();
  });
  it('builds the short and the first-visit greeting, falling back to "class"', () => {
    expect(greetingText('Priya Sharma', 'evening', false)).toBe('Good evening, Priya! Welcome to the VigyanVerse Online Class! We teach you section by section, and then you tell us what you understood.');
    expect(greetingText('Ravi', 'morning', true)).toContain('Good morning, Ravi! Welcome');
    expect(greetingText('Ravi', 'morning', true)).toContain('Ask me any doubt. There are no marks here, only learning together.');
    expect(greetingText('42', 'afternoon', false)).toMatch(/^Good afternoon, class!/);
  });
});

describe('tryNumber', () => {
  it('counts the not-right tries since the last right answer', async () => {
    const { tryNumber } = await import('../src/shared/class-entry.ts');
    expect(tryNumber([])).toBe(1);
    expect(tryNumber([{ result: 'not_yet' }])).toBe(2);
    expect(tryNumber([{ result: 'partly' }, { result: 'not_yet' }, { result: 'right' }, { result: 'not_yet' }])).toBe(3);
    expect(tryNumber([{ result: 'right' }, { result: 'not_yet' }])).toBe(1);
  });
});
