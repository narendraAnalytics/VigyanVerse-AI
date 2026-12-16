'use client';

// EXAM CORNER (owner 2026-12-02): per chapter a 3-mark and a 5-mark CBSE-style question. Board = pick a question and
// speak the answer (several clips add up) or type it in the notebook; notebook = the answer, then the teacher's marks:
// "2 out of 3", each point ✓ or the missing point with its NCERT page.
// 2026-12-16 (owner: "make it a nice view and useful"): question cards with a marks seal + status (not tried / best /
// full marks), a numbered "how it works", a points hint + word count while answering, a red-ink score stamp, point rows
// with ✓ / + / ✗ and "Up from 1 to 3!" after "Improve my answer". It is step ③ of a chapter (after the after-class check,
// before the written test on paper). Every hook sits ABOVE an early return (a hook after `if (!q) return` once crashed
// the page when a question was picked).
import { useState } from 'react';
import { clsx } from 'clsx';
import { Check, Keyboard, Loader2, Lock, Mic, Plus, RotateCcw, Square, Star, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { hasCredits, isLocked, priceOf, rupees, wallet } from '@/lib/wallet-store';
import { startRecording, type Recording } from '@/lib/voice';
import { ApiError } from '@/lib/api';
import {
  appendExamDictation, classroom, currentTeacher, examAgain, examStore, MAX_EXPLANATION, MIN_EXPLANATION, openChapterMap,
  pickExam, setExamDraft, submitExam, touch, type ExamQuestion,
} from '@/lib/class-store';
import './exam-corner.css';

const BOARD_GHOST = 'ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]';

const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** "Not tried" / "Best 2 of 3" / "★ Full marks" for one question. */
function ExamStatus({ q, best }: { q: ExamQuestion; best: number | undefined }) {
  if (best === undefined) return <span className="xc-status">Not tried yet</span>;
  if (best >= q.marks) return <span className="xc-status is-full"><Star className="h-3.5 w-3.5 fill-current" aria-hidden /> Full marks</span>;
  return <span className="xc-status is-part">Best so far: {best} of {q.marks}</span>;
}

export function ExamBoard() {
  const s = useStore(classroom);
  const e = useStore(examStore);
  const c = s.chapters.find((x) => x.id === s.chapterId);
  const teacher = currentTeacher(s);
  if (!c) return null;
  return (
    <div className="space-y-3 pr-6">
      <p className="chalk text-sm opacity-80">Chapter {c.number} · Exam corner with {teacher.title}</p>
      {!e.current ? (
        <>
          <p className="chalk chalk-write text-2xl">Board-exam practice</p>
          <p className="chalk text-base opacity-90">Answer like in the board exam. {teacher.title} checks each point against your NCERT book.</p>
          {e.error && <p className="chalk text-sm text-[#f6c178]">{e.error}</p>}
          {e.exams.length === 0 && !e.error && <p className="chalk text-lg">The exam questions for this chapter are not ready yet.</p>}
          <ul className="space-y-2.5">
            {e.exams.map((q) => (
              <li key={q.id}>
                <button type="button" onClick={() => pickExam(q.id)} className={clsx('xc-card', (e.best[q.id] ?? -1) >= q.marks && 'is-full')}>
                  <span className="xc-seal" aria-hidden><b>{q.marks}</b><small>marks</small></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="sr-only">{q.marks} marks.</span>
                      <ExamStatus q={q} best={e.best[q.id]} />
                      <span className="chalk text-xs opacity-70">The examiner looks for {q.marks} points</span>
                    </span>
                    <span className="chalk mt-1 block text-base leading-snug">{q.question}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="chalk text-sm opacity-80">Marking: {rupees(priceOf(s.muted ? 'class_exam' : 'class_exam_voice'))} per answer. Typing is free; speaking {rupees(priceOf('class_dictate'))} per 30 seconds. Your best score is kept.</p>
          <button type="button" className={BOARD_GHOST} onClick={() => openChapterMap(c.id)}>Back to the chapter</button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <span className="xc-seal is-small" aria-hidden><b>{e.current.marks}</b><small>marks</small></span>
            <ExamStatus q={e.current} best={e.best[e.current.id]} />
          </div>
          <p key={e.current.id} className="chalk chalk-write text-xl"><span className="chalk-yellow">{e.current.question}</span></p>
          {e.result ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {e.result.score < e.result.outOf && <button type="button" className="ink-button inline-flex items-center gap-1.5" onClick={examAgain}><RotateCcw className="h-4 w-4" /> Improve my answer</button>}
              <button type="button" className={BOARD_GHOST} onClick={() => examStore.set({ current: null, result: null, prev: null })}>Another question</button>
              <button type="button" className={BOARD_GHOST} onClick={() => openChapterMap(c.id)}>Back to the chapter</button>
            </div>
          ) : (
            <>
              <ExamSpeak />
              <p className="chalk text-sm opacity-80">Speak in parts of up to 30 seconds (they add up), or type in your notebook. Then tap “Mark my answer”.</p>
              <button type="button" className={BOARD_GHOST} onClick={() => examStore.set({ current: null, prev: null })}>Choose the other question</button>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Speak the exam answer in 30-second parts (Dictate); each part is added to the answer in the notebook. */
function ExamSpeak() {
  const e = useStore(examStore);
  const w = useStore(wallet);
  const [rec, setRec] = useState<Recording | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = isLocked(w, 'class_dictate');
  const start = async () => {
    setError(null);
    if (!hasCredits('class_dictate', 'speak your answer')) return;
    try {
      const r = await startRecording('en', () => void stop(r), 'class');
      setRec(r);
      touch();
    } catch {
      setError('Could not use the microphone. Allow it in your browser, or type instead.');
    }
  };
  const stop = async (r: Recording | null = rec) => {
    if (!r) return;
    setRec(null);
    setListening(true);
    try {
      const out = await r.stop();
      if (out?.transcript) appendExamDictation(out.transcript);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not hear that. Try again, or type instead.');
    } finally {
      setListening(false);
    }
  };
  return (
    <div className="space-y-1">
      <button type="button" onClick={() => (rec ? void stop() : void start())} disabled={e.busy || listening}
        className={clsx('ink-button inline-flex min-h-12 items-center gap-2 !px-5 text-lg', rec && 'mic-live')}>
        {listening ? <Loader2 className="h-5 w-5 animate-spin" /> : rec ? <Square className="h-5 w-5" /> : locked ? <Lock className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        {listening ? 'Listening…' : rec ? 'Stop' : `${e.draft.trim() ? 'Speak more' : 'Speak my answer'} · ${rupees(priceOf('class_dictate'))}`}
      </button>
      {error && <p className="chalk text-sm text-[#f6c178]">{error}</p>}
    </div>
  );
}

const STEPS = (teacher: string) => [
  'Pick a 3-mark or 5-mark question on the board.',
  'Write or speak your answer, like in the board exam. One clear point per sentence.',
  `${teacher} marks it point by point and shows each missing point with its NCERT page.`,
  'Add what was missing and try again. Your best score is kept.',
];

/** Right page: how it works, the answer sheet, then the teacher's marks. */
export function ExamNotebook() {
  const s = useStore(classroom);
  const e = useStore(examStore);
  const w = useStore(wallet); // every hook ABOVE the early return
  const q = e.current;
  const teacher = currentTeacher(s);
  if (!q) {
    return (
      <div className="space-y-3">
        <h2 className="font-display text-2xl text-ink">Exam corner</h2>
        <div className="class-notebook">
          <p className="pen-red text-[1rem] leading-8">How it works</p>
          <ol className="xc-steps">
            {STEPS(teacher.title).map((t, i) => <li key={i} className="ink-student"><span className="xc-step-no" aria-hidden>{i + 1}</span>{t}</li>)}
          </ol>
          <p className="pen-red class-note text-[0.95rem] leading-7">Tip: a 3-mark answer needs 3 separate points, a 5-mark answer 5 points.</p>
        </div>
      </div>
    );
  }
  const r = e.result;
  const tooShort = e.draft.trim().length < MIN_EXPLANATION;
  const task = s.muted ? 'class_exam' : 'class_exam_voice';
  const n = words(e.draft);
  const change = r && e.prev !== null
    ? r.score > e.prev ? `Up from ${e.prev} to ${r.score}. Well done!` : r.score === e.prev ? `Same as last time (${r.score}). Look at the + points below.` : null
    : null;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">Answer sheet · {q.marks} marks</h2>
      </div>
      <div className="class-notebook relative">
        {r && (
          <span className={clsx('xc-stamp', r.score === r.outOf && 'is-full')} aria-label={`${r.score} out of ${r.outOf}`}>
            <b>{r.score}</b><i>/</i><small>{r.outOf}</small>
          </span>
        )}
        <p className={clsx('pen-red text-[1rem] leading-8', r && 'pr-24')}>Q. {q.question}</p>
        {r ? <p className="ink-student whitespace-pre-wrap">{e.draft}</p> : (
          <>
            <label htmlFor="exam-answer" className="sr-only">My answer</label>
            <textarea id="exam-answer" className="ink-student" rows={8} maxLength={MAX_EXPLANATION} value={e.draft}
              placeholder={`Write your answer here, as in the exam. Aim for ${q.marks} clear points…`} onChange={(ev) => setExamDraft(ev.target.value)} disabled={e.busy} />
          </>
        )}
        {r && (
          <div className="mt-3 space-y-2" aria-live="polite">
            <p className="pen-red text-[1.05rem] leading-8">{r.feedback}</p>
            {change && <p className="xc-change">{change}</p>}
            <ul className="space-y-1.5">
              {r.scheme.map((p, i) => (
                <li key={p.id} className={clsx('xc-point', `is-${p.status}`)}>
                  <span className="xc-point-icon" aria-hidden>
                    {p.status === 'explained' ? <Check className="h-4 w-4" /> : p.status === 'wrong' ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="xc-point-tag">
                      Point {i + 1}: {p.status === 'explained' ? 'covered' : p.status === 'wrong' ? 'not quite right' : 'missing'}
                    </span>
                    {p.status !== 'explained' && p.point && <span className="block">{p.point} <span className="xc-cite">NCERT {p.page}</span></span>}
                  </span>
                </li>
              ))}
            </ul>
            {r.score === r.outOf && <span className="gold-star" aria-label="Full marks"><Star className="h-5 w-5 fill-current" /></span>}
          </div>
        )}
      </div>
      {!r && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-ink-faint">
            {e.draft.trim()
              ? (tooShort ? `Write at least ${MIN_EXPLANATION} letters.` : `${n} word${n === 1 ? '' : 's'} · saved on this device ✓`)
              : <span className="inline-flex items-center gap-1"><Keyboard className="h-4 w-4" /> Type, or speak on the board.</span>}
          </span>
          <button type="button" onClick={() => void submitExam()} disabled={tooShort || e.busy} className="ink-button inline-flex min-h-11 items-center gap-1.5">
            {e.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : isLocked(w, task) ? <Lock className="h-4 w-4" /> : null}
            {e.busy ? `${teacher.name} is marking…` : `Mark my answer · ${rupees(priceOf(task))}`}
          </button>
        </div>
      )}
      {e.error && <p className="text-sm text-[#9b3a2a]">{e.error}</p>}
    </div>
  );
}
