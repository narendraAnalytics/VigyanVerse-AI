'use client';

// EXAM CORNER (owner 2026-12-02): per chapter a 3-mark and a 5-mark CBSE-style question. Board = pick a question and
// speak the answer (several clips add up) or type it in the notebook; notebook = the answer, then the teacher's marks:
// "2 out of 3", each point ✓ or the missing point with its NCERT page.
import { useState } from 'react';
import { clsx } from 'clsx';
import { Keyboard, Loader2, Lock, Mic, RotateCcw, Square, Star } from 'lucide-react';
import { useStore } from '@/lib/store';
import { hasCredits, isLocked, priceOf, rupees, wallet } from '@/lib/wallet-store';
import { startRecording, type Recording } from '@/lib/voice';
import { ApiError } from '@/lib/api';
import {
  appendExamDictation, classroom, currentTeacher, examAgain, examStore, MAX_EXPLANATION, MIN_EXPLANATION, openChapterMap,
  pickExam, setExamDraft, submitExam, touch,
} from '@/lib/class-store';

const BOARD_GHOST = 'ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]';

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
          {e.error && <p className="chalk text-sm text-[#f6c178]">{e.error}</p>}
          {e.exams.length === 0 && !e.error && <p className="chalk text-lg">The exam questions for this chapter are not ready yet.</p>}
          <ul className="space-y-2">
            {e.exams.map((q) => (
              <li key={q.id}>
                <button type="button" onClick={() => pickExam(q.id)} className="w-full rounded-lg border border-[#f3ead0]/35 px-3 py-2 text-left hover:bg-white/10">
                  <span className="chalk chalk-yellow text-lg">{q.marks} marks</span>
                  {e.best[q.id] !== undefined && <span className="chalk ml-2 text-sm opacity-85">best so far: {e.best[q.id]} / {q.marks}</span>}
                  <span className="chalk block text-base">{q.question}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="chalk text-sm opacity-80">Marking: {rupees(priceOf(s.muted ? 'class_exam' : 'class_exam_voice'))} per answer. Typing is free; speaking {rupees(priceOf('class_dictate'))} per 30 seconds.</p>
          <button type="button" className={BOARD_GHOST} onClick={() => openChapterMap(c.id)}>Back to the chapter</button>
        </>
      ) : (
        <>
          <p className="chalk text-base opacity-85">{e.current.marks} marks</p>
          <p key={e.current.id} className="chalk chalk-write text-xl"><span className="chalk-yellow">{e.current.question}</span></p>
          {e.result ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {e.result.score < e.result.outOf && <button type="button" className="ink-button inline-flex items-center gap-1.5" onClick={examAgain}><RotateCcw className="h-4 w-4" /> Improve my answer</button>}
              <button type="button" className={BOARD_GHOST} onClick={() => examStore.set({ current: null, result: null })}>Another question</button>
              <button type="button" className={BOARD_GHOST} onClick={() => openChapterMap(c.id)}>Back to the chapter</button>
            </div>
          ) : (
            <>
              <ExamSpeak />
              <p className="chalk text-sm opacity-80">Speak in parts of up to 30 seconds (they add up), or type in your notebook. Then tap “Mark my answer”.</p>
              <button type="button" className={BOARD_GHOST} onClick={() => examStore.set({ current: null })}>Choose the other question</button>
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

/** Right page: the answer sheet, then the teacher's marks. */
export function ExamNotebook() {
  const s = useStore(classroom);
  const e = useStore(examStore);
  const q = e.current;
  const teacher = currentTeacher(s);
  if (!q) {
    return (
      <div className="space-y-3">
        <h2 className="font-display text-2xl text-ink">Exam corner</h2>
        <div className="class-notebook">
          <p className="pen-red text-[1rem] leading-8">How it works</p>
          <p className="ink-student">Pick a 3-mark or 5-mark question on the board. Answer it like in the board exam.</p>
          <p className="ink-student">{teacher.title} marks it point by point against your NCERT book and shows what an examiner looks for.</p>
        </div>
      </div>
    );
  }
  const w = useStore(wallet);
  const r = e.result;
  const tooShort = e.draft.trim().length < MIN_EXPLANATION;
  const task = s.muted ? 'class_exam' : 'class_exam_voice';
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">Answer sheet · {q.marks} marks</h2>
        {r && <span className={clsx('font-display text-2xl', r.score === r.outOf ? 'text-[#9c7a2c]' : 'text-[#b8322a]')}>{r.score} / {r.outOf}</span>}
      </div>
      <div className="class-notebook">
        <p className="pen-red text-[1rem] leading-8">Q. {q.question}</p>
        {r ? <p className="ink-student whitespace-pre-wrap">{e.draft}</p> : (
          <>
            <label htmlFor="exam-answer" className="sr-only">My answer</label>
            <textarea id="exam-answer" className="ink-student" rows={8} maxLength={MAX_EXPLANATION} value={e.draft}
              placeholder="Write your answer here, as in the exam…" onChange={(ev) => setExamDraft(ev.target.value)} disabled={e.busy} />
          </>
        )}
        {r && (
          <div className="mt-2 space-y-1" aria-live="polite">
            <p className="pen-red text-[1.05rem] leading-8">{r.feedback}</p>
            {r.scheme.map((p, i) => (
              <p key={p.id} className="pen-red class-note text-[1rem] leading-7">
                {p.status === 'explained' ? `✓ Point ${i + 1}: covered.` : `${p.status === 'wrong' ? '◯? ' : '+ '}Point ${i + 1}: ${p.point} (NCERT ${p.page})`}
              </p>
            ))}
            {r.score === r.outOf && <span className="gold-star" aria-label="Full marks"><Star className="h-5 w-5 fill-current" /></span>}
          </div>
        )}
      </div>
      {!r && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-ink-faint">{e.draft.trim() ? (tooShort ? `Write at least ${MIN_EXPLANATION} letters.` : 'Saved on this device ✓') : <span className="inline-flex items-center gap-1"><Keyboard className="h-4 w-4" /> Type, or speak on the board.</span>}</span>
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
