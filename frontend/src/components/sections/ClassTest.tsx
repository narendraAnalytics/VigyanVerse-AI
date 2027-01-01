'use client';

// Measured learning (featur1.txt): the before-class / after-class CHECK of a chapter in the Online Class.
//   PreTestOffer   on the chapter's contents board before the first section: try it (free) or skip with one tap.
//   PostTestOffer  on the contents / chapter-end board when every section is learned; then the before / after line.
//   ChapterTestScreen  the whole-screen test (closed book: nothing else is reachable), the result and the answer review,
//                  drawn as an OPEN BOOK (owner 2026-12-08): question on the left page, the answers on the right.
// Owner rules: no marks talk, guessing is fine; never a ranking or a "you are weak" label; a drop is shown gently.
// Explanations (right / not quite + why + NCERT page): owner 2026-12-09 (migration pre-check-review) = right after the
// BEFORE-class check too (was: only after the after-class check); after the after-class check both tests show.
import clsx from 'clsx';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ClipboardCheck, Eye, Lock, PenLine, Play, RotateCcw, Trophy } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useStore } from '@/lib/store';
import { beforeLesson } from '@/lib/civic-nudge';
import { classroom, examStore, openExams, peekExams, startChapter } from '@/lib/class-store';
import { teacherForSubject } from '@/lib/class-teachers';
import {
  answerQuestion, chapterTests, closeTestScreen, goToQuestion, openReview, startTest, submitTest, testOffer,
  type TestResult,
} from '@/lib/chapter-test-store';
import type { QuizReview } from '@/lib/api';
import { loadMockStatus, mockExams, MOCK_OPEN, PAPER_INFO } from '@/lib/mock-exam-store';
import { openAddMoney, rupees, wallet } from '@/lib/wallet-store';
import './class-checks.css';

const BOARD_GHOST = 'ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]';

function useChapter(chapterId: string) {
  const s = useStore(classroom);
  return s.chapters.find((x) => x.id === chapterId) ?? null;
}

/** What to offer on the board for this chapter (null = nothing). */
export function useTestOffer(chapterId: string | null, learned: number, total: number) {
  const t = useStore(chapterTests);
  return chapterId ? testOffer(chapterId, learned, total, t) : null;
}

/**
 * The chapter's two checks as two coloured boxes (owner 2026-12-08): BEFORE (mint, clipboard) and AFTER (gold, trophy).
 * Always on the chapter board once the chapter's question bank is ready, so a before-class score stays visible after
 * the result screen is closed (it used to vanish until the after-class check opened). The after-class box is LOCKED
 * until every section is learned; hover / focus shows a hand-written note with how many sections are left.
 */
