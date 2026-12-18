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
import { onStudentChange, studentGen } from './student-switch';
import { loadPaperReviews } from './teacher-review';
import { removePageObject, shrinkPhoto, signedThumbs, judgeQuality, uploadPage, type ScanProblem } from './scan-upload';

export type MockPaperId = 'biology' | 'chemistry' | 'physics' | 'final' | 'chapter';
/** typed = answers typed on screen, marked at once; paper = written on paper, photographed, marked in the background. */
export type MockMode = 'typed' | 'paper';
export type MockKind = 'mcq' | 'ar' | 'short2' | 'short3' | 'long5' | 'case';

export interface ChapterProgress {
  chapter_id: string; number: number; title: string; sections: number; learned: number;
  pre: string; pre_score: number | null; pre_max: number | null; post: boolean; post_score: number | null; post_max: number | null; done: boolean;
}
export interface PaperStatus {
  paper: MockPaperId; unlocked: boolean; bank_ready: boolean; finished: boolean; chapters: ChapterProgress[];
  limit_seconds: number; price_paise: number | null;
}
/** mock_status().chapter_tests: the optional Rs 5 written test of one chapter (paper mode only; scanexam.txt). */
export interface ChapterTestStatus {
  chapter_id: string; number: number; title: string; subject: string;
  /** enough written questions in the bank */ ready: boolean;
  /** the after-class check is done */ unlocked: boolean;
  done_count: number;
  last_attempt: { id: string; status: AttemptRow['status']; score: number | null; max_score: number | null } | null;
}
export interface AttemptRow {
  id: string; paper: MockPaperId; status: 'started' | 'uploading' | 'reading' | 'marking' | 'done' | 'failed' | 'expired';
  score: number | null; max_score: number | null; counted: boolean; started_at: string; submitted_at: string | null;
  mode?: MockMode; chapter_id?: string | null; upload_deadline?: string | null; upload_extended?: boolean;
  fail_reason?: string | null; pages_total?: number; pages_read?: number;
}
export interface PaperQuestion {
  n: number; item_id: string; subject: string; kind: MockKind; marks: number; stem: string; options: string[] | null;
  parts: { label: string; question: string; marks: number }[] | null;
}
export interface Paper {
  attempt_id: string; paper: MockPaperId; status: string; started_at: string; limit_seconds: number; fee_paise: number;
  questions: PaperQuestion[];
  mode?: MockMode; chapter_id?: string | null; chapter_number?: number | null; chapter_title?: string | null;
  upload_deadline?: string | null; upload_extended?: boolean;
}
/** One photographed answer page: its storage key, a thumbnail (blob or signed URL) and the browser's photo check. */
export interface ScanPage { key: string; thumb: string | null; problem: ScanProblem | null }
/** 'partial' = half a mark: correct but incomplete (owner 2026-12-16). */
export interface PointMark { id: string; status: 'explained' | 'partial' | 'wrong' | 'missing'; studentQuote: string | null; lacks?: string }
export interface SchemePoint { id: string; point: string; quote: string; page_start: number; page_end: number; ref?: string; numeric?: { answer: string } }
export interface ReviewQuestion extends PaperQuestion {
  chapter_id: string; chapter_number: number; answer_index: number | null; explanation: string | null;
  citations: { section: string | null; pageStart: number; pageEnd: number; chapterNumber: number | null }[];
  points: SchemePoint[] | null;
  parts: ({ label: string; question: string; marks: number; points?: SchemePoint[]; answer?: string })[] | null;
  answers: { part: string; selected_index: number | null; answer_text: string | null; status: string; max_marks: number; marks_awarded: number | null; point_marks: PointMark[] | null; nice: string | null; rechecked?: boolean; marks_before_recheck?: number | null }[];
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
  status?: 'done' | 'failed'; mode?: MockMode; chapter_id?: string | null;
  /** Paper mode: text found on the pages that matched no question (shown, not marked). */
  unmatched?: { label: string; text: string }[];
  fail_reason?: string | null;
}

