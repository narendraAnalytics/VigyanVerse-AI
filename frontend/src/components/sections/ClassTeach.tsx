'use client';

// Bindu TEACHES a part (owner 2026-12-02): the boards for each step of the lesson. The class leader is the code in
// lib/class-store.ts (teach -> doubts -> understood -> questions -> re-teach -> learned); these only show the step and
// take the student's turn. Voice first (a big Speak button), with a small "type instead" link for a broken mic, a
// noisy home or a shy student (owner 2026-12-02).
import { useState } from 'react';
import { clsx } from 'clsx';
import { BookOpen, Keyboard, Loader2, Lock, Mic, Play, RotateCcw, Square, Star } from 'lucide-react';
import { useStore } from '@/lib/store';
import { hasCredits, isLocked, openAddMoney, priceOf, rupees, wallet } from '@/lib/wallet-store';
import { startRecording, type Recording } from '@/lib/voice';
import { ApiError } from '@/lib/api';
import {
  answerRecall, answerViva, askDoubt, check, classroom, continueNow, endRecall, doneListening, finishClass, MIN_EXPLANATION, noDoubts, openNotebook, plainTitle, replayLesson,
  resumeLesson, setDraft, setMuted, setVivaDraft, stepPrice, touch, understoodSpoken, type ClassTopic,
} from '@/lib/class-store';
import { NextPartButton, TeacherBadge } from './ClassLessons';
import { currentTeacher } from '@/lib/class-store';

const BOARD_GHOST = 'ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]';

/**
 * One turn of the student: Speak (main) or type (small link). `tasks` = what the spoken turn costs (checked before
 * recording); `typedTasks` = what a typed turn costs. The transcript goes to `onText`.
 */
function VoiceTurn({ purpose, tasks, typedTasks, speakLabel, onText, busy, minLength = 2, placeholder }: {
  purpose: 'question' | 'class'; tasks: string[]; typedTasks: string[]; speakLabel: string;
  onText: (text: string, spoken: boolean) => void; busy: boolean; minLength?: number; placeholder: string;
}) {
  const w = useStore(wallet);
  const [rec, setRec] = useState<Recording | null>(null);
  const [listening, setListening] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const price = tasks.reduce((n, t) => n + priceOf(t), 0);
  const typedPrice = typedTasks.reduce((n, t) => n + priceOf(t), 0);
  const locked = isLocked(w, tasks);

  const start = async () => {
    setError(null);
    if (!hasCredits(tasks, speakLabel.toLowerCase())) return;
    try {
      const r = await startRecording('en', () => void stop(r), purpose);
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
      if (out?.transcript && out.transcript.trim().length >= minLength) onText(out.transcript.trim(), true);
      else if (out?.transcript) setError('That was very short. Please say a little more.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not hear that. Try again, or type instead.');
    } finally {
      setListening(false);
    }
  };
  const send = () => {
    const t = text.trim();
    if (t.length < minLength || !hasCredits(typedTasks, speakLabel.toLowerCase())) return;
    onText(t, false);
    setText('');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => (rec ? void stop() : void start())} disabled={busy || listening}
          className={clsx('ink-button inline-flex min-h-12 items-center gap-2 !px-5 text-lg', rec && 'mic-live')}
          aria-label={rec ? 'Stop speaking' : `${speakLabel} (${rupees(price)})`}>
          {listening || busy ? <Loader2 className="h-5 w-5 animate-spin" /> : rec ? <Square className="h-5 w-5" /> : locked ? <Lock className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          {busy ? `${currentTeacher().title} is listening…` : listening ? 'Listening…' : rec ? 'Stop' : `${speakLabel} · ${rupees(price)}`}
        </button>
        {!typing && !rec && (
          <button type="button" onClick={() => setTyping(true)} className="chalk inline-flex items-center gap-1 text-sm underline decoration-dotted underline-offset-4 opacity-80 hover:opacity-100">
            <Keyboard className="h-4 w-4" /> type instead
          </button>
        )}
      </div>
      {typing && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="sr-only" htmlFor={`turn-${purpose}`}>{placeholder}</label>
          <textarea id={`turn-${purpose}`} rows={2} maxLength={purpose === 'class' ? 1500 : 400} value={text} placeholder={placeholder}
            onChange={(e) => { setText(e.target.value); touch(); }} disabled={busy}
            className="min-w-[14rem] flex-1 rounded-md bg-[#fffdf6] px-3 py-2 font-[family-name:var(--font-board)] text-lg text-[#1f3c88] outline-none ring-1 ring-[#f3ead0]/40 focus:ring-2 focus:ring-[#f2d77e]" />
          <button type="button" onClick={send} disabled={busy || text.trim().length < minLength} className={BOARD_GHOST}>
            Send · {rupees(typedPrice)}
          </button>
        </div>
      )}
      {error && <p className="chalk text-sm text-[#f6c178]">{error}</p>}
    </div>
  );
}

