'use client';

// Measured learning (featur1.txt, owner 2026-12-07 / 08): a short PRE-TEST before a chapter's first section and a
// POST-TEST of the same level once every section is learned. Both are free, closed book (the test covers the whole
// screen; the server also refuses tutor / Library / teacher calls while a test is open) and marked by CODE.
// The DATABASE decides everything (start_chapter_test: one pre-test, before any learned section; post-test only when
// every section is learned; versions the student has not seen; the server timer). This store only shows it.
import { api, ApiError, rpc, type QuizReview } from './api';
import { createStore } from './store';
import { supabase } from './supabase';
import { onStudentChange, studentGen } from './student-switch';

export type TestKind = 'chapter_pre' | 'chapter_post';

export interface TestQuestion { id: string; position: number; type: 'mcq' | 'numeric'; stem: string; options: string[] | null }
export interface TestAnswer { selectedIndex?: number; answerText?: string }

export interface Gain {
  chapter_id: string;
  pre_status: 'offered' | 'started' | 'done' | 'skipped' | 'expired';
  pre_assessment: string | null;
  pre_score: number | null;
  pre_max: number | null;
  post_assessment: string | null;
  post_score: number | null;
  post_max: number | null;
}

export interface TestResult {
  kind: TestKind;
  chapterId: string;
  score: number;
  maxScore: number;
  overtime: boolean | null;
  /** Post-test only. */
  pre: { score: number; maxScore: number } | null;
  /** false for a practice retake (the first post-test stays the counted one). */
  counted: boolean;
}

interface State {
  loaded: boolean;
  /** Chapters whose question bank is ready. */
  ready: string[];
  gains: Record<string, Gain>;
  phase: 'idle' | 'starting' | 'testing' | 'submitting' | 'result' | 'review';
  active: null | { kind: TestKind; chapterId: string; assessmentId: string; questions: TestQuestion[]; endsAt: number };
  answers: Record<string, TestAnswer>;
  index: number;
  result: TestResult | null;
  review: null | { chapterId: string; pre: QuizReview | null; post: QuizReview | null; fromResult?: boolean };
  /** A short note for the board (e.g. "the time is over"); errors in plain words. */
  note: string | null;
}

const initial: State = {
  loaded: false, ready: [], gains: {}, phase: 'idle', active: null, answers: {}, index: 0, result: null, review: null, note: null,
};
export const chapterTests = createStore<State>(initial);

const draftKey = (assessmentId: string) => `vv-test:${assessmentId}`;
const saveDraft = () => {
  const s = chapterTests.get();
  if (!s.active) return;
  try { localStorage.setItem(draftKey(s.active.assessmentId), JSON.stringify({ answers: s.answers, index: s.index })); } catch { /* private mode */ }
};

/** Whose scores are loaded (2026-12-16: on a shared device the next student once saw the last one's scores). */
let owner: string | null = null;
// Sign-out / another student (student-switch.ts): empty, and loads still on their way are dropped (owner + studentGen).
onStudentChange(() => { owner = null; chapterTests.reset(); });
/** True when another student signed in since `g` was read: drop the reply. */
const stale = (g: number) => g !== studentGen();

/**
 * Which chapters have tests, and the student's own before / after rows (RLS: own rows only). Pass the signed-in user's
 * id from the page: another student = start empty and load again; a load that finishes after a switch is dropped.
 */
export async function loadChapterTests(force = false, userId?: string): Promise<void> {
  if (userId !== undefined && userId !== owner) {
    owner = userId;
    chapterTests.reset();
    force = true;
  }
  if (chapterTests.get().loaded && !force) return;
  const who = owner;
  try {
    const ready = await rpc<string[] | { chapter_tests_ready: string }[]>('chapter_tests_ready');
    const ids = (ready ?? []).map((r) => (typeof r === 'string' ? r : r.chapter_tests_ready));
    const { data, error } = await supabase().from('chapter_gains')
      .select('chapter_id, pre_status, pre_assessment, pre_score, pre_max, post_assessment, post_score, post_max');
    if (who !== owner) return;
    if (error) throw error;
    const gains: Record<string, Gain> = {};
    for (const g of (data as Gain[] | null) ?? []) gains[g.chapter_id] = g;
    chapterTests.set({ loaded: true, ready: ids, gains });
  } catch {
    // No tests offered when this fails: the class goes on as before.
    if (who === owner) chapterTests.set({ loaded: true });
  }
}