interface State {
  loaded: boolean;
  papers: PaperStatus[];
  attempts: AttemptRow[];
  chapterTests: ChapterTestStatus[];
  chapterPricePaise: number | null;
  /** uploading / sending / sent: paper mode only (photograph the pages, send them, the examiner has them). */
  phase: 'idle' | 'starting' | 'writing' | 'handing' | 'marking' | 'review' | 'uploading' | 'sending' | 'sent';
  paper: Paper | null;
  mode: MockMode;
  /** Paper mode: the photographed pages in the student's order. */
  pages: ScanPage[];
  /** Photos still being shrunk / uploaded. */
  adding: number;
  /** The last photo failed the check and was NOT kept ("Take it again"); a second bad photo in a row is kept. */
  rejected: ScanProblem | null;
  uploadDeadline: string | null;
  uploadExtended: boolean;
  /** Pages the examiner received (after "Send"). */
  sentPages: number | null;
  /** The answer being re-checked (itemId|part), so its button shows it is working. */
  rechecking: string | null;
  /** key = `${itemId}|${part}` */
  answers: Record<string, { selectedIndex?: number; answerText?: string }>;
  pending: number | null;
  review: Review | null;
  note: string | null;
  /** The student's permanent roll number (students.roll_no, given when the bookplate is made; owner 2026-12-09). */
  rollNo: number | null;
  /**
   * Paper-mode papers that finished (done / failed) WHILE the student was watching (a poll saw them go from the
   * examiner to finished): the Exam Hall shows the "your result is ready" pop-up note for them (owner 2026-12-16).
   */
  arrived: string[];
  /** The Online Class link /exams?written=<chapter>: asks "Start now?" first (a link never charges by itself). */
  writtenAsk: string | null;
}
const SCAN_IDLE = { mode: 'typed' as MockMode, pages: [] as ScanPage[], adding: 0, rejected: null, uploadDeadline: null, uploadExtended: false, sentPages: null, rechecking: null };
const initial: State = { loaded: false, papers: [], attempts: [], chapterTests: [], chapterPricePaise: null, phase: 'idle', paper: null, answers: {}, pending: null, review: null, note: null, rollNo: null, arrived: [], writtenAsk: null, ...SCAN_IDLE };
export const mockExams = createStore<State>(initial);
// Sign-out / another student (student-switch.ts): photo previews freed, the Exam Hall empty. With no paper open the
// upload / photo steps stop by themselves (they check the paper after every wait); the rest check studentGen().
onStudentChange(() => { dropThumbs(mockExams.get().pages); mockExams.reset(); });
/** True when another student signed in since `g` was read: drop the reply. */
const stale = (g: number) => g !== studentGen();

/** The feature is hidden on the live site until launch (owner 2026-12-09: testing first). */
export const MOCK_OPEN = process.env.NEXT_PUBLIC_MOCK_OPEN === '1';

export const PAPER_INFO: Record<MockPaperId, { title: string; section: string; marks: number; minutes: number }> = {
  biology: { title: 'Biology', section: 'Section A', marks: 30, minutes: 70 },
  chemistry: { title: 'Chemistry', section: 'Section B', marks: 25, minutes: 60 },
  physics: { title: 'Physics', section: 'Section C', marks: 25, minutes: 60 },
  final: { title: 'Science (Full Paper)', section: 'Sections A, B and C', marks: 80, minutes: 180 },
  chapter: { title: 'Chapter written test', section: 'One chapter', marks: 19, minutes: 35 },
};

const draftKey = (attemptId: string) => `vv-mock:${attemptId}`;
export const answerKey = (itemId: string, part = '') => `${itemId}|${part}`;

export async function loadMockStatus(): Promise<void> {
  const g = studentGen();
  void loadPaperReviews(); // teacher tags on the Exam Hall cards (lib/teacher-review)
  try {
    const [r, roll] = await Promise.all([
      rpc<{ papers: PaperStatus[]; attempts: AttemptRow[]; chapter_tests?: ChapterTestStatus[]; chapter_price_paise?: number | null }>('mock_status'),
      // own row only (RLS); a missing column (before migration student-roll-numbers) just means no roll number yet
      supabase().from('students').select('roll_no').limit(1).then((x) => (x.error ? null : ((x.data as { roll_no: number | null }[] | null)?.[0]?.roll_no ?? null))),
    ]);
    if (stale(g)) return;
    mockExams.set({
      loaded: true, papers: r.papers ?? [], attempts: r.attempts ?? [], rollNo: roll,
      chapterTests: r.chapter_tests ?? [], chapterPricePaise: r.chapter_price_paise ?? null,
    });
  } catch {
    if (!stale(g)) mockExams.set({ loaded: true });
  }
}

