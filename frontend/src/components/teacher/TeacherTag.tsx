'use client';

// Small Exam Hall pill for a paper that went to the teacher (owner 2026-12-17): Under teacher review (violet) /
// Teacher checked: +2 (green) / marks confirmed (blue) / −1 (amber) / Marked by AI (slate). Data: paperReviews
// (my_paper_sends, read with mock_status). Nothing for papers that never went to a teacher.
import { useStore } from '@/lib/store';
import { paperReviews, reviewState, tagText } from '@/lib/teacher-review';
import './teacher-review.css';

export function TeacherTag({ attemptId }: { attemptId: string }) {
  const r = useStore(paperReviews).byId[attemptId];
  if (!r) return null;
  const state = reviewState(!!r.done_at, r.expired, r.score, r.checked_score);
  return <span className={`trv-tag is-${state}`}>{tagText(state, r.score, r.checked_score)}</span>;
}

/**
 * The paper's score to SHOW (owner 2026-12-18): the teacher's total once they pressed Done checking, else the AI
 * examiner's. The AI mark itself is kept on the server (mock_attempts.score); only the display changes.
 */
export function useShownScore(attemptId: string | undefined, aiScore: number | string | null | undefined): number | null {
  const r = useStore(paperReviews).byId[attemptId ?? ''];
  if (r?.done_at && r.checked_score != null) return Number(r.checked_score);
  return aiScore == null ? null : Number(aiScore);
}

const show = (n: number | null) => (n == null ? '?' : Number.isInteger(n) ? String(n) : n.toFixed(1));

/** The score number alone (rings, result lists). */
export function ShownScore({ attemptId, score }: { attemptId: string; score: number | string | null | undefined }) {
  return <>{show(useShownScore(attemptId, score))}</>;
}
