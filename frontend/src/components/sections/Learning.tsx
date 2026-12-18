'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { CalendarClock, Check, ClipboardList, Loader2, Lock, PencilLine, Target, Timer, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useAuth } from '@/lib/auth';
import { useChapters } from '@/lib/chapters';
import { learningIntent } from '@/lib/intents';
import { beginTimer, closeQuiz, learning, limitFor, loadLearning, openQuizSetup, openReview, quiz, quizAffordable, quizCost, QUIZ_SIZES, startQuiz, submitQuiz, type QuizSize } from '@/lib/learning-store';
import type { Chapter, MasteryRow } from '@/lib/api';
import { usePageLayout, usePreview } from '@/components/book/page-context';
import { Bindu, Speech } from '@/components/mascot/Bindu';
import { StudentGate } from './Gate';
import { TeacherLine } from './TeacherLine';
import { askTopUp, isLocked, priceOf, rupees, wallet } from '@/lib/wallet-store';

/** True when the balance is known and below the smallest quiz (5 questions). */
function useQuizLocked(): boolean {
  return isLocked(useStore(wallet), 'quiz_batch');
}

const STATE_LABEL: Record<MasteryRow['state'], string> = {
  not_started: 'Not started', learning: 'Learning', developing: 'Developing', proficient: 'Proficient', mastered: 'Mastered',
};
const STATE_COLOR: Record<MasteryRow['state'], string> = {
  not_started: 'rgba(125,115,98,.35)', learning: '#d9796b', developing: '#d9a22d', proficient: '#4f9a5a', mastered: '#1f5f5b',
};
const ERROR_LABEL: Record<string, string> = {
  conceptual: 'Mixing up an idea', calculation: 'Calculation slips', formula_selection: 'Choosing the wrong formula',
  interpretation: 'Misreading the question', incomplete: 'Incomplete answers', terminology: 'Using the wrong term',
};

function useLearningData() {
  const { language, user, profile } = useAuth();
  const preview = usePreview();
  const state = useStore(learning);
  useEffect(() => {
    if (!preview && user && profile?.role === 'student') void loadLearning(language);
  }, [preview, user, profile?.role, language]);
  return state;
}

// ---------------------------------------------------------------------------
// Left page: what to do next, what is due, mistakes to watch
// ---------------------------------------------------------------------------
export function LearningLeft() {
  return (
    <div>
      <h1 data-page-heading tabIndex={-1} className="font-display text-4xl leading-tight outline-none">My Learning</h1>
      <p className="mt-2 max-w-[46ch] text-ink-soft">Your progress in each chapter comes from the quizzes you take. Chapters come back for revision just before you are likely to forget them.</p>
      <StudentGate what="My Learning" quiet={usePageLayout() === 'single'}>
        <NextStep />
        <DueList />
        <QuizHistory />
        <TeacherLine />
      </StudentGate>
    </div>
  );
}

