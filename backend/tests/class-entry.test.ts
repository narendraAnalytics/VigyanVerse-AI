import { describe, expect, it } from 'vitest';
import type { ClassCheckOutput, KeyPoint } from '../src/agents/class-check.ts';
import { nextEntry, parsePoints, priorStatuses, type EntryRow } from '../src/shared/class-entry.ts';

const POINTS: KeyPoint[] = [
  { id: 'p1', point: 'Current is proportional to potential difference.', quote: 'directly proportional to the potential difference', page_start: 176, page_end: 176 },
  { id: 'p2', point: 'The SI unit of resistance is the ohm.', quote: 'The SI unit of resistance is ohm', page_start: 177, page_end: 177 },
];
const out = (dots: number, statuses: ('explained' | 'wrong' | 'missing')[]): ClassCheckOutput => ({
  marks: statuses.map((status, i) => ({ id: `p${i + 1}`, status, studentQuote: null, hint: null, nudge: null, reveal: null, page: 'p. 1', fails: status === 'explained' ? 0 : 1 })),
  dots, explained: statuses.filter((s) => s === 'explained').length, wrong: 0, missing: 0,
  nice: 'n', improve: 'i', teacher: 'n i', spoken: 'n i', failed: false,
});
const NOW = '2026-12-01T10:00:00.000Z';

describe('parsePoints', () => {
  it('accepts 2-5 well-formed points and rejects anything else', () => {
    expect(parsePoints(POINTS)).toEqual(POINTS);
    expect(parsePoints([POINTS[0]])).toBeNull();
    expect(parsePoints([...POINTS, { ...POINTS[0], id: 'x9' }])).toBeNull();
    expect(parsePoints('nope')).toBeNull();
  });
});

describe('priorStatuses', () => {
  it('keeps only statuses of current points with sane fail counts', () => {
    const entry = { statuses: [{ id: 'p1', status: 'wrong', fails: 1 }, { id: 'p7', status: 'wrong', fails: 3 }, { id: 'p2', status: 'missing', fails: -1 }] } as unknown as EntryRow;
    expect(priorStatuses(entry, POINTS)).toEqual([{ id: 'p1', status: 'wrong', fails: 1 }]);
    expect(priorStatuses(null, POINTS)).toEqual([]);
  });
});

describe('nextEntry', () => {
  it('first check below 4 dots: rough copy only, no star', () => {
    const e = nextEntry(null, out(2, ['explained', 'missing']), 'my words', NOW);
    expect(e).toEqual({ rough_text: 'my words', fair_text: null, dots: 2, best_dots: 2, statuses: [{ id: 'p1', status: 'explained', fails: 0 }, { id: 'p2', status: 'missing', fails: 1 }], attempts: 1, starred_at: null });
  });
  it('4 dots: fair copy + star; the star date is kept on later checks', () => {
    const first = nextEntry(null, out(4, ['explained', 'explained']), 'best words', NOW);
    expect(first).toMatchObject({ fair_text: 'best words', best_dots: 4, starred_at: NOW });
    const later = nextEntry(first, out(4, ['explained', 'explained']), 'even better', '2026-12-02T00:00:00.000Z');
    expect(later).toMatchObject({ fair_text: 'even better', starred_at: NOW, attempts: 2 });
  });
  it('a worse later check keeps the fair copy, star and best dots', () => {
    const starred = nextEntry(null, out(4, ['explained', 'explained']), 'best words', NOW);
    const worse = nextEntry(starred, out(2, ['explained', 'wrong']), 'new try', '2026-12-03T00:00:00.000Z');
    expect(worse).toMatchObject({ rough_text: 'new try', fair_text: 'best words', dots: 2, best_dots: 4, starred_at: NOW, attempts: 2 });
  });
});