const START_NOTES: Record<string, string> = {
  locked: 'This paper opens when every chapter of the subject is complete: before-class check, all sections and after-class check.',
  not_ready: 'This paper is being prepared. It will be ready soon.',
  other_open: 'You have another paper open. Finish it first.',
};

/**
 * Start (or resume) a paper. mode 'paper' = write on paper, then photograph the pages (scanexam.txt); the chapter
 * written test (paper 'chapter' + chapterId) is paper mode only. An open paper-mode paper comes back at its upload
 * screen (uploading) or as "with the examiner" (reading / marking), whatever paper was asked for.
 */
export async function startPaper(paper: MockPaperId, mode: MockMode = 'typed', chapterId?: string | null): Promise<void> {
  mockExams.set({ phase: 'starting', note: null, review: null, ...SCAN_IDLE, mode });
  const g = studentGen();
  try {
    const r = await rpc<{ status: string; paper?: Paper; balance_paise?: number; price_paise?: number }>('start_mock_paper', {
      p_paper: paper, p_mode: mode, p_chapter: chapterId ?? null,
    });
    if (stale(g)) return;
    if ((r.status === 'started' || r.status === 'resumed') && r.paper) {
      // The fee is charged inside start_mock_paper (a database call, not an Edge Function), so no balancePaise comes
      // back: re-read the balance + recent activity, which also refreshes this month's receipt (owner test 2026-12-09:
      // after paying Rs 10 the pill still said Rs 10 and the receipt was stale).
      if (r.status === 'started') void Promise.all([refreshBalance(), loadActivity()]);
      let answers: State['answers'] = {};
      if (r.paper.mode !== 'paper') {
        try { answers = JSON.parse(localStorage.getItem(draftKey(r.paper.attempt_id)) ?? '{}'); } catch { /* new */ }
      }
      mockExams.set({ phase: 'writing', paper: r.paper, answers, mode: r.paper.mode ?? 'typed' });
      return;
    }
    if (r.status === 'uploading' && r.paper) {
      enterUpload(r.paper, r.paper.upload_deadline ?? null, !!r.paper.upload_extended);
      return;
    }
    if (r.status === 'with_examiner' && r.paper) {
      mockExams.set({ phase: 'sent', paper: r.paper, mode: 'paper' });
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
    if (stale(g)) return;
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
  if (s.paper.mode === 'paper') { await handInPaperMode(); return; }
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
  const g = studentGen();
  try {
    const r = await api.mockExam({ action: 'submit', attemptId: paper.attempt_id, answers });
    if (stale(g)) return;
    try { localStorage.removeItem(draftKey(paper.attempt_id)); } catch { /* ignore */ }
    if (r.status === 'done') { await openMockReview(paper.attempt_id); return; }
    mockExams.set({ phase: 'marking', pending: r.pending ?? null });
    await keepMarking(paper.attempt_id);
  } catch (e) {
    if (stale(g)) return;
    mockExams.set({ phase: 'writing', note: e instanceof ApiError ? e.message : 'Could not hand in. Check your internet and press Hand in again.' });
  }
}

/** The examiner marks the written answers in rounds (~20 s each) until all are done. */
async function keepMarking(attemptId: string): Promise<void> {
  const g = studentGen();
  for (let i = 0; i < 12; i++) {
    if (stale(g)) return; // another student signed in: stop (the paper is safe; marking continues when reopened)
    try {
      const r = await api.mockExam({ action: 'mark', attemptId });
      if (stale(g)) return;
      if (r.status === 'done') { await openMockReview(attemptId); return; }
      mockExams.set({ phase: 'marking', pending: r.pending ?? null });
    } catch {
      await new Promise((res) => setTimeout(res, 3000));
    }
  }
  if (stale(g)) return;
  mockExams.set({ phase: 'idle', paper: null, note: 'Your paper is safe and is still being marked. Open it again in a minute.' });
  void loadMockStatus();
}

export async function openMockReview(attemptId: string): Promise<void> {
  const g = studentGen();
  try {
    const r = await rpc<Review>('mock_review', { p_attempt: attemptId });
    if (stale(g)) return;
    mockExams.set({ phase: 'review', review: r, paper: null, answers: {}, pending: null, note: null });
    void loadMockStatus();
  } catch {
    if (stale(g)) return;
    mockExams.set({ phase: 'idle', note: 'The result could not be loaded. Please try again.' });
  }
}

/** A paper still being marked (e.g. the page was closed during marking): continue it. */
export function resumeMarking(attemptId: string) {
  mockExams.set({ phase: 'marking', pending: null, note: null });
  void keepMarking(attemptId);
}

export function closeMockScreen() {
  dropThumbs(mockExams.get().pages);
  mockExams.set({ phase: 'idle', paper: null, review: null, answers: {}, pending: null, note: null, ...SCAN_IDLE });
  void loadMockStatus();
}

// =====================================================================================================================
// Paper mode: hand in, photograph the pages, send them to the AI examiner (scanexam.txt 5.2-5.4)
// =====================================================================================================================
const MAX_PAGES = 40;
/** The page ORDER the student chose, per paper, so a reload keeps it (the pages themselves live in Storage). */
const orderKey = (attemptId: string) => `vv-scan:${attemptId}`;

function saveOrder(attemptId: string, pages: ScanPage[]) {
  try { localStorage.setItem(orderKey(attemptId), JSON.stringify(pages.map((p) => ({ key: p.key, problem: p.problem })))); } catch { /* full */ }
}
function dropThumbs(pages: ScanPage[]) {
  for (const p of pages) if (p.thumb?.startsWith('blob:')) URL.revokeObjectURL(p.thumb);
}

function enterUpload(paper: Paper, deadline: string | null, extended: boolean) {
  let saved: { key: string; problem: ScanProblem | null }[] = [];
  try { saved = JSON.parse(localStorage.getItem(orderKey(paper.attempt_id)) ?? '[]'); } catch { /* none */ }
  mockExams.set({
    phase: 'uploading', paper, mode: 'paper', uploadDeadline: deadline, uploadExtended: extended, note: null,
    pages: saved.map((p) => ({ key: p.key, thumb: null, problem: p.problem ?? null })),
  });
  void refreshUploads();
}

const UPLOAD_GONE = 'The time to send your pages is over.';

/** "Pens down" (or the writing time ran out): the paper goes to its upload screen. */
export async function handInPaperMode(): Promise<void> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'writing' || s.paper.mode !== 'paper') return;
  const paper = s.paper;
  mockExams.set({ phase: 'handing', note: null });
  try {
    const r = await rpc<{ status: string; upload_deadline: string | null; upload_extended: boolean }>('scan_hand_in', { p_attempt: paper.attempt_id });
    if (r.status === 'uploading') { enterUpload(paper, r.upload_deadline, r.upload_extended); return; }
    if (r.status === 'reading' || r.status === 'marking') { mockExams.set({ phase: 'sent', paper }); return; }
    mockExams.set({ phase: 'idle', paper: null, note: `${UPLOAD_GONE} No pages were sent, so this paper ends without marks.` });
    void loadMockStatus();
  } catch {
    mockExams.set({ phase: 'writing', note: 'Could not hand in. Check your internet and press Hand in again.' });
  }
}

