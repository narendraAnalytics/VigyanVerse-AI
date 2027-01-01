'use client';

// Bindu's Class chapter lessons (owner 2026-12-02): the chapter list (a textbook contents page), a chapter's lesson path
// (one stop per part, in book order, with the lock), the progress circle, and the boards Bindu shows while teaching a
// chapter (credit pause, "already done", end of the chapter). Logic lives in lib/class-store.ts.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { Lock, Pause, Star } from 'lucide-react';
import { useStore } from '@/lib/store';
import { openAddMoney, priceOf, rupees, wallet } from '@/lib/wallet-store';
import type { Subject } from '@/lib/api';
import {
  chapterParts, chapterProgress, checksLeft, classroom, dotString, explainAgain, finishClass, goNextChapter,
  goNextTopic, isDone, isOpen, nextChapter, nextTopic, openChapterMap, openChapters, openNotebook, passed, plainTitle,
  classLocked, lessonPrice, openExams, resumeAfterPause, resumePart, setMuted, startChapter, stepPrice, stopHere, tapPart, type ClassTopic,
} from '@/lib/class-store';
import { beforeLesson } from '@/lib/civic-nudge';
import { teacherForSubject } from '@/lib/class-teachers';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { ChapterChecks, PreTestOffer, useBoardStep, useTestOffer } from './ClassTest';

export const SUBJECTS: { id: Subject; label: string }[] = [
  { id: 'physics', label: 'Physics' }, { id: 'chemistry', label: 'Chemistry' }, { id: 'biology', label: 'Biology' },
];
const INK: Record<string, string> = { physics: 'var(--physics)', chemistry: 'var(--chemistry)', biology: 'var(--biology)' };
const BOARD_GHOST = 'ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]';
/** Sticky-note colours per subject (the navbar's notes: warm paper, coloured ink; never white, black or blue). */
const SUBJECT_NOTES: Record<Subject, { paper: string; ink: string; edge: string }> = {
  physics: { paper: '#fdd3b0', ink: '#7a3812', edge: '#e0915a' },
  chemistry: { paper: '#f8c4b4', ink: '#8a2c1e', edge: '#d9786a' },
  biology: { paper: '#d3e9c3', ink: '#2f5a24', edge: '#86b46c' },
};

/** Depth of a part under its chapter: 12.2 -> 0, 12.2.1 -> 1. */
const depthOf = (t: ClassTopic) => Math.max(0, t.section_no.split('.').length - 2);