export function ChapterChecks({ chapterId, done, total }: { chapterId: string; done: number; total: number }) {
  const t = useStore(chapterTests);
  if (!t.ready.includes(chapterId)) return null;
  const g = t.gains[chapterId];
  const busy = t.phase === 'starting';
  const left = Math.max(0, total - done);
  const unlocked = total > 0 && left === 0;
  const locked = !unlocked && g?.post_score == null;

  let before: ReactNode;
  if (g?.pre_status === 'started') {
    before = <>
      <p className="check-sub">You started it. Finish it while the time lasts.</p>
      <div><button type="button" className="check-btn" disabled={busy} onClick={() => void startTest(chapterId, 'chapter_pre')}>
        <Play className="h-4 w-4" aria-hidden /> Continue</button></div>
    </>;
  } else if (g?.pre_score != null && (g.pre_status === 'done' || g.pre_status === 'expired')) {
    before = <>
      <p className="check-score">{fmt(g.pre_score)}<small>of</small>{fmt(g.pre_max)}</p>
      <p className="check-sub">Your starting point.</p>
      <div><button type="button" className="check-btn is-soft" onClick={() => void openReview(chapterId)}>
        <Eye className="h-4 w-4" aria-hidden /> See the answers</button></div>
    </>;
  } else if (g?.pre_status === 'skipped' || g?.pre_status === 'expired' || done > 0) {
    before = <p className="check-sub">{g?.pre_status === 'skipped' ? 'Skipped. ' : 'Not taken. '}It is only for the very start of a chapter.</p>;
  } else {
    before = <>
      <p className="check-sub">10 quick questions. No marks, guessing is fine.</p>
      <div><button type="button" className="check-btn" disabled={busy} onClick={() => void startTest(chapterId, 'chapter_pre')}>
        <Play className="h-4 w-4" aria-hidden /> Try it (free)</button></div>
    </>;
  }

  let after: ReactNode;
  if (g?.post_score != null) {
    const gain = g.pre_status === 'done' && g.pre_score != null ? Number(g.post_score) - Number(g.pre_score) : null;
    after = <>
      <p className="check-score">{fmt(g.post_score)}<small>of</small>{fmt(g.post_max)}</p>
      <p className="check-sub">{gain !== null && gain > 0 ? `Up ${fmt(gain)} from before the class. Well done!` : 'Your after-class score.'}</p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="check-btn" onClick={() => void openReview(chapterId)}><Eye className="h-4 w-4" aria-hidden /> See the answers</button>
        <button type="button" className="check-btn is-soft" disabled={busy} onClick={() => void startTest(chapterId, 'chapter_post')}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Practise</button>
      </div>
    </>;
  } else if (unlocked) {
    after = <>
      <p className="check-sub">You learned every section. See how much you learned!</p>
      <div><button type="button" className="check-btn" disabled={busy} onClick={() => void startTest(chapterId, 'chapter_post')}>
        <Play className="h-4 w-4" aria-hidden /> Take the check (free)</button></div>
    </>;
  } else {
    after = <>
      <p className="check-sub">Opens when you learn all {total} sections.</p>
      <div className="check-bar" aria-hidden><span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
      <p className="check-sub">{done} of {total} learned</p>
    </>;
  }

  const lockNote = `Learn ${left} more section${left === 1 ? '' : 's'} to unlock it!`;
  return (
    <div className="space-y-1.5">
      <div className="check-row">
        <div className="check-box check-before">
          <div className="check-head">
            <span className="check-icon"><ClipboardCheck className="h-5 w-5" aria-hidden /></span>
            <p className="check-title">Before-class check</p>
          </div>
          {before}
        </div>
        <div className={clsx('check-box check-after', locked && 'is-locked')}
          {...(locked ? { tabIndex: 0, 'aria-label': `After-class check, locked. ${lockNote}` } : {})}>
          <div className="check-head">
            <span className="check-icon">{locked ? <Lock className="h-5 w-5" aria-hidden /> : <Trophy className="h-5 w-5" aria-hidden />}</span>
            <p className="check-title">After-class check</p>
          </div>
          {after}
          {locked && <span className="check-note" aria-hidden>{lockNote}</span>}
        </div>
      </div>
      {g?.post_score != null && <BoardStep chapterId={chapterId} />}
      {g?.post_score != null && <WrittenTestOffer chapterId={chapterId} />}
      {t.note && <p className="chalk text-sm chalk-yellow">{t.note}</p>}
    </div>
  );
}

/** True when the chapter board shows the "Board questions" step box (then the plain Exam corner button is hidden). */
export function useBoardStep(chapterId: string | null) {
  const t = useStore(chapterTests);
  return !!chapterId && t.ready.includes(chapterId) && t.gains[chapterId]?.post_score != null;
}

/**
 * Step ③ of a chapter (owner 2026-12-16): after the after-class check, practise WRITING board answers in the Exam corner
 * (one 3-mark + one 5-mark question, marked point by point), then the written test on paper. Shows the best scores.
 */
function BoardStep({ chapterId }: { chapterId: string }) {
  const e = useStore(examStore);
  const c = useChapter(chapterId);
  useEffect(() => { void peekExams(chapterId); }, [chapterId]);
  const rows = e.summary[chapterId];
  if (rows && rows.length === 0) return null; // no exam questions for this chapter
  const teacher = c ? teacherForSubject(c.subject_code).title : 'Your teacher';
  const allFull = !!rows?.length && rows.every((r) => r.best !== null && r.best >= r.marks);
  return (
    <div className="check-box check-board">
      <div className="check-head">
        <span className="check-icon"><PenLine className="h-5 w-5" aria-hidden /></span>
        <p className="check-title">Next: board questions</p>
      </div>
      <p className="check-sub">Write a 3-mark and a 5-mark answer, like in the board exam. {teacher} marks each point and shows its NCERT page.</p>
      {rows && (
        <p className="flex flex-wrap gap-1.5">
          {rows.map((r) => (
            <span key={r.id} className={clsx('check-pill', r.best !== null && r.best >= r.marks && 'is-full')}>
              {r.marks}-mark: {r.best === null ? 'not tried' : r.best >= r.marks ? `★ ${r.best} of ${r.marks}` : `${r.best} of ${r.marks}`}
            </span>
          ))}
        </p>
      )}
      <div>
        <button type="button" className={clsx('check-btn', allFull && 'is-soft')} onClick={() => void openExams(chapterId)}>
          <PenLine className="h-4 w-4" aria-hidden /> {allFull ? 'Practise again' : 'Try a board question'}
        </button>
      </div>
    </div>
  );
}