/** What the board offers for a chapter, from what the student has done (the server checks it again on start). */
export function testOffer(chapterId: string, learned: number, total: number, s = chapterTests.get()):
  null | 'pre' | 'pre_resume' | 'post' | 'post_done' {
  if (!s.ready.includes(chapterId)) return null;
  const g = s.gains[chapterId];
  if (total > 0 && learned >= total) return g?.post_score != null ? 'post_done' : 'post';
  if (g?.pre_status === 'started') return 'pre_resume';
  if (learned === 0 && (!g || g.pre_status === 'offered')) return 'pre';
  return null;
}

const START_NOTES: Record<string, string> = {
  no_test_yet: 'This chapter’s check is not ready yet.',
  pre_closed: 'The before-class check can be taken only once, and it is closed now.',
  class_started: 'The before-class check is only for the very start of a chapter.',
  not_ready: 'The after-class check opens when you have learned every section of the chapter.',
};

/** Start (or resume) a test. Returns false when the server said no (a note says why). */
export async function startTest(chapterId: string, kind: TestKind): Promise<boolean> {
  chapterTests.set({ phase: 'starting', note: null, result: null, review: null });
  const g = studentGen();
  try {
    const r = await rpc<{ status: string; assessment_id?: string; started_at?: string; limit_seconds?: number }>(
      'start_chapter_test', { p_chapter: chapterId, p_kind: kind });
    if (stale(g)) return false;
    if (r.status !== 'started' && r.status !== 'resumed') {
      chapterTests.set({ phase: 'idle', note: START_NOTES[r.status] ?? 'The check could not start.' });
      await loadChapterTests(true);
      return false;
    }
    const assessmentId = r.assessment_id!;
    const links = await supabase().from('assessment_questions').select('question_id, position').eq('assessment_id', assessmentId);
    if (links.error) throw links.error;
    const ids = (links.data as { question_id: string; position: number }[]).map((l) => l.question_id);
    const qs = await supabase().from('questions').select('id, type, stem, options').in('id', ids);
    if (stale(g)) return false;
    if (qs.error) throw qs.error;
    const byId = new Map((qs.data as Omit<TestQuestion, 'position'>[]).map((q) => [q.id, q]));
    const questions = (links.data as { question_id: string; position: number }[])
      .map((l) => ({ ...byId.get(l.question_id)!, position: l.position }))
      .filter((q) => q.id)
      .sort((a, b) => a.position - b.position);
    let answers: Record<string, TestAnswer> = {};
    let index = 0;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey(assessmentId)) ?? 'null') as { answers: Record<string, TestAnswer>; index: number } | null;
      if (draft) { answers = draft.answers ?? {}; index = Math.min(draft.index ?? 0, questions.length - 1); }
    } catch { /* no draft */ }
    chapterTests.set({
      phase: 'testing', answers, index,
      active: { kind, chapterId, assessmentId, questions, endsAt: Date.parse(r.started_at!) + (r.limit_seconds ?? 600) * 1000 },
    });
    if (kind === 'chapter_pre') await loadChapterTests(true);
    return true;
  } catch (e) {
    if (stale(g)) return false;
    chapterTests.set({ phase: 'idle', note: e instanceof ApiError ? e.message : 'The check could not start. Please try again.' });
    return false;
  }
}

export function answerQuestion(questionId: string, a: TestAnswer) {
  chapterTests.set((s) => ({ answers: { ...s.answers, [questionId]: a } }));
  saveDraft();
}

export function goToQuestion(index: number) {
  const s = chapterTests.get();
  if (!s.active) return;
  chapterTests.set({ index: Math.max(0, Math.min(s.active.questions.length - 1, index)) });
  saveDraft();
}

interface Submitted {
  score: number; maxScore: number; overtime: boolean | null;
  gain?: { pre: { score: number; maxScore: number } | null; counted: boolean };
}

