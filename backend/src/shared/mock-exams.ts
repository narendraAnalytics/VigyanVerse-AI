// MOCK BOARD EXAMS (owner 2026-12-09; featur-final.txt). Pure helpers shared by the offline bank maker
// (scripts/make-mock-papers.ts) and the mock-exam Edge Function.
//
// Blueprints follow the OFFICIAL CBSE 2026-27 Science sample paper (code 086; cbseacademic.nic.in
// web_material/SQP/ClassX_2026_27/Science-SQP.pdf): 39 questions, 80 marks, 3 hours, three sections BY SUBJECT.
// The chapter of each question follows the sample paper's own question (e.g. Biology Q1-3 = Life Processes).
import type { KeyPoint } from '../agents/class-check.ts';
import { compareNumericAnswer } from '../verify/numeric.ts';

export type MockKind = 'mcq' | 'ar' | 'short2' | 'short3' | 'long5' | 'case';
export type MockSubject = 'biology' | 'chemistry' | 'physics';
export type MockPaper = MockSubject | 'final';

export interface BlueprintSlot {
  slot: number; kind: MockKind; marks: number; chapter: number; hint: string;
  /** A NUMERICAL written question: the working = key points (marker), the LAST mark = the final answer with unit (code). */
  numeric?: boolean;
}

export const KIND_MARKS: Record<MockKind, number> = { mcq: 1, ar: 1, short2: 2, short3: 3, long5: 5, case: 4 };
export const KIND_LABEL: Record<MockKind, string> = {
  mcq: 'Multiple choice', ar: 'Assertion-Reason', short2: 'Very short answer (2 marks)', short3: 'Short answer (3 marks)',
  long5: 'Long answer (5 marks)', case: 'Case-based (4 marks)',
};
/** Case-based question parts, as in the sample paper (A 1 mark, B 1 mark, C 2 marks). */
export const CASE_PARTS = [{ label: 'A', marks: 1 }, { label: 'B', marks: 1 }, { label: 'C', marks: 2 }] as const;

const s = (slot: number, kind: MockKind, chapter: number, hint: string, numeric = false): BlueprintSlot =>
  ({ slot, kind, marks: KIND_MARKS[kind], chapter, hint, ...(numeric ? { numeric } : {}) });

/** Section A, Biology: 16 questions, 30 marks (SQP Q1-16). */
const BIOLOGY: BlueprintSlot[] = [
  s(1, 'mcq', 5, 'nutrition / photosynthesis'),
  s(2, 'mcq', 5, 'respiration'),
  s(3, 'mcq', 5, 'excretion / transportation'),
  s(4, 'mcq', 7, 'sexual reproduction in flowering plants'),
  s(5, 'mcq', 7, 'human reproduction / reproductive health'),
  s(6, 'mcq', 8, 'heredity, chromosomes'),
  s(7, 'mcq', 13, 'food chains, trophic levels'),
  s(8, 'ar', 5, 'life processes'),
  s(9, 'ar', 13, 'ecosystem / energy flow'),
  s(10, 'short2', 5, 'nutrition / digestion'),
  s(11, 'short2', 6, 'nervous system / plant coordination'),
  s(12, 'short2', 7, 'reproduction'),
  s(13, 'short3', 6, 'control and coordination'),
  s(14, 'short3', 13, 'food chains, energy, biological magnification'),
  s(15, 'case', 8, 'Mendel\'s experiments, inheritance'),
  s(16, 'long5', 5, 'transportation / respiration in humans'),
];
/** Section B, Chemistry: 13 questions, 25 marks (SQP Q17-29). */
const CHEMISTRY: BlueprintSlot[] = [
  s(1, 'mcq', 1, 'physical vs chemical change'),
  s(2, 'mcq', 2, 'chlor-alkali process'),
  s(3, 'mcq', 4, 'soaps and detergents'),
  s(4, 'mcq', 2, 'salts, water of crystallisation'),
  s(5, 'mcq', 4, 'isomers, hydrocarbons'),
  s(6, 'mcq', 1, 'oxidation, rancidity'),
  s(7, 'mcq', 3, 'corrosion, reactivity of metals'),
  s(8, 'ar', 2, 'acids, bases, indicators'),
  s(9, 'short2', 4, 'versatile nature of carbon'),
  s(10, 'short3', 4, 'ethanol / ethanoic acid reactions'),
  s(11, 'short3', 3, 'properties of metals and non-metals'),
  s(12, 'case', 3, 'an experiment on metals'),
  s(13, 'long5', 1, 'types of chemical reactions, balancing'),
];
/** Section C, Physics: 10 questions, 25 marks (SQP Q30-39). */
const PHYSICS: BlueprintSlot[] = [
  s(1, 'mcq', 9, 'lenses / mirrors'),
  s(2, 'mcq', 11, 'electric power'),
  s(3, 'ar', 9, 'refraction'),
  s(4, 'short2', 9, 'refraction, Snell\'s law'),
  s(5, 'short2', 10, 'human eye, defects of vision'),
  s(6, 'short3', 11, 'resistance, Ohm\'s law: a numerical', true),
  s(7, 'short3', 12, 'magnetic field of a current'),
  s(8, 'short3', 10, 'dispersion, scattering of light'),
  s(9, 'case', 12, 'an electromagnet in daily life'),
  s(10, 'long5', 11, 'resistors in series and parallel, heating effect: with a numerical', true),
];