// ---------------------------------------------------------------------------------------------------------------
// Progress circle: fills (stroke) when a part reaches 4 dots; a star pops on when the chapter is complete.
// ---------------------------------------------------------------------------------------------------------------
export function ProgressRing({ done, total, size = 56, color = 'var(--class)', chalk = false, label }: {
  done: number; total: number; size?: number; color?: string; chalk?: boolean; label?: string;
}) {
  const stroke = Math.max(3, Math.round(size / 11));
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const fraction = total ? done / total : 0;
  // Start empty, then draw to the real value: the first view draws the circle once, later changes animate from there.
  const [shown, setShown] = useState(0);
  const prev = useRef(done);
  const [pop, setPop] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(fraction));
    if (done > prev.current) { setPop(true); window.setTimeout(() => setPop(false), 700); }
    prev.current = done;
    return () => cancelAnimationFrame(id);
  }, [fraction, done]);
  const complete = total > 0 && done === total;
  return (
    <span className="progress-ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${done} of ${total} sections done`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          stroke={chalk ? 'rgba(243,234,208,0.22)' : 'rgba(31,60,136,0.12)'} strokeDasharray={chalk ? '2 4' : undefined} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          stroke={chalk ? '#f2d77e' : color} className="progress-ring-arc"
          strokeDasharray={c} strokeDashoffset={c * (1 - shown)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className={clsx('progress-ring-count', chalk ? 'chalk' : 'font-hand', pop && 'ring-pop')} style={{ fontSize: Math.round(size / 3.4), color: chalk ? undefined : color }}>
        {done}/{total}
      </span>
      {complete && <span className="progress-ring-star" aria-hidden><Star className="h-full w-full fill-current" /></span>}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// RIGHT PAGE: the chapter list, like the contents page of a textbook.
// ---------------------------------------------------------------------------------------------------------------
export function ChapterShelf() {
  const s = useStore(classroom);
  const chapters = s.chapters
    .filter((c) => c.subject_code === s.pickSubject && chapterParts(c.id, s).length)
    .sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">Choose a chapter</h2>
        <div role="tablist" aria-label="Subject" className="flex gap-1.5">
          {SUBJECTS.map((sub) => (
            <button key={sub.id} role="tab" aria-selected={s.pickSubject === sub.id} onClick={() => classroom.set({ pickSubject: sub.id })}
              className={clsx('rounded-full px-3 py-1 text-sm transition-colors', s.pickSubject === sub.id ? 'text-[#fdf8ea]' : 'bg-ink/[0.05] text-ink-soft hover:text-ink')}
              style={s.pickSubject === sub.id ? { background: INK[sub.id] } : undefined}>
              {sub.label}
            </button>
          ))}
        </div>
      </div>
      <ol className="contents-page" style={{ ['--ink' as string]: INK[s.pickSubject] }}>
        {chapters.length === 0 && <li className="ink-student">No chapters here yet.</li>}
        {chapters.map((c) => {
          const { done, total } = chapterProgress(c.id, s);
          const started = chapterParts(c.id, s).some((t) => s.entries[t.id]);
          const part = resumePart(c.id, s);
          const status = done === total ? 'Every section has a gold star' : started && part ? `Continue from ${plainTitle(part)}` : `${total} sections to learn`;
          return (
            <li key={c.id}>
              <button type="button" onClick={() => openChapterMap(c.id)} className="contents-row">
                <span className="contents-no" aria-hidden>{c.number}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-lg leading-snug text-ink">
                    <span className="sr-only">Chapter {c.number}: </span>{c.title_en}
                  </span>
                  <span className={clsx('block text-sm', done === total ? 'text-[#9c7a2c]' : 'text-ink-soft')}>{status}</span>
                </span>
                <ProgressRing done={done} total={total} size={48} color={INK[c.subject_code]} />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// RIGHT PAGE: a chapter's lesson path (one stop per part, book order; the lock: 4 dots or 2 tries open the next).
// ---------------------------------------------------------------------------------------------------------------
export function LessonPath() {
  const s = useStore(classroom);
  const c = s.chapters.find((x) => x.id === s.chapterId);
  if (!c) return null;
  const parts = chapterParts(c.id, s);
  const { done, total } = chapterProgress(c.id, s);
  const here = s.door ?? s.topicId ?? resumePart(c.id, s)?.id;
  const ink = INK[c.subject_code];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <ProgressRing done={done} total={total} size={72} color={ink} />
        <div className="min-w-0">
          <p className="text-sm text-ink-soft">Chapter {c.number}</p>
          <h2 className="font-display text-2xl leading-tight text-ink">{c.title_en}</h2>
          <button type="button" onClick={() => openChapters()} className="mt-0.5 text-sm text-ink-soft underline decoration-dotted underline-offset-4 hover:text-ink">
            All chapters
          </button>
        </div>
      </div>
      <ol className="lesson-path class-notebook" style={{ ['--ink' as string]: ink }} aria-label={`Sections of chapter ${c.number}`}>
        {parts.map((t) => {
          const e = s.entries[t.id];
          const open = isOpen(t, s);
          const state = isDone(e) ? 'done' : t.id === here ? 'here' : open ? 'open' : 'locked';
          return (
            <li key={t.id} className={clsx('path-stop', `path-${state}`)} style={{ ['--depth' as string]: depthOf(t) }}>
              <span className="path-marker" aria-hidden>
                {state === 'done' ? <Star className="h-4 w-4 fill-current" /> : state === 'locked' ? <Lock className="h-3.5 w-3.5" /> : null}
              </span>
              <button type="button" onClick={() => (open ? beforeLesson(() => void tapPart(t.id)) : void tapPart(t.id))} aria-disabled={!open}
                title={open ? undefined : 'Finish the section before it first'}
                className="path-label">
                <span className="path-no">{t.section_no}</span>
                <span className="path-title">{plainTitle(t)}</span>
                <span className="class-dots shrink-0" aria-label={`${e?.best_dots ?? 0} of 4 dots`}>{e ? dotString(e.best_dots) : ''}</span>
              </button>
              {state === 'here' && <span className="path-tag">{s.door ? 'Paused here' : e ? 'You are here' : 'Next up'}</span>}
              {state === 'locked' && <span className="sr-only">Locked: finish the section before it first.</span>}
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-ink-faint">A section opens when you have learned the one before it (or tried it twice with your teacher).</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// BOARD pieces
// ---------------------------------------------------------------------------------------------------------------
/** Top of the board while a part is taught: where we are in the chapter, plus a low-credit note. */
export function LessonStrip() {
  const s = useStore(classroom);
  const w = useStore(wallet);
  const c = s.chapters.find((x) => x.id === s.chapterId);
  if (!c || !s.topicId) return null;
  const parts = chapterParts(c.id, s);
  const i = parts.findIndex((t) => t.id === s.topicId);
  const { done, total } = chapterProgress(c.id, s);
  const left = checksLeft();
  void w; // re-render when the balance changes
  return (
    // pr-16: keeps "Stop here" clear of the board's speed (1x) and sound buttons in the top-right corner.
    <div className="mb-2 flex items-center gap-3 border-b border-dashed border-[#f3ead0]/25 pb-2 pr-16">
      <ProgressRing done={done} total={total} size={40} chalk />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => openChapterMap(c.id)} className="chalk text-sm opacity-85 hover:opacity-100" title="See every section of this chapter">
          Chapter {c.number}, section {i + 1} of {parts.length}
        </button>
        <div className="mt-1 flex flex-wrap gap-1" aria-hidden>
          {parts.map((t, k) => (
            <span key={t.id} className={clsx('board-stop', isDone(s.entries[t.id]) ? 'board-stop-done' : k === i ? 'board-stop-here' : '')} />
          ))}
        </div>
        {left !== null && left >= 1 && left < 3 && (
          <p className="chalk mt-1 text-sm text-[#f6c178]">
            Credits {rupees(w.balancePaise ?? 0)}: enough for {left} check{left === 1 ? '' : 's'}{s.muted ? '' : ' with my voice'}.
          </p>
        )}
      </div>
      {/* "Stop here" (owner 2026-12-02): at any step of a lesson; the exact place is saved and continues later. */}
      {s.lessonStep && s.lessonStep !== 'stopped' && s.lessonStep !== 'done' && (
        <button type="button" onClick={stopHere} title="Stop the class here: your place is saved"
          className="chalk inline-flex shrink-0 items-center gap-1 self-start rounded-full border border-[#f3ead0]/45 px-2.5 py-1 text-sm hover:bg-white/10">
          <Pause className="h-3.5 w-3.5" /> Stop here
        </button>
      )}
    </div>
  );
}

/** Is the class locked for credits for `topic` (default: the section on the board)? Follows the balance live. */
export function useClassLock(topic?: ClassTopic | null): boolean {
  const w = useStore(wallet);
  const s = useStore(classroom);
  // An unpaid lesson adds its price to the gate (cannotPayCheck in class-store).
  const t = topic !== undefined ? topic : s.topics.find((x) => x.id === (s.topicId ?? s.door)) ?? null;
  return classLocked(w, s.muted, t);
}

/**
 * A board button that starts or continues teaching (owner 2026-12-04). Locked for credits it shows a lock and the
 * pencil-note colours (`.class-locked-btn`: butter paper, sepia ink, dashed edge); unlocked it is the usual ink / ghost
 * button. Clicking a locked one still works: the teacher pauses with the place saved (PauseBoard: Top up).
 */
export function ClassButton({ topic, ghost = false, icon = null, onClick, disabled, children }: {
  topic?: ClassTopic | null; ghost?: boolean; icon?: ReactNode; onClick: () => void; disabled?: boolean; children: ReactNode;
}) {
  const locked = useClassLock(topic);
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      title={locked ? 'Locked: top up your credits to continue the class' : undefined}
      className={locked ? 'class-locked-btn' : clsx(ghost ? BOARD_GHOST : 'ink-button', 'inline-flex items-center gap-1.5')}>
      {locked ? <><Lock className="h-4 w-4" aria-hidden /><span className="sr-only">Locked: </span></> : icon} {children}
    </button>
  );
}

/** The chapter map on the board: start / continue / go through again. */
export function MapBoard() {
  const s = useStore(classroom);
  const prog = s.chapterId ? chapterProgress(s.chapterId, s) : { done: 0, total: 0 };
  // Measured learning (featur1.txt): the before-class check before the first section, the after-class check at the end.
  const offer = useTestOffer(s.chapterId, prog.done, prog.total);
  const boardStep = useBoardStep(s.chapterId); // step 3 box shown -> no plain Exam corner button
  const c = s.chapters.find((x) => x.id === s.chapterId);
  if (!c) return null;
  if (s.door) return <PauseBoard />;
  const { done, total } = prog;
  const part = resumePart(c.id, s);
  const started = chapterParts(c.id, s).some((t) => s.entries[t.id]);
  // The chapter's own teacher (owner 2026-12-02): Arjun Sir for Physics, Tulsi Ma'am for Biology, Bindu Ma'am for Chemistry.
  const t = teacherForSubject(c.subject_code);
  const label = done === total ? 'Let’s go through it again!' : started && part ? `Continue from ${plainTitle(part)}` : `Start the chapter with ${t.title}`;
  return (
    <div className="space-y-2 pr-6">
      <div className="flex items-center gap-3">
        <TeacherBadge subject={c.subject_code} size={52} />
        <div className="min-w-0">
          <p className="chalk text-sm opacity-75">Chapter {c.number} · {t.subject} with {t.title}</p>
          <p className="chalk chalk-write text-2xl leading-snug">{c.title_en}</p>
        </div>
      </div>
      <p className="chalk text-lg">
        {!started && <>Hello! I am <span className="chalk-yellow">{t.title}</span>, your AI {t.subject} teacher. </>}
        This chapter has {total} sections. I will teach them one by one. After each section, you ask your doubts and tell me what you understood.
        {' '}Each new section’s lesson is {rupees(priceOf('class_teach'))}, paid once (hearing it again is free).
        {done > 0 && <> You have learned <span className="chalk-yellow">{done}</span> already.</>}
      </p>
      {(offer === 'pre' || offer === 'pre_resume') ? (
        <PreTestOffer chapterId={c.id} resume={offer === 'pre_resume'} done={done} total={total} />
      ) : (<>
      <ChapterChecks chapterId={c.id} done={done} total={total} />
      <div className="flex flex-wrap gap-2 pt-1">
        <ClassButton topic={done === total ? chapterParts(c.id, s)[0] : part} onClick={() => beforeLesson(() => void startChapter(c.id, done === total ? chapterParts(c.id, s)[0]?.id : undefined))}>{label}</ClassButton>
        {!boardStep && <button type="button" className={BOARD_GHOST} onClick={() => void openExams(c.id)}>Exam corner (3 & 5 marks)</button>}
        <button type="button" className={BOARD_GHOST} onClick={() => openChapters()}>Choose another chapter</button>
      </div>
      </>)}
    </div>
  );
}

/**
 * A teacher's mascot in a cream circle with a ring in the subject's colour (reads well on the dark chalkboard), with an
 * "AI teacher" tag under it (owner 2026-12-03: students must never think the teachers are real people).
 */
export function TeacherBadge({ subject, size = 52 }: { subject: string; size?: number }) {
  const t = teacherForSubject(subject);
  const ink = INK[subject] ?? 'var(--class)';
  return (
    <div className="relative shrink-0 pb-2" title={`${t.title}, your AI ${t.subject} teacher`}>
      <div className="grid place-items-center overflow-hidden rounded-full bg-[#fdf8ea]"
        style={{ width: size, height: size, boxShadow: `0 0 0 3px ${ink}, 0 2px 8px rgba(0,0,0,0.25)` }}>
        <TeacherAvatar teacher={t.id} size={Math.round(size * 0.84)} />
      </div>
      <span className="absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold leading-4 text-[#fdf8ea] shadow"
        style={{ background: ink }}>
        AI teacher
      </span>
    </div>
  );
}

/** One check cannot be paid: the teacher pauses, the place is saved, a top-up continues right here (owner 2026-12-02). */
export function PauseBoard() {
  const s = useStore(classroom);
  const w = useStore(wallet);
  const t = s.topics.find((x) => x.id === s.door);
  const lesson = lessonPrice(t, s);
  const price = stepPrice() + lesson;
  const mutedPrice = priceOf('class_check') + lesson;
  const b = w.balancePaise;
  const ready = b === null || b >= price;
  const muteHelps = !s.muted && b !== null && b >= mutedPrice && mutedPrice < price;
  if (ready) {
    return (
      <div className="space-y-2 pr-6">
        <p className="chalk chalk-write text-2xl">Your credits are ready!</p>
        <p className="chalk text-lg">We stopped at <span className="chalk-yellow">{t ? plainTitle(t) : 'this section'}</span>. Shall we continue?</p>
        <button type="button" className="ink-button" onClick={() => void resumeAfterPause()}>Yes, let’s continue!</button>
      </div>
    );
  }
  return (
    <div className="space-y-2 pr-6">
      <p className="chalk chalk-write text-2xl">Let’s pause here</p>
      <p className="chalk text-lg">
        Next is <span className="chalk-yellow">{t ? plainTitle(t) : 'the next section'}</span>. Your credits are {rupees(b ?? 0)}.
        {lesson > 0
          ? <> This section’s lesson is {rupees(lesson)} (once), and one check with me is {rupees(price - lesson)}: {rupees(price)} to begin.</>
          : <> One check with me is {rupees(price)}.</>}
        {' '}Top up and we will begin right here. Your place is saved.
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" className="ink-button" onClick={() => openAddMoney({ pricePaise: price, balancePaise: b ?? 0 })}>Top up</button>
        {muteHelps && (
          <button type="button" className={BOARD_GHOST} onClick={() => { setMuted(true); void resumeAfterPause(); }}>
            Mute your teacher, {rupees(mutedPrice - lesson)} per check
          </button>
        )}
        <button type="button" className={BOARD_GHOST} onClick={() => openNotebook(true)}>Open my notebook</button>
      </div>
    </div>
  );
}

/** A part that already has 4 dots: "again, or skip?" (never skipped silently). */
export function AlreadyBoard({ topic }: { topic: ClassTopic }) {
  return (
    <div className="space-y-2 pr-6">
      <p className="chalk chalk-write text-2xl">{plainTitle(topic)} ⭐</p>
      <p className="chalk text-lg">You already explained this one very well. Shall we explain it again, or skip to the next section?</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <ClassButton onClick={() => void explainAgain()}>Yes, let’s explain it again</ClassButton>
        <button type="button" className={BOARD_GHOST} onClick={() => void goNextTopic()}>{nextTopic() ? 'Skip to the next section' : 'Finish the chapter'}</button>
      </div>
    </div>
  );
}

/** "Next part, please" with the lock (or "Finish the chapter" on the last part). */
export function NextPartButton({ board = false, className }: { board?: boolean; className?: string }) {
  const s = useStore(classroom);
  const locked = !!s.topicId && !passed(s.entries[s.topicId]) && !(nextTopic() && s.entries[nextTopic()!.id]);
  const text = nextTopic() ? 'Next section, please' : 'Finish the chapter';
  return (
    <button type="button" onClick={() => void goNextTopic()}
      title={locked ? 'Learn this section (or try it twice) to open the next one' : undefined}
      className={clsx(className ?? (board ? BOARD_GHOST : 'ghost-button'), 'inline-flex items-center gap-1.5', locked && 'opacity-80')}>
      {locked && <Lock className="h-4 w-4" />} {text}
    </button>
  );
}

/** The end of a chapter: the recap (spoken), an honest count, and what next. */
export function ChapterEndBoard({ firstName }: { firstName: string }) {
  const s = useStore(classroom);
  const prog = s.chapterId ? chapterProgress(s.chapterId, s) : { done: 0, total: 0 };
  const boardStep = useBoardStep(s.chapterId);
  const c = s.chapters.find((x) => x.id === s.chapterId);
  if (!c) return null;
  const { done, total } = prog;
  const next = nextChapter(s);
  const nextC = s.chapters.find((x) => x.id === next);
  const recap = s.chapterLines[c.id]?.recap;
  return (
    <div className="space-y-2 pr-6">
      <div className="flex items-center gap-3">
        <ProgressRing done={done} total={total} size={56} chalk />
        <p className="chalk chalk-write text-2xl">{done === total ? `Chapter ${c.number} complete, ${firstName}!` : `End of Chapter ${c.number}`}</p>
      </div>
      {recap && <p className="chalk text-lg">{recap}</p>}
      <p className="chalk text-lg">
        You learned <span className="chalk-yellow">{done} of {total}</span> sections.
        {done < total && ' The others are waiting for you on the lesson path.'}
      </p>
      <ChapterChecks chapterId={c.id} done={done} total={total} />
      <div className="flex flex-wrap gap-2 pt-1">
        {nextC && <ClassButton topic={resumePart(nextC.id, s)} onClick={() => beforeLesson(() => void goNextChapter())}>Next chapter, please ({nextC.title_en})</ClassButton>}
        {!boardStep && <button type="button" className={BOARD_GHOST} onClick={() => void openExams(c.id)}>Exam corner (3 & 5 marks)</button>}
        <button type="button" className={BOARD_GHOST} onClick={() => openChapterMap(c.id)}>See all sections</button>
        <button type="button" className={BOARD_GHOST} onClick={finishClass}>I’m done for today</button>
      </div>
    </div>
  );
}

/** Subject buttons on the board: each subject with its own teacher (owner 2026-12-02). */
export function SubjectChoice({ compact = false }: { compact?: boolean }) {
  const s = useStore(classroom);
  // Compact (the "Pick a chapter" board): one slim row of pills, every label on ONE line (owner 2026-12-04).
  if (compact) {
    return (
      // ONE row of three equal pills (owner 2026-12-04): mascot + subject + "AI" tag; the teacher's name is in the
      // tooltip / screen-reader label and in the heading above the board ("... with Arjun Sir, your AI teacher").
      <div className="grid grid-cols-3 gap-1.5 pb-2" role="group" aria-label="Choose a subject">
        {SUBJECTS.map((sub, i) => {
          const t = teacherForSubject(sub.id);
          const on = s.pickSubject === sub.id;
          const note = SUBJECT_NOTES[sub.id];
          return (
            <button key={sub.id} type="button" onClick={() => openChapters(sub.id)} aria-pressed={on}
              aria-label={`${sub.label} with ${t.title}, your AI teacher`}
              className={clsx('subject-pill', on && 'subject-pill-on')}
              style={{ ['--subject' as string]: INK[sub.id], '--note-paper': note.paper, '--note-ink': note.ink, '--note-edge': note.edge } as CSSProperties}>
              <span className="grid h-6 w-6 shrink-0 place-items-center overflow-hidden rounded-full bg-[#fdf8ea]"><TeacherAvatar teacher={t.id} size={20} /></span>
              <span className="chalk min-w-0 truncate text-sm">{sub.label}</span>
              <span className="subject-pill-ai" aria-hidden>AI</span>
              {/* Hand-written sticky note on hover / focus (owner 2026-12-04: not the browser's black-and-white tooltip). */}
              <span aria-hidden className={clsx('subject-note', i === 0 ? 'subject-note-left' : i === SUBJECTS.length - 1 ? 'subject-note-right' : 'subject-note-mid')}>
                {sub.label} with {t.title}, your AI teacher!
              </span>
            </button>
          );
        })}
      </div>
    );
  }
  // Full (under today's chapter): three teacher cards in one row, each with the student's honest progress.
  return (
    <div className="pt-3" role="group" aria-label="Choose a subject">
      <p className="chalk mb-2 text-base opacity-85">Or pick a subject today:</p>
      <div className="grid grid-cols-3 gap-2">
        {SUBJECTS.map((sub) => {
          const t = teacherForSubject(sub.id);
          const chapters = s.chapters.filter((c) => c.subject_code === sub.id && chapterParts(c.id, s).length);
          const p = chapters.reduce((a, c) => { const x = chapterProgress(c.id, s); return { done: a.done + x.done, total: a.total + x.total }; }, { done: 0, total: 0 });
          return (
            <button key={sub.id} type="button" onClick={() => openChapters(sub.id)} className="subject-card"
              style={{ ['--subject' as string]: INK[sub.id] }}
              aria-label={`${sub.label} with ${t.title}, your AI teacher: ${p.done} of ${p.total} sections learned`}>
              <span className="grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-[#fdf8ea] ring-2 ring-[var(--subject)]"><TeacherAvatar teacher={t.id} size={36} /></span>
              <span className="chalk whitespace-nowrap text-lg leading-none">{sub.label}</span>
              <span className="chalk whitespace-nowrap text-[11px] opacity-85">{t.title} (AI)</span>
              <span className="subject-card-bar" aria-hidden><span style={{ width: `${p.total ? (100 * p.done) / p.total : 0}%` }} /></span>
              <span className="chalk whitespace-nowrap text-[11px] opacity-75">{p.done}/{p.total} sections</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
