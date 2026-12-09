'use client';

// MOCK BOARD EXAMS (owner 2026-12-09; ../featur-final.txt). A subject paper = that subject's section of the CBSE
// 2026-27 Science paper (Biology 30 marks, Chemistry 25, Physics 25); the FINAL = all three (80 marks, 3 hours).
// Unlock (server, strict): every chapter of the subject has its before-class check handed in, every section learned
// and its after-class check done; the final after all three subject papers. Fee charged by the server at the start
// (Rs 0 while testing). MCQs marked by code, written answers by the mock-exam function (key points, code counts).
// The store never computes a mark: it only shows what the server returns.
import { api, ApiError, rpc } from './api';
import { supabase } from './supabase';
import { loadActivity, openAddMoney, refreshBalance } from './wallet-store';
import { createStore } from './store';

export type MockPaperId = 'biology' | 'chemistry' | 'physics' | 'final';
export type MockKind = 'mcq' | 'ar' | 'short2' | 'short3' | 'long5' | 'case';

export interface ChapterProgress {
  chapter_id: string; number: number; title: string; sections: number; learned: number;
  pre: string; pre_score: number | null; pre_max: number | null; post: boolean; post_score: number | null; post_max: number | null; done: boolean;
}
export interface PaperStatus {
  paper: MockPaperId; unlocked: boolean; bank_ready: boolean; finished: boolean; chapters: ChapterProgress[];
  limit_seconds: number; price_paise: number | null;
}
export interface AttemptRow {
  id: string; paper: MockPaperId; status: 'started' | 'marking' | 'done' | 'expired'; score: number | null; max_score: number | null;
  counted: boolean; started_at: string; submitted_at: string | null;
}
export interface PaperQuestion {
  n: number; item_id: string; subject: string; kind: MockKind; marks: number; stem: string; options: string[] | null;
  parts: { label: string; question: string; marks: number }[] | null;
}
export interface Paper {
  attempt_id: string; paper: MockPaperId; status: string; started_at: string; limit_seconds: number; fee_paise: number;
  questions: PaperQuestion[];
}
export interface PointMark { id: string; status: 'explained' | 'wrong' | 'missing'; studentQuote: string | null }
export interface SchemePoint { id: string; point: string; quote: string; page_start: number; page_end: number; ref?: string; numeric?: { answer: string } }
export interface ReviewQuestion extends PaperQuestion {
  chapter_id: string; chapter_number: number; answer_index: number | null; explanation: string | null;
  citations: { section: string | null; pageStart: number; pageEnd: number; chapterNumber: number | null }[];
  points: SchemePoint[] | null;
  parts: ({ label: string; question: string; marks: number; points?: SchemePoint[]; answer?: string })[] | null;
  answers: { part: string; selected_index: number | null; answer_text: string | null; status: string; max_marks: number; marks_awarded: number | null; point_marks: PointMark[] | null; nice: string | null }[];
}
export interface MockSummary {
  byKind: { kind: MockKind; got: number; max: number }[];
  byChapter: { chapterId: string; number: number; title: string; got: number; max: number }[];
  weak: { chapterId: string; number: number; title: string; pct: number; sections: string[] }[];
  unchecked: number;
}
export interface Review {
  attempt_id: string; paper: MockPaperId; started_at: string; submitted_at: string; limit_seconds: number; overtime: boolean | null;
  fee_paise: number; score: number; max_score: number; summary: MockSummary; counted: boolean; questions: ReviewQuestion[];
}

interface State {
  loaded: boolean;
  papers: PaperStatus[];
  attempts: AttemptRow[];
  phase: 'idle' | 'starting' | 'writing' | 'handing' | 'marking' | 'review';
  paper: Paper | null;
  /** key = `${itemId}|${part}` */
  answers: Record<string, { selectedIndex?: number; answerText?: string }>;
  pending: number | null;
  review: Review | null;
  note: string | null;
  /** The student's permanent roll number (students.roll_no, given when the bookplate is made; owner 2026-12-09). */
  rollNo: number | null;
}
const initial: State = { loaded: false, papers: [], attempts: [], phase: 'idle', paper: null, answers: {}, pending: null, review: null, note: null, rollNo: null };
export const mockExams = createStore<State>(initial);

/** The feature is hidden on the live site until launch (owner 2026-12-09: testing first). */
export const MOCK_OPEN = process.env.NEXT_PUBLIC_MOCK_OPEN === '1';

export const PAPER_INFO: Record<MockPaperId, { title: string; section: string; marks: number; minutes: number }> = {
  biology: { title: 'Biology', section: 'Section A', marks: 30, minutes: 70 },
  chemistry: { title: 'Chemistry', section: 'Section B', marks: 25, minutes: 60 },
  physics: { title: 'Physics', section: 'Section C', marks: 25, minutes: 60 },
  final: { title: 'Science (Full Paper)', section: 'Sections A, B and C', marks: 80, minutes: 180 },
};

const draftKey = (attemptId: string) => `vv-mock:${attemptId}`;
export const answerKey = (itemId: string, part = '') => `${itemId}|${part}`;

export async function loadMockStatus(): Promise<void> {
  try {
    const [r, roll] = await Promise.all([
      rpc<{ papers: PaperStatus[]; attempts: AttemptRow[] }>('mock_status'),
      // own row only (RLS); a missing column (before migration student-roll-numbers) just means no roll number yet
      supabase().from('students').select('roll_no').limit(1).then((x) => (x.error ? null : ((x.data as { roll_no: number | null }[] | null)?.[0]?.roll_no ?? null))),
    ]);
    mockExams.set({ loaded: true, papers: r.papers ?? [], attempts: r.attempts ?? [], rollNo: roll });
  } catch {
    mockExams.set({ loaded: true });
  }
}