export const BLUEPRINTS: Record<MockSubject, BlueprintSlot[]> = { biology: BIOLOGY, chemistry: CHEMISTRY, physics: PHYSICS };
export const SUBJECT_ORDER: MockSubject[] = ['biology', 'chemistry', 'physics'];
export const SECTION_LETTER: Record<MockSubject, string> = { biology: 'A', chemistry: 'B', physics: 'C' };
export const PAPER_MARKS: Record<MockPaper, number> = { biology: 30, chemistry: 25, physics: 25, final: 80 };

export const blueprintMarks = (bp: BlueprintSlot[]) => bp.reduce((n, x) => n + x.marks, 0);

/** Half a mark for a scheme point that is correct but incomplete (owner 2026-12-16, like CBSE ½ marks). */
export const PARTIAL_MARK = 0.5;

/** Marks for a written answer: 1 per scheme point explained, ½ per point partly given, never above the question's marks. */
export function writtenMarks(marks: { status: string }[], max: number): number {
  const got = marks.reduce((n, m) => n + (m.status === 'explained' ? 1 : m.status === 'partial' ? PARTIAL_MARK : 0), 0);
  return Math.min(max, got);
}

/** A written answer that is too short to judge scores 0 without a model call. */
export const tooShortToMark = (text: string | null | undefined) => !text || text.replace(/\s+/g, ' ').trim().length < 2;

export interface MarkedAnswer {
  itemId: string; part: string; kind: MockKind; chapterId: string; chapterNumber: number; chapterTitle: string;
  maxMarks: number; marks: number;
  /** Scheme points the answer missed (written): their section numbers feed the "revise these" links. */
  missedRefs: string[];
}

export interface MockSummary {
  byKind: { kind: MockKind; got: number; max: number }[];
  byChapter: { chapterId: string; number: number; title: string; got: number; max: number }[];
  /** Weakest chapters first (below 60%), with the NCERT sections to revise. */
  weak: { chapterId: string; number: number; title: string; pct: number; sections: string[] }[];
  /** Answers the marker could not check (scored 0). */
  unchecked: number;
}

/** Section number of a scheme point ref like "5.2.1:p2". */
export const refSection = (ref: string | undefined | null) => (ref ? (/^(\d+(?:\.\d+)*):/.exec(ref)?.[1] ?? null) : null);

/** Numbers only: by question kind, by chapter, and the weak chapters with the sections to revise (all by code). */
export function summarise(answers: MarkedAnswer[], unchecked = 0): MockSummary {
  const kinds = new Map<MockKind, { got: number; max: number }>();
  const chapters = new Map<string, { number: number; title: string; got: number; max: number; missed: Set<string> }>();
  for (const a of answers) {
    const k = kinds.get(a.kind) ?? { got: 0, max: 0 };
    k.got += a.marks; k.max += a.maxMarks; kinds.set(a.kind, k);
    const c = chapters.get(a.chapterId) ?? { number: a.chapterNumber, title: a.chapterTitle, got: 0, max: 0, missed: new Set<string>() };
    c.got += a.marks; c.max += a.maxMarks;
    for (const r of a.missedRefs) { const sec = refSection(r); if (sec) c.missed.add(sec); }
    chapters.set(a.chapterId, c);
  }
  const order: MockKind[] = ['mcq', 'ar', 'short2', 'short3', 'case', 'long5'];
  const byChapter = [...chapters].map(([chapterId, c]) => ({ chapterId, number: c.number, title: c.title, got: round1(c.got), max: c.max }))
    .sort((a, b) => a.number - b.number);
  const weak = [...chapters].map(([chapterId, c]) => ({
    chapterId, number: c.number, title: c.title, pct: c.max ? Math.round((100 * c.got) / c.max) : 0,
    sections: [...c.missed].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })),
  })).filter((c) => c.pct < 60).sort((a, b) => a.pct - b.pct || a.number - b.number).slice(0, 3);
  return {
    byKind: order.filter((k) => kinds.has(k)).map((k) => ({ kind: k, got: round1(kinds.get(k)!.got), max: kinds.get(k)!.max })),
    byChapter, weak, unchecked,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A scheme point checked by CODE: the final answer of a numerical (stored on the point in mock_items.points). */
export interface NumericPoint { answer: string }

/**
 * Did the student write the right final answer in their working? Every number (with the unit after it) in the text
 * is compared with the key by the calculator (unit conversion, 2% tolerance), the last ones first because the final
 * answer is usually written last. A number without its unit does not count (CBSE takes that mark off too).
 */
export function finalAnswerFound(text: string | null | undefined, expected: string): boolean {
  if (!text) return false;
  const cleaned = text
    .replace(/\s*[×x*]\s*10\s*\^\s*(-?\d+)/g, 'e$1') // 2 x 10^3 -> 2e3
    .replace(/(\d),(?=\d{3}\b)/g, '$1'); // 1,000 -> 1000
  const found = cleaned.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?\s*(?:[A-Za-zΩµμ°][A-Za-zΩµμ°/^0-9]*)?/g) ?? [];
  for (const c of [...found].reverse()) {
    const q = c.trim().replace(/[.,;:]+$/, '');
    if (compareNumericAnswer(q, expected).match) return true;
  }
  return false;
}

/** The scheme the marker sees for one written question / case part (points renamed p1..pN, pages kept). */
export function schemeOf(points: (KeyPoint & { ref?: string })[]): KeyPoint[] {
  return points.map((p, i) => ({ id: `p${i + 1}`, point: p.point, quote: p.quote, page_start: p.page_start, page_end: p.page_end }));
}
