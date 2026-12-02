// Online Class EXAM CORNER (owner 2026-12-02): pure helpers, shared by scripts/make-class-exams.ts (offline) and the
// class-check 'exam' action (live). A marking scheme = exactly 3 or 5 of the chapter's VERIFIED key points (each with
// its NCERT quote + page); the score = the points the student's answer covers (decided by code from the marks).
import type { KeyPoint } from '../agents/class-check.ts';

/** "1.2.1:p2" = key point p2 of section 1.2.1. */
export type PointRef = string;

/** Problems with a written exam question (null = fine). */
export function examProblem(question: string, marks: 3 | 5, refs: PointRef[], known: Set<PointRef>): string | null {
  const q = question.replace(/\s+/g, ' ').trim();
  if (q.length < 15 || q.length > 400) return 'question length';
  if (/[*#_`]/.test(q)) return 'markup';
  if (/\b(page|NCERT|section|chapter)\s*\d/i.test(q)) return 'numbering';
  if (new Set(refs).size !== refs.length) return 'repeated point';
  if (refs.length !== marks) return `needs exactly ${marks} points`;
  const missing = refs.find((r) => !known.has(r));
  if (missing) return `unknown point ${missing}`;
  return null;
}

/** The marking scheme the check agent sees: the chosen key points renamed p1..pN (pages and quotes kept). */
export function schemeFor(refs: PointRef[], byRef: Map<PointRef, KeyPoint>): KeyPoint[] {
  return refs.map((r, i) => ({ ...(byRef.get(r) as KeyPoint), id: `p${i + 1}` }));
}

/** Exam score: one mark per point explained (a wrong or missing point scores 0). */
export function examScore(marks: { status: string }[]): number {
  return marks.filter((m) => m.status === 'explained').length;
}

export function examFeedback(score: number, outOf: number): string {
  if (score === outOf) return `Full marks: ${score} out of ${outOf}! Your answer covers every point the examiner looks for.`;
  if (score === 0) return `This answer gets 0 out of ${outOf} for now. Look at the points below, then try again.`;
  return `Your answer covers ${score} of ${outOf} points, so ${score} out of ${outOf}. Add the missing points below and try again.`;
}