const START_NOTES: Record<string, string> = {
  locked: 'This paper opens when every chapter of the subject is complete: before-class check, all sections and after-class check.',
  not_ready: 'This paper is being prepared. It will be ready soon.',
  other_open: 'You have another paper open. Finish it first.',
};

export async function startPaper(paper: MockPaperId): Promise<void> {
  mockExams.set({ phase: 'starting', note: null, review: null });
  try {
    const r = await rpc<{ status: string; paper?: Paper; balance_paise?: number; price_paise?: number }>('start_mock_paper', { p_paper: paper });
    if ((r.status === 'started' || r.status === 'resumed') && r.paper) {
      // The fee is charged inside start_mock_paper (a database call, not an Edge Function), so no balancePaise comes
      // back: re-read the balance + recent activity, which also refreshes this month's receipt (owner test 2026-12-09:
      // after paying Rs 10 the pill still said Rs 10 and the receipt was stale).
      if (r.status === 'started') void Promise.all([refreshBalance(), loadActivity()]);
      let answers: State['answers'] = {};
      try { answers = JSON.parse(localStorage.getItem(draftKey(r.paper.attempt_id)) ?? '{}'); } catch { /* new */ }
      mockExams.set({ phase: 'writing', paper: r.paper, answers });
      return;
    }
    if (r.status === 'marking' && r.paper) {
      mockExams.set({ phase: 'marking', paper: r.paper });
      void keepMarking(r.paper.attempt_id);
      return;
    }
    if (r.status === 'no_credits') {
      mockExams.set({ phase: 'idle', note: 'You need more credits for this paper. Top up and try again.' });
      openAddMoney({ pricePaise: Number(r.price_paise ?? 0), balancePaise: Number(r.balance_paise ?? 0) });
      return;
    }
    mockExams.set({ phase: 'idle', note: START_NOTES[r.status] ?? 'The paper could not start. Please try again.' });
  } catch (e) {
    mockExams.set({ phase: 'idle', note: e instanceof ApiError ? e.message : 'The paper could not start. Please try again.' });
  }
}

export function setAnswer(itemId: string, part: string, value: { selectedIndex?: number; answerText?: string }) {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'writing') return;
  const answers = { ...s.answers, [answerKey(itemId, part)]: { ...s.answers[answerKey(itemId, part)], ...value } };
  mockExams.set({ answers });
  try { localStorage.setItem(draftKey(s.paper.attempt_id), JSON.stringify(answers)); } catch { /* full */ }
}

export async function handIn(): Promise<void> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'writing') return;
  const paper = s.paper;
  mockExams.set({ phase: 'handing', note: null });
  type Sent = { itemId: string; part: string; selectedIndex?: number; answerText?: string };
  const answers = paper.questions.flatMap((q): Sent[] => {
    if (q.kind === 'mcq' || q.kind === 'ar') {
      const a = s.answers[answerKey(q.item_id)];
      return a?.selectedIndex !== undefined ? [{ itemId: q.item_id, part: '', selectedIndex: a.selectedIndex }] : [];
    }
    const parts = q.kind === 'case' ? (q.parts ?? []).map((p) => p.label) : [''];
    return parts.flatMap((part) => {
      const t = s.answers[answerKey(q.item_id, part)]?.answerText?.trim();
      return t ? [{ itemId: q.item_id, part, answerText: t.slice(0, 3000) }] : [];
    });
  });
  try {
    const r = await api.mockExam({ action: 'submit', attemptId: paper.attempt_id, answers });
    try { localStorage.removeItem(draftKey(paper.attempt_id)); } catch { /* ignore */ }
    if (r.status === 'done') { await openMockReview(paper.attempt_id); return; }
    mockExams.set({ phase: 'marking', pending: r.pending ?? null });
    await keepMarking(paper.attempt_id);
  } catch (e) {
    mockExams.set({ phase: 'writing', note: e instanceof ApiError ? e.message : 'Could not hand in. Check your internet and press Hand in again.' });
  }
}

/** The examiner marks the written answers in rounds (~20 s each) until all are done. */
async function keepMarking(attemptId: string): Promise<void> {
  for (let i = 0; i < 12; i++) {
    try {
      const r = await api.mockExam({ action: 'mark', attemptId });
      if (r.status === 'done') { await openMockReview(attemptId); return; }
      mockExams.set({ phase: 'marking', pending: r.pending ?? null });
    } catch {
      await new Promise((res) => setTimeout(res, 3000));
    }
  }
  mockExams.set({ phase: 'idle', paper: null, note: 'Your paper is safe and is still being marked. Open it again in a minute.' });
  void loadMockStatus();
}

export async function openMockReview(attemptId: string): Promise<void> {
  try {
    const r = await rpc<Review>('mock_review', { p_attempt: attemptId });
    mockExams.set({ phase: 'review', review: r, paper: null, answers: {}, pending: null, note: null });
    void loadMockStatus();
  } catch {
    mockExams.set({ phase: 'idle', note: 'The result could not be loaded. Please try again.' });
  }
}

/** A paper still being marked (e.g. the page was closed during marking): continue it. */
export function resumeMarking(attemptId: string) {
  mockExams.set({ phase: 'marking', pending: null, note: null });
  void keepMarking(attemptId);
}

export function closeMockScreen() {
  mockExams.set({ phase: 'idle', paper: null, review: null, answers: {}, pending: null, note: null });
  void loadMockStatus();
}

export const mockScreenOpen = (s = mockExams.get()) => s.phase !== 'idle';
