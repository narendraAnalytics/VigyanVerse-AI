'use client';

// Bindu's Class (owner 2026-12-01): a real classroom. Left page = the chalkboard: Bindu (the teacher) greets the student
// by the name on their bookplate, suggests today's topic, asks the question and, after a check, says what is nice and
// what to improve. Right page = the student's notebook: the rough copy in blue ink, Bindu's red-pen marks in the margin
// (they appear one by one while she speaks), dots, and the fair copy with a gold star at 4 dots.
// Signed out: a preview of the classroom + "Sign in to join the class". Paid buttons lock when credits are short.
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Download, DoorOpen, Loader2, Lock, Mic, Pencil, RotateCcw, Square, Star, Volume2, VolumeX } from 'lucide-react';
import { useAuth, nextSetupStep } from '@/lib/auth';
import { useStore } from '@/lib/store';
import { usePreview } from '@/components/book/page-context';
import { Bindu, Speech } from '@/components/mascot/Bindu';
import { StudentGate } from './Gate';
import { hasCredits, isLocked, priceOf, rupees, wallet } from '@/lib/wallet-store';
import { startRecording, type Recording } from '@/lib/voice';
import { ApiError, type ClassMark } from '@/lib/api';
import {
  appendDictation, check, chooseTopic, classroom, dotString, loadClass, MAX_EXPLANATION, playGreeting,
  MIN_EXPLANATION, partOfDay, playVoice, replayFeedback, sentenceIndexOf, sentencesOf, setConfidence, setDraft, setMuted,
  stopVoice, type ClassTopic,
  answerViva, finishClass, newClass, nextTopic, roundSummary, setVivaDraft, startViva,
  browseSection, continueClass, cycleRate, learnedToday, saveNotebook, sectionNeighbours, turnStore, learningStreak, openNotebook, startFixing, subjectProgress,
  askLine, beginClass, clearIdle, startClassTalk, touch,
  answerStep, canGuide, setGuideDraft, startGuide, stopGuide,
  chapterProgress, openChapterMap, openChapters, resumePart, startChapter, suggestedChapter, suggestLine,
} from '@/lib/class-store';
import { RecallBoard, TeachBoard } from './ClassTeach';
import { ChapterTestScreen } from './ClassTest';
import { MockExamHall, MockExamScreen } from './MockExam';
import { MOCK_OPEN } from '@/lib/mock-exam-store';
import { loadChapterTests, noteActiveDay } from '@/lib/chapter-test-store';
import { ExamBoard, ExamNotebook } from './ClassExam';
import { SubjectChoice } from './ClassLessons';
import { TeacherAvatar } from '@/components/mascot/Teachers';
import { currentTeacher } from '@/lib/class-store';
import { HeOrShe, himOrHer, teacherById, TEACHERS } from '@/lib/class-teachers';
import { AlreadyBoard, ChapterEndBoard, ChapterShelf, ClassButton, LessonPath, LessonStrip, MapBoard, NextPartButton, ProgressRing } from './ClassLessons';

const FACES = [
  { n: 1, face: '😕', label: 'Not sure' }, { n: 2, face: '🙂', label: 'A little sure' },
  { n: 3, face: '😃', label: 'Quite sure' }, { n: 4, face: '🤩', label: 'Very sure' },
];
const MARK = { explained: '✓', wrong: '◯?', missing: '+' } as const;

const topicName = (t: ClassTopic) => t.title.replace(/^\d+(\.\d+)*\s+/, '');

function useReady() {
  const auth = useAuth();
  const ready = !auth.loading && !!auth.user && nextSetupStep(auth) === null && auth.profile?.role === 'student';
  const firstName = (auth.profile?.display_name ?? '').trim().split(/\s+/)[0] || 'friend';
  return { auth, ready, firstName };
}