/**
 * The pages in Storage (from this device AND the phone) merged into the student's order: known pages keep their place,
 * new ones go to the end, deleted ones drop out. Thumbnails for pages from another device are short signed links.
 */
export async function refreshUploads(): Promise<void> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'uploading') return;
  const attemptId = s.paper.attempt_id;
  try {
    const [list, row] = await Promise.all([
      rpc<{ key: string }[]>('scan_uploads', { p_attempt: attemptId }),
      // own row (RLS): was the paper sent from the OTHER device (owner test 2026-12-18: the phone sent it and showed the
      // result, the laptop still asked "Send to my AI examiner")?
      supabase().from('mock_attempts').select('status').eq('id', attemptId).maybeSingle()
        .then((x) => (x.error ? null : (x.data as { status: string } | null)?.status ?? null)),
    ]);
    const now = mockExams.get();
    if (now.phase !== 'uploading' || now.paper?.attempt_id !== attemptId) return;
    if (row && row !== 'uploading' && row !== 'started') {
      // Sent elsewhere: this device shows the same "Pens down" screen, which polls and offers "See my result".
      dropThumbs(now.pages);
      try { localStorage.removeItem(orderKey(attemptId)); } catch { /* ignore */ }
      mockExams.set({ phase: 'sent', pages: [], adding: 0, sentPages: null, note: null });
      await loadMockStatus();
      return;
    }
    const there = new Set((list ?? []).map((x) => x.key));
    const kept = now.pages.filter((p) => there.has(p.key));
    const known = new Set(kept.map((p) => p.key));
    const pages = [...kept, ...(list ?? []).filter((x) => !known.has(x.key)).map((x) => ({ key: x.key, thumb: null, problem: null }))];
    const need = pages.filter((p) => !p.thumb).map((p) => p.key);
    const urls = await signedThumbs(need).catch(() => ({} as Record<string, string>));
    const latest = mockExams.get();
    if (latest.phase !== 'uploading' || latest.paper?.attempt_id !== attemptId) return;
    // pages added on this device while the list was loading stay too
    const merged = [...pages, ...latest.pages.filter((p) => !pages.some((q) => q.key === p.key))]
      .map((p) => ({ ...p, thumb: p.thumb ?? latest.pages.find((q) => q.key === p.key)?.thumb ?? urls[p.key] ?? null }));
    mockExams.set({ pages: merged });
    saveOrder(attemptId, merged);
  } catch { /* the next refresh tries again */ }
}