/** Bindu's chalk notes (they appear while she speaks). */
function ChalkNotes({ topic }: { topic: ClassTopic }) {
  const s = useStore(classroom);
  const notes = (topic.board ?? []).slice(0, s.boardShown);
  if (!notes.length) return null;
  return (
    <ul className="space-y-1 pl-1" aria-label={`${currentTeacher().title}'s notes on the board`}>
      {notes.map((n, i) => (
        <li key={`${topic.id}-${i}`} className="chalk text-xl leading-snug">
          <span className="chalk-write"><span className="chalk-yellow" aria-hidden>• </span>{n}</span>
        </li>
      ))}
    </ul>
  );
}

/** The board while Bindu teaches a part (lesson, doubts, understood, questions, re-teach, learned). */
export function TeachBoard({ topic, firstName }: { topic: ClassTopic; firstName: string }) {
  const s = useStore(classroom);
  const w = useStore(wallet);
  const step = s.lessonStep;
  const q = s.vivaQuestions[s.vivaIndex];
  const answerTask = s.muted ? 'class_answer' : 'class_answer_voice';

  return (
    <div className="space-y-3 pr-6">
      <div className="flex items-center gap-3">
        {/* Who is teaching this section (owner 2026-12-02): the chapter's own teacher, never Bindu for Physics / Biology. */}
        <TeacherBadge subject={s.chapters.find((c) => c.id === topic.chapter_id)?.subject_code ?? 'chemistry'} size={44} />
        <p className="chalk chalk-write min-w-0 text-2xl leading-snug"><span className="chalk-yellow">{plainTitle(topic)}</span></p>
      </div>

      {(step === 'teach' || step === 'reteach') && (
        <>
          {step === 'reteach' && <p className="chalk text-lg">Let me explain it another way…</p>}
          <ChalkNotes topic={topic} />
          {s.readLesson && (
            <div className="rounded-lg bg-black/15 px-3 py-2">
              <p className="chalk text-sm opacity-75">{s.muted ? 'The voice is muted.' : 'The voice for this lesson is not ready yet.'} Read the lesson here:</p>
              <p className="chalk text-lg leading-relaxed">{step === 'reteach' ? topic.reteach : topic.lesson}</p>
            </div>
          )}
          <p className="chalk text-sm opacity-75">{s.readLesson ? '' : s.speaking ? `${currentTeacher(s).title} is teaching. Listen, and read the notes on the board.` : s.muted ? `${currentTeacher(s).title} is muted: read the lesson in the class talk below.` : ''}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className={s.readLesson ? 'ink-button' : BOARD_GHOST} onClick={() => void doneListening()}>{s.readLesson ? 'I’ve read it, go on' : 'I got it, go on'}</button>
          </div>
        </>
      )}

      {step === 'doubts' && (
        <>
          <ChalkNotes topic={topic} />
          <p className="chalk text-lg">Any doubts, {firstName}? Ask me anything about this section.</p>
          <VoiceTurn purpose="question" tasks={['voice_input', 'class_doubt']} typedTasks={['class_doubt']} speakLabel="Ask a doubt"
            onText={(t) => void askDoubt(t)} busy={s.doubtBusy} minLength={3} placeholder="My doubt…" />
          {s.doubtError && <p className="chalk text-sm text-[#f6c178]">{s.doubtError}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className="ink-button" onClick={() => void noDoubts()} disabled={s.doubtBusy}>No doubts, it’s clear!</button>
            <button type="button" className={clsx(BOARD_GHOST, 'inline-flex items-center gap-1.5')} onClick={() => void replayLesson()} disabled={s.doubtBusy}>
              <RotateCcw className="h-4 w-4" /> Say it again (free)
            </button>
          </div>
        </>
      )}

      {step === 'understood' && (
        <>
          <p className="chalk text-lg">Now tell me, in your own words: <span className="chalk-yellow">what did you understand</span> from this section?</p>
          <p className="chalk text-sm opacity-80">Speak for up to 30 seconds, like you are telling a friend. No marks.</p>
          <VoiceTurn purpose="class"
            tasks={['class_dictate', s.muted ? 'class_check' : 'class_understood_voice']}
            typedTasks={[s.muted ? 'class_check' : 'class_check_voice']} speakLabel={`Tell ${currentTeacher(s).title}`}
            onText={(t, spoken) => {
              if (spoken) void understoodSpoken(t);
              else { setDraft(t); void check(!classroom.get().muted); }
            }}
            busy={s.checking} minLength={MIN_EXPLANATION} placeholder="What I understood…" />
          {s.checkError && <p className="chalk text-sm text-[#f6c178]">{s.checkError}</p>}
        </>
      )}

      {step === 'paused' && (() => {
        const price = stepPrice();
        const b = w.balancePaise;
        const ready = b === null || b >= price;
        const mutedPrice = priceOf('class_check');
        return ready ? (
          <>
            <p className="chalk text-lg">Your credits are ready! Shall we continue?</p>
            <button type="button" className="ink-button" onClick={() => void resumeLesson()}>Yes, let’s continue!</button>
          </>
        ) : (
          <>
            <p className="chalk text-lg">Let’s pause here. Next, you tell me what you understood, and that needs {rupees(price)}. Your credits are {rupees(b ?? 0)}. Top up, and we continue right here. Your place is saved.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className="ink-button" onClick={() => openAddMoney({ pricePaise: price, balancePaise: b ?? 0 })}>Top up</button>
              {!s.muted && b !== null && b >= mutedPrice && mutedPrice < price && (
                <button type="button" className={BOARD_GHOST} onClick={() => { setMuted(true); void resumeLesson(); }}>Mute {currentTeacher(s).title}, {rupees(mutedPrice)}</button>
              )}
              <button type="button" className={BOARD_GHOST} onClick={finishClass}>I’m done for today</button>
            </div>
          </>
        );
      })()}

      {(step === 'questions' || step === 'q3') && q && (
        <>
          <p className="chalk text-base opacity-85">{step === 'q3' ? 'One more question' : `Question ${s.vivaIndex + 1} of 2`} · no marks</p>
          <p key={q.id} className="chalk chalk-write text-xl"><span className="chalk-yellow">{q.question}</span></p>
          <VoiceTurn purpose="question" tasks={['voice_input', answerTask]} typedTasks={[answerTask]} speakLabel="Answer"
            onText={(t) => { setVivaDraft(t); void answerViva(); }} busy={s.vivaBusy} placeholder="My answer…" />
          {s.vivaError && <p className="chalk text-sm text-[#f6c178]">{s.vivaError}</p>}
        </>
      )}

      {step === 'stopped' && s.ready && (
        // Opened with the ◀ ▶ arrows (owner 2026-12-02): nothing plays until the student taps Start.
        <>
          <p className="chalk text-xl">Ready when you are, {firstName}!</p>
          <p className="chalk text-lg">{currentTeacher(s).title} will teach <span className="chalk-yellow">{plainTitle(topic)}</span>, then you ask your doubts and tell {currentTeacher(s).pronoun === 'he' ? 'him' : 'her'} what you understood.</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className="ink-button inline-flex items-center gap-1.5" onClick={() => void continueNow()}>
              <Play className="h-4 w-4" /> Start this section
            </button>
            <button type="button" className={clsx(BOARD_GHOST, 'inline-flex items-center gap-1.5')} onClick={() => openNotebook(true)}>
              <BookOpen className="h-4 w-4" /> Open my notebook
            </button>
          </div>
        </>
      )}

      {step === 'stopped' && !s.ready && (() => {
        const at = s.resumeAt?.step;
        const where = at === 'teach' || at === 'reteach' ? `${currentTeacher(s).title}’s lesson` : at === 'doubts' ? 'your doubts'
          : at === 'questions' || at === 'q3' ? `question ${(s.resumeAt?.qIndex ?? 0) + 1}` : 'telling me what you understood';
        return (
          <>
            <p className="chalk text-xl">Class paused. Your place is saved.</p>
            <p className="chalk text-lg">We stopped at <span className="chalk-yellow">{where}</span>. Come back any time, today or another day, and we continue right from here.</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className="ink-button inline-flex items-center gap-1.5" onClick={() => void continueNow()}>
                <Play className="h-4 w-4" /> Continue now
              </button>
              <button type="button" className={clsx(BOARD_GHOST, 'inline-flex items-center gap-1.5')} onClick={() => openNotebook(true)}>
                <BookOpen className="h-4 w-4" /> Open my notebook
              </button>
              <button type="button" className={BOARD_GHOST} onClick={finishClass}>I’m done for today</button>
            </div>
          </>
        );
      })()}

      {step === 'done' && (() => {
        const e = s.entries[topic.id];
        return (
          <>
            <div className="flex items-center gap-3">
              {e?.learned_at && <span className="gold-star" aria-label="Gold star"><Star className="h-5 w-5 fill-current" /></span>}
              <p className="chalk text-xl">
                {e?.learned_how === 'first' ? `You understood it, ${firstName}!` : e?.learned_how === 'reteach' ? `We learned it together, ${firstName}!` : `Thank you, ${firstName}!`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <NextPartButton className="ink-button" />
              <button type="button" className={clsx(BOARD_GHOST, 'inline-flex items-center gap-1.5')} onClick={() => void replayLesson()}>
                <RotateCcw className="h-4 w-4" /> Hear the lesson again (free)
              </button>
              <button type="button" className={BOARD_GHOST} onClick={finishClass}>I’m done for today</button>
            </div>
          </>
        );
      })()}
    </div>
  );
}

/** Quick recall before today's lesson: 1-2 spoken questions from sections learned days ago (skip any time). */
export function RecallBoard() {
  const s = useStore(classroom);
  const item = s.recall[s.recallIndex];
  const r = s.vivaReply;
  const answerTask = s.muted ? 'class_answer' : 'class_answer_voice';
  const t = item ? s.topics.find((x) => x.id === item.topicId) : null;
  if (!item) return null;
  return (
    <div className="space-y-3 pr-6">
      <p className="chalk text-sm opacity-80">Quick recall {s.recallIndex + 1} of {s.recall.length}{t ? ` · from ${plainTitle(t)}` : ''} · no marks</p>
      <p key={item.questionId} className="chalk chalk-write text-xl"><span className="chalk-yellow">{item.question}</span></p>
      {r && <p className="chalk text-base">{r.result === 'right' ? '✓ ' : ''}{r.praise}{r.hint ? ` ${r.hint}` : ''}{r.reveal ? ` ${r.reveal}` : ''}</p>}
      <VoiceTurn purpose="question" tasks={['voice_input', answerTask]} typedTasks={[answerTask]} speakLabel="Answer"
        onText={(text) => void answerRecall(text)} busy={s.vivaBusy} placeholder="My answer…" />
      {s.vivaError && <p className="chalk text-sm text-[#f6c178]">{s.vivaError}</p>}
      <button type="button" className={BOARD_GHOST} onClick={() => void endRecall(true)} disabled={s.vivaBusy}>Skip recall today</button>
    </div>
  );
}