/**
 * Scan Exam Paper (scanexam.txt 5.1): the OPTIONAL Rs 5 written test of this chapter, under the after-class box once the
 * after-class check is done and the chapter has enough written questions. It is written on paper only, so it opens in
 * the Exam Hall (/exams?written=<chapter>, which starts it). Below the price it shows the locked look and opens Top up.
 */
function WrittenTestOffer({ chapterId }: { chapterId: string }) {
  const m = useStore(mockExams);
  const w = useStore(wallet);
  useEffect(() => { if (MOCK_OPEN && !m.loaded) void loadMockStatus(); }, [m.loaded]);
  const ct = m.chapterTests.find((x) => x.chapter_id === chapterId);
  if (!MOCK_OPEN || !ct?.ready || !ct.unlocked) return null;
  const price = m.chapterPricePaise ?? 500;
  const last = ct.last_attempt;
  const open = last && ['started', 'uploading'].includes(last.status);
  const label = open ? 'Continue the written test'
    : `Try ${ct.done_count > 0 ? 'another' : 'the'} written test (${rupees(price)}, about ${PAPER_INFO.chapter.minutes} min, optional)`;
  const locked = !open && w.balancePaise !== null && w.balancePaise < price;
  return (
    <div className="space-y-1 pt-1">
      {locked ? (
        <button type="button" className="class-locked-btn" onClick={() => openAddMoney({ pricePaise: price, balancePaise: w.balancePaise ?? 0 })}>
          <Lock className="h-4 w-4" aria-hidden /><span className="sr-only">Locked: top up to </span> ✎ {label}
        </button>
      ) : (
        <Link href={`/exams?written=${chapterId}`} className={clsx(BOARD_GHOST, 'inline-flex items-center gap-1.5')}>
          <PenLine className="h-4 w-4" aria-hidden /> {label}
        </Link>
      )}
      <p className="chalk text-sm opacity-75">
        {last?.status === 'done' && last.score != null
          ? `Your last written test: ${fmt(last.score)} of ${fmt(last.max_score)}. It is in the Exam Hall under My results.`
          : last && ['reading', 'marking'].includes(last.status)
            ? 'Your AI examiner is marking your written test. The result shows in the Exam Hall.'
            : 'Write the answers on paper, photograph your pages, and your AI examiner marks them.'}
      </p>
    </div>
  );
}

/**
 * Before the first section: why the quick check, the two boxes, and a LOCKED "Start the lesson" (owner 2026-12-09: the
 * before-class check can no longer be skipped). The lesson opens once the check is handed in (the board then shows the
 * normal start button); hover / focus / tap shows a hand-written note. class-store's `needsPreCheck` guards every other way in.
 */