function NextStep() {
  const s = useLearningData();
  const { language } = useAuth();
  const a = s.advice;
  const locked = useQuizLocked();
  return (
    <section aria-labelledby="next-h" className="mt-6">
      <h2 id="next-h" className="font-display text-xl">Your next step</h2>
      <div className="mt-3 flex items-end gap-3">
        <Bindu size={70} mood={a?.kind === 'revise_due' ? 'thinking' : 'happy'} />
        <Speech className={clsx('mb-5 max-w-[36ch]', language === 'te' && 'te')}>
          {s.adviceError ?? a?.message ?? 'Let me look at your progress…'}
        </Speech>
      </div>
      {a?.chapter && (
        <button type="button" onClick={() => openQuizSetup(a.chapter!.id)} className={clsx('ink-button mt-3', locked && 'opacity-60')} title={locked ? 'Locked: top up to take a quiz' : undefined}>
          {locked ? <Lock aria-label="Locked" className="h-4 w-4" /> : <PencilLine aria-hidden className="h-4 w-4" />} Practise {a.chapter.title}
        </button>
      )}
      {a && a.topErrors.length > 0 && (
        <div className="mt-6">
          <h3 className="font-display text-lg">Mistakes to watch (last 30 days)</h3>
          <ul className="mt-2 space-y-1 text-[0.95rem]">
            {a.topErrors.map((e) => (
              <li key={e.errorType} className="flex items-baseline">
                <span>{ERROR_LABEL[e.errorType] ?? e.errorType}</span><span aria-hidden className="leader" /><span className="font-display">{e.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** "today" / "tomorrow" / "in 6 days" by calendar day; a date for anything 2 weeks or more away. */
function whenLabel(due: Date, now: number): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(due) - day(new Date(now))) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 14) return `in ${days} days`;
  return due.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function DueList() {
  const s = useLearningData();
  const { chapters } = useChapters();
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const now = Date.now();
  const items = s.revisions.slice(0, 6);
  return (
    <section aria-labelledby="due-h" className="mt-8">
      <h2 id="due-h" className="flex items-center gap-2 font-display text-xl"><CalendarClock aria-hidden className="h-5 w-5 text-gold-deep" /> Revise next</h2>
      {!s.loaded ? <p className="mt-2 text-sm text-ink-faint">Loading…</p> : items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-faint">Take a quiz on any chapter and it will appear here with the day to revise it.</p>
      ) : (<>
        <p className="mt-1 text-sm text-ink-faint">When to practise each chapter again, so you do not forget it. The gap grows each time you do well.</p>
        <ul className="mt-2 space-y-1.5">
          {items.map((r) => {
            const due = new Date(r.due_at);
            const overdue = due.getTime() <= now;
            return (
              <li key={r.chapter_id} className="flex items-baseline text-[0.95rem]">
                <span className="min-w-0 truncate">{byId.get(r.chapter_id)?.title_en ?? 'Chapter'}</span>
                <span aria-hidden className="leader" />
                <span className={clsx('shrink-0', overdue ? 'font-hand text-lg text-pencil' : 'text-ink-soft')}
                  title={due.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}>
                  {overdue ? 'due now' : whenLabel(due, now)}
                </span>
              </li>
            );
          })}
        </ul>
      </>)}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Right page: chapter mastery, or the quiz paper when one is open
// ---------------------------------------------------------------------------
export function LearningRight() {
  const q = useStore(quiz);
  const preview = usePreview();

  // A chapter page may have asked for a quiz: open its setup card.
  useEffect(() => {
    if (preview) return;
    const id = learningIntent.get().quizChapterId;
    if (id) { learningIntent.reset(); openQuizSetup(id); }
  }, [preview]);

  return (
    <div className="pl-10">
      <StudentGate what="quizzes" needs="ai_tutoring">
        {q.phase === 'idle' ? <MasteryTable /> : q.phase === 'setup' ? <QuizSetup /> : q.phase === 'review' ? <QuizReviewView /> : <QuizPaper />}
      </StudentGate>
    </div>
  );
}

function MasteryTable() {
  const s = useLearningData();
  const { chapters } = useChapters();
  const { language } = useAuth();
  const byChapter = new Map(s.mastery.map((m) => [m.chapter_id, m]));
  const summative = chapters.filter((c) => c.assessment_scope === 'summative');
  const locked = useQuizLocked();
  return (
    <section aria-labelledby="mastery-h">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="mastery-h" className="font-display text-3xl">Chapter mastery</h2>
        <button type="button" onClick={() => openQuizSetup(null, 'topic')} className={clsx('ink-button !py-1.5 text-sm', locked && 'opacity-60')} title={locked ? 'Locked: top up to take a quiz' : undefined}>
          {locked ? <Lock aria-label="Locked" className="h-4 w-4" /> : <Target aria-hidden className="h-4 w-4" />} Quiz me on a topic
        </button>
      </div>
      <p className="mt-1 text-sm text-ink-faint">Mastered needs a score of 85 or more over at least 10 answers. Practise gives a quiz on the whole chapter.</p>
      {locked && (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-pencil">
          <Lock aria-hidden className="h-3.5 w-3.5" /> <span><b className="font-semibold">Quizzes are locked: no credits.</b> Top up to practise ({rupees(priceOf('quiz_batch'))} per 5 questions).</span>
        </p>
      )}
      <ul className="mt-5 space-y-3">
        {summative.map((c) => <MasteryRowView key={c.id} c={c} m={byChapter.get(c.id)} locked={locked} onPractise={() => openQuizSetup(c.id)} />)}
      </ul>
    </section>
  );
}

function MasteryRowView({ c, m, locked, onPractise }: { c: Chapter; m?: MasteryRow; locked: boolean; onPractise: () => void }) {
  const state = m?.state ?? 'not_started';
  const score = m ? Math.round(m.score) : 0;
  return (
    <li className="grid grid-cols-[2rem_1fr_auto] items-center gap-x-3 gap-y-1">
      <span className="font-display text-lg italic text-ink-faint">{c.number}</span>
      <div className="min-w-0">
        <p className="truncate font-display text-[1.05rem] leading-tight">{c.title_en}</p>
        <div className="mt-1 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label={`${c.title_en} score`}>
            <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${score}%`, background: STATE_COLOR[state] }} />
          </div>
          <span className="w-24 text-xs text-ink-soft">{STATE_LABEL[state]}{m ? `, ${score}` : ''}</span>
        </div>
      </div>
      <button type="button" onClick={onPractise} className={clsx('ghost-button !px-3 !py-1 text-sm', locked && 'opacity-60')} aria-label={locked ? `Practise ${c.title_en} (locked: no credits)` : undefined}>
        {locked && <Lock aria-hidden className="h-3.5 w-3.5" />} Practise
      </button>
    </li>
  );
}

function QuizPaper() {
  const q = useStore(quiz);
  const { language } = useAuth();
  const { chapters } = useChapters();
  const title = q.quiz?.chapter.title ?? chapters.find((c) => c.id === q.chapterId)?.title_en ?? 'Practice quiz';

  if (q.phase === 'generating') {
    const { ready, planned } = q.progress;
    return (
      <div className="flex flex-col items-start gap-4 py-6">
        <h2 className="font-display text-3xl">{title}</h2>
        <div className="flex items-end gap-3">
          <Bindu size={70} mood="thinking" />
          <Speech className="mb-5 max-w-[36ch]">
            Writing {planned} questions{q.topicUsed ? ` on “${q.topicUsed}”` : ''}, then checking each answer twice. This takes about 20–30 seconds.
          </Speech>
        </div>
        <div className="w-full max-w-sm" role="progressbar" aria-valuemin={0} aria-valuemax={planned} aria-valuenow={ready} aria-label="Questions ready">
          <div className="h-2 overflow-hidden rounded-full bg-ink/10">
            <div className="h-full rounded-full bg-emerald transition-[width] duration-500" style={{ width: `${planned ? Math.max(6, (ready / planned) * 100) : 6}%` }} />
          </div>
          <p className="mt-1 flex items-center gap-2 text-sm text-ink-soft"><Loader2 aria-hidden className="h-4 w-4 animate-spin text-emerald" /> {ready} of {planned} ready</p>
        </div>
        <button type="button" className="ghost-button !px-3 !py-1 text-sm" onClick={closeQuiz}>Cancel</button>
      </div>
    );
  }
  if (q.phase === 'ready' && q.quiz) {
    const minutes = Math.round(limitFor(q.quiz.questions) / 60);
    return (
      <div className="flex flex-col items-start gap-4 py-6">
        <h2 className="font-display text-3xl">{title}</h2>
        <div className="flex items-end gap-3">
          <Bindu size={70} />
          <Speech className="mb-5 max-w-[36ch]">
            Your {q.quiz.questions.length} questions are ready. You have about {minutes} minutes. The clock starts when you press Start.
          </Speech>
        </div>
        {q.partial && <p className="text-sm text-ink-soft">{q.partial}</p>}
        <p className="text-sm text-ink-soft">1 minute for each multiple-choice question, 2 for each numerical. When time is up, your answers are handed in by themselves.</p>
        {q.error && <p role="alert" className="text-pencil">{q.error}</p>}
        <div className="flex gap-3">
          <button type="button" className="ink-button" onClick={() => void beginTimer()}><Timer aria-hidden className="h-4 w-4" /> Start</button>
          <button type="button" className="ghost-button" onClick={closeQuiz}>Not now</button>
        </div>
      </div>
    );
  }
  if (q.phase === 'error') {
    return (
      <div className="py-6">
        <h2 className="font-display text-3xl">{title}</h2>
        <p role="alert" className="mt-3 text-pencil">{q.error}</p>
        <div className="mt-4 flex gap-3">
          <button type="button" className="ink-button" onClick={() => openQuizSetup(q.setup.mode === 'topic' ? null : q.chapterId, q.setup.mode)}>
            {q.setup.mode === 'topic' ? 'Change the topic' : 'Try again'}
          </button>
          <button type="button" className="ghost-button" onClick={closeQuiz}>Back to chapters</button>
        </div>
      </div>
    );
  }
  if (!q.quiz) return null;
  const graded = q.graded;
  const resultFor = (id: string) => graded?.results.find((r) => r.questionId === id);
  const answeredCount = q.quiz.questions.filter((x) => q.answers[x.id]?.selectedIndex !== undefined || q.answers[x.id]?.answerText?.trim()).length;

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submitQuiz(language); }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm italic text-ink-faint">Practice paper{q.topicUsed ? ` · ${q.topicUsed}` : ''}</p>
          <h2 className="font-display text-3xl leading-tight">{title}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {q.deadline && !graded && <Countdown deadline={q.deadline} onEnd={() => void submitQuiz(language)} />}
          <button type="button" onClick={closeQuiz} className="ghost-button !px-3 !py-1 text-sm">{graded ? 'Done' : 'Close'}</button>
        </div>
      </div>
      {q.partial && !graded && <p className="mt-2 text-sm text-ink-soft">{q.partial}</p>}
      {graded && (
        <div className="mt-4 flex items-center gap-4 rounded-md border-[1.5px] border-gold bg-gold/10 px-4 py-3">
          <span className="font-hand -rotate-6 text-4xl text-pencil">{graded.score}/{graded.maxScore}</span>
          <p className="text-sm text-ink-soft">
            Marked by code against checked answers. Your chapter mastery and revision dates are updated.
            {graded.timeTakenSeconds !== null && <span className="block">Time taken: {formatDuration(graded.timeTakenSeconds)}{graded.overtime ? ' (after the time was up)' : ''}.</span>}
            <span className="block">You can look at this quiz again any time under “Your quizzes”.</span>
          </p>
        </div>
      )}
      <ol className="mt-6 space-y-7">
        {q.quiz.questions.map((question) => {
          const r = resultFor(question.id);
          return (
            <li key={question.id}>
              <Question
                n={question.position}
                stem={question.stem}
                type={question.type}
                options={question.options}
                value={q.answers[question.id]}
                disabled={!!graded || q.phase === 'grading'}
                onChange={(v) => quiz.set((p) => ({ answers: { ...p.answers, [question.id]: v } }))}
                result={r}
              />
            </li>
          );
        })}
      </ol>
      {q.error && <p role="alert" className="mt-4 text-pencil">{q.error}</p>}
      {!graded && (
        <div className="mt-8 flex items-center gap-4">
          <button type="submit" className="ink-button" disabled={q.phase === 'grading' || answeredCount === 0}>
            {q.phase === 'grading' ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Marking…</> : 'Submit answers'}
          </button>
          <span className="text-sm text-ink-faint">{answeredCount} of {q.quiz.questions.length} answered</span>
        </div>
      )}
    </form>
  );
}

function Question({ n, stem, type, options, value, disabled, onChange, result }: {
  n: number; stem: string; type: 'mcq' | 'numeric'; options: string[] | null; value?: { selectedIndex?: number; answerText?: string };
  disabled: boolean; onChange: (v: { selectedIndex?: number; answerText?: string }) => void;
  result?: { isCorrect: boolean; answered: boolean; feedback: string | null; correctAnswer: string; explanation: string };
}) {
  const id = useId();
  const telugu = /[ఀ-౿]/.test(stem);
  return (
    <fieldset className={clsx(telugu && 'te')} aria-describedby={result ? `${id}-r` : undefined}>
      <legend className="flex gap-2 text-[1.02rem]">
        <span className="font-display italic text-gold-deep">{n}.</span>
        <span>{stem}</span>
        {result && (result.isCorrect
          ? <Check aria-label="Correct" className="h-5 w-5 shrink-0 text-emerald" />
          : <X aria-label="Not correct" className="h-5 w-5 shrink-0 text-pencil" />)}
      </legend>
      {type === 'mcq' && options ? (
        <div className="mt-2 grid gap-1.5 pl-6">
          {options.map((opt, i) => (
            <label key={i} className={clsx('flex cursor-pointer items-start gap-2 rounded px-2 py-1 transition hover:bg-gold/10', value?.selectedIndex === i && 'bg-emerald/10', disabled && 'cursor-default')}>
              <input type="radio" name={id} disabled={disabled} checked={value?.selectedIndex === i} onChange={() => onChange({ selectedIndex: i })} className="mt-1.5 accent-[var(--emerald)]" />
              <span><span className="font-display italic">({String.fromCharCode(97 + i)})</span> {opt}</span>
            </label>
          ))}
        </div>
      ) : (
        <div className="mt-2 pl-6">
          <label className="sr-only" htmlFor={`${id}-n`}>Your answer with its unit</label>
          <input id={`${id}-n`} className="field font-hand max-w-xs text-lg" placeholder="Your answer, with the unit" disabled={disabled}
            value={value?.answerText ?? ''} onChange={(e) => onChange({ answerText: e.target.value })} maxLength={200} />
        </div>
      )}
      {result && (
        <div id={`${id}-r`} className="mt-2 pl-6 text-[0.95rem]">
          {!result.isCorrect && (
            <p className="font-hand text-lg text-pencil">{result.answered ? '' : 'Not answered. '}Answer: {result.correctAnswer}</p>
          )}
          {result.feedback && <p className="mt-1 text-ink-soft">{result.feedback}</p>}
          {result.explanation && <p className="mt-1 text-sm italic text-ink-faint">{result.explanation}</p>}
        </div>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Quiz setup. Practise = whole chapter; "Quiz me on a topic" = pick a chapter + type a topic.
// Both then choose 5 / 10 / 15 questions, timed or not.
// ---------------------------------------------------------------------------
function QuizSetup() {
  const q = useStore(quiz);
  const { language } = useAuth();
  const { chapters } = useChapters();
  const chapter = chapters.find((c) => c.id === q.chapterId);
  const s = q.setup;
  const topicMode = s.mode === 'topic';
  const set = (patch: Partial<typeof s>) => quiz.set((p) => ({ setup: { ...p.setup, ...patch }, error: null }));
  const topicId = useId();
  const numeric = !topicMode && chapter?.subject_code === 'physics';
  // Sizes the balance cannot cover are locked; picking one asks "Top up now?" (Yes / Not now).
  const balance = useStore(wallet).balancePaise;
  const fits = (n: number) => quizAffordable(n, balance);
  const maxFit = [...QUIZ_SIZES].reverse().find(fits);
  const pick = (n: QuizSize) => {
    if (fits(n)) { set({ size: n }); return; }
    askTopUp(`take a ${n}-question quiz`, quizCost(n), balance ?? 0);
  };
  const sizeLocked = !fits(s.size);
  return (
    <form className="py-2" onSubmit={(e) => { e.preventDefault(); void startQuiz(language, chapters); }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm italic text-ink-faint">{topicMode ? 'New topic quiz' : 'New practice quiz · whole chapter'}</p>
          <h2 className="font-display text-3xl leading-tight">{topicMode ? 'Quiz me on a topic' : chapter?.title_en ?? 'Practice quiz'}</h2>
        </div>
        <button type="button" onClick={closeQuiz} className="ghost-button !px-3 !py-1 text-sm">Close</button>
      </div>

      {topicMode && (
        <fieldset className="mt-6">
          <legend className="font-display text-lg">Which topic?</legend>
          <label htmlFor={topicId} className="mt-2 block text-sm text-ink-soft">Type a topic or a chapter name</label>
          <input id={topicId} className="field mt-1" maxLength={80} autoFocus value={s.topic} onChange={(e) => set({ topic: e.target.value })}
            placeholder="For example: Control and Coordination, or Ohm’s law" />
          <p className="mt-1 text-xs text-ink-faint">We find it in your Class 10 science textbook. The questions come only from the textbook.</p>
        </fieldset>
      )}

      <fieldset className="mt-6">
        <legend className="font-display text-lg">How many questions?</legend>
        <div className="mt-2 flex gap-2">
          {QUIZ_SIZES.map((n) => {
            const lockedSize = !fits(n);
            return (
              <button key={n} type="button" aria-pressed={s.size === n} onClick={() => pick(n)}
                aria-label={lockedSize ? `${n} questions, locked: needs ${rupees(quizCost(n))}` : `${n} questions`}
                title={lockedSize ? `Needs ${rupees(quizCost(n))}. Top up to unlock.` : undefined}
                className={clsx('relative flex min-w-16 flex-col items-center rounded-md border-[1.5px] px-4 pb-1 pt-2 transition',
                  lockedSize ? 'border-dashed border-pencil/40 text-ink-faint hover:border-pencil'
                    : s.size === n ? 'border-emerald bg-emerald/10' : 'border-ink/20 hover:border-gold-deep')}>
                <span className="font-display text-xl leading-none">{n}</span>
                <span className={clsx('mt-1 text-xs', lockedSize ? 'text-pencil' : 'text-ink-faint')}>{rupees(quizCost(n))}</span>
                {lockedSize && (
                  <span aria-hidden className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-pencil text-paper"><Lock className="h-3 w-3" /></span>
                )}
              </button>
            );
          })}
        </div>
        {balance !== null && maxFit === QUIZ_SIZES[QUIZ_SIZES.length - 1] && (
          <p className="font-hand mt-2 flex items-start gap-1.5 text-[1.05rem] text-emerald">
            <Check aria-hidden className="mt-1 h-4 w-4 shrink-0" />
            <span>
              Good news! Your {rupees(balance)} covers any size, even {maxFit} questions.
              {' '}This {s.size}-question quiz uses {rupees(quizCost(s.size))}, leaving {rupees(balance - quizCost(s.size))}.
            </span>
          </p>
        )}
        {balance !== null && maxFit !== QUIZ_SIZES[QUIZ_SIZES.length - 1] && (
          <p className="font-hand mt-2 flex items-center gap-1.5 text-[1.05rem] text-pencil">
            <Lock aria-hidden className="h-4 w-4 shrink-0" />
            {maxFit
              ? <span>Your {rupees(balance)} covers up to {maxFit} questions ({rupees(priceOf('quiz_batch'))} for every 5). Top up to unlock more.</span>
              : <span>Your credits are at {rupees(balance)}. A quiz needs {rupees(quizCost(5))} for 5 questions.</span>}
          </p>
        )}
      </fieldset>

      <fieldset className="mt-6">
        <legend className="font-display text-lg">Time limit</legend>
        <label className="mt-2 flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={s.timed} onChange={(e) => set({ timed: e.target.checked })} className="mt-1 h-4 w-4 accent-[var(--emerald)]" />
          <span>
            <span className="block">Timed: about {s.size} minutes{numeric ? ' (2 minutes for each numerical)' : ''}</span>
            <span className="block text-sm text-ink-soft">1 minute per multiple-choice question. The clock starts only when you press Start, and your answers are handed in when time is up. Untick for no clock.</span>
          </span>
        </label>
      </fieldset>

      {q.error && <p role="alert" className="mt-4 text-pencil">{q.error}</p>}
      <div className="mt-7 flex items-center gap-3">
        <button type="submit" className={clsx('ink-button shrink-0 whitespace-nowrap', sizeLocked && 'opacity-60')} disabled={q.checking}>
          {q.checking ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : sizeLocked ? <Lock aria-label="Locked" className="h-4 w-4" /> : <PencilLine aria-hidden className="h-4 w-4" />}
          {q.checking ? 'Finding your topic…' : 'Make my quiz'}
        </button>
        <span className="text-sm text-ink-faint"><b className="font-semibold text-ink-soft">Costs {rupees(quizCost(s.size))}</b>, checking included. Takes about 20–30 seconds to write and check.</span>
      </div>
    </form>
  );
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
  return m ? `${m} min ${s.toString().padStart(2, '0')} s` : `${s} s`;
}

/** The clock of a timed quiz; hands the quiz in once when it reaches 0. */
function Countdown({ deadline, onEnd }: { deadline: number; onEnd: () => void }) {
  const preview = usePreview();
  const [now, setNow] = useState(() => Date.now());
  const ended = useRef(false);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (preview) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [preview]);
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  useEffect(() => {
    if (left === 0 && !ended.current && !preview) { ended.current = true; end.current(); }
  }, [left, preview]);
  const low = left <= 60;
  return (
    <span role="timer" aria-live={low ? 'polite' : 'off'} aria-label={`Time left ${Math.floor(left / 60)} minutes ${left % 60} seconds`}
      className={clsx('flex items-center gap-1 rounded-full border-[1.5px] px-3 py-1 font-display text-lg tabular-nums', low ? 'border-pencil text-pencil' : 'border-ink/25 text-ink')}>
      <Timer aria-hidden className="h-4 w-4" />
      {Math.floor(left / 60)}:{(left % 60).toString().padStart(2, '0')}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Left page: past quizzes; right page: one of them read back
// ---------------------------------------------------------------------------
function QuizHistory() {
  const s = useLearningData();
  const q = useStore(quiz);
  const { chapters } = useChapters();
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const items = s.history.slice(0, 8);
  return (
    <section aria-labelledby="quizzes-h" className="mt-8">
      <h2 id="quizzes-h" className="flex items-center gap-2 font-display text-xl"><ClipboardList aria-hidden className="h-5 w-5 text-gold-deep" /> Your quizzes</h2>
      {!s.loaded ? <p className="mt-2 text-sm text-ink-faint">Loading…</p> : items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-faint">Your finished quizzes appear here. Open one to see your answers and marks again.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink/10">
          {items.map((h) => {
            const active = q.phase === 'review' && q.review?.assessment_id === h.id;
            return (
              <li key={h.id}>
                <button type="button" onClick={() => void openReview(h.id)} className={clsx('flex w-full items-baseline gap-2 py-1.5 text-left text-[0.95rem] hover:text-emerald', active && 'text-emerald')}>
                  <span className="min-w-0 flex-1 truncate">
                    {byId.get(h.chapter_id ?? '')?.title_en ?? 'Quiz'}
                    {h.topic && <span className="text-ink-soft"> · {h.topic}</span>}
                  </span>
                  <span className="shrink-0 font-hand text-lg text-pencil">{h.score}/{h.max_score}</span>
                  <span className="w-14 shrink-0 text-right text-xs italic text-ink-faint">{new Date(h.submitted_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function QuizReviewView() {
  const q = useStore(quiz);
  const { chapters } = useChapters();
  const r = q.review;
  const title = chapters.find((c) => c.id === r?.chapter_id)?.title_en ?? 'Quiz';
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm italic text-ink-faint">Your quiz{r ? `, ${new Date(r.submitted_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}{r?.topic ? ` · ${r.topic}` : ''}</p>
          <h2 className="font-display text-3xl leading-tight">{title}</h2>
        </div>
        <button type="button" onClick={closeQuiz} className="ghost-button !px-3 !py-1 text-sm">Close</button>
      </div>
      {!r && !q.error && <p className="mt-6 flex items-center gap-2 text-ink-faint"><Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Opening your quiz…</p>}
      {q.error && <p role="alert" className="mt-4 text-pencil">{q.error}</p>}
      {r && (
        <>
          <div className="mt-4 flex items-center gap-4 rounded-md border-[1.5px] border-gold bg-gold/10 px-4 py-3">
            <span className="font-hand -rotate-6 text-4xl text-pencil">{Number(r.score)}/{Number(r.max_score)}</span>
            <p className="text-sm text-ink-soft">
              {r.questions.filter((x) => x.is_correct).length} right, {r.questions.filter((x) => x.answered && !x.is_correct).length} wrong, {r.questions.filter((x) => !x.answered).length} not answered.
              {r.time_taken_seconds !== null && <span className="block">Time taken: {formatDuration(r.time_taken_seconds)}{r.time_limit_seconds ? ` of ${formatDuration(r.time_limit_seconds)}` : ''}{r.overtime ? ' (after the time was up)' : ''}.</span>}
            </p>
          </div>
          <ol className="mt-6 space-y-7">
            {r.questions.map((x) => (
              <li key={x.position}>
                <Question
                  n={x.position} stem={x.stem} type={x.type} options={x.options} disabled onChange={() => {}}
                  value={{ selectedIndex: x.selected_index ?? undefined, answerText: x.answer_text ?? undefined }}
                  result={{ isCorrect: x.is_correct, answered: x.answered, feedback: x.feedback, correctAnswer: x.correct_answer ?? '', explanation: x.explanation ?? '' }}
                />
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