/** Hand in the test (also when the time runs out). Marked by code on the server; nothing is charged. */
export async function submitTest(): Promise<void> {
  const s = chapterTests.get();
  if (!s.active || s.phase === 'submitting') return;
  const { active } = s;
  chapterTests.set({ phase: 'submitting', note: null });
  const answers = active.questions.flatMap((q): { questionId: string; selectedIndex?: number; answerText?: string }[] => {
    const a = s.answers[q.id];
    if (q.type === 'mcq' && a?.selectedIndex !== undefined) return [{ questionId: q.id, selectedIndex: a.selectedIndex }];
    if (q.type === 'numeric' && a?.answerText?.trim()) return [{ questionId: q.id, answerText: a.answerText.trim() }];
    return [];
  });
  const g = studentGen();
  try {
    const r = (await api.answerEvaluate({ assessmentId: active.assessmentId, answers })) as unknown as Submitted;
    if (stale(g)) return;
    try { localStorage.removeItem(draftKey(active.assessmentId)); } catch { /* ignore */ }
    chapterTests.set({
      phase: 'result', active: null, answers: {}, index: 0,
      result: {
        kind: active.kind, chapterId: active.chapterId, score: r.score, maxScore: r.maxScore, overtime: r.overtime,
        pre: r.gain?.pre ?? null, counted: r.gain?.counted ?? active.kind === 'chapter_pre',
      },
    });
    await loadChapterTests(true);
  } catch (e) {
    if (stale(g)) return;
    if (e instanceof ApiError && e.code === 'already_submitted') {
      chapterTests.set({ phase: 'idle', active: null, note: 'This check was already handed in.' });
      await loadChapterTests(true);
      return;
    }
    chapterTests.set({ phase: 'testing', note: e instanceof ApiError ? e.message : 'Could not hand in. Check your internet and press Hand in again.' });
  }
}

/** "Not now": the pre-test is skipped for this chapter (it is offered only once). */
export async function skipPreTest(chapterId: string): Promise<void> {
  try { await rpc('skip_chapter_pretest', { p_chapter: chapterId }); } catch { /* the class goes on anyway */ }
  await loadChapterTests(true);
}

/** A handed-in before-class check (the server's quiz_review needs it submitted). */
export const preHandedIn = (g: Gain | undefined) =>
  !!g?.pre_assessment && g.pre_score != null && (g.pre_status === 'done' || g.pre_status === 'expired');

/**
 * The right answers, explanations and NCERT pages. Owner 2026-12-09 (migration pre-check-review): the before-class
 * check's answers open right after it is handed in (before: only after the after-class check); after the after-class
 * check both tests show. `fromResult` = opened from the before-class result, so the review ends on "Start the lesson".
 */
export async function openReview(chapterId: string, opts: { fromResult?: boolean } = {}): Promise<void> {
  const g = chapterTests.get().gains[chapterId];
  const hasPre = preHandedIn(g);
  if (!g || (!hasPre && !g.post_assessment)) return;
  const gen = studentGen();
  try {
    const [pre, post] = await Promise.all([
      hasPre ? rpc<QuizReview>('quiz_review', { p_assessment: g.pre_assessment }) : Promise.resolve(null),
      g.post_assessment ? rpc<QuizReview>('quiz_review', { p_assessment: g.post_assessment }) : Promise.resolve(null),
    ]);
    if (stale(gen)) return;
    chapterTests.set({ phase: 'review', review: { chapterId, pre, post, fromResult: !!opts.fromResult } });
  } catch {
    if (stale(gen)) return;
    chapterTests.set({ note: 'The answers could not be loaded. Please try again.' });
  }
}

export function closeTestScreen() {
  chapterTests.set({ phase: 'idle', result: null, review: null, note: null });
}

/** Retention counts a student as active on a day they open the app (one call per device per day; IST on the server). */
export async function noteActiveDay(userId: string): Promise<void> {
  const key = `vv-active:${userId}`;
  const today = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem(key) === today) return; } catch { /* ignore */ }
  try {
    await rpc('note_active_day');
    try { localStorage.setItem(key, today); } catch { /* ignore */ }
  } catch { /* not a student yet, or offline: harmless */ }
}