export function PreTestOffer({ chapterId, resume, done, total }: { chapterId: string; resume: boolean; done: number; total: number }) {
  const c = useChapter(chapterId);
  const [nudge, setNudge] = useState(0);
  if (!c) return null;
  const teacher = teacherForSubject(c.subject_code);
  const note = resume ? 'First finish your before-class check, then the lesson opens!' : 'First complete the before-class check, then the lesson opens!';
  return (
    <div className="space-y-2">
      <p className="chalk text-lg">
        {resume ? (
          <>You started the <span className="chalk-yellow">quick check</span> for this chapter. Let’s finish it while the time lasts.</>
        ) : (
          <>Before the first lesson, answer <span className="chalk-yellow">10 quick questions</span>. No marks, and guessing is fine!
            It shows what you already know, so at the end you can see how much you learned. It is free and takes about 10 minutes, in one go.
            Then the lesson opens.</>
        )}
      </p>
      <p className="chalk text-sm opacity-75">During the check, {teacher.title}, the tutor and the Library wait outside, so it shows what YOU know.</p>
      <ChapterChecks chapterId={chapterId} done={done} total={total} />
      <div className="board-actions flex flex-wrap gap-2 pt-1">
        <span className="precheck-lock">
          {/* aria-disabled (not disabled) so it can still take focus / a tap and show the note */}
          <button type="button" className="class-locked-btn" aria-disabled="true" aria-describedby={`precheck-note-${chapterId}`}
            onClick={() => setNudge((n) => n + 1)}>
            <Lock className="h-4 w-4" aria-hidden /> Start the lesson
          </button>
          <span key={nudge} id={`precheck-note-${chapterId}`} role="note" className={clsx('precheck-note', nudge > 0 && 'is-nudged')}>{note}</span>
        </span>
      </div>
    </div>
  );
}

const fmt = (n: number | null | undefined) => (n == null ? '?' : Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(1));

// ---------------------------------------------------------------------------------------------------------------------
// The open book
// ---------------------------------------------------------------------------------------------------------------------