/** Shrink, check and upload photos one by one. A bad photo is not kept the first time ("Take it again"). */
export async function addPhotos(files: File[]): Promise<void> {
  for (const file of files) {
    const s = mockExams.get();
    if (!s.paper || s.phase !== 'uploading') return;
    if (s.pages.length + s.adding >= MAX_PAGES) { mockExams.set({ note: `A paper can have at most ${MAX_PAGES} pages.` }); return; }
    const attemptId = s.paper.attempt_id;
    mockExams.set({ adding: s.adding + 1, note: null });
    try {
      const { blob, stats } = await shrinkPhoto(file);
      const q = judgeQuality(stats);
      if (!q.ok && !mockExams.get().rejected) { mockExams.set({ rejected: q.problem }); continue; }
      const key = await uploadPage(attemptId, blob);
      const now = mockExams.get();
      if (now.paper?.attempt_id !== attemptId) return;
      const pages = [...now.pages, { key, thumb: URL.createObjectURL(blob), problem: q.problem }];
      mockExams.set({ pages, rejected: null });
      saveOrder(attemptId, pages);
    } catch (e) {
      const msg = e instanceof Error && e.message === 'not_an_image'
        ? 'That file is not a photo we can open. Use a JPG or PNG photo of the page.'
        : 'A photo could not be uploaded. Check your internet and add it again.';
      mockExams.set({ note: msg });
    } finally {
      mockExams.set({ adding: Math.max(0, mockExams.get().adding - 1) });
    }
  }
}

/** Throw away the "Take it again" note (the student took it again, or chose another photo). */
export const clearRejected = () => mockExams.set({ rejected: null });

export async function removePage(key: string): Promise<void> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'uploading') return;
  try {
    await removePageObject(key);
    const now = mockExams.get();
    const gone = now.pages.filter((p) => p.key === key);
    dropThumbs(gone);
    const pages = now.pages.filter((p) => p.key !== key);
    mockExams.set({ pages, note: null });
    saveOrder(s.paper.attempt_id, pages);
  } catch {
    mockExams.set({ note: 'That page could not be removed. Check your internet and try again.' });
  }
}

