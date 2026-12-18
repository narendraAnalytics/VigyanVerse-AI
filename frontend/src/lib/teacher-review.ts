'use client';

// Teacher review of an Exam Hall paper (owner 2026-12-17, migration teacher-auto-link). No Send button: the server sends a
// paper to the student's teacher BY ITSELF when the AI examiner's marks are ready. The student sees one state:
//   review = "Under teacher review" (violet)            up   = "Checked by your teacher: marks up" (green)
//   same   = "Checked by your teacher: marks confirmed" (blue)   down = "... marks changed" (amber, never red)
//   ai     = 7 days unchecked: "Marked by AI" (the teacher may still check it later)
// The teacher's total is only shown after "Done checking" (the server sends checked_score only then for the list).
import { createStore } from './store';
import { supabase } from './supabase';
import { onStudentChange, studentGen } from './student-switch';

export type ReviewState = 'review' | 'up' | 'same' | 'down' | 'ai';

/** my_paper_sends(): one row per paper that went to a teacher. */
export interface PaperSend {
  attempt: string; sent_at: string; done_at: string | null; expired: boolean;
  score: number | null; checked_score: number | null;
}

export function reviewState(done: boolean, expired: boolean, score: number | null, checked: number | null): ReviewState {
  if (!done) return expired ? 'ai' : 'review';
  const before = Number(score ?? 0);
  const after = Number(checked ?? before);
  return after > before ? 'up' : after < before ? 'down' : 'same';
}

export const marks = (n: number | null | undefined) => {
  const v = Number(n ?? 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

/** Short tag text for the Exam Hall (the long text is on the result page). */
export function tagText(s: ReviewState, score: number | null, checked: number | null): string {
  const diff = Number(checked ?? 0) - Number(score ?? 0);
  switch (s) {
    case 'review': return 'Under teacher review';
    case 'ai': return 'Marked by AI';
    case 'same': return 'Teacher checked: marks confirmed';
    case 'up': return `Teacher checked: +${marks(diff)}`;
    case 'down': return `Teacher checked: −${marks(-diff)}`;
  }
}

interface ReviewsState { loaded: boolean; byId: Record<string, PaperSend> }
export const paperReviews = createStore<ReviewsState>({ loaded: false, byId: {} });
onStudentChange(() => paperReviews.reset());

/** Read the student's sent papers (with the Exam Hall's mock_status). Quietly keeps the old list on an error. */
export async function loadPaperReviews(): Promise<void> {
  const g = studentGen();
  const { data, error } = await supabase().rpc('my_paper_sends');
  if (g !== studentGen() || error) return;
  const byId: Record<string, PaperSend> = {};
  for (const row of (data as PaperSend[] | null) ?? []) byId[row.attempt] = row;
  paperReviews.set({ loaded: true, byId });
}

// "Sent to your teacher" pop-up: once per paper on this device.
const popKey = (attemptId: string) => 'vv-sent-pop:' + attemptId;
export function sentPopSeen(attemptId: string): boolean {
  try { return localStorage.getItem(popKey(attemptId)) === '1'; } catch { return true; }
}
export function markSentPopSeen(attemptId: string): void {
  try { localStorage.setItem(popKey(attemptId), '1'); } catch { /* storage blocked */ }
}

// Per-answer teacher marks on the student's result (step 5, owner 2026-12-17). Read from exam_mark_reviews (own papers
// only, RLS) and shown only once the teacher pressed Done checking (TeacherReview loads them then).
export interface AnswerReview { marks: number; note: string | null }
interface AnswerReviewsState { attempt: string | null; byKey: Record<string, AnswerReview> }
export const answerReviews = createStore<AnswerReviewsState>({ attempt: null, byKey: {} });
onStudentChange(() => answerReviews.reset());

export async function loadAnswerReviews(attemptId: string): Promise<void> {
  const g = studentGen();
  const { data, error } = await supabase().from('exam_mark_reviews')
    .select('item_id, part, teacher_marks, note').eq('attempt_id', attemptId);
  if (g !== studentGen() || error) return;
  const byKey: Record<string, AnswerReview> = {};
  for (const r of (data as { item_id: string; part: string; teacher_marks: number; note: string | null }[] | null) ?? []) {
    byKey[`${r.item_id}|${r.part}`] = { marks: Number(r.teacher_marks), note: r.note };
  }
  answerReviews.set({ attempt: attemptId, byKey });
}