/** Two paper pages in a leather cover, curving into the spine; stacked on narrow screens. */
function BookSpread({ left, right, leftFoot, rightFoot }: { left: ReactNode; right: ReactNode; leftFoot?: ReactNode; rightFoot?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-[#5a3412] p-1.5 shadow-2xl sm:p-2" style={{ boxShadow: '0 25px 60px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.08)' }}>
      <div className="relative grid overflow-hidden rounded-xl md:grid-cols-2">
        <div className="paper paper-left flex min-h-[18rem] flex-col p-5 sm:p-7 md:min-h-[26rem]">
          <div className="flex-1">{left}</div>
          {leftFoot && <div className="pt-4 text-center text-xs opacity-60">{leftFoot}</div>}
        </div>
        <div className="paper paper-right flex min-h-[18rem] flex-col border-t border-[#5a3412]/15 p-5 sm:p-7 md:min-h-[26rem] md:border-l md:border-t-0">
          <div className="flex-1">{right}</div>
          {rightFoot && <div className="pt-4 text-center text-xs opacity-60">{rightFoot}</div>}
        </div>
        {/* the spine's shadow */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 hidden w-8 -translate-x-1/2 md:block"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(60,40,15,0.18) 45%, rgba(60,40,15,0.28) 50%, rgba(60,40,15,0.18) 55%, transparent)' }} />
      </div>
    </div>
  );
}

/**
 * The whole-screen test, result and review. Mounted once on the Online Class page, rendered into document.body: the
 * book's 3D page transforms would otherwise trap a position:fixed layer inside the page.
 */
export function ChapterTestScreen() {
  const t = useStore(chapterTests);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (t.phase === 'idle' || !mounted) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Chapter check"
      className="fixed inset-0 z-[80] overflow-y-auto bg-[#2b2118]/85 px-3 py-6 backdrop-blur-sm">
      <div className="mx-auto w-full max-w-5xl">
        {t.phase === 'starting' && (
          <BookSpread left={<p className="font-hand text-xl">Getting your questions ready...</p>} right={null} />
        )}
        {(t.phase === 'testing' || t.phase === 'submitting') && <TestPaper />}
        {t.phase === 'result' && t.result && <ResultCard r={t.result} />}
        {t.phase === 'review' && t.review && <Review />}
      </div>
    </div>,
    document.body,
  );
}

function Countdown({ endsAt, onEnd }: { endsAt: number; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.round((endsAt - now) / 1000));
  useEffect(() => { if (left === 0) onEnd(); }, [left, onEnd]);
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');
  // Three calm colours (owner 2026-12-09): green = plenty of time, amber = last 3 minutes, brick = last minute.
  // Smooth fade between them and ONE soft pulse when a colour changes (no blinking); the numbers always stay.
  const stage = left > 180 ? 'is-calm' : left > 60 ? 'is-soon' : 'is-last';
  return (
    <span className={clsx('test-timer', stage)} aria-label={`${mm} minutes ${ss} seconds left`}>
      <span aria-hidden className="test-timer-dot" />
      {mm}:{ss}
    </span>
  );
}

function TestPaper() {
  const t = useStore(chapterTests);
  const a = t.active!;
  const c = useChapter(a.chapterId);
  const [confirm, setConfirm] = useState(false);
  const q = a.questions[t.index];
  const answered = (id: string) => {
    const x = t.answers[id];
    return x?.selectedIndex !== undefined || !!x?.answerText?.trim();
  };
  const blanks = a.questions.filter((x) => !answered(x.id)).length;
  const label = a.kind === 'chapter_pre' ? 'Before-class check' : 'After-class check';
  const handIn = () => {
    if (blanks && !confirm) { setConfirm(true); return; }
    void submitTest();
  };
  if (!q) return null;
  const left = (
    <div className="space-y-4">
      <div>
        <p className="text-sm opacity-70">{c ? `Chapter ${c.number} · ${c.title_en}` : 'Chapter check'}</p>
        <p className="font-display text-2xl">{label}</p>
      </div>
      <p className="font-hand text-sm opacity-80">
        {a.kind === 'chapter_pre' ? 'No marks, guessing is fine. ' : ''}One try. Your teacher, the tutor and the Library are back right after you hand in.
      </p>
      <div className="border-t border-[#5a3412]/20 pt-4">
        <p className="mb-2 font-hand text-lg text-[#7a3812]">Question {t.index + 1} of {a.questions.length}</p>
        <p className="text-xl leading-relaxed">{q.stem}</p>
      </div>
    </div>
  );
  const right = (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-hand text-lg">{q.type === 'mcq' ? 'Choose one answer' : 'Write your answer'}</p>
        <Countdown endsAt={a.endsAt} onEnd={() => void submitTest()} />
      </div>
      {q.type === 'mcq' && q.options ? (
        <div className="grid gap-2">
          {q.options.map((opt, i) => {
            const on = t.answers[q.id]?.selectedIndex === i;
            return (
              <button key={i} type="button" onClick={() => answerQuestion(q.id, { selectedIndex: i })} aria-pressed={on}
                disabled={t.phase === 'submitting'}
                className={clsx('rounded-lg border px-3 py-2.5 text-left transition',
                  on ? 'border-[#5a3412] bg-[#f3e2b3] font-medium shadow-sm' : 'border-[#5a3412]/25 bg-[#fffaf0]/70 hover:bg-[#f6ecd2]')}>
                <span className="mr-2 font-semibold">{'abcd'[i]})</span>{opt}
              </button>
            );
          })}
        </div>
      ) : (
        <input type="text" className="w-full rounded border border-[#5a3412]/30 bg-white px-3 py-2" placeholder="Your answer with its unit, e.g. -1.25 D"
          value={t.answers[q.id]?.answerText ?? ''} onChange={(e) => answerQuestion(q.id, { answerText: e.target.value })} />
      )}
      <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Questions">
        {a.questions.map((x, i) => (
          <button key={x.id} type="button" onClick={() => goToQuestion(i)} aria-current={i === t.index} aria-label={`Question ${i + 1}`}
            className={clsx('h-8 w-8 rounded-full border text-sm',
              i === t.index ? 'border-[#5a3412] bg-[#5a3412] text-[#fdf8ea]' : answered(x.id) ? 'border-[#5a3412]/40 bg-[#e9d9a8]' : 'border-[#5a3412]/30')}>
            {i + 1}
          </button>
        ))}
      </div>
      {t.note && <p className="text-sm text-[#b8471f]">{t.note}</p>}
      {confirm && blanks > 0 && t.phase !== 'submitting' && (
        <p className="font-hand text-lg">You left {blanks} question{blanks > 1 ? 's' : ''} blank. A guess is fine! Hand in anyway?</p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" className="ghost-button" disabled={t.index === 0} onClick={() => goToQuestion(t.index - 1)}>Back</button>
          <button type="button" className="ghost-button" disabled={t.index === a.questions.length - 1} onClick={() => goToQuestion(t.index + 1)}>Next</button>
        </div>
        <button type="button" className="ink-button" disabled={t.phase === 'submitting'} onClick={handIn}>
          {t.phase === 'submitting' ? 'Handing in...' : confirm && blanks ? 'Yes, hand in' : 'Hand in'}
        </button>
      </div>
    </div>
  );
  return <BookSpread left={left} right={right} leftFoot={t.index * 2 + 1} rightFoot={t.index * 2 + 2} />;
}

function ResultCard({ r }: { r: TestResult }) {
  const c = useChapter(r.chapterId);
  const t = useStore(chapterTests);
  const name = c?.title_en ?? 'this chapter';
  const begin = () => {
    closeTestScreen();
    beforeLesson(() => void startChapter(r.chapterId));
  };
  const scoreLine = <p className="font-display text-4xl">{fmt(r.score)} <span className="text-2xl opacity-70">of</span> {fmt(r.maxScore)}</p>;

  if (r.kind === 'chapter_pre') {
    const knewALot = r.maxScore > 0 && r.score / r.maxScore >= 0.9;
    return (
      <BookSpread
        left={
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="font-hand text-xl text-[#7a3812]">Before-class check</p>
            {scoreLine}
            <p className="text-sm opacity-70">{c ? `Chapter ${c.number} · ${name}` : name}</p>
          </div>
        }
        right={
          <div className="flex h-full flex-col justify-center gap-4 text-center">
            <p className="font-hand text-2xl">
              {knewALot ? 'You already knew a lot! Let’s still go through the chapter: there is more to find.'
                : 'That is your starting point. Let’s learn the rest together!'}
            </p>
            <p className="text-sm opacity-70">Every question now has its answer, a short explanation and the NCERT page.</p>
            {t.note && <p className="text-sm text-[#b8471f]">{t.note}</p>}
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="ink-button" onClick={() => void openReview(r.chapterId, { fromResult: true })}>See the answers</button>
              <button type="button" className="ghost-button" onClick={begin}>Start the lesson</button>
            </div>
          </div>
        }
      />
    );
  }

  const pre = r.pre;
  const gain = pre ? r.score - pre.score : null;
  const left = !r.counted ? (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <p className="font-hand text-xl text-[#7a3812]">Practice round</p>
      {scoreLine}
      <p className="text-sm opacity-70">Your first after-class check stays your before / after record.</p>
    </div>
  ) : pre ? (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      {gain !== null && gain > 0 && <p aria-hidden className="text-6xl leading-none text-[#c99a2e]">★</p>}
      <p className="font-hand text-xl text-[#7a3812]">{name}</p>
      <p className="font-display text-3xl">Before: {fmt(pre.score)}/{fmt(pre.maxScore)}</p>
      <p className="font-display text-4xl">After: {fmt(r.score)}/{fmt(r.maxScore)}</p>
    </div>
  ) : (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <p className="font-hand text-xl text-[#7a3812]">After-class check</p>
      {scoreLine}
    </div>
  );
  const right = (
    <div className="flex h-full flex-col justify-center gap-4 text-center">
      <p className="font-hand text-2xl">
        {!r.counted ? 'Good practice! Look at the answers to see what to brush up.'
          : gain === null ? 'Well done for finishing the chapter!'
          : gain > 0 ? 'Well done! That is what you learned in this chapter.'
          : gain === 0 ? 'Same as before. Let’s look at the answers together.'
          : 'Some of these were tricky. Let’s look at the answers and revise those sections.'}
      </p>
      <p className="text-sm opacity-70">Every question now has its answer, a short explanation and the NCERT page.</p>
      {t.note && <p className="text-sm text-[#b8471f]">{t.note}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="ink-button" onClick={() => void openReview(r.chapterId)}>See the answers</button>
        <button type="button" className="ghost-button" onClick={() => { closeTestScreen(); void openExams(r.chapterId); }}>Try a board question</button>
        <button type="button" className="ghost-button" onClick={closeTestScreen}>Back to class</button>
      </div>
    </div>
  );
  return <BookSpread left={left} right={right} />;
}

// ---------------------------------------------------------------------------------------------------------------------
// Answers and explanations (after the after-class check): one question per spread
// ---------------------------------------------------------------------------------------------------------------------

function Review() {
  const t = useStore(chapterTests);
  const r = t.review!;
  const tests = [
    ...(r.pre ? [{ key: 'pre', label: 'Before the class', q: r.pre }] : []),
    ...(r.post ? [{ key: 'post', label: 'After the class', q: r.post }] : []),
  ];
  const [tab, setTab] = useState(tests.length > 1 ? 1 : 0);
  const [i, setI] = useState(0);
  const test = tests[tab];
  if (!test) return null;
  const qs = test.q.questions;
  const x = qs[Math.min(i, qs.length - 1)];
  const pick = (n: number) => { setTab(n); setI(0); };
  const optionLine = (idx: number | null) => (idx != null && x.options?.[idx] ? `${'abcd'[idx]}) ${x.options[idx]}` : null);
  const yours = x.answered ? optionLine(x.selected_index) ?? x.answer_text : null;
  const right = optionLine(x.correct_index) ?? x.correct_answer;

  const left = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Which check">
        {tests.map((tt, n) => (
          <button key={tt.key} type="button" role="tab" aria-selected={n === tab} onClick={() => pick(n)}
            className={clsx('rounded-full border px-3 py-1 text-sm', n === tab ? 'border-[#5a3412] bg-[#5a3412] text-[#fdf8ea]' : 'border-[#5a3412]/30')}>
            {tt.label}: {fmt(tt.q.score)}/{fmt(tt.q.max_score)}
          </button>
        ))}
      </div>
      <p className="font-hand text-lg text-[#7a3812]">Question {x.position} of {qs.length}</p>
      <p className="text-xl leading-relaxed">{x.stem}</p>
      <div className="rounded-lg bg-[#fffaf0]/70 p-3">
        <p className="text-sm opacity-70">Your answer</p>
        <p className={clsx('text-base', !x.answered && 'italic opacity-70')}>{yours ?? 'Left blank'}</p>
      </div>
    </div>
  );
  const rightPage = (
    <div className="flex h-full flex-col gap-4">
      <div className={clsx('flex items-center gap-3 rounded-lg px-4 py-3', x.is_correct ? 'bg-[#e3efdc] text-[#2f6b3a]' : 'bg-[#f8e2d6] text-[#9b3a2a]')}>
        <span aria-hidden className="text-4xl leading-none">{x.is_correct ? '✓' : '✗'}</span>
        <p className="font-hand text-2xl">
          {x.is_correct ? 'Right! Well done.' : x.answered ? 'Not quite. Here is why:' : 'Here is the answer:'}
        </p>
      </div>
      {!x.is_correct && (
        <div>
          <p className="text-sm opacity-70">The right answer</p>
          <p className="text-base font-semibold text-[#2f6b3a]">{right}</p>
        </div>
      )}
      {x.explanation && (
        <div>
          <p className="text-sm opacity-70">{x.is_correct ? 'Why it is right' : 'Explanation'}</p>
          <p className="text-base leading-relaxed">{x.explanation}</p>
        </div>
      )}
      {!!x.citations?.length && (
        <p className="text-sm opacity-70">
          Read more in your NCERT book: {x.citations.map((c) => `${c.section ?? `Chapter ${c.chapterNumber ?? ''}`}, page ${c.pageStart}${c.pageEnd !== c.pageStart ? `-${c.pageEnd}` : ''}`).join('; ')}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Questions">
        {qs.map((y, n) => (
          <button key={y.position} type="button" onClick={() => setI(n)} aria-current={n === i} aria-label={`Question ${y.position}${y.is_correct ? ', right' : ', not right'}`}
            className={clsx('h-8 w-8 rounded-full border text-sm',
              n === i ? 'border-[#5a3412] bg-[#5a3412] text-[#fdf8ea]' : y.is_correct ? 'border-[#2f6b3a]/40 bg-[#e3efdc]' : 'border-[#9b3a2a]/30 bg-[#f8e2d6]')}>
            {y.position}
          </button>
        ))}
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" className="ghost-button" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
          <button type="button" className="ghost-button" disabled={i >= qs.length - 1} onClick={() => setI(i + 1)}>Next</button>
        </div>
        {r.fromResult && !r.post ? (
          <button type="button" className="ink-button" onClick={() => { closeTestScreen(); beforeLesson(() => void startChapter(r.chapterId)); }}>Start the lesson</button>
        ) : (
          <button type="button" className="ink-button" onClick={closeTestScreen}>Back to class</button>
        )}
      </div>
    </div>
  );
  return <BookSpread left={left} right={rightPage} leftFoot={`${test.label}`} rightFoot={`${x.position} / ${qs.length}`} />;
}

export type { QuizReview };