export function movePage(from: number, to: number) {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'uploading' || from === to || to < 0 || to >= s.pages.length) return;
  const pages = [...s.pages];
  const [p] = pages.splice(from, 1);
  pages.splice(to, 0, p);
  mockExams.set({ pages });
  saveOrder(s.paper.attempt_id, pages);
}

/** The one-time "Extend 15 min" (the server allows it only when 5 minutes or less are left). */
export async function extendUpload(): Promise<void> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'uploading' || s.uploadExtended) return;
  try {
    const r = await rpc<{ upload_deadline?: string; error?: string }>('scan_extend', { p_attempt: s.paper.attempt_id });
    if (r.upload_deadline) { mockExams.set({ uploadDeadline: r.upload_deadline, uploadExtended: true, note: null }); return; }
    mockExams.set({
      uploadExtended: r.error === 'already_extended' ? true : s.uploadExtended,
      note: r.error === 'too_early' ? 'You can extend when 5 minutes or less are left.'
        : r.error === 'already_extended' ? 'The time was already extended once.' : UPLOAD_GONE,
    });
  } catch {
    mockExams.set({ note: 'Could not extend the time. Check your internet and try again.' });
  }
}

/**
 * Owner 2026-12-15: "Close this paper (no refund)" for a paper handed in with NO pages (else the student waits on the
 * upload screen until the deadline and cannot start a new paper). The server checks again that no page exists.
 */
export async function closeEmptyPaper(): Promise<boolean> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'uploading' || s.pages.length) return false;
  try {
    const r = await rpc<{ status?: string; error?: string }>('scan_close_empty', { p_attempt: s.paper.attempt_id });
    if (r.status === 'expired') { closeMockScreen(); return true; }
    mockExams.set({
      note: r.error === 'has_pages' ? 'A page has arrived (maybe from your phone), so this paper cannot be closed. Send it instead.' : UPLOAD_GONE,
    });
    if (r.error === 'has_pages') void refreshUploads();
  } catch {
    mockExams.set({ note: 'Could not close the paper. Check your internet and try again.' });
  }
  return false;
}

/** "Send to my AI examiner": the pages in the student's order. A second tap / device gets the same answer. */
export async function sendToExaminer(): Promise<void> {
  const s = mockExams.get();
  if (!s.paper || s.phase !== 'uploading' || !s.pages.length || s.adding) return;
  const paper = s.paper;
  mockExams.set({ phase: 'sending', note: null });
  try {
    const r = await rpc<{ status?: string; pages?: number; error?: string }>('scan_send', { p_attempt: paper.attempt_id, p_keys: s.pages.map((p) => p.key) });
    if (r.status === 'reading' || r.status === 'marking' || r.status === 'done') {
      dropThumbs(mockExams.get().pages);
      try { localStorage.removeItem(orderKey(paper.attempt_id)); } catch { /* ignore */ }
      mockExams.set({ phase: 'sent', pages: [], sentPages: r.pages ?? null });
      void loadMockStatus();
      return;
    }
    mockExams.set({ phase: 'idle', paper: null, ...SCAN_IDLE, note: `${UPLOAD_GONE} No pages were sent, so this paper ends without marks.` });
    void loadMockStatus();
  } catch (e) {
    // bad_pages: the list changed on another device (a page deleted there): re-read it and let the student send again
    mockExams.set({ phase: 'uploading', note: e instanceof ApiError && (e.code === '22023' || /bad_pages/.test(e.message))
      ? 'Your pages changed on another device. Check them and press Send again.'
      : 'Could not send your pages. Check your internet and press Send again.' });
    void refreshUploads();
  }
}

/** The QR / "Upload my pages" link on a phone: /exams?upload=<attempt id> opens that paper's upload screen. */
export async function openUploadFromLink(attemptId: string): Promise<void> {
  if (mockExams.get().phase !== 'idle') return;
  if (!mockExams.get().loaded) await loadMockStatus();
  const a = mockExams.get().attempts.find((x) => x.id === attemptId);
  if (!a || a.mode !== 'paper') { mockExams.set({ note: 'That paper is not open for photos.' }); return; }
  if (a.status === 'uploading' || a.status === 'started') { await startPaper(a.paper, 'paper', a.chapter_id ?? null); return; }
  mockExams.set({ note: a.status === 'reading' || a.status === 'marking' ? 'Your pages were already sent to the AI examiner.' : 'That paper is not open for photos.' });
}