// ---------------------------------------------------------------------------------------------------------------
// LEFT PAGE: the chalkboard
// ---------------------------------------------------------------------------------------------------------------
export function ClassLeft() {
  const preview = usePreview();
  const { auth, ready, firstName } = useReady();
  const s = useStore(classroom);

  useEffect(() => {
    if (!preview && ready && auth.user) {
      void loadClass(auth.user.id);
      // Measured learning: which chapters have a before / after check, and the student's own results; one
      // "active today" mark per device per day for the retention numbers (featur1.txt).
      void loadChapterTests();
      void noteActiveDay(auth.user.id);
    }
  }, [preview, ready, auth.user]);

  // Bindu greets once per page open (pre-recorded voice; blocked autoplay is fine: the chalk shows it).
  const greeted = useRef(false);
  useEffect(() => {
    if (preview || !s.loaded || s.stage !== 'greet' || greeted.current) return;
    greeted.current = true;
    void startClassTalk(s.firstVisit, firstName);
  }, [preview, s.loaded, s.stage, s.firstVisit]);
  useEffect(() => () => { if (!preview) { stopVoice(); clearIdle(); } }, [preview]);

  if (preview || (!auth.loading && !auth.user)) return <SignedOutBoard />;
  if (!ready) {
    return (
      <div className="space-y-5">
        <Heading />
        <StudentGate what="the Online Class">{null}</StudentGate>
      </div>
    );
  }
  if (s.error) return <div className="space-y-4"><Heading /><p className="text-[#9b3a2a]">{s.error}</p></div>;
  if (!s.loaded) return <div className="space-y-4"><Heading /><p className="flex items-center gap-2 text-ink-faint"><Loader2 className="h-4 w-4 animate-spin" /> Opening the classroom…</p></div>;

  const topic = s.topics.find((t) => t.id === s.topicId);
  const suggestion = suggestedChapter(s);
  const greeting = `Good ${partOfDay()}, ${firstName}!`;
  const teacher = currentTeacher(s);

  return (
    <div className="space-y-5">
      <ChapterTestScreen />
      {MOCK_OPEN && auth.user && <MockExamScreen studentName={(auth.profile?.display_name ?? '').trim() || firstName} studentId={auth.user.id} />}
      <Heading />
      <div className="chalkboard">
        <button
          type="button"
          onClick={() => setMuted(!s.muted)}
          aria-pressed={s.muted}
          aria-label={s.muted ? 'Turn the teacher’s voice on' : 'Mute the teacher'}
          className="absolute right-2 top-2 rounded-full p-1.5 text-[#f3ead0]/80 hover:bg-white/10 hover:text-[#f3ead0]"
        >
          {s.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className={clsx('h-4 w-4', s.speaking && 'animate-pulse')} />}
        </button>
        {!s.muted && (
          <button type="button" onClick={cycleRate} title="Voice speed: slow, normal or fast"
            aria-label={`Voice speed: ${s.rate < 1 ? 'slow' : s.rate > 1 ? 'fast' : 'normal'}. Change it.`}
            className="chalk absolute right-9 top-2 rounded-full px-1.5 py-0.5 text-xs text-[#f3ead0]/80 hover:bg-white/10 hover:text-[#f3ead0]">
            {s.rate < 1 ? 'Slow' : s.rate > 1 ? 'Fast' : '1×'}
          </button>
        )}

        {s.stage === 'greet' && (
          <div className="space-y-2 pr-6">
            <p className="chalk chalk-write text-2xl">{greeting}</p>
            <p className="chalk text-lg">Welcome to the VigyanVerse Online Class! We <span className="chalk-yellow">teach</span> you section by section, and then you tell us what you understood.</p>
            {s.firstVisit && <p className="chalk text-base opacity-90">Ask me any doubt. There are no marks here, only learning together.</p>}
            {s.resume ? (
              <>
                <p className="chalk text-lg">Welcome back! Last time we were on <span className="chalk-yellow">{topicName(s.resume)}</span> {dotString(s.entries[s.resume.id]?.best_dots ?? 0)}. Shall we continue, or start a new class?</p>
                <div className="board-actions pt-2">
                  <ClassButton topic={s.resume} onClick={continueClass}>Yes, let’s continue!</ClassButton>
                  <button type="button" className="ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]" onClick={newClass}>Let’s start a new class</button>
                </div>
              </>
            ) : (
              <div className="pt-2">
                <button type="button" className="ink-button" onClick={beginClass}>Let’s begin!</button>
              </div>
            )}
          </div>
        )}

        {s.stage === 'suggest' && suggestion && (() => {
          const ch = s.chapters.find((c) => c.id === suggestion);
          const p = chapterProgress(suggestion, s);
          return (
            <div className="space-y-3 pr-6">
              <p className="chalk text-base opacity-80">{greeting}</p>
              <div className="flex items-center gap-3">
                <ProgressRing done={p.done} total={p.total} size={52} chalk />
                <p className="chalk chalk-write text-2xl">Today: <span className="chalk-yellow">Chapter {ch?.number}, {ch?.title_en}</span></p>
              </div>
              <p className="chalk text-lg">{suggestLine(s)}</p>
              <div className="board-actions pt-1">
                <ClassButton topic={resumePart(suggestion, s)} onClick={() => void startChapter(suggestion)}>Yes, let’s start!</ClassButton>
                <button type="button" className="ghost-button !text-[#f3ead0] !border-[#f3ead0]/50" onClick={() => openChapterMap(suggestion)}>All sections</button>
                <button type="button" className="ghost-button !text-[#f3ead0] !border-[#f3ead0]/50" onClick={() => openChapters()}>Another chapter</button>
              </div>
              <SubjectChoice />
            </div>
          );
        })()}

        {s.stage === 'pick' && (
          <div className="space-y-1 pr-6">
            <div className="pr-10"><SubjectChoice compact /></div>
            <p className="chalk chalk-write text-2xl">Pick a chapter</p>
            <p className="chalk text-lg">I will teach it section by section, in the order of your NCERT book. After each section, you ask your doubts and tell me what you understood.</p>
            <p className="chalk text-base opacity-90">The circle shows how many sections you have learned. ⭐ = the whole chapter is done!</p>
          </div>
        )}

        {s.stage === 'recall' && <RecallBoard />}
        {s.stage === 'exam' && <ExamBoard />}
        {s.stage === 'map' && <MapBoard />}
        {s.stage === 'chapterEnd' && <ChapterEndBoard firstName={firstName} />}
        {s.stage === 'explain' && topic && (s.viva === 'off' || !!s.lessonStep) && <LessonStrip />}
        {s.stage === 'explain' && topic && s.lessonStep && <TeachBoard topic={topic} firstName={firstName} />}
        {s.stage === 'explain' && topic && s.already && s.viva === 'off' && <AlreadyBoard topic={topic} />}

        {s.stage === 'explain' && s.viva !== 'off' && !s.lessonStep && <VivaBoard topic={topic ?? null} firstName={firstName} />}

        {s.stage === 'explain' && topic && s.viva === 'off' && !s.already && !s.lessonStep && (
          <div className="space-y-2 pr-6">
            <p className="chalk text-sm opacity-75">{topic.title}</p>
            <p className="chalk chalk-write text-2xl">Explain: <span className="chalk-yellow">{topicName(topic)}</span></p>
            {s.guide ? (
              // Step-by-step guiding: one idea at a time (owner 2026-12-01).
              <div className="space-y-2 pt-1">
                <p className="chalk text-base opacity-90">Step {s.guide.step} of {s.guide.total} · one idea at a time</p>
                <p key={s.guide.pointId} className="chalk chalk-write text-xl"><span className="chalk-yellow">{s.guide.clue}</span></p>
                <p className="chalk text-base opacity-80">Answer in your notebook, by typing or speaking. {teacher.title} adds each right answer to your explanation.</p>
              </div>
            ) : s.result && !s.fixing && !s.checking && s.shown >= s.result.marks.length && s.result.dots < 4 ? (
              // After the marks: Bindu hands the turn back (never silent, owner 2026-12-01).
              <div className="space-y-2 pt-1">
                <p className="chalk chalk-write text-xl">Your turn, {firstName}!</p>
                <p className="chalk text-lg">Shall I guide you through the missing ideas one at a time? Or fix it yourself, or move to the next section.</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {canGuide(s) && <button type="button" className="ink-button" onClick={() => void startGuide()}>Yes, guide me one idea at a time</button>}
                  <button type="button" className="ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]" onClick={() => startFixing()}>Okay, I’ll fix it myself</button>
                  <NextPartButton board />
                  <button type="button" className="ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]" onClick={finishClass}>I’m done for today</button>
                </div>
              </div>
            ) : (
              <>
                <p className="chalk text-lg">
                  {s.fixing && !s.result
                    ? `Let’s continue, ${firstName}! Your notebook page is open: make your explanation better and tap Check when you are ready.`
                    : askLine(firstName, topic)}
                </p>
                {!s.result && !s.draft.trim() && (
                  // Say exactly what to do next when the notebook is still empty, and offer the guided way.
                  <>
                    <p className="chalk text-base chalk-yellow">Type your explanation in your notebook (or tap Speak), then tap “Check with {teacher.title}”. Not sure where to start? I can guide you, one idea at a time.</p>
                    {canGuide(s) && (
                      <button type="button" className="ink-button" onClick={() => void startGuide()}>Guide me step by step</button>
                    )}
                  </>
                )}
                <button type="button" onClick={() => openChapterMap(topic.chapter_id)} className="chalk text-sm underline decoration-dotted underline-offset-4 opacity-80 hover:opacity-100">
                  See all sections of this chapter
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Mock board exams (2026-12-09): on the opening boards, hidden on the live site until launch. */}
      {MOCK_OPEN && (s.stage === 'greet' || s.stage === 'suggest' || s.stage === 'pick') && <MockExamHall />}
      {s.talk.length > 0 && <ClassTalk />}
    </div>
  );
}

/** The chalkboard during "go deeper", at the end of a round, and when the class finishes. Bindu always says what's next. */
function VivaBoard({ topic, firstName }: { topic: ClassTopic | null; firstName: string }) {
  const s = useStore(classroom);
  const next = topic ? nextTopic() : null;
  const nextName = next ? topicName(next) : null;
  const buttonsNext = (
    <div className="flex flex-wrap gap-2 pt-1">
      <NextPartButton className="ink-button" />
      <button type="button" className="ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]" onClick={finishClass}>I’m done for today</button>
    </div>
  );

  if (s.viva === 'offer' && topic) {
    return (
      <div className="space-y-2 pr-6">
        <p className="chalk chalk-write text-2xl">Excellent, {firstName}! ⭐</p>
        <p className="chalk text-lg">You explained {topicName(topic).toLowerCase()} very well. Shall we talk a little <span className="chalk-yellow">more</span> about it? I’ll ask you 3 easy questions: no marks, just to make you more confident. Or we can move to the next section.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className="ink-button" onClick={() => void startViva()} disabled={s.vivaBusy}>
            {s.vivaBusy ? 'Getting my questions…' : `Yes, let’s talk! (${rupees(priceOf(s.muted ? 'class_answer' : 'class_answer_voice'))} per answer)`}
          </button>
          <NextPartButton board />
          <button type="button" className="ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]" onClick={finishClass}>I’m done for today</button>
        </div>
        {s.vivaError && <p className="chalk text-base chalk-yellow">{s.vivaError}</p>}
      </div>
    );
  }
  if (s.viva === 'asking' && topic) {
    const q = s.vivaQuestions[s.vivaIndex];
    return (
      <div className="space-y-2 pr-6">
        <p className="chalk text-sm opacity-75">{topic.title} · a little more</p>
        <p className="chalk text-base opacity-90">Question {s.vivaIndex + 1} of {s.vivaQuestions.length} · no marks, just practice</p>
        <p key={q?.id} className="chalk chalk-write text-xl"><span className="chalk-yellow">{q?.question}</span></p>
        <p className="chalk text-base opacity-80">Answer in your notebook, by typing or speaking.</p>
      </div>
    );
  }
  if (s.viva === 'summary') {
    return (
      <div className="space-y-2 pr-6">
        <p className="chalk chalk-write text-2xl">{roundSummary(s.vivaRight, s.vivaQuestions.length, firstName)}</p>
        <p className="chalk text-lg">{nextName ? <>Shall we do the next section, <span className="chalk-yellow">{nextName}</span>?</> : 'That was the last section of this chapter. Shall we finish the chapter together?'}</p>
        {buttonsNext}
      </div>
    );
  }
  // finished
  const n = s.classTopics.length;
  return (
    <div className="space-y-2 pr-6">
      <p className="chalk chalk-write text-2xl">Great class today, {firstName}!</p>
      <p className="chalk text-lg">You worked on {n} section{n === 1 ? '' : 's'} today. Your notebook keeps everything, and next time we continue right where you stopped. See you next time!</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" className="ink-button" onClick={newClass}>Let’s start a new class</button>
        <button type="button" className="ghost-button !border-[#f3ead0]/50 !text-[#f3ead0]" onClick={() => { newClass(); openNotebook(true); }}>Open my notebook</button>
      </div>
    </div>
  );
}

/**
 * Page heading. Once a subject is on the board (a chapter open, or the chapter list of one subject), it introduces THAT
 * subject's teacher only (owner 2026-12-02: a Physics chapter must not talk about Bindu or Biology). Before that (the
 * greeting, today's suggestion, signed out) it names all three teachers.
 */
function Heading() {
  const s = useStore(classroom);
  const ch = s.chapters.find((c) => c.id === s.chapterId);
  const subject = s.stage === 'pick' ? s.pickSubject : s.stage === 'greet' || s.stage === 'suggest' ? null : ch?.subject_code;
  const t = subject ? TEACHERS[subject] : null;
  return (
    <header>
      <h2 data-page-heading tabIndex={-1} className="font-display text-3xl text-ink outline-none">VigyanVerse Online Class</h2>
      {t ? (
        // A <div>, not a <p>: the mascot renders a <div> (a <div> inside a <p> breaks hydration).
        <div className="mt-1 flex items-center gap-2.5 text-ink-soft">
          <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-[#fdf8ea] ring-1 ring-ink/10">
            <TeacherAvatar teacher={t.id} size={34} />
          </div>
          <p>
            <span className="font-display text-ink">{t.subject} with {t.title}, your AI teacher.</span>{' '}
            {HeOrShe(t)} teaches you section by section; you ask your doubts and tell {himOrHer(t)} what you understood.
          </p>
        </div>
      ) : (
        <p className="text-ink-soft">Your AI teachers: Bindu Ma’am (Chemistry), Arjun Sir (Physics), Tulsi Ma’am (Biology). They teach; you ask your doubts and tell them what you understood.</p>
      )}
    </header>
  );
}

/**
 * "Class talk" (owner 2026-12-01: a real to-and-fro, never silent): Bindu's lines (left, with her face) and the
 * student's replies (right, blue ink), newest at the bottom. The last few lines show; older ones scroll.
 */
function ClassTalk() {
  const s = useStore(classroom);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [s.talk.length]);
  const mood = s.result ? (s.result.dots === 4 ? 'cheer' : s.result.dots >= 2 ? 'happy' : 'thinking') : 'happy';
  return (
    <section aria-label="Class talk" className="class-note rounded-lg bg-[#fffaf0] p-3 ring-1 ring-ink/10">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-display text-lg text-ink">Class talk</h3>
        {s.result?.audio && !s.muted && (
          <button type="button" onClick={() => void replayFeedback()} className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
            <RotateCcw className="h-3.5 w-3.5" /> Hear {currentTeacher(s).title} again (free)
          </button>
        )}
      </div>
      <ol ref={listRef} aria-live="polite" className="max-h-64 space-y-2 overflow-y-auto pr-1">
        {s.talk.map((line, i) => (
          line.who === 'bindu' ? (
            <li key={line.id} className="flex items-start gap-2">
              {i === s.talk.length - 1 || s.talk[i + 1]?.who !== 'bindu' || s.talk[i + 1]?.teacher !== line.teacher
                ? <TeacherAvatar teacher={line.teacher ?? 'bindu'} size={34} mood={mood} className="mt-0.5 shrink-0" />
                : <span aria-hidden className="w-[34px] shrink-0" />}
              <p className="rounded-2xl rounded-tl-sm bg-[#e9f2ec] px-3 py-1.5 text-[0.98rem] text-[#1f4a35]">
                <span className="sr-only">{teacherById(line.teacher).title}: </span>{line.text}
              </p>
            </li>
          ) : (
            <li key={line.id} className="flex justify-end">
              <p className="ink-student max-w-[85%] rounded-2xl rounded-tr-sm bg-[#eef2fb] px-3 py-1 !text-[1.05rem] !leading-7">
                <span className="sr-only">You: </span>{line.text}
              </p>
            </li>
          )
        ))}
        {(s.checking || s.vivaBusy) && (
          <li className="flex items-center gap-2 pl-[42px] text-sm text-ink-faint">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {currentTeacher(s).title} is reading…
          </li>
        )}
      </ol>
    </section>
  );
}

function SignedOutBoard() {
  return (
    <div className="space-y-5">
      <Heading />
      <div className="chalkboard">
        <p className="chalk text-2xl">Good morning, class!</p>
        <p className="chalk mt-2 text-lg">Pick a chapter, and I <span className="chalk-yellow">teach</span> it to you section by section, in the order of your NCERT book, with notes on the board.</p>
        <p className="chalk mt-2 text-lg">After each section: ask me your doubts, tell me what you understood, and answer two quick questions by voice. No marks. If something is not clear yet, I explain it another way.</p>
      </div>
      <div className="flex items-start gap-3">
        <Bindu size={78} mood="happy" className="shrink-0" />
        <Speech className="flex-1">
          <p className="text-ink">Learn a section and it gets a gold star in your notebook. Next time, we continue right where you stopped!</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/sign-in" className="ink-button">Sign in to join the class</Link>
            <Link href="/sign-up" className="ghost-button">Create an account</Link>
          </div>
        </Speech>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// RIGHT PAGE: the notebook
// ---------------------------------------------------------------------------------------------------------------
export function ClassRight() {
  const preview = usePreview();
  const { auth, ready } = useReady();
  const s = useStore(classroom);
  if (preview || (!auth.loading && !auth.user)) return <SampleNotebook />;
  if (!ready || !s.loaded) return null;
  const topic = s.topics.find((t) => t.id === s.topicId);
  if (s.showNotebook) return <NotebookIndex />;
  if (s.stage === 'pick') return <ChapterShelf />;
  if (s.stage === 'exam') return <ExamNotebook />;
  if ((s.stage === 'map' || s.stage === 'chapterEnd') && s.chapterId) return <LessonPath />;
  if (s.stage !== 'explain' || !topic) return <TodayPage />;
  if (topic.lesson && s.lessonStep) return <PageTurn id={topic.id}><LessonNotebook topic={topic} /></PageTurn>;
  return <PageTurn id={topic.id}><Notebook topic={topic} /></PageTurn>;
}

/** A fresh class (owner 2026-12-01): a clean page dated today; old work waits behind "My notebook". */
function TodayPage() {
  const s = useStore(classroom);
  const saved = Object.keys(s.entries).length;
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">Today’s class</h2>
        {saved > 0 && (
          <button type="button" onClick={() => openNotebook(true)} className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
            <BookOpen className="h-4 w-4" /> My notebook ({saved})
          </button>
        )}
      </div>
      <div className="class-notebook">
        <p className="pen-red text-[1rem] leading-8">{today}</p>
        <p className="ink-student">A fresh page for today. Listen to your teacher and pick a chapter on the board.</p>
        <DailyGoal />
      </div>
    </div>
  );
}

/** Today's goal (1 section) and a gentle streak (owner 2026-12-02). Nothing is shown for a missed day. */
function DailyGoal() {
  const s = useStore(classroom);
  const today = learnedToday(s);
  const streak = learningStreak(s);
  return (
    <div className="mt-2">
      <p className="ink-student">
        {today >= 1 ? '✓ ' : '○ '}Today’s goal: learn 1 section{today >= 1 ? ` (done! ${today} today)` : ''}
      </p>
      {streak >= 2 && <p className="pen-red text-[1.05rem] leading-8">🔥 {streak} days in a row. Lovely, keep going!</p>}
    </div>
  );
}

/** Honest progress from the student's own saved sections (owner 2026-12-02). */
function ProgressSummary() {
  const s = useStore(classroom);
  const rows = subjectProgress(s).filter((r) => r.total > 0);
  const streak = learningStreak(s);
  return (
    <section aria-label="My progress" className="mb-3">
      <p className="pen-red text-[1.05rem] leading-8">My progress</p>
      {rows.map((r) => (
        <p key={r.subject} className="ink-student">
          {r.subject[0].toUpperCase() + r.subject.slice(1)}: {r.learned} of {r.total} sections learned
          {r.learned > 0 && ` (${r.first} at the first try, ${r.together} together)`}, {r.chaptersDone} of {r.chapters} chapters done
        </p>
      ))}
      <p className="ink-student">Today: {learnedToday(s)} learned{streak >= 2 ? ` · ${streak} days in a row` : ''}</p>
    </section>
  );
}

/** Everything the student has saved in Bindu's Class (owner 2026-12-01: the saved class must be viewable), by chapter. */
function NotebookIndex() {
  const s = useStore(classroom);
  const saved = s.topics.filter((t) => s.entries[t.id]);
  const chapters = s.chapters
    .filter((c) => saved.some((t) => t.chapter_id === c.id))
    .sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  const stars = saved.filter((t) => s.entries[t.id]?.starred_at).length;
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">My notebook</h2>
        <span className="flex items-center gap-3 text-sm text-ink-soft">
          {saved.length > 0 && <span>{saved.length} section{saved.length === 1 ? '' : 's'} · {stars} ⭐</span>}
          {saved.length > 0 && (
            <button type="button" onClick={saveNotebook} className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-4 hover:text-ink" title="Save your notebook as a PDF, or print it">
              <Download className="h-4 w-4" /> Save my notebook
            </button>
          )}
          <button type="button" onClick={() => openNotebook(false)} className="underline decoration-dotted underline-offset-4 hover:text-ink">Close</button>
        </span>
      </div>
      <div className="class-notebook">
        <ProgressSummary />
        {saved.length === 0 ? (
          <p className="ink-student">Everything you learn will be saved here. Pick a chapter on the board and start!</p>
        ) : chapters.map((c) => (
          <section key={c.id}>
            <p className="pen-red text-[1.05rem] leading-8">Chapter {c.number}: {c.title_en}</p>
            <ul>
              {saved.filter((t) => t.chapter_id === c.id).map((t) => {
                const e = s.entries[t.id]!;
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => { openNotebook(false); chooseTopic(t.id); classroom.set({ view: e.fair_text ? 'fair' : 'rough' }); }}
                      className="ink-student flex w-full items-center justify-between gap-2 text-left hover:underline">
                      <span className="flex items-center gap-2">
                        {e.starred_at ? <Star className="h-4 w-4 shrink-0 fill-[#e9b93c] text-[#c48f1c]" /> : <Pencil className="h-4 w-4 shrink-0 opacity-60" />}
                        {t.title}
                      </span>
                      <span className="class-dots shrink-0">{dotString(e.best_dots)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Step-by-step guiding in the notebook: Bindu's clue, the student's short answer (typed or spoken), her red-pen reply. */
function GuidePanel() {
  const s = useStore(classroom);
  const w = useStore(wallet);
  const [rec, setRec] = useState<Recording | null>(null);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const g = s.guide!;
  const task = s.muted ? 'class_answer' : 'class_answer_voice';
  const r = s.guideReply;
  const startMic = async () => {
    setMicError(null);
    if (!hasCredits('voice_input', 'speak your answer')) return;
    try {
      const recording = await startRecording('en', () => void stopMic(recording), 'question');
      setRec(recording);
      touch();
    } catch {
      setMicError('Could not use the microphone. Allow it in your browser, or type instead.');
    }
  };
  const stopMic = async (recording: Recording | null = rec) => {
    if (!recording) return;
    setRec(null);
    setListening(true);
    try {
      const out = await recording.stop();
      if (out?.transcript) setGuideDraft(`${classroom.get().guideDraft.trim()} ${out.transcript}`.trim());
    } catch (e) {
      setMicError(e instanceof ApiError ? e.message : 'Could not hear that. Try again, or type instead.');
    } finally {
      setListening(false);
    }
  };
  return (
    <div className="space-y-2">
      {r && (
        <div className="class-note rounded-md bg-[#fff6f2] px-3 py-2 ring-1 ring-[#b8322a]/20" aria-live="polite">
          <p className="pen-red text-[1.05rem]">{r.result === 'right' ? '✓ ' : r.result === 'partly' ? '½ ' : ''}{r.praise}{r.result === 'right' ? ' Added to your notebook.' : ''}</p>
          {r.hint && <p className="pen-red text-[1rem]">{r.result === 'partly' ? 'Almost! ' : ''}{r.hint}</p>}
          {r.reveal && <p className="pen-red text-[1rem]">Let us read this together. {r.reveal}</p>}
        </div>
      )}
      <div className="class-notebook !min-h-0">
        <p className="pen-red text-[1rem] leading-8">Step {g.step} of {g.total}: {g.clue}</p>
        <label htmlFor="guide-answer" className="sr-only">My answer</label>
        <textarea id="guide-answer" className="ink-student !min-h-[5rem]" rows={2} maxLength={600} value={s.guideDraft}
          placeholder="My answer…" onChange={(e) => setGuideDraft(e.target.value)} disabled={s.guideBusy} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => (rec ? void stopMic() : void startMic())} disabled={s.guideBusy || listening}
          className="ghost-button inline-flex min-h-11 items-center gap-1.5">
          {listening ? <Loader2 className="h-4 w-4 animate-spin" /> : rec ? <Square className="h-4 w-4 text-[#b8322a]" /> : isLocked(w, 'voice_input') ? <Lock className="h-4 w-4 text-pencil" /> : <Mic className="h-4 w-4" />}
          {rec ? 'Stop' : `Speak · ${rupees(priceOf('voice_input'))}`}
        </button>
        <button type="button" onClick={() => void answerStep()} disabled={s.guideBusy || !!rec || s.guideDraft.trim().length < 2}
          className="ink-button inline-flex min-h-11 items-center gap-1.5">
          {s.guideBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : isLocked(w, task) ? <Lock className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          {s.guideBusy ? `${currentTeacher(s).title} is listening…` : `Answer · ${rupees(priceOf(task))}`}
        </button>
        <button type="button" onClick={stopGuide} disabled={s.guideBusy} className="text-sm text-ink-soft underline decoration-dotted underline-offset-4 hover:text-ink">
          I’ll write the rest myself
        </button>
      </div>
      {(micError || s.guideError) && <p className="text-sm text-[#9b3a2a]">{micError ?? s.guideError}</p>}
    </div>
  );
}

/** "A little more" chat in the notebook: the student's answer (typed or spoken) and Bindu's red-pen reply. */
function VivaPanel() {
  const s = useStore(classroom);
  const w = useStore(wallet);
  const [rec, setRec] = useState<Recording | null>(null);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const q = s.vivaQuestions[s.vivaIndex];
  const task = s.muted ? 'class_answer' : 'class_answer_voice';
  const locked = isLocked(w, task);
  const micLocked = isLocked(w, 'voice_input');
  const r = s.vivaReply;

  const startMic = async () => {
    setMicError(null);
    if (!hasCredits('voice_input', 'speak your answer')) return;
    try {
      const recording = await startRecording('en', () => void stopMic(recording), 'question');
      setRec(recording);
      touch();
    } catch {
      setMicError('Could not use the microphone. Allow it in your browser, or type instead.');
    }
  };
  const stopMic = async (recording: Recording | null = rec) => {
    if (!recording) return;
    setRec(null);
    setListening(true);
    try {
      const out = await recording.stop();
      if (out?.transcript) setVivaDraft(`${classroom.get().vivaDraft.trim()} ${out.transcript}`.trim());
    } catch (e) {
      setMicError(e instanceof ApiError ? e.message : 'Could not hear that. Try again, or type instead.');
    } finally {
      setListening(false);
    }
  };

  return (
    <div className="space-y-2">
      {r && (
        <div className="class-note rounded-md bg-[#fff6f2] px-3 py-2 ring-1 ring-[#b8322a]/20" aria-live="polite">
          <p className="pen-red text-[1.05rem]">{r.result === 'right' ? '✓ ' : r.result === 'partly' ? '½ ' : ''}{r.praise}</p>
          {r.hint && <p className="pen-red text-[1rem]">{r.result === 'partly' ? 'Almost! ' : ''}{r.hint}</p>}
          {r.reveal && <p className="pen-red text-[1rem]">Let us read this together. {r.reveal}</p>}
          {!r.done && <p className="text-sm text-ink-soft">Try once more below.</p>}
        </div>
      )}
      {s.viva === 'asking' && q && (
        <>
          <div className="class-notebook !min-h-0">
            <p className="pen-red text-[1rem] leading-8">Q{s.vivaIndex + 1}. {q.question}</p>
            <label htmlFor="viva-answer" className="sr-only">My answer</label>
            <textarea id="viva-answer" className="ink-student !min-h-[6rem]" rows={3} maxLength={600} value={s.vivaDraft}
              placeholder="My answer…" onChange={(e) => setVivaDraft(e.target.value)} disabled={s.vivaBusy} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => (rec ? void stopMic() : void startMic())} disabled={s.vivaBusy || listening}
              className="ghost-button inline-flex min-h-11 items-center gap-1.5">
              {listening ? <Loader2 className="h-4 w-4 animate-spin" /> : rec ? <Square className="h-4 w-4 text-[#b8322a]" /> : micLocked ? <Lock className="h-4 w-4 text-pencil" /> : <Mic className="h-4 w-4" />}
              {rec ? 'Stop' : `Speak · ${rupees(priceOf('voice_input'))}`}
            </button>
            <button type="button" onClick={() => void answerViva()} disabled={s.vivaBusy || !!rec || s.vivaDraft.trim().length < 2}
              className="ink-button inline-flex min-h-11 items-center gap-1.5">
              {s.vivaBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : locked ? <Lock className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {s.vivaBusy ? `${currentTeacher(s).title} is listening…` : `Answer · ${rupees(priceOf(task))}`}
            </button>
          </div>
          {(micError || s.vivaError) && <p className="text-sm text-[#9b3a2a]">{micError ?? s.vivaError}</p>}
        </>
      )}
    </div>
  );
}

function Notebook({ topic }: { topic: ClassTopic }) {
  const s = useStore(classroom);
  const w = useStore(wallet);
  const entry = s.entries[topic.id];
  const editing = s.fixing;
  const setEditing = (v: boolean) => classroom.set({ fixing: v });
  const [rec, setRec] = useState<Recording | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const marked = !!s.result && !editing;
  // A guided step or a question is open: that is the only thing to answer on this page.
  const answering = !!s.guide || s.viva === 'asking' || s.viva === 'summary';
  const tooShort = s.draft.trim().length < MIN_EXPLANATION;
  const dictLocked = isLocked(w, 'class_dictate');
  const checkTask = s.muted ? 'class_check' : 'class_check_voice';
  const checkLocked = isLocked(w, checkTask);

  const startMic = async () => {
    setMicError(null);
    if (!hasCredits('class_dictate', 'speak your explanation')) return;
    try {
      const r = await startRecording('en', () => void stopMic(r), 'class');
      setRec(r);
      touch();
      classroom.set({ dictating: true });
    } catch {
      setMicError('Could not use the microphone. Allow it in your browser, or type instead.');
    }
  };
  const stopMic = async (r: Recording | null = rec) => {
    if (!r) return;
    setRec(null);
    try {
      const out = await r.stop();
      if (out?.transcript) { appendDictation(out.transcript); setEditing(true); }
    } catch (e) {
      setMicError(e instanceof ApiError ? e.message : 'Could not hear that. Try again, or type instead.');
    } finally {
      classroom.set({ dictating: false });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">{topic.title}</h2>
        <span className="flex items-center gap-1.5">
          <span className="class-dots" aria-label={`Best: ${entry?.best_dots ?? 0} of 4 dots`}>{dotString(entry?.best_dots ?? 0)}</span>
          {entry?.starred_at && <Star className="h-4 w-4 fill-[#e9b93c] text-[#c48f1c]" aria-label="Fair copy done" />}
        </span>
      </div>

      {answering && (
        <section aria-label={s.guide ? 'Step by step' : 'Questions'} className="space-y-2 rounded-xl bg-[#fffaf0] p-3 ring-1 ring-ink/10">
          {(s.viva === 'asking' || s.viva === 'summary') && <VivaPanel />}
          {s.guide && <GuidePanel />}
        </section>
      )}

      {entry?.fair_text && (
        <div role="tablist" aria-label="Copy" className="flex gap-1.5">
          {(['rough', 'fair'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={s.view === v} onClick={() => classroom.set({ view: v })}
              className={clsx('rounded-full px-3 py-1 text-sm', s.view === v ? 'bg-[var(--class)] text-[#fdf8ea]' : 'bg-ink/[0.05] text-ink-soft hover:text-ink')}>
              {v === 'rough' ? 'Rough copy' : 'Fair copy ⭐'}
            </button>
          ))}
        </div>
      )}

      {s.view === 'fair' && entry?.fair_text ? (
        <div className="class-notebook">
          <div className="absolute right-3 top-2"><span className="gold-star"><Star className="h-5 w-5 fill-current" /></span></div>
          <p className="ink-student pr-12">{entry.fair_text}</p>
        </div>
      ) : answering ? (
        // ONE task on the page at a time (owner 2026-12-02: two Speak / Answer rows on one page confused him): while a
        // guided step or a question is open, the explanation is read-only here, with no buttons of its own.
        <div className="class-notebook !min-h-0">
          <p className="pen-red text-[1rem] leading-8">My explanation so far</p>
          {marked ? <MarkedCopy /> : s.draft.trim()
            ? <p className="ink-student whitespace-pre-wrap">{s.draft}</p>
            : <p className="ink-student opacity-60">{s.guide ? 'Each right answer is added here, one idea at a time.' : 'Your explanation will stay here.'}</p>}
        </div>
      ) : (
        <>
          <div className="class-notebook">
            {marked ? <MarkedCopy /> : (
              <>
                <label htmlFor="class-draft" className="sr-only">Your explanation</label>
                <textarea
                  id="class-draft"
                  className="ink-student"
                  rows={7}
                  maxLength={MAX_EXPLANATION}
                  value={s.draft}
                  placeholder="Explain it here, as if you are teaching your class…"
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={s.checking}
                />
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-faint">
            <span>{s.draft.trim() ? (tooShort ? `Write at least ${MIN_EXPLANATION} letters.` : 'Draft saved on this device ✓') : 'Type, or tap Speak.'}</span>
            <span>{s.draft.length}/{MAX_EXPLANATION}</span>
          </div>

          {marked ? (
            // Owner 2026-12-01: after Bindu's marks the student must always see what is next, not only fix / rewrite.
            <div className="space-y-2">
              <p className="pen-red text-[1.05rem]">
                {s.result && s.result.dots === 4 ? 'Full marks! Look at the board: shall we talk a little more, or move on?' : 'Your turn! Fix what I marked and check again, or move on.'}
              </p>
              <div className="flex flex-wrap gap-2">
                {s.result && s.result.dots < 4 && (
                  <>
                    {canGuide(s) && (
                      <button type="button" className="ink-button inline-flex items-center gap-1.5" onClick={() => void startGuide()}>
                        <ArrowRight className="h-4 w-4" /> Guide me one idea at a time
                      </button>
                    )}
                    <button type="button" className="ghost-button inline-flex items-center gap-1.5" onClick={() => startFixing()}>
                      <Pencil className="h-4 w-4" /> Fix my explanation
                    </button>
                    <button type="button" className="ghost-button inline-flex items-center gap-1.5" onClick={() => startFixing(true)}>
                      <RotateCcw className="h-4 w-4" /> Write it again
                    </button>
                  </>
                )}
                <NextPartButton />
                <button type="button" className="ghost-button inline-flex items-center gap-1.5" onClick={finishClass}>
                  <DoorOpen className="h-4 w-4" /> I’m done for today
                </button>
              </div>
            </div>
          ) : (
            <>
              <fieldset className="space-y-1.5">
                <legend className="text-sm text-ink-soft">How sure are you about your explanation?</legend>
                <div className="flex gap-1.5">
                  {FACES.map((f) => (
                    <button key={f.n} type="button" aria-pressed={s.confidence === f.n} aria-label={f.label} title={f.label}
                      onClick={() => setConfidence(f.n)}
                      className={clsx('grid h-11 w-11 place-items-center rounded-full text-2xl transition', s.confidence === f.n ? 'bg-[#fbe6a2] ring-2 ring-[#d9b24c]' : 'bg-ink/[0.04] hover:bg-ink/[0.08]')}>
                      {f.face}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (rec ? void stopMic() : void startMic())}
                  disabled={s.checking || (s.dictating && !rec)}
                  className="ghost-button inline-flex min-h-11 items-center gap-1.5"
                  aria-label={rec ? 'Stop speaking' : `Speak (${rupees(priceOf('class_dictate'))}, up to 30 seconds)`}
                >
                  {s.dictating && !rec ? <Loader2 className="h-4 w-4 animate-spin" /> : rec ? <Square className="h-4 w-4 text-[#b8322a]" /> : dictLocked ? <Lock className="h-4 w-4 text-pencil" /> : <Mic className="h-4 w-4" />}
                  {rec ? 'Stop' : `Speak · ${rupees(priceOf('class_dictate'))}`}
                </button>
                {/* ONE check button (owner 2026-12-01): with Bindu's voice; when Bindu is muted it checks without voice
                    and costs less (class_check), so nobody pays for a voice they cannot hear. */}
                <button
                  type="button"
                  onClick={() => void check(!s.muted).then(() => setEditing(false))}
                  disabled={tooShort || s.checking || !!rec}
                  className="ink-button inline-flex min-h-11 items-center gap-1.5"
                >
                  {s.checking ? <Loader2 className="h-4 w-4 animate-spin" /> : checkLocked ? <Lock className="h-4 w-4" /> : s.muted ? <BookOpen className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  {s.checking ? `${currentTeacher(s).title} is checking…` : `Check with ${currentTeacher(s).title} · ${rupees(priceOf(checkTask))}`}
                </button>
                {s.muted && !s.checking && (
                  <span className="text-sm text-ink-faint">
                    {currentTeacher(s).title} is muted: {currentTeacher(s).pronoun} will write {currentTeacher(s).pronoun === 'he' ? 'his' : 'her'} feedback without speaking.
                  </span>
                )}
              </div>
              {micError && <p className="text-sm text-[#9b3a2a]">{micError}</p>}
              {s.checkError && <p className="text-sm text-[#9b3a2a]">{s.checkError}</p>}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** The checked explanation: one notebook line per sentence, Bindu's marks in the margin, her notes in red. */
/**
 * A new section = a new notebook page (owner 2026-12-02): the page turns in (forward or back, like a real book) and the
 * page starts at the top, instead of a long scroll. Reduced motion: no turn.
 */
function PageTurn({ id, children }: { id: string; children: React.ReactNode }) {
  const turn = useStore(turnStore);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.closest('.page-scroll')?.scrollTo({ top: 0 });
  }, [id]);
  return <div ref={ref} key={id} className={turn.dir === 'back' ? 'page-turn-back' : 'page-turn-fwd'}>{children}</div>;
}

/** ◀ ▶ in the notebook: go back to earlier sections or on to the next open one (with a page turn). */
function SectionArrows() {
  const s = useStore(classroom);
  const { prev, next } = sectionNeighbours(s);
  const busy = s.checking || s.vivaBusy || s.doubtBusy;
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" disabled={!prev || busy} onClick={() => prev && void browseSection(prev.id, 'back')}
        title={prev ? `Back to ${prev.title}` : 'This is the first section'} aria-label="Previous section"
        className="grid h-8 w-8 place-items-center rounded-full text-ink-soft ring-1 ring-ink/15 hover:bg-ink/[0.05] hover:text-ink disabled:opacity-35">
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button type="button" disabled={!next || busy} onClick={() => next && void browseSection(next.id, 'fwd')}
        title={next ? `On to ${next.title}` : 'The next section opens when you have learned this one'} aria-label="Next section"
        className="grid h-8 w-8 place-items-center rounded-full text-ink-soft ring-1 ring-ink/15 hover:bg-ink/[0.05] hover:text-ink disabled:opacity-35">
        <ChevronRight className="h-4 w-4" />
      </button>
    </span>
  );
}

/**
 * The notebook while Bindu teaches a part (owner 2026-12-02): her chalk notes copied into the student's notebook, then
 * "What I understood" (with her red-pen marks after the check: no dots, no marks), then her reply to the last answer.
 */
function LessonNotebook({ topic }: { topic: ClassTopic }) {
  const s = useStore(classroom);
  const e = s.entries[topic.id];
  const notes = (topic.board ?? []).slice(0, s.boardShown);
  const r = s.vivaReply;
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-2xl text-ink">{topic.title}</h2>
        <span className="flex items-center gap-2">
          {e?.learned_at && <span className="gold-star" aria-label="Learned"><Star className="h-5 w-5 fill-current" /></span>}
          <SectionArrows />
        </span>
      </div>
      <div className="class-notebook">
        <p className="pen-red text-[1rem] leading-8">{currentTeacher(s).title}’s notes</p>
        {notes.length ? notes.map((n, i) => <p key={i} className="ink-student class-note">• {n}</p>)
          : <p className="ink-student opacity-60">Listen to {currentTeacher(s).title}: the notes appear here.</p>}
        {(s.lessonStep !== 'teach' && s.lessonStep !== 'doubts') && (
          <>
            <p className="pen-red mt-2 text-[1rem] leading-8">What I understood</p>
            {s.result ? <MarkedCopy hideDots /> : s.draft.trim()
              ? <p className="ink-student">{s.draft}</p>
              : <p className="ink-student opacity-60">{s.checking ? `${currentTeacher(s).title} is reading…` : `Tell ${currentTeacher(s).title} on the board: your words will appear here.`}</p>}
          </>
        )}
      </div>
      {r && (s.lessonStep === 'questions' || s.lessonStep === 'q3' || s.lessonStep === 'reteach' || s.lessonStep === 'done') && (
        <div className="class-note rounded-md bg-[#fff6f2] px-3 py-2 ring-1 ring-[#b8322a]/20" aria-live="polite">
          <p className="pen-red text-[1.05rem]">{r.result === 'right' ? '✓ ' : ''}{r.praise}</p>
          {r.hint && <p className="pen-red text-[1rem]">{r.result === 'partly' ? 'Almost! ' : ''}{r.hint}</p>}
          {r.reveal && <p className="pen-red text-[1rem]">Let us read this together. {r.reveal}</p>}
        </div>
      )}
    </div>
  );
}

function MarkedCopy({ hideDots = false }: { hideDots?: boolean }) {
  const s = useStore(classroom);
  const r = s.result!;
  const sentences = sentencesOf(s.draft);
  const visible = r.marks.slice(0, s.shown);
  const bySentence = new Map<number, ClassMark[]>();
  const loose: ClassMark[] = [];
  for (const m of visible) {
    const i = m.status === 'missing' ? -1 : sentenceIndexOf(sentences, m.studentQuote);
    if (i < 0) loose.push(m); else bySentence.set(i, [...(bySentence.get(i) ?? []), m]);
  }
  const all = r.marks.length;
  return (
    <div aria-live="polite">
      {sentences.map((line, i) => {
        const marks = bySentence.get(i) ?? [];
        const worst = marks.find((m) => m.status === 'wrong') ?? marks[0];
        return (
          <div key={i} className="relative">
            {worst && <span className="class-mark" aria-label={worst.status === 'wrong' ? 'Check this' : 'Correct'}>{MARK[worst.status]}</span>}
            <p className="ink-student">{line}</p>
            {marks.map((m) => <MarkNote key={m.id} m={m} />)}
          </div>
        );
      })}
      {/* Points read from the textbook (missed twice) keep their own line; the other missing ideas share ONE line
          ("2 ideas are missing. Look at NCERT p. 2."), so the same page is never written twice. */}
      {loose.filter((m) => m.reveal || m.status !== 'missing').map((m) => (
        <div key={m.id} className="relative">
          <span className="class-mark" aria-label="Missing">{MARK[m.status]}</span>
          <MarkNote m={m} />
        </div>
      ))}
      {(() => {
        // Each missing idea with its own clue ("What do you see when magnesium burns?") gets its own "+" line; only the
        // plain "Something is missing" notes are merged, so the same line is never written twice.
        const gaps = loose.filter((m) => m.status === 'missing' && !m.reveal);
        const withClue = gaps.filter((m) => m.nudge && !m.nudge.startsWith('Something is missing'));
        const plain = gaps.filter((m) => !withClue.includes(m));
        const pages = [...new Set(plain.map((m) => m.page))].join(' and ');
        return (
          <>
            {withClue.map((m) => (
              <div key={m.id} className="relative">
                <span className="class-mark" aria-label="Missing">+</span>
                <MarkNote m={m} />
              </div>
            ))}
            {plain.length === 1 && <div className="relative"><span className="class-mark" aria-label="Missing">+</span><MarkNote m={plain[0]} /></div>}
            {plain.length > 1 && (
              <div className="relative">
                <span className="class-mark" aria-label="Missing">+</span>
                <p className="pen-red class-note pl-2 text-[1rem] leading-8">{plain.length} more ideas are missing here. Look at NCERT {pages}.</p>
              </div>
            )}
          </>
        );
      })()}
      {s.shown >= all && !hideDots && (
        <div className="class-note mt-2 flex items-center gap-3">
          <span className="class-dots text-lg">{dotString(r.dots)}</span>
          {r.dots === 4 && <span className="gold-star" aria-label="Gold star"><Star className="h-5 w-5 fill-current" /></span>}
          {r.dots === 4 && <span className="pen-red">Copied into your fair copy!</span>}
        </div>
      )}
    </div>
  );
}

function MarkNote({ m }: { m: ClassMark }) {
  const text = m.reveal ?? m.hint ?? m.nudge;
  if (!text) return null;
  return <p className="pen-red class-note pl-2 text-[1rem] leading-8">{text}</p>;
}

/** Signed out: a sample page from a student's notebook, marked the way Bindu marks it (Chemistry 1.2.1). */
function SampleNotebook() {
  return (
    <div className="space-y-3">
      <h2 className="font-display text-2xl text-ink">Your notebook after a lesson</h2>
      <p className="text-ink-soft">A sample from Chapter 1, 1.2.1 Combination Reaction:</p>
      <div className="class-notebook">
        <p className="pen-red text-[1rem] leading-8">Bindu’s notes</p>
        <p className="ink-student">• Two or more reactants → one product</p>
        <p className="ink-student">• Quick lime + water → slaked lime + heat</p>
        <p className="pen-red mt-2 text-[1rem] leading-8">What I understood</p>
        <div className="relative">
          <span className="class-mark">◯?</span>
          <p className="ink-student">A combination reaction is when one reactant breaks down into two or more products.</p>
          <p className="pen-red pl-2 leading-8">If you mix flour and water and get one dough, how many things did you start with?</p>
        </div>
        <div className="relative">
          <span className="class-mark">✓</span>
          <p className="ink-student">For example, quick lime reacts with water and gives slaked lime.</p>
        </div>
        <div className="relative">
          <span className="class-mark">+</span>
          <p className="pen-red pl-2 leading-8">Something is missing here. Look at NCERT pp. 7-8.</p>
        </div>
      </div>
      <p className="text-sm text-ink-faint">Each new section’s lesson: {rupees(priceOf('class_teach'))}, once (hearing it again is free). Speaking to your teacher: a doubt {rupees(200)}, what you understood {rupees(300)}, each question {rupees(200)}, an exam answer marked {rupees(400)}.</p>
    </div>
  );
}