export const mockScreenOpen = (s = mockExams.get()) => s.phase !== 'idle';

// =====================================================================================================================
// Paper mode after Send: the examiner's progress (Exam Hall card) and the free, once-only re-check
// =====================================================================================================================
/** A paper-mode paper the AI examiner still has. */
export const withExaminer = (a: AttemptRow) => a.mode === 'paper' && (a.status === 'reading' || a.status === 'marking');
const seenKey = (attemptId: string) => 'vv-scan-seen:' + attemptId;
/** The status card shows a finished paper until its result (or its failure note) has been opened once. */
export function scanSeen(attemptId: string): boolean {
  try { return localStorage.getItem(seenKey(attemptId)) === '1'; } catch { return true; }
}
export function markScanSeen(attemptId: string) {
  try { localStorage.setItem(seenKey(attemptId), '1'); } catch { /* ignore */ }
}

/** Re-read mock_status (the card polls this every 20 s while the examiner has a paper and the page is visible). */
export async function pollScanStatus(): Promise<void> {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  const watched = mockExams.get().attempts.filter(withExaminer).map((a) => a.id);
  if (!watched.length) return;
  await loadMockStatus();
  // A paper the examiner had a moment ago and that is finished now: pop up "your result is ready" (once).
  const s = mockExams.get();
  const finished = s.attempts
    .filter((a) => watched.includes(a.id) && (a.status === 'done' || a.status === 'failed') && !scanSeen(a.id) && !s.arrived.includes(a.id))
    .map((a) => a.id);
  if (finished.length) mockExams.set({ arrived: [...s.arrived, ...finished] });
}

/** Close the pop-up note for a paper ("Later", "See my result" or "OK"); the Exam Hall card stays until opened. */
export function dismissArrived(attemptId: string): void {
  const s = mockExams.get();
  if (s.arrived.includes(attemptId)) mockExams.set({ arrived: s.arrived.filter((id) => id !== attemptId) });
}

const RECHECK_NOTES: Record<string, string> = {
  already_rechecked: 'This answer was already re-checked once.',
  not_written: 'Only written answers can be re-checked.',
  not_done: 'This paper is still being marked.',
  try_again: 'The examiner is busy. Please try the re-check again in a minute.',
};

/** "Re-check this answer": the examiner judges the saved text again (free, once); marks may go up or down. */
export async function recheck(itemId: string, part: string): Promise<void> {
  const s = mockExams.get();
  const r = s.review;
  if (!r || s.rechecking) return;
  mockExams.set({ rechecking: answerKey(itemId, part), note: null });
  try {
    await api.mockExamRecheck({ attemptId: r.attempt_id, itemId, part });
  } catch (e) {
    const code = e instanceof ApiError ? e.code : '';
    mockExams.set({ note: RECHECK_NOTES[code] ?? 'The re-check did not work. Please try again.' });
    if (code !== 'already_rechecked') { mockExams.set({ rechecking: null }); return; }
  }
  try {
    const fresh = await rpc<Review>('mock_review', { p_attempt: r.attempt_id });
    if (mockExams.get().review?.attempt_id === r.attempt_id) mockExams.set({ review: fresh });
    void loadMockStatus();
  } catch { /* the old statement stays */ }
  mockExams.set({ rechecking: null });
}

// Dev only: window.__scanArrived() pops up the "your result is ready" note for your latest finished paper-mode paper
// (open the Exam Hall first). It forgets that the result was seen on this device, so the gold card shows again too.
if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
  (window as unknown as { __scanArrived: () => void }).__scanArrived = () => {
    const a = mockExams.get().attempts.find((x) => x.mode === 'paper' && (x.status === 'done' || x.status === 'failed'));
    if (!a) return;
    try { localStorage.removeItem(seenKey(a.id)); } catch { /* ignore */ }
    mockExams.set({ arrived: [...mockExams.get().arrived.filter((id) => id !== a.id), a.id] });
  };
}
