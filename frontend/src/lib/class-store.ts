'use client';

// Bindu's Class (owner 2026-12-01): the student explains an NCERT topic "to the class"; Bindu marks it and guides.
// Topics + key points: class_key_points (read-only). The student's rough / fair copies: class_entries (read + delete
// own; written only by the class-check Edge Function). Drafts live in this browser until a check saves them.
// Bindu's greeting / question voices are pre-recorded public files (free); the check's voice comes from class-check.
import { api, ApiError, fetchChapters, type AnswerReply, type Chapter, type ClassCheckReply, type StepReply, type Subject } from './api';
import { createStore } from './store';
import { supabase } from './supabase';
import { onStudentChange, studentGen } from './student-switch';
import { explainerUrl } from './explainers';
import { hasCredits, isLocked, priceOf, wallet } from './wallet-store';
import { HEAD_TEACHER, teacherForSubject, type Teacher, type TeacherId } from './class-teachers';
import { chapterTests, testOffer } from './chapter-test-store';
import { mockExams } from './mock-exam-store';

export interface ClassTopic {
  id: string; chapter_id: string; section_no: string; title: string; sort: number;
  clues?: { id: string; clue: string }[] | null;
  /** Bindu TEACHES this part (made offline, checked, read by the owner, recorded at class/l/<section>.mp3). */
  lesson?: string | null;
  /** "Let me explain it another way." with a new everyday example (class/r/<section>.mp3). */
  reteach?: string | null;
  /** 3-5 chalk notes written on the board while she teaches. */
  board?: string[] | null;
}
export interface ClassEntry {
  topic_id: string; rough_text: string; fair_text: string | null; dots: number; best_dots: number; starred_at: string | null;
  /** Checks + finished guided walks (the next part opens at 4 dots or after 2 tries). */
  attempts: number;
  /** Chapter lessons: the part was learned (questions right, or after the re-teach). Opens the next part, gold star. */
  learned_at?: string | null;
  learned_how?: 'first' | 'reteach' | null;
}
export interface ChapterLines { chapter_id: string; intro: string; recap: string }
/** greet -> suggest (today's chapter) -> pick (chapters) -> map (a chapter's parts) -> explain (one part) -> chapterEnd. */
export type Stage = 'greet' | 'recall' | 'suggest' | 'pick' | 'map' | 'explain' | 'chapterEnd' | 'exam';

export const MIN_EXPLANATION = 20;
export const MAX_EXPLANATION = 1500;

export const classroom = createStore({
  loaded: false,
  loading: false,
  error: null as string | null,
  chapters: [] as Chapter[],
  topics: [] as ClassTopic[],
  entries: {} as Record<string, ClassEntry>,
  /** Sections whose lesson is paid (class_lesson_paid, owner 2026-12-04: Rs 2 once per section). */
  paidLessons: [] as string[],
  stage: 'greet' as Stage,
  firstVisit: false,
  pickSubject: 'chemistry' as Subject,
  topicId: null as string | null,
  draft: '',
  confidence: null as number | null,
  checking: false,
  dictating: false,
  result: null as ClassCheckReply | null,
  /** How many marks are on the page so far (they appear one by one while Bindu speaks). */
  shown: 0,
  speaking: false,
  muted: false,
  /** Voice speed (owner 2026-12-02): 0.85 slow, 1 normal, 1.15 fast. Browser playback, pitch kept; saved per device. */
  rate: 1,
  /** Quick recall before today's lesson (spaced review of learned sections). */
  recall: [] as RecallItem[],
  recallIndex: 0,
  recallRight: 0,
  checkError: null as string | null,
  view: 'rough' as 'rough' | 'fair',
  /** "Go deeper" round after 4 dots, and the end of the class (owner 2026-12-01: Bindu is never silent). */
  viva: 'off' as VivaPhase,
  vivaQuestions: [] as VivaQuestion[],
  vivaIndex: 0,
  vivaDraft: '',
  vivaBusy: false,
  vivaListening: false,
  vivaReply: null as AnswerReply | null,
  vivaRight: 0,
  vivaError: null as string | null,
  /** Topics explained in this class (for Bindu's goodbye). */
  classTopics: [] as string[],
  /** An unfinished class from an earlier visit (owner 2026-12-01): Bindu asks "continue, or start a new class?". */
  resume: null as ClassTopic | null,
  /** Chapter lessons: the exact step to continue at (owner 2026-12-02: "Stop here", continue later where we stopped). */
  resumeAt: null as SavedStep | null,
  /** A section opened with the ◀ ▶ arrows (owner 2026-12-02): shown quietly, the teacher starts only on "Start this section". */
  ready: false,
  /** The saved notebook (old work) is opened only when the student asks. */
  showNotebook: false,
  /** The student is fixing a checked explanation (the marked view is replaced by the editable page). */
  fixing: false,
  /** "Class talk": the to-and-fro between Bindu and the student (owner 2026-12-01: never silent until they stop). */
  talk: [] as TalkLine[],
  /** First name from the bookplate (for Bindu's lines). */
  name: 'friend',
  /** Step-by-step guiding (owner 2026-12-01): Bindu walks the topic one idea at a time. */
  guide: null as null | { pointId: string; clue: string; step: number; total: number; tryNo: number },
  guideDraft: '',
  guideBusy: false,
  guideReply: null as StepReply | null,
  guideError: null as string | null,
  /** Chapter lessons (owner 2026-12-02): the chapter Bindu is teaching, part by part in book order. */
  chapterId: null as string | null,
  chapterLines: {} as Record<string, ChapterLines>,
  /** The part Bindu wants to start but one check cannot be paid yet (the place is saved; a top-up continues it). */
  door: null as string | null,
  /** The exact step to continue at after the top-up (a lesson stopped part-way); null = the start of the part. */
  doorAt: null as SavedStep | null,
  /** The part was already explained with 4 dots: Bindu asks "again, or skip to the next part?". */
  already: false,
  /** Chapter lessons (owner 2026-12-02): where we are in a part Bindu teaches. null = the older "explain it" flow. */
  lessonStep: null as LessonStep | null,
  /** How many chalk notes are on the board (they appear while Bindu speaks). */
  boardShown: 0,
  /** The lesson could not be heard (muted / not recorded / blocked): it is shown on the board to read. */
  readLesson: false,
  doubtBusy: false,
  doubtError: null as string | null,
  /** The "what I understood" text came from speaking (priced as a spoken answer on the server, after a real Dictate). */
  spokenDraft: false,
});
/** teach -> doubts -> understood -> questions -> (reteach -> q3) -> done; paused = credits short before a paid step. */
export type LessonStep = 'teach' | 'doubts' | 'understood' | 'paused' | 'questions' | 'reteach' | 'q3' | 'done' | 'stopped';
/** The saved place inside a section: the step, and for questions which one and how many were right. */
export interface SavedStep { step: LessonStep; qIndex: number; qRight: number }

export type VivaPhase = 'off' | 'offer' | 'asking' | 'summary' | 'finished';
/** who 'bindu' = the teacher's side of the talk; `teacher` = which teacher said it (Bindu, Arjun or Tulsi). */
export interface TalkLine { id: number; who: 'bindu' | 'student'; text: string; teacher?: TeacherId }
export interface VivaQuestion { id: string; position: number; question: string }

// ---------------------------------------------------------------------------
// Device memory (per student): drafts, last chapter, mute, first visit
// ---------------------------------------------------------------------------
let uid = '';
/** The signed-in student of this class ('' = none), for lib/civic-nudge.ts. */
export const classUid = () => uid;
const key = (k: string) => `vv-class:${uid}:${k}`;
function readLocal(k: string): string | null {
  try { return localStorage.getItem(key(k)); } catch { return null; }
}
function writeLocal(k: string, v: string | null) {
  try { if (v === null) localStorage.removeItem(key(k)); else localStorage.setItem(key(k), v); } catch { /* storage blocked */ }
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------
let pendingMap: string | null = null;
/** Open a chapter's map now, or as soon as the class has loaded (used from the Exam Hall before going to /class). */
export function openChapterMapSoon(chapterId: string) {
  if (classroom.get().loaded) openChapterMap(chapterId); else pendingMap = chapterId;
}

export async function loadClass(userId: string, force = false): Promise<void> {
  const s = classroom.get();
  if ((s.loaded || s.loading) && !force && uid === userId) return;
  // Another student on this device (shared devices): nothing of the last one stays on screen, not even while loading
  // or when loading fails: the class goes back to its empty start, and so does the Exam corner.
  if (uid !== userId) {
    classroom.reset();
    examStore.reset();
  }
  uid = userId;
  classroom.set({ loading: true, error: null, muted: readLocal('muted') === '1', rate: Number(readLocal('rate')) || 1 });
  try {
    const db = supabase();
    const [chapters, topics, entries, lines] = await Promise.all([
      fetchChapters(),
      db.from('class_key_points').select('id, chapter_id, section_no, title, sort, clues, lesson, reteach, board').order('sort').limit(400),
      db.from('class_entries').select('topic_id, rough_text, fair_text, dots, best_dots, starred_at, attempts, learned_at, learned_how').limit(400),
      db.from('class_chapters').select('chapter_id, intro, recap').limit(50),
    ]);
    const paid = await db.from('class_lesson_paid').select('topic_id').limit(400);
    const paidLessons = paid.error ? [] : ((paid.data as { topic_id: string }[] | null) ?? []).map((r) => r.topic_id);
    if (uid !== userId) return; // another student signed in while this loaded: drop it
    if (topics.error || entries.error) throw new Error('load');
    const byTopic: Record<string, ClassEntry> = {};
    for (const e of (entries.data as ClassEntry[] | null) ?? []) byTopic[e.topic_id] = e;
    // Chapter intro / recap lines are optional: without them Bindu uses plain lines built from the titles.
    const chapterLines: Record<string, ChapterLines> = {};
    for (const l of (lines.data as ChapterLines[] | null) ?? []) chapterLines[l.chapter_id] = l;
    const firstVisit = readLocal('visited') !== '1';
    // The last class on this device: offer to continue it if it was not finished (and is less than 7 days old).
    let resumeId: string | null = null;
    let resumeAt: SavedStep | null = null;
    try {
      const last = JSON.parse(readLocal('class') ?? 'null') as { topicId: string; at: number; finished: boolean; step?: SavedStep } | null;
      if (last && !last.finished && Date.now() - last.at < 7 * 86400_000) resumeId = last.topicId;
      // Only offer "continue" when there is real work to continue (a saved entry, a draft, or a stopped lesson step).
      const hasDraft = resumeId ? !!(readLocal(`draft:${resumeId}`) ?? '').trim() : false;
      const hasEntry = resumeId ? ((entries.data as ClassEntry[] | null) ?? []).some((x) => x.topic_id === resumeId) : false;
      resumeAt = resumeId && last?.step ? last.step : null;
      if (!hasDraft && !hasEntry && !resumeAt) resumeId = null;
    } catch { /* ignore a broken value */ }
    writeLocal('visited', '1');
    classroom.set({
      loaded: true, loading: false, chapters, topics: (topics.data as ClassTopic[] | null) ?? [], entries: byTopic, chapterLines, paidLessons,
      firstVisit, stage: 'greet', showNotebook: false, classTopics: [], talk: [], door: null, already: false,
      resume: ((topics.data as ClassTopic[] | null) ?? []).find((t) => t.id === resumeId) ?? null,
      resumeAt,
    });
    // A chapter asked for from another page (Exam Hall: 'Revise it in the Online Class') opens once the class is loaded.
    if (pendingMap) { const id = pendingMap; pendingMap = null; openChapterMap(id); }
  } catch {
    if (uid !== userId) return;
    classroom.set({ loading: false, error: 'Could not open the classroom. Check your connection and try again.' });
  }
}

export function chapterOf(topic: ClassTopic | undefined, chapters: Chapter[]): Chapter | undefined {
  return topic ? chapters.find((c) => c.id === topic.chapter_id) : undefined;
}

/** The chapter used last (or the first chapter in book order), then its first topic without 4 dots. */
export function suggestedTopic(s = classroom.get()): ClassTopic | null {
  if (!s.topics.length) return null;
  const last = readLocal('chapter');
  const inBookOrder = [...s.chapters].sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  const order = last ? [last, ...inBookOrder.map((c) => c.id).filter((id) => id !== last)] : inBookOrder.map((c) => c.id);
  for (const chapterId of order) {
    const next = s.topics.filter((t) => t.chapter_id === chapterId).find((t) => (s.entries[t.id]?.best_dots ?? 0) < 4);
    if (next) return next;
  }
  return s.topics[0];
}

// ---------------------------------------------------------------------------
// Greeting, suggestion, question (free: pre-recorded voices)
// ---------------------------------------------------------------------------
export function partOfDay(now = new Date()): 'morning' | 'afternoon' | 'evening' {
  // India time (UTC + 5:30), whatever the device clock zone is.
  const h = (now.getUTCHours() + 5 + Math.floor((now.getUTCMinutes() + 30) / 60)) % 24;
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

let voice: HTMLAudioElement | null = null;
/** Bumped by every stop: a greeting still loading when the student moves on (or leaves the page) never starts. */
let voiceGen = 0;
export function stopVoice() {
  voiceGen += 1;
  voice?.pause();
  voice = null;
  classroom.set({ speaking: false });
}
/** Play a voice (URL or data URL). Missing files and blocked autoplay are ignored: the chalk shows the words. */
/** Resolves true when the voice played to the end; false when muted, missing, blocked or stopped. */
export function playVoice(src: string, onTime?: (fraction: number) => void): Promise<boolean> {
  stopVoice();
  if (classroom.get().muted || testOpen()) return Promise.resolve(false);
  const a = new Audio(src);
  a.playbackRate = classroom.get().rate;
  a.preservesPitch = true;
  voice = a;
  return new Promise((resolve) => {
    const finish = (ok: boolean) => { if (voice === a) classroom.set({ speaking: false }); resolve(ok); };
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    a.ontimeupdate = () => { if (onTime && a.duration) onTime(a.currentTime / a.duration); };
    classroom.set({ speaking: true });
    a.play().catch(() => finish(false));
  });
}

export function greetVoice(firstVisit: boolean) {
  return explainerUrl(firstVisit ? 'class/welcome.mp3' : `class/greet-${partOfDay()}.mp3`);
}
export const questionVoice = (t: ClassTopic) => explainerUrl(`class/q/${t.section_no}.mp3`);

/**
 * Bindu greets the student BY NAME ("Good evening, Priya! ..."). The first time for each name + time of day + kind
 * of greeting the server makes it (free for the student); this browser keeps it in Cache Storage and replays it after
 * that. Any failure (offline, limit reached) falls back to the shared "Good evening, class!" recording.
 */
export async function playGreeting(firstVisit: boolean, firstName: string): Promise<void> {
  if (classroom.get().muted) return;
  const gen = voiceGen;
  const part = partOfDay();
  const key = `${window.location.origin}/__vv-greet/${uid}/${part}/${firstVisit ? 'welcome' : 'hello'}/${encodeURIComponent(firstName)}`;
  try {
    const cache = 'caches' in window ? await caches.open('vv-class-greet-3') : null;
    let blob = cache ? await (await cache.match(key))?.blob() : undefined;
    if (!blob) {
      const r = await api.classGreet(firstVisit);
      const bytes = Uint8Array.from(atob(r.audioBase64), (c) => c.charCodeAt(0));
      blob = new Blob([bytes], { type: r.mime });
      if (cache && r.part === part) await cache.put(key, new Response(blob, { headers: { 'Content-Type': r.mime } }));
    }
    if (gen !== voiceGen) return; // stopped while loading ("Let's begin!", left the page)
    const src = URL.createObjectURL(blob);
    await playVoice(src);
    URL.revokeObjectURL(src);
  } catch {
    if (gen === voiceGen) await playVoice(greetVoice(firstVisit));
  }
}

export const RATES = [0.85, 1, 1.15] as const;
/** Slow -> normal -> fast -> slow; applies to the voice playing now too. */
export function cycleRate() {
  const cur = classroom.get().rate;
  const next = RATES[(RATES.findIndex((r) => r === cur) + 1) % RATES.length] ?? 1;
  writeLocal('rate', next === 1 ? null : String(next));
  if (voice) voice.playbackRate = next;
  classroom.set({ rate: next });
}

export function setMuted(muted: boolean) {
  writeLocal('muted', muted ? '1' : null);
  if (muted) stopVoice();
  classroom.set({ muted });
}

export function goTo(stage: Stage) {
  classroom.set({ stage });
}

// ---------------------------------------------------------------------------
// Class talk + gentle nudges (owner 2026-12-01: a real to-and-fro, never silent until the student stops)
// Research (Rowe's "wait time": 3-5 s or more helps; expert tutors cue, they do not tell): Bindu waits while the student
// works (typing / speaking reset the clock), nudges with a cue after ~40 s of no activity, once more ~60 s later, then
// waits quietly. Her fixed lines are free pre-recorded voices (explainers/class/*.mp3).
// ---------------------------------------------------------------------------
let talkId = 0;
export function say(who: 'bindu' | 'student', text: string) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return;
  const line: TalkLine = { id: ++talkId, who, text: t, ...(who === 'bindu' ? { teacher: currentTeacher().id } : {}) };
  classroom.set({ talk: [...classroom.get().talk, line].slice(-40) });
}

/** The teacher of the chapter on the board (Bindu when no chapter is open: she is the head of the class). */
export function currentTeacher(s = classroom.get()): Teacher {
  const c = s.chapters.find((x) => x.id === s.chapterId);
  return c ? teacherForSubject(c.subject_code) : HEAD_TEACHER;
}
export function setStudentName(name: string) {
  classroom.set({ name });
}
/** A recorded line in the current teacher's voice (Bindu's in class/, Arjun's / Tulsi's in class/t/<id>/). The
 *  goodbye stays Bindu's: she is the head of the class. */
const clip = (name: string) => {
  const t = currentTeacher();
  return explainerUrl(name === 'finish' || t.id === HEAD_TEACHER.id ? `class/${name}.mp3` : `class/t/${t.id}/${name}.mp3`);
};
export const NUDGE_1 = 'Take your time, I am here. If you are stuck, look at the board or your NCERT book, and tell me when you are ready.';
export const NUDGE_2 = 'Still thinking? That is fine! You can keep going, try another section, or finish the class for today.';
const FIRST_WAIT_MS = 40_000;
const SECOND_WAIT_MS = 60_000;
let idleTimer: number | undefined;
let nudges = 0;
function scheduleNudge(ms: number) {
  if (typeof window === 'undefined') return;
  if (idleTimer !== undefined) window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(nudge, ms);
}
/** Bindu has handed the turn to the student: start waiting. */
export function armIdle() {
  nudges = 0;
  scheduleNudge(FIRST_WAIT_MS);
}
/** The student is doing something (typing, speaking, tapping): wait again from now. */
export function touch() {
  if (idleTimer === undefined) return;
  scheduleNudge(nudges === 0 ? FIRST_WAIT_MS : SECOND_WAIT_MS);
}
export function clearIdle() {
  if (idleTimer !== undefined) window.clearTimeout(idleTimer);
  idleTimer = undefined;
}
// Owner 2026-12-08: during a before / after-class check the teacher said "Take your time ... tell me when you are
// ready" (the class's idle nudge kept running under the check screen). A check is closed book and quiet: while it (or
// its result / review) is open no teacher voice plays and no nudge fires; when it closes the teacher waits again.
// A mock board exam paper (2026-12-09) is quiet in the same way.
// Owner 2026-12-15: closing a mock paper in the Exam Hall re-armed the class nudges, so 'Still thinking? ... finish the
// class for today' played on the AI Tutor page. Nudges belong to the Online Class page only.
const inClass = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/class');
const testOpen = () => chapterTests.get().phase !== 'idle' || mockExams.get().phase !== 'idle';
let testWasOpen = false;
const onTestChange = () => {
  const open = testOpen();
  if (open === testWasOpen) return;
  testWasOpen = open;
  if (open) { stopVoice(); clearIdle(); } else if (inClass()) armIdle();
};
chapterTests.subscribe(onTestChange);
mockExams.subscribe(onTestChange);

function nudge() {
  idleTimer = undefined;
  if (!inClass()) return; // left the Online Class: no teacher voice on other pages
  if (testOpen()) { scheduleNudge(FIRST_WAIT_MS); return; }
  const s = classroom.get();
  if (document.hidden || s.checking || s.vivaBusy || s.dictating || s.speaking || s.viva === 'finished') {
    scheduleNudge(15_000); // not now: try again a little later
    return;
  }
  nudges += 1;
  if (nudges === 1) {
    say('bindu', NUDGE_1);
    void playVoice(clip('nudge1'));
    scheduleNudge(SECOND_WAIT_MS);
  } else {
    say('bindu', NUDGE_2);
    void playVoice(clip('nudge2'));
  }
}

/** Bindu's question for a topic (a heading that is already a question is asked as it is). */
export function askLine(firstName: string, t: ClassTopic): string {
  const name = t.title.replace(/^\d+(\.\d+)*\s+/, '');
  return name.endsWith('?')
    ? `${firstName}, tell the class: ${name[0].toLowerCase()}${name.slice(1)} Use your own words.`
    : `${firstName}, please explain ${name.toLowerCase()} to the class, in your own words.`;
}

/** Opening of the class: Bindu's greeting goes into the talk, then she waits for the student. */
export async function startClassTalk(firstVisit: boolean, firstName: string) {
  const s = classroom.get();
  setStudentName(firstName);
  const hello = `Good ${partOfDay()}, ${firstName}! Welcome to the VigyanVerse Online Class! We teach you section by section, and then you tell us what you understood.`;
  say('bindu', s.resume
    ? `${hello} Last time we were on ${s.resume.title.replace(/^\d+(\.\d+)*\s+/, '')}. Shall we continue, or start a new class?`
    : hello);
  await playGreeting(firstVisit, firstName);
  armIdle();
}

/** Bindu's line for today's chapter: "start Chapter 12 ..." or "continue Chapter 12 ... from 12.2 ...". */
export function suggestLine(s = classroom.get()): string {
  const id = suggestedChapter(s);
  const c = s.chapters.find((x) => x.id === id);
  if (!id || !c) return 'Pick a chapter you would like to learn today.';
  const part = resumePart(id, s);
  const fresh = chapterProgress(id, s).done === 0 && !chapterParts(id, s).some((t) => s.entries[t.id]);
  return fresh || !part
    ? `Shall we start Chapter ${c.number}, ${c.title_en}, today?`
    : `Shall we continue Chapter ${c.number}, ${c.title_en}, from ${plainTitle(part)}?`;
}

/** "Let's begin!": Bindu suggests today's chapter (owner 2026-12-02: a class is a chapter, part by part). */
export async function beginClass() {
  stopVoice(); // the greeting stops the moment the student says "Let's begin!"
  say('student', 'Let’s begin!');
  if (await beginWithRecall()) return;
  const id = suggestedChapter();
  goTo(id ? 'suggest' : 'pick');
  say('bindu', suggestLine());
  armIdle();
}

export function chooseFromPicker(topicId: string) {
  const t = classroom.get().topics.find((x) => x.id === topicId);
  if (t) say('student', `Let’s do ${t.title.replace(/^\d+(\.\d+)*\s+/, '')}.`);
  chooseTopic(topicId);
}

export function chooseTopic(topicId: string, opts: { silent?: boolean; noAsk?: boolean } = {}) {
  const s = classroom.get();
  const topic = s.topics.find((t) => t.id === topicId);
  if (!topic) return;
  writeLocal('chapter', topic.chapter_id);
  writeLocal('class', JSON.stringify({ topicId, chapterId: topic.chapter_id, at: Date.now(), finished: false }));
  const draft = readLocal(`draft:${topicId}`) ?? s.entries[topicId]?.rough_text ?? '';
  classroom.set({
    topicId, chapterId: topic.chapter_id, door: null, doorAt: null, already: false,
    stage: 'explain', draft, result: null, shown: 0, confidence: null, checkError: null,
    viva: 'off', vivaReply: null, vivaError: null, vivaDraft: '', fixing: false,
    guide: null, guideDraft: '', guideReply: null, guideError: null,
    view: 'rough', lessonStep: null, boardShown: 0, doubtBusy: false, doubtError: null, spokenDraft: false, ready: false,
  });
  if (opts.noAsk) return;
  say('bindu', askLine(s.name, topic));
  if (!opts.silent) void playVoice(questionVoice(topic)).then(armIdle);
}

export function setDraft(text: string) {
  const s = classroom.get();
  const draft = text.slice(0, MAX_EXPLANATION);
  classroom.set({ draft, result: null, shown: 0 });
  if (s.topicId) writeLocal(`draft:${s.topicId}`, draft || null);
  touch();
}

export function setConfidence(c: number) {
  touch();
  classroom.set({ confidence: c });
}

// ---------------------------------------------------------------------------
// Speak (Sarvam Dictate through voice-transcribe, purpose 'class'), Check (class-check)
// ---------------------------------------------------------------------------
export function appendDictation(text: string) {
  const cur = classroom.get().draft.trimEnd();
  setDraft(cur ? `${cur} ${text.trim()}` : text.trim());
}

export async function check(voiceOn: boolean): Promise<void> {
  const s = classroom.get();
  const topic = s.topics.find((t) => t.id === s.topicId);
  const explanation = s.draft.trim();
  if (!topic || explanation.length < MIN_EXPLANATION || s.checking) return;
  const lesson = s.lessonStep === 'understood';
  const spoken = lesson && s.spokenDraft && voiceOn;
  const task = voiceOn ? (spoken ? 'class_understood_voice' : 'class_check_voice') : 'class_check';
  if (!hasCredits(task, voiceOn ? `have ${currentTeacher().title} check and speak the feedback` : `have ${currentTeacher().title} check your explanation`)) return;
  stopVoice();
  clearIdle();
  classroom.set({ checking: true, checkError: null, result: null, shown: 0, fixing: false });
  say('student', `${lesson ? 'What I understood' : 'Here is my explanation'}: “${explanation.length > 110 ? `${explanation.slice(0, 110).trimEnd()}…` : explanation}”`);
  say('bindu', 'Hmm, let me see what you wrote…');
  void playVoice(clip('letmesee')); // fills the few seconds of checking, like a teacher reading
  try {
    const r = await api.classCheck({ topicId: topic.id, explanation, confidence: s.confidence ?? undefined, voice: voiceOn && !s.muted, spoken });
    const entry: ClassEntry = {
      topic_id: topic.id, rough_text: explanation, fair_text: r.fairCopy, dots: r.dots, best_dots: r.bestDots,
      starred_at: r.starred ? (s.entries[topic.id]?.starred_at ?? new Date().toISOString()) : null,
      attempts: (s.entries[topic.id]?.attempts ?? 0) + 1,
    };
    writeLocal(`draft:${topic.id}`, null);
    const classTopics = classroom.get().classTopics.includes(topic.id) ? classroom.get().classTopics : [...classroom.get().classTopics, topic.id];
    classroom.set({ checking: false, result: r, entries: { ...classroom.get().entries, [topic.id]: entry }, classTopics, viva: 'off' });
    say('bindu', [r.nice, r.improve].filter(Boolean).join(' '));
    await revealMarks(r);
    if (classroom.get().topicId !== topic.id) return;
    // Chapter lessons: no marks talk; Bindu's feedback, then the two questions.
    if (lesson) { classroom.set({ fixing: false }); await startLessonQuestions(); return; }
    // Bindu never goes silent: full marks -> "talk a little more, or next topic?"; else -> "your turn".
    if (r.dots === 4) {
      classroom.set({ viva: 'offer' });
      say('bindu', `Excellent, ${s.name}! Shall we talk a little more about it? I’ll ask you 3 easy questions: no marks, just to make you more confident. Or we can move to the next section.`);
      await playVoice(clip('deeper')); // silent when muted (playVoice checks)
    } else {
      say('bindu', `Your turn, ${s.name}! Fix what I marked in red and show me again. Or, if you like, we can move to the next section.`);
    }
    armIdle();
  } catch (e) {
    classroom.set({ checking: false, checkError: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    say('bindu', 'Oh, my pen stopped working for a moment. Please tap Check once more.');
  }
}

/** Marks appear one by one: in step with Bindu's voice when she speaks, else every 0.7 s. */
function revealMarks(r: ClassCheckReply): Promise<void> {
  const total = r.marks.length;
  if (r.audio && !classroom.get().muted) {
    classroom.set({ shown: 1 });
    return playVoice(`data:${r.audio.mime};base64,${r.audio.audioBase64}`, (f) => {
      const n = Math.min(total, Math.floor(f * (total + 1)) + 1);
      if (n > classroom.get().shown) classroom.set({ shown: n });
    }).then(() => classroom.set({ shown: total }));
  }
  return new Promise((resolve) => {
    let n = 0;
    const step = () => {
      n += 1;
      classroom.set({ shown: n });
      if (n < total) window.setTimeout(step, 700); else resolve();
    };
    step();
  });
}

// ---------------------------------------------------------------------------
// "Go deeper" round, next topic, finish class (owner 2026-12-01)
// ---------------------------------------------------------------------------
const audioSrc = (a: { audioBase64: string; mime: string } | null) => (a ? `data:${a.mime};base64,${a.audioBase64}` : null);

/**
 * End of the "a little more" chat (owner 2026-12-01: NOT an exam, it builds confidence): no score, only what the
 * student answered by themselves and what we worked out together. Mirrors agents/class-answer.ts roundSummary.
 */
export function roundSummary(right: number, total: number, name: string | null): string {
  const who = name ? `, ${name}` : '';
  const together = total - right;
  if (together === 0) return `Brilliant${who}! You answered every question by yourself.`;
  if (right === 0) return `Well done for trying${who}! We worked out all ${total} together. Read this section once more and you will know them well.`;
  return `Well done${who}! You answered ${right} by yourself, and we worked out ${together} together.`;
}

export async function startViva(): Promise<void> {
  const s = classroom.get();
  if (!s.topicId || s.vivaBusy) return;
  stopVoice();
  clearIdle();
  say('student', 'Yes, let’s talk!');
  classroom.set({ vivaBusy: true, vivaError: null });
  const { data, error } = await supabase().from('class_questions').select('id, position, question')
    .eq('topic_id', s.topicId).order('position');
  const questions = (data as VivaQuestion[] | null) ?? [];
  if (error || questions.length === 0) {
    classroom.set({ vivaBusy: false, vivaError: 'Questions for this topic are not ready yet. Let us try the next section!' });
    say('bindu', 'Oh! My questions for this section are not ready yet. Shall we move to the next section?');
    armIdle();
    return;
  }
  classroom.set({ viva: 'asking', vivaQuestions: questions, vivaIndex: 0, vivaDraft: '', vivaReply: null, vivaRight: 0, vivaBusy: false });
  say('bindu', `Wonderful! Here comes the first question. ${questions[0].question}`);
  await playVoice(clip('firstq'));
  await askAloud(questions[0].id);
  armIdle();
}

async function askAloud(questionId: string) {
  if (classroom.get().muted) return;
  try {
    const r = await api.classAsk(questionId);
    const src = audioSrc(r.audio);
    if (src && classroom.get().vivaQuestions[classroom.get().vivaIndex]?.id === questionId) await playVoice(src);
  } catch { /* the chalkboard shows the question */ }
}

export function setVivaDraft(text: string) {
  classroom.set({ vivaDraft: text.slice(0, 600), vivaError: null });
  touch();
}

export async function answerViva(): Promise<void> {
  const s = classroom.get();
  const q = s.vivaQuestions[s.vivaIndex];
  const answer = s.vivaDraft.trim();
  if (!q || answer.length < 2 || s.vivaBusy) return;
  const voiceOn = !s.muted;
  if (!hasCredits(voiceOn ? 'class_answer_voice' : 'class_answer', `answer ${currentTeacher().title}’s question`)) return;
  stopVoice();
  clearIdle();
  say('student', answer);
  classroom.set({ vivaBusy: true, vivaError: null });
  try {
    // Chapter lessons ask questions 1-2, then (after a re-teach) question 3: no "next question" past those.
    const lastPosition = s.lessonStep === 'questions' ? 2 : s.lessonStep === 'q3' ? 3 : undefined;
    const r = await api.classAnswer({ questionId: q.id, answer, voice: voiceOn, lastPosition });
    // A question counts as right when it was answered right (on the first or second try).
    const right = s.vivaRight + (r.result === 'right' ? 1 : 0);
    const reply = [r.praise, r.hint ? `${r.result === 'partly' ? 'Almost! ' : ''}${r.hint}` : '', r.reveal ? `Let us read this together. ${r.reveal}` : ''].filter(Boolean).join(' ');
    if (lastPosition !== undefined) {
      // The lesson's own round: Bindu's reply, then the next question, or the class leader decides what comes next.
      const nextQ = r.done && r.next ? r.next : null;
      classroom.set({ vivaBusy: false, vivaReply: r, vivaRight: right, vivaDraft: '', ...(nextQ ? { vivaIndex: s.vivaIndex + 1 } : {}) });
      say('bindu', nextQ ? `${reply} Next question: ${nextQ.question}` : r.done ? reply : `${reply} Try once more.`);
      const src = audioSrc(r.audio);
      if (src) await playVoice(src);
      if (r.done && !nextQ) await lessonRoundDone(right); else armIdle();
      return;
    }
    if (r.done && r.next) {
      classroom.set({ vivaBusy: false, vivaReply: r, vivaRight: right, vivaIndex: s.vivaIndex + 1, vivaDraft: '' });
      say('bindu', `${reply} Next question: ${r.next.question}`);
    } else if (r.done) {
      classroom.set({ vivaBusy: false, vivaReply: r, vivaRight: right, viva: 'summary', vivaDraft: '' });
      const next = nextTopic();
      say('bindu', `${reply} ${roundSummary(right, s.vivaQuestions.length, s.name)} ${next ? `Shall we do the next section, ${next.title.replace(/^\d+(\.\d+)*\s+/, '')}? Or finish the class for today?` : 'That was the last section of this chapter. Shall we finish the chapter together?'}`);
    } else {
      classroom.set({ vivaBusy: false, vivaReply: r });
      say('bindu', `${reply} Try once more.`);
    }
    const src = audioSrc(r.audio);
    if (src) await playVoice(src);
    armIdle();
  } catch (e) {
    classroom.set({ vivaBusy: false, vivaError: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    say('bindu', 'Sorry, I did not catch that. Please send your answer once more.');
  }
}

// ---------------------------------------------------------------------------
// Chapter lessons (owner 2026-12-02): pick a chapter; Bindu teaches it part by part in book order, like live teaching.
// The next part opens when this part has 4 dots or after 2 tries (checks / finished guided walks), so nobody skips
// without trying and nobody is stuck. Parts done earlier stay open. Bindu's chapter intro, bridge into each part and
// recap are made once offline and recorded (free); before each part she checks that one check can be paid.
// ---------------------------------------------------------------------------
export const PAUSE_LINE = 'Let us pause here. Your place is saved. Top up your credits, and we will continue right from here.';
export const ALREADY_LINE = 'You already explained this one very well. Shall we explain it again, or skip to the next section?';
export const NOTYET_LINE = 'That is okay, we can come back to it later. Let us move on!';
export const NEXTPART_LINE = 'Well done! On to the next section.';
export const LOCKED_LINE = 'Let us finish this section first. When you have learned it, or tried it twice with me, the next section opens.';
const TRIES_TO_MOVE_ON = 2;

export const plainTitle = (t: { title: string }) => t.title.replace(/^\d+(\.\d+)*\s+/, '');

/** A chapter's parts in book order. */
export function chapterParts(chapterId: string | null, s = classroom.get()): ClassTopic[] {
  return chapterId ? s.topics.filter((t) => t.chapter_id === chapterId).sort((a, b) => a.sort - b.sort) : [];
}
export const isDone = (e: ClassEntry | undefined) => !!e && (e.best_dots === 4 || !!e.learned_at);
/** This part lets the student move on: 4 dots, or 2 honest tries. */
export const passed = (e: ClassEntry | undefined) => !!e && (isDone(e) || e.attempts >= TRIES_TO_MOVE_ON);

/** Open = the first part, a part worked on before, or the part after one that is passed. */
export function isOpen(topic: ClassTopic, s = classroom.get()): boolean {
  const parts = chapterParts(topic.chapter_id, s);
  const i = parts.findIndex((t) => t.id === topic.id);
  if (i <= 0 || s.entries[topic.id]) return true;
  return passed(s.entries[parts[i - 1].id]);
}

export function chapterProgress(chapterId: string, s = classroom.get()): { done: number; total: number } {
  const parts = chapterParts(chapterId, s);
  return { done: parts.filter((t) => isDone(s.entries[t.id])).length, total: parts.length };
}

export const PRECHECK_LINE = 'Before the lesson, please take the before-class check. It is free, and guessing is fine! Then we start.';

/**
 * The before-class check comes FIRST (owner 2026-12-09: no skipping it). While the chapter still offers it (bank ready,
 * nothing learned yet, not taken), no lesson of the chapter starts: every way in (start, continue, lesson path, arrows,
 * next chapter, resume) is sent back to the chapter board, where the check waits. Unknown / not-ready banks never block.
 */
export function needsPreCheck(chapterId: string, s = classroom.get()): boolean {
  const { done, total } = chapterProgress(chapterId, s);
  const offer = testOffer(chapterId, done, total);
  return offer === 'pre' || offer === 'pre_resume';
}
function sendToPreCheck(chapterId: string) {
  stopVoice();
  clearIdle();
  // Board first, so the line is tagged with this chapter's teacher (currentTeacher reads chapterId).
  classroom.set({ stage: 'map', chapterId, door: null, already: false, resume: null });
  say('bindu', PRECHECK_LINE);
  armIdle();
}

/** Where a chapter continues: the first open part without 4 dots (or the first part when all are done). */
export function resumePart(chapterId: string, s = classroom.get()): ClassTopic | null {
  const parts = chapterParts(chapterId, s);
  return parts.find((t) => !isDone(s.entries[t.id]) && isOpen(t, s)) ?? parts[0] ?? null;
}

/** Today's chapter: the one used last if it still has work, else the first chapter (book order) with work left. */
export function suggestedChapter(s = classroom.get()): string | null {
  const withParts = [...s.chapters].filter((c) => chapterParts(c.id, s).length).sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  const last = readLocal('chapter');
  const unfinished = (id: string) => { const p = chapterProgress(id, s); return p.done < p.total; };
  if (last && withParts.some((c) => c.id === last) && unfinished(last)) return last;
  return withParts.find((c) => unfinished(c.id))?.id ?? withParts[0]?.id ?? null;
}

/** The part after the current one in this chapter (null at the end of the chapter). */
export function nextTopic(): ClassTopic | null {
  const s = classroom.get();
  const cur = s.topics.find((t) => t.id === s.topicId);
  if (!cur) return null;
  const parts = chapterParts(cur.chapter_id, s);
  return parts[parts.findIndex((t) => t.id === cur.id) + 1] ?? null;
}

/** May the student move on from the current part? (The lock: 4 dots or 2 tries; parts done before stay open.) */
export function canMoveOn(s = classroom.get()): boolean {
  if (!s.topicId) return true;
  const next = nextTopic();
  return passed(s.entries[s.topicId]) || (!!next && !!s.entries[next.id]);
}

/** One step of the class = one check (with Bindu's voice unless she is muted). */
export function stepPrice(muted = classroom.get().muted): number {
  return priceOf(muted ? 'class_check' : 'class_check_voice');
}
/** How many checks the balance pays for (null = balance unknown: the server decides, nothing is blocked). */
export function checksLeft(muted = classroom.get().muted): number | null {
  const b = wallet.get().balancePaise;
  const p = stepPrice(muted);
  return b === null || p <= 0 ? null : Math.floor(b / p);
}

/**
 * The credits gate (owner 2026-12-04: "when credits are low, the Online Class must be locked like every other feature;
 * even if it can run, it must be blocked"). A section is only started, continued or replayed when the balance pays
 * one check with the teacher PLUS the section's lesson when it is not paid yet (Rs 2 once, `lessonPrice`); else the
 * teacher pauses with the place saved (PauseBoard: Top up / continue).
 * Unknown balance never locks (the server decides), like everywhere else.
 */
export function cannotPayCheck(t?: ClassTopic | null): boolean {
  const b = wallet.get().balancePaise;
  return b !== null && b < stepPrice() + lessonPrice(t);
}
/** The same gate for the screen (pass the wallet store so the lock icons follow the balance). */
export function classLocked(w: { balancePaise: number | null }, muted = classroom.get().muted, t?: ClassTopic | null): boolean {
  return isLocked(w, muted ? 'class_check' : 'class_check_voice') || (w.balancePaise !== null && w.balancePaise < stepPrice(muted) + lessonPrice(t));
}
/** What the section's lesson still costs: Rs 2 once (owner 2026-12-04); 0 when paid, worked on before, or no lesson. */
export function lessonPrice(t?: ClassTopic | null, s = classroom.get()): number {
  if (!t?.lesson || s.paidLessons.includes(t.id) || s.entries[t.id]) return 0;
  return priceOf('class_teach');
}
/** Pay the section's lesson before it plays (free when already paid). False = paused (no credits) or a failed call. */
async function payLesson(t: ClassTopic): Promise<boolean> {
  if (lessonPrice(t) === 0) return true;
  try {
    await api.classTeach(t.id);
    classroom.set({ paidLessons: [...classroom.get().paidLessons, t.id] });
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'no_credits') { await pauseAtDoor(t); return false; }
    say('bindu', 'Sorry, the class could not start just now. Please tap Start again in a moment.');
    armIdle();
    return false;
  }
}

/** The teacher pauses before `t` (free recorded line); the place is saved on the device; a top-up continues it. */
async function pauseAtDoor(t: ClassTopic, at: SavedStep | null = null) {
  stopVoice();
  clearIdle();
  writeLocal('chapter', t.chapter_id);
  writeLocal('class', JSON.stringify({ topicId: t.id, chapterId: t.chapter_id, at: Date.now(), finished: false, ...(at ? { step: at } : {}) }));
  classroom.set({ door: t.id, doorAt: at, chapterId: t.chapter_id, stage: 'map', topicId: null, viva: 'off', guide: null, already: false, lessonStep: null, resumeAt: null, ready: false });
  say('bindu', PAUSE_LINE);
  await playVoice(clip('pause'));
}

const chapterNo = (chapterId: string) => classroom.get().chapters.find((c) => c.id === chapterId)?.number;
const lessonVoice = (t: ClassTopic, kind: 'l' | 'r') => explainerUrl(`class/${kind}/${t.section_no}.mp3`);
const chapterVoice = (chapterId: string, part: 'intro' | 'recap') => explainerUrl(`class/ch/${chapterNo(chapterId)}-${part}.mp3`);

function introLine(chapterId: string): string {
  const c = classroom.get().chapters.find((x) => x.id === chapterId);
  const n = chapterParts(chapterId).length;
  return classroom.get().chapterLines[chapterId]?.intro
    ?? `Today we are learning ${c?.title_en ?? 'this chapter'}. It has ${n === 1 ? 'one section' : `${n} sections`}, and I will teach you each section, one by one. After each section, you tell me what you understood.`;
}
function bridgeLine(t: ClassTopic): string {
  return `Now, let us look at ${plainTitle(t)}. Get ready to explain it to the class in your own words!`;
}

/** Plays voices one after another while the class is still on `topicId` (the student may move on mid-way). */
async function playWhileOn(topicId: string, srcs: string[]) {
  for (const src of srcs) {
    if (classroom.get().topicId !== topicId && classroom.get().door !== topicId) return;
    await playVoice(src);
  }
}

/** The chapter list (subject tabs) and a chapter's map of parts. */
/** The chapter list; with a subject (the board's subject buttons) it opens on that subject and its teacher speaks. */
export function openChapters(subject?: Subject) {
  stopVoice();
  const ch = classroom.get().chapters.find((c) => c.id === (classroom.get().chapterId ?? suggestedChapter()));
  const pick = subject ?? (ch?.subject_code as Subject | undefined);
  classroom.set({ stage: 'pick', door: null, already: false, lessonStep: null, ...(pick ? { pickSubject: pick } : {}) });
  if (subject) {
    const t = teacherForSubject(subject);
    say('student', `I want to learn ${t.subject} today.`);
    // Spoken by the subject's own teacher: the chapter list is not a chapter yet, so the line is tagged by hand.
    classroom.set({ talk: [...classroom.get().talk, { id: Date.now(), who: 'bindu' as const, teacher: t.id, text: `Wonderful! I am ${t.title}. Pick a ${t.subject} chapter on the right, and I will teach it to you section by section.` }].slice(-40) });
    void playVoice(explainerUrl(`class/t/${t.id}/hello.mp3`));
  }
  armIdle();
}
export function openChapterMap(chapterId: string) {
  stopVoice();
  const c = classroom.get().chapters.find((x) => x.id === chapterId);
  if (c) say('student', `Let’s look at Chapter ${c.number}, ${c.title_en}.`);
  classroom.set({ stage: 'map', chapterId, door: null, already: false });
  armIdle();
}

/**
 * Bindu starts a part: (lead line) -> (chapter intro) -> bridge into the part -> "please explain ... to the class".
 * First the door check: if one check cannot be paid, she pauses with the place saved (free recorded line).
 */
export async function startPart(topicId: string, opts: { intro?: boolean; lead?: 'nextpart' | 'notyet' | 'moveon' } = {}) {
  const s = classroom.get();
  const t = s.topics.find((x) => x.id === topicId);
  if (!t) return;
  stopVoice();
  clearIdle();
  // The before-class check first (owner 2026-12-09), before anything is paid or played.
  if (needsPreCheck(t.chapter_id, s)) { sendToPreCheck(t.chapter_id); return; }
  // Credits gate first (owner 2026-12-04): no lesson either when the lesson + one check cannot be paid.
  if (cannotPayCheck(t)) { await pauseAtDoor(t); return; }
  // The teacher TEACHES first when the part has a lesson (recorded, Rs 2 once per section: paid before anything plays).
  if (t.lesson) {
    if (!(await payLesson(t))) return;
    chooseTopic(topicId, { noAsk: true });
    // Show the TEACHING board at once (owner 2026-12-02): while the hello + chapter intro play, the board must not flash
    // the old "Explain: ... / Guide me step by step" screen (that is only for parts without a lesson).
    classroom.set({ lessonStep: 'teach', boardShown: 0, readLesson: false });
    const voices: string[] = [];
    if (opts.lead === 'nextpart') { say('bindu', NEXTPART_LINE); voices.push(clip('nextpart')); }
    if (opts.lead === 'notyet') { say('bindu', NOTYET_LINE); voices.push(clip('notyet')); }
    if (opts.lead === 'moveon') { say('bindu', 'Great, let us move on!'); voices.push(clip('moveon')); }
    if (opts.intro) {
      // The chapter's teacher introduces themself first ("Hello! I am Arjun, your Physics teacher ...").
      const teacher = currentTeacher();
      say('bindu', `Hello! I am ${teacher.name}, your ${teacher.subject} teacher. Let us begin.`);
      voices.push(explainerUrl(`class/t/${teacher.id}/hello.mp3`));
      say('bindu', introLine(t.chapter_id));
      voices.push(chapterVoice(t.chapter_id, 'intro'));
    }
    await playWhileOn(topicId, voices);
    if (classroom.get().topicId === topicId) await teach(t, 'l');
    return;
  }
  chooseTopic(topicId, { noAsk: true });
  const lines: string[] = [];
  const voices: string[] = [];
  if (opts.lead === 'nextpart') { say('bindu', NEXTPART_LINE); voices.push(clip('nextpart')); }
  if (opts.lead === 'notyet') { say('bindu', NOTYET_LINE); voices.push(clip('notyet')); }
  if (opts.lead === 'moveon') { say('bindu', 'Great, let us move on!'); voices.push(clip('moveon')); }
  if (opts.intro) { lines.push(introLine(t.chapter_id)); voices.push(chapterVoice(t.chapter_id, 'intro')); }
  lines.push(bridgeLine(t));
  lines.push(askLine(s.name, t));
  voices.push(questionVoice(t));
  for (const l of lines) say('bindu', l);
  await playWhileOn(topicId, voices.filter(Boolean));
  if (classroom.get().topicId === topicId) armIdle();
}

/** "Start the chapter" / "Continue from ...": the intro is said only when the chapter starts from its first part. */
export async function startChapter(chapterId: string, fromTopicId?: string) {
  const part = (fromTopicId ? classroom.get().topics.find((t) => t.id === fromTopicId) : null) ?? resumePart(chapterId);
  if (!part) return;
  const first = chapterParts(chapterId)[0];
  say('student', part.id === first?.id ? 'Let’s start the chapter!' : `Let’s continue from ${plainTitle(part)}.`);
  await startPart(part.id, { intro: part.id === first?.id });
}

/** A part on the map: open -> Bindu starts it; locked -> she says how it opens (free, nothing is charged). */
export async function tapPart(topicId: string) {
  const t = classroom.get().topics.find((x) => x.id === topicId);
  if (!t) return;
  if (!isOpen(t)) { say('bindu', LOCKED_LINE); armIdle(); return; }
  say('student', `Let’s do ${plainTitle(t)}.`);
  await startPart(topicId);
}

/** After a top-up: continue exactly where Bindu paused. */
export async function resumeAfterPause() {
  const s = classroom.get();
  const id = s.door;
  if (!id) return;
  say('student', 'I have topped up. Let’s continue!');
  const t = s.topics.find((x) => x.id === id);
  if (t?.lesson && s.doorAt) { await resumeLessonAt(t, s.doorAt, { welcome: false }); return; }
  await startPart(id);
}

/** "Next part, please": the lock, a part already starred, the end of the chapter. */
export async function goNextTopic() {
  turnStore.set({ dir: 'fwd' });
  const s = classroom.get();
  stopVoice();
  clearIdle();
  if (!canMoveOn(s)) { say('student', 'Next section, please.'); say('bindu', LOCKED_LINE); armIdle(); return; }
  const cur = s.topics.find((t) => t.id === s.topicId);
  const t = nextTopic();
  say('student', t ? 'Next section, please.' : 'Let’s finish the chapter.');
  classroom.set({ viva: 'off', vivaReply: null });
  if (!t) { await endChapter(); return; }
  const lead = isDone(cur ? s.entries[cur.id] : undefined) ? 'nextpart' : 'notyet';
  if (isDone(s.entries[t.id])) {
    // Already explained with 4 dots: never skipped silently; Bindu asks.
    chooseTopic(t.id, { noAsk: true });
    classroom.set({ already: true, view: s.entries[t.id]?.fair_text ? 'fair' : 'rough' });
    say('bindu', ALREADY_LINE);
    await playVoice(clip('already'));
    armIdle();
    return;
  }
  await startPart(t.id, { lead });
}

/** "Yes, let's explain it again" on a part that is already starred. */
export async function explainAgain() {
  const s = classroom.get();
  const t = s.topics.find((x) => x.id === s.topicId);
  if (!t) return;
  say('student', 'Yes, let’s explain it again!');
  classroom.set({ already: false, view: 'rough' });
  await startPart(t.id);
}

/** The end of a chapter: Bindu's recap (recorded) and an honest count of the parts with all four dots. */
export async function endChapter() {
  const s = classroom.get();
  const chapterId = s.chapterId;
  if (!chapterId) return;
  const c = s.chapters.find((x) => x.id === chapterId);
  const { done, total } = chapterProgress(chapterId);
  const recap = s.chapterLines[chapterId]?.recap
    ?? `We have finished ${c?.title_en ?? 'this chapter'}! You listened, asked, and told me what you understood in every section. That is how real learning happens. Read your notebook once more before your next class.`;
  writeLocal('class', JSON.stringify({ topicId: s.topicId, chapterId, at: Date.now(), finished: true }));
  classroom.set({ stage: 'chapterEnd', viva: 'off', guide: null, already: false, resume: null });
  say('bindu', recap);
  say('bindu', done === total
    ? `You learned all ${total} sections. Brilliant, ${s.name}! Shall we start the next chapter, or finish for today?`
    : `You learned ${done} of ${total} sections. The others are waiting for you on the lesson path. Shall we start the next chapter, or finish for today?`);
  await playVoice(chapterVoice(chapterId, 'recap'));
  armIdle();
}

/** The next chapter of the same subject (book order), or null after the last one. */
export function nextChapter(s = classroom.get()): string | null {
  const c = s.chapters.find((x) => x.id === s.chapterId);
  if (!c) return null;
  const same = s.chapters.filter((x) => x.subject_code === c.subject_code && chapterParts(x.id, s).length)
    .sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  return same[same.findIndex((x) => x.id === c.id) + 1]?.id ?? null;
}
export async function goNextChapter() {
  const id = nextChapter();
  if (!id) return;
  say('student', 'Next chapter, please!');
  await startChapter(id);
}

export function finishClass() {
  stopVoice();
  clearIdle();
  const s = classroom.get();
  say('student', 'I’m done for today.');
  const n = s.classTopics.length;
  say('bindu', `Great class today, ${s.name}! You worked on ${n} section${n === 1 ? "" : "s"} today. Your notebook keeps everything. See you next time!`);
  // The place is kept: next time Bindu suggests this chapter from the section where the student stopped; inside a
  // lesson the exact step is saved and "Yes, let's continue!" goes straight back to it.
  if (s.topicId && s.lessonStep && s.lessonStep !== 'done') saveLessonPlace();
  else if (s.topicId) writeLocal('class', JSON.stringify({ topicId: s.topicId, chapterId: s.chapterId, at: Date.now(), finished: true }));
  classroom.set({ viva: 'finished', stage: 'explain', resume: null, door: null, already: false, guide: null, lessonStep: null });
  void playVoice(clip('finish'));
}

/** A fresh class: a clean page, old topics only in "My notebook" (owner 2026-12-01). */
export function newClass() {
  writeLocal('class', null);
  stopVoice();
  say('student', 'Let’s start a new class.');
  classroom.set({ viva: 'off', vivaReply: null, classTopics: [], stage: 'suggest', topicId: null, result: null, resume: null, showNotebook: false, door: null, already: false });
  say('bindu', `Lovely! ${suggestLine()}`);
  armIdle();
}

/** "Fix my explanation": back to the editable page. Bindu encourages, then waits while the student writes. */
export function startFixing(clear = false) {
  stopVoice();
  if (clear) setDraft('');
  say('student', clear ? 'I’ll write it again.' : 'Okay, I’ll fix it.');
  say('bindu', 'Good! Take your time. Fix the red marks, then tap Check again.');
  classroom.set({ fixing: true });
  void playVoice(clip('takeyourtime'));
  armIdle();
}

/**
 * "Yes, let's continue!" picks up where the student stopped (owner 2026-12-01: never ask to explain the same topic
 * again from the start): 4 dots -> "talk a little more, or next topic?"; part-way -> the saved explanation opens to
 * fix; only a draft -> the draft is still there.
 */
export function continueClass() {
  const s = classroom.get();
  const t = s.resume;
  stopVoice();
  say('student', 'Yes, let’s continue!');
  classroom.set({ resume: null });
  if (!t) { goTo('suggest'); armIdle(); return; }
  if (t.lesson && s.resumeAt) { void resumeLessonAt(t, s.resumeAt); return; }
  const name = t.title.replace(/^\d+(\.\d+)*\s+/, '');
  const e = s.entries[t.id];
  // Nothing saved and no draft (e.g. the notebook was cleared): there is nothing to continue, so start the topic.
  if (!e && !(readLocal(`draft:${t.id}`) ?? '').trim()) { chooseTopic(t.id); return; }
  chooseTopic(t.id, { noAsk: true });
  if (e && e.best_dots === 4) {
    classroom.set({ viva: 'offer' });
    say('bindu', `Welcome back! You already explained ${name.toLowerCase()} very well ${dotString(4)}. Shall we talk a little more about it? 3 easy questions, no marks. Or we can move to the next section.`);
    void playVoice(clip('deeper')).then(armIdle);
    return;
  }
  classroom.set({ fixing: true });
  say('bindu', e
    ? `Let us continue! Last time your explanation of ${name.toLowerCase()} got ${dotString(e.dots)}. Your notebook page is open: make it better and tap Check when you are ready.`
    : `Let us continue with ${name.toLowerCase()}. Your draft is still in your notebook. Finish it and tap Check when you are ready.`);
  void playVoice(clip('continue')).then(armIdle);
}

// ---------------------------------------------------------------------------
// Step-by-step guiding (owner 2026-12-01: go through the topic one idea at a time, never stuck)
// ---------------------------------------------------------------------------
/** The ideas still to build: after a check, the ones not explained; before any check, every idea of the topic. */
function openIdeas(s = classroom.get()): { id: string; clue: string }[] {
  const t = s.topics.find((x) => x.id === s.topicId);
  const clues = t?.clues ?? [];
  if (!s.result) return clues;
  const done = new Set(s.result.marks.filter((m) => m.status === 'explained').map((m) => m.id));
  return clues.filter((c) => !done.has(c.id));
}

export function canGuide(s = classroom.get()): boolean {
  return openIdeas(s).length > 0;
}

/** "Guide me step by step": Bindu asks the first open idea's clue (spoken, free). */
export async function startGuide(): Promise<void> {
  const s = classroom.get();
  const ideas = openIdeas(s);
  if (!s.topicId || ideas.length === 0) return;
  stopVoice();
  clearIdle();
  say('student', s.result ? 'Please guide me, one idea at a time.' : 'Can you guide me step by step?');
  const first = ideas[0];
  classroom.set({ guide: { pointId: first.id, clue: first.clue, step: 1, total: ideas.length, tryNo: 1 }, guideDraft: '', guideReply: null, guideError: null, fixing: false, viva: 'off' });
  say('bindu', `Of course! Let us build it together, one idea at a time. ${first.clue}`);
  if (!s.muted) {
    try {
      const r = await api.classClue(s.topicId, first.id);
      const src = audioSrc(r.audio);
      if (src && classroom.get().guide?.pointId === first.id) await playVoice(src);
    } catch { /* the board and the talk show the clue */ }
  }
  armIdle();
}

export function setGuideDraft(text: string) {
  classroom.set({ guideDraft: text.slice(0, 600), guideError: null });
  touch();
}

export function stopGuide() {
  stopVoice();
  say('student', 'I’ll write the rest myself.');
  say('bindu', `Sure! Your notebook page is open. Write the rest and tap Check with ${currentTeacher().title} when you are ready.`);
  classroom.set({ guide: null, guideReply: null, fixing: true });
  armIdle();
}

export async function answerStep(): Promise<void> {
  const s = classroom.get();
  const g = s.guide;
  const answer = s.guideDraft.trim();
  if (!g || !s.topicId || answer.length < 2 || s.guideBusy) return;
  const voiceOn = !s.muted;
  if (!hasCredits(voiceOn ? 'class_answer_voice' : 'class_answer', `answer ${currentTeacher().title}’s question`)) return;
  stopVoice();
  clearIdle();
  say('student', answer);
  classroom.set({ guideBusy: true, guideError: null });
  try {
    const r = await api.classStep({ topicId: s.topicId, pointId: g.pointId, answer, draft: s.draft, tryNo: g.tryNo, voice: voiceOn });
    const topicId = s.topicId;
    const prevEntry = classroom.get().entries[topicId];
    const entries = {
      ...classroom.get().entries,
      [topicId]: {
        topic_id: topicId, rough_text: r.roughText, fair_text: r.fairCopy, dots: r.dots, best_dots: r.bestDots,
        starred_at: r.starred ? (prevEntry?.starred_at ?? new Date().toISOString()) : null,
        // A finished guided walk counts as one try (the server counts it the same way).
        attempts: (prevEntry?.attempts ?? 0) + (r.done && !r.next ? 1 : 0),
      },
    };
    const classTopics = classroom.get().classTopics.includes(topicId) ? classroom.get().classTopics : [...classroom.get().classTopics, topicId];
    writeLocal(`draft:${topicId}`, null);
    // The notebook grows with each right answer (the student's own words, added by the server).
    classroom.set({ guideBusy: false, guideReply: r, draft: r.roughText, entries, classTopics, result: null, shown: 0 });
    say('bindu', r.spoken);
    if (!r.done) {
      classroom.set({ guide: { ...g, tryNo: 2 } });
    } else if (r.next) {
      classroom.set({ guide: { pointId: r.next.pointId, clue: r.next.clue, step: g.step + 1, total: Math.max(g.total, g.step + 1), tryNo: 1 }, guideDraft: '' });
    } else {
      classroom.set({ guide: null, guideDraft: '' });
    }
    const src = audioSrc(r.audio);
    if (src) await playVoice(src);
    if (r.done && !r.next) {
      if (r.complete) {
        classroom.set({ viva: 'offer' });
        say('bindu', `Excellent, ${s.name}! Shall we talk a little more about it? I’ll ask you 3 easy questions: no marks, just to make you more confident. Or we can move to the next section.`);
        await playVoice(clip('deeper'));
      } else {
        classroom.set({ fixing: true });
      }
    }
    armIdle();
  } catch (e) {
    classroom.set({ guideBusy: false, guideError: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    say('bindu', 'Sorry, I did not catch that. Please send your answer once more.');
  }
}

export function openNotebook(open: boolean) {
  classroom.set({ showNotebook: open });
}

export async function replayFeedback() {
  const r = classroom.get().result;
  if (r?.audio) await playVoice(`data:${r.audio.mime};base64,${r.audio.audioBase64}`);
}

export async function deleteEntry(topicId: string): Promise<boolean> {
  const { error } = await supabase().from('class_entries').delete().eq('topic_id', topicId);
  if (error) return false;
  const entries = { ...classroom.get().entries };
  delete entries[topicId];
  writeLocal(`draft:${topicId}`, null);
  classroom.set({ entries, result: null, draft: classroom.get().topicId === topicId ? '' : classroom.get().draft });
  return true;
}

export function dotString(n: number): string {
  return '●'.repeat(Math.max(0, Math.min(4, n))) + '○'.repeat(4 - Math.max(0, Math.min(4, n)));
}

/** Split the explanation into sentences (one notebook line each) for the marked view. */
export function sentencesOf(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]*\s*/g) ?? [text]).map((x) => x.trim()).filter(Boolean);
}

const norm = (t: string) => t.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Index of the sentence that holds the student's quote (or -1). */
export function sentenceIndexOf(sentences: string[], quote: string | null): number {
  if (!quote) return -1;
  const q = norm(quote);
  const i = sentences.findIndex((s) => norm(s).includes(q));
  if (i >= 0) return i;
  // A quote across two sentences: the first sentence that shares its first words.
  const head = q.split(' ').slice(0, 4).join(' ');
  return sentences.findIndex((s) => norm(s).includes(head));
}

// ---------------------------------------------------------------------------
// Bindu TEACHES a part (owner 2026-12-02, an online school; research: Rosenshine "small steps, then check for
// understanding", Bloom's mastery learning "re-teach with a different example, then a different question", Duolingo's
// low-stakes voice calls). The class leader is THIS CODE (a fixed lesson plan, free, testable); AI agents only do the
// language: teach (free, recorded) -> "Any doubts?" (Doubt Solver) -> "What did you understand?" (Listener +
// Understanding Checker) -> 2 questions, no marks (Question Coach) -> both right: learned; else re-teach with a new
// example + 1 more question -> learned together.
// ---------------------------------------------------------------------------
export const DOUBTS_LINE = 'Do you have any doubts? Ask me anything about this section. If it is all clear, just tell me, and we will go on.';
export const UNDERSTOOD_LINE = 'Now tell me, in your own words: what did you understand from this section? Just speak, like you are telling a friend.';
export const QUESTIONS_LINE = 'Very nice! Now two quick questions. No marks, just to see how well it went in.';
export const ONEMORE_LINE = 'Now, one more question.';
export const LEARNED_LINE = 'Wonderful! You have understood this section. Here is your gold star!';
export const LEARNED_TOGETHER_LINE = 'Well done for sticking with it! We learned this section together. Here is your star!';

const lessonTopic = () => { const s = classroom.get(); return s.topics.find((t) => t.id === s.topicId) ?? null; };

/** Bindu speaks the lesson (or the re-teach); the chalk notes appear one by one while she speaks. */
async function teach(t: ClassTopic, kind: 'l' | 'r') {
  const notes = t.board ?? [];
  const text = kind === 'l' ? t.lesson : t.reteach;
  if (!text) return;
  if (!(await payLesson(t))) return;
  classroom.set({ lessonStep: kind === 'l' ? 'teach' : 'reteach', boardShown: classroom.get().muted ? notes.length : 0, readLesson: false });
  say('bindu', text);
  const played = await playVoice(lessonVoice(t, kind), (f) => {
    const n = Math.min(notes.length, Math.floor(f * (notes.length + 0.6)) + 1);
    if (n > classroom.get().boardShown) classroom.set({ boardShown: n });
  });
  if (classroom.get().topicId !== t.id) return;
  classroom.set({ boardShown: notes.length });
  // Muted, voice not recorded yet, or the browser blocked it: the lesson stays on the board to READ, and the student
  // goes on with "I've read it, go on" (owner 2026-12-02: never jump past the teaching).
  if (!played && classroom.get().lessonStep === (kind === 'l' ? 'teach' : 'reteach')) {
    classroom.set({ readLesson: true });
    armIdle();
    return;
  }
  if (kind === 'l') await openDoubts();
  else await askQuestion(3);
}

/** "Say that again, please" (free: the recording). */
export async function replayLesson() {
  const t = lessonTopic();
  if (!t?.lesson) return;
  if (cannotPayCheck(t)) { await pauseAtDoor(t, currentStep()); return; }
  say('student', 'Can you say that again, please?');
  stopVoice();
  clearIdle();
  // After the part is learned: only listen again (no second round of questions).
  if (classroom.get().lessonStep === 'done') { await playVoice(lessonVoice(t, 'l')); armIdle(); return; }
  await teach(t, 'l');
}

async function openDoubts() {
  classroom.set({ lessonStep: 'doubts', doubtError: null });
  say('bindu', DOUBTS_LINE);
  await playVoice(clip('doubts'));
  armIdle();
}

/** A doubt about this part (spoken: voice-transcribe already charged voice_input; Bindu's answer is class_doubt). */
export async function askDoubt(question: string): Promise<void> {
  const s = classroom.get();
  const t = lessonTopic();
  const q = question.trim();
  if (!t || q.length < 3 || s.doubtBusy) return;
  if (!hasCredits('class_doubt', `ask ${currentTeacher().title} a doubt`)) return;
  stopVoice();
  clearIdle();
  say('student', q);
  classroom.set({ doubtBusy: true, doubtError: null });
  try {
    const r = await api.classDoubt({ topicId: t.id, question: q, voice: !s.muted });
    classroom.set({ doubtBusy: false });
    say('bindu', r.spoken);
    const src = audioSrc(r.audio);
    if (src) await playVoice(src);
    armIdle();
  } catch (e) {
    classroom.set({ doubtBusy: false, doubtError: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    say('bindu', 'Sorry, I did not catch that. Please ask me once more.');
  }
}

/** "No doubts" -> "What did you understand?". Credits are checked here (the first paid step); short = a saved pause. */
export async function noDoubts() {
  stopVoice();
  clearIdle();
  say('student', `No more doubts, ${currentTeacher().title}! It is clear.`);
  await openUnderstood();
}

async function openUnderstood() {
  const left = checksLeft();
  if (left !== null && left < 1) {
    classroom.set({ lessonStep: 'paused' });
    say('bindu', PAUSE_LINE);
    await playVoice(clip('pause'));
    return;
  }
  classroom.set({ lessonStep: 'understood', fixing: true, result: null, shown: 0, spokenDraft: false });
  say('bindu', UNDERSTOOD_LINE);
  await playVoice(clip('tellme'));
  armIdle();
}

/** After a top-up (or muting Bindu) the lesson continues at "what did you understand?". */
export async function resumeLesson() {
  say('student', 'I am ready. Let us continue!');
  await openUnderstood();
}

/** Spoken "what I understood" (Dictate) goes straight to Bindu's check. */
export async function understoodSpoken(text: string) {
  appendDictation(text);
  classroom.set({ spokenDraft: true });
  if (classroom.get().draft.trim().length >= MIN_EXPLANATION) await check(!classroom.get().muted);
}

/** After Bindu's feedback on "what I understood": two questions (positions 1, 2). */
async function startLessonQuestions() {
  const t = lessonTopic();
  if (!t) return;
  const { data, error } = await supabase().from('class_questions').select('id, position, question').eq('topic_id', t.id).order('position');
  const questions = (data as VivaQuestion[] | null) ?? [];
  if (error || questions.length < 2) {
    // No questions for this part yet: Bindu moves on (the check already counted as one honest try).
    classroom.set({ lessonStep: 'done', viva: 'off' });
    say('bindu', 'Thank you! Shall we go on to the next section?');
    armIdle();
    return;
  }
  classroom.set({ lessonStep: 'questions', viva: 'asking', vivaQuestions: questions, vivaIndex: 0, vivaDraft: '', vivaReply: null, vivaRight: 0, vivaError: null });
  say('bindu', `${QUESTIONS_LINE} ${questions[0].question}`);
  await playVoice(clip('twoq'));
  await askAloud(questions[0].id);
  armIdle();
}

/** Ask the question at `position` (the 3rd question, after the re-teach). */
async function askQuestion(position: number) {
  const s = classroom.get();
  const i = s.vivaQuestions.findIndex((q) => q.position === position);
  if (i < 0) { await finishLearned(); return; }
  classroom.set({ lessonStep: 'q3', viva: 'asking', vivaIndex: i, vivaDraft: '', vivaReply: null, vivaError: null });
  say('bindu', `${ONEMORE_LINE} ${s.vivaQuestions[i].question}`);
  await playVoice(clip('onemore'));
  await askAloud(s.vivaQuestions[i].id);
  armIdle();
}

/** The questions of a part are done: both right -> learned; else re-teach with a new example, then one more question. */
async function lessonRoundDone(right: number) {
  const s = classroom.get();
  const t = lessonTopic();
  if (!t) return;
  if (s.lessonStep === 'questions' && right < 2 && t.reteach) {
    classroom.set({ viva: 'off' });
    await teach(t, 'r');
    return;
  }
  await finishLearned();
}

async function finishLearned() {
  const t = lessonTopic();
  if (!t) return;
  let how: 'first' | 'reteach' | null = null;
  try { how = (await api.classLearned(t.id)).how; } catch { /* not finished on the server: no star, the part stays open */ }
  const cur = classroom.get().entries[t.id];
  if (how && cur) classroom.set({ entries: { ...classroom.get().entries, [t.id]: { ...cur, learned_at: new Date().toISOString(), learned_how: how } } });
  const classTopics = classroom.get().classTopics.includes(t.id) ? classroom.get().classTopics : [...classroom.get().classTopics, t.id];
  classroom.set({ lessonStep: 'done', viva: 'off', classTopics });
  if (how === 'first') { say('bindu', LEARNED_LINE); await playVoice(clip('learned')); }
  else if (how) { say('bindu', LEARNED_TOGETHER_LINE); await playVoice(clip('learnedtogether')); }
  else say('bindu', 'Thank you! Shall we go on to the next section?');
  armIdle();
}

/** "I got it, go on": stop the lesson voice and go to "Any doubts?" (the notes stay on the board). */
export async function doneListening() {
  const t = lessonTopic();
  if (!t) return;
  stopVoice();
  say('student', classroom.get().readLesson ? 'I have read it.' : `I got it, ${currentTeacher().name}.`);
  classroom.set({ boardShown: (t.board ?? []).length, readLesson: false });
  if (classroom.get().lessonStep === 'reteach') await askQuestion(3);
  else await openDoubts();
}

// ---------------------------------------------------------------------------
// "Stop here" (owner 2026-12-02): stop any time inside a section; the exact step is saved on this device and the
// lesson continues there (now, or on a later visit), never from the start and never paying twice for a step.
// ---------------------------------------------------------------------------
export const STOPPED_LINE = 'Of course! I have saved our place. Come back any time, and we will continue right from here.';
export const WELCOME_BACK_LINE = 'Welcome back! Let us continue right where we stopped.';

/** The step to save: a stop during the lesson voice resumes the lesson; a credit pause resumes at "what I understood". */
function currentStep(s = classroom.get()): SavedStep {
  const step: LessonStep = s.lessonStep === 'stopped' ? (s.resumeAt?.step ?? 'teach') : s.lessonStep === 'paused' ? 'understood' : (s.lessonStep ?? 'teach');
  return { step, qIndex: s.vivaIndex, qRight: s.vivaRight };
}

function saveLessonPlace() {
  const s = classroom.get();
  if (!s.topicId) return;
  writeLocal('class', JSON.stringify({ topicId: s.topicId, chapterId: s.chapterId, at: Date.now(), finished: false, step: currentStep(s) }));
}

/** "Stop here": Bindu stops at once; the place is saved; the board offers "Continue now". */
export function stopHere() {
  const s = classroom.get();
  if (!s.topicId || !s.lessonStep || s.lessonStep === 'stopped') return;
  stopVoice();
  clearIdle();
  const at = currentStep(s);
  saveLessonPlace();
  classroom.set({ lessonStep: 'stopped', resumeAt: at, doubtBusy: false, ready: false });
  say('student', 'Let us stop here for now.');
  say('bindu', STOPPED_LINE);
  void playVoice(clip('stopped'));
}

/** "Continue now" after "Stop here" (same visit). */
export async function continueNow() {
  const s = classroom.get();
  const t = s.topics.find((x) => x.id === s.topicId);
  if (!t || !s.resumeAt) return;
  if (s.ready) {
    // Opened with an arrow: a fresh start of this section (no "welcome back").
    classroom.set({ ready: false });
    say('student', 'Let’s start!');
    await resumeLessonAt(t, s.resumeAt, { welcome: false });
    return;
  }
  say('student', 'Let’s continue!');
  await resumeLessonAt(t, s.resumeAt);
}

/** Go back into a section at a saved step (the notes stay on the board; nothing already paid is asked again). */
export async function resumeLessonAt(t: ClassTopic, at: SavedStep, opts: { welcome?: boolean } = {}) {
  stopVoice();
  clearIdle();
  if (at.step !== 'done' && needsPreCheck(t.chapter_id)) { sendToPreCheck(t.chapter_id); return; }
  if (at.step !== 'done' && cannotPayCheck(t)) { await pauseAtDoor(t, at); return; }
  if (classroom.get().topicId !== t.id) chooseTopic(t.id, { noAsk: true });
  classroom.set({ resumeAt: null, doorAt: null, boardShown: (t.board ?? []).length, viva: 'off' });
  if (opts.welcome !== false) {
    say('bindu', WELCOME_BACK_LINE);
    await playVoice(clip('welcomeback'));
  }
  if (classroom.get().topicId !== t.id) return;
  switch (at.step) {
    case 'teach': await teach(t, 'l'); return;
    case 'reteach': await teach(t, 'r'); return;
    case 'doubts': await openDoubts(); return;
    case 'understood': case 'paused': case 'stopped': await openUnderstood(); return;
    case 'done': classroom.set({ lessonStep: 'done' }); armIdle(); return;
    case 'questions': case 'q3': {
      const { data } = await supabase().from('class_questions').select('id, position, question').eq('topic_id', t.id).order('position');
      const questions = (data as VivaQuestion[] | null) ?? [];
      const q = questions[at.qIndex];
      if (!q) { await finishLearned(); return; }
      classroom.set({ lessonStep: at.step, viva: 'asking', vivaQuestions: questions, vivaIndex: at.qIndex, vivaRight: at.qRight, vivaDraft: '', vivaReply: null, vivaError: null });
      say('bindu', `Here is the question again. ${q.question}`);
      await askAloud(q.id);
      armIdle();
    }
  }
}

// ---------------------------------------------------------------------------
// Quick recall (owner 2026-12-02; research: spaced retrieval practice, classroom effects about d 0.3-0.6): when a class
// begins, sections learned 1, 3, 7, 14 ... days ago come back as 1-2 quick spoken questions (class_questions, no new
// content; Rs 1 each by voice, skip any time). The schedule is kept on this device: right -> the next review is
// further away (1 -> 3 -> 7 -> 14 -> 30 days); not right -> tomorrow.
// ---------------------------------------------------------------------------
const RECALL_STEPS_DAYS = [1, 3, 7, 14, 30];
const DAY_MS = 86400_000;
interface RecallState { step: number; next: number }
export interface RecallItem { topicId: string; chapterId: string; questionId: string; question: string; position: number }

function recallState(topicId: string, learnedAt: string): RecallState {
  try {
    const raw = JSON.parse(readLocal(`recall:${topicId}`) ?? 'null') as RecallState | null;
    if (raw && Number.isFinite(raw.next)) return raw;
  } catch { /* fall through */ }
  return { step: 0, next: new Date(learnedAt).getTime() + RECALL_STEPS_DAYS[0] * DAY_MS };
}

/** Learned sections whose review is due (oldest first), at most `max`. Pure apart from the device schedule. */
export function dueRecall(s = classroom.get(), now = Date.now(), max = 2): { topicId: string; step: number }[] {
  return Object.values(s.entries)
    .filter((e) => e.learned_at)
    .map((e) => ({ topicId: e.topic_id, ...recallState(e.topic_id, e.learned_at as string) }))
    .filter((r) => r.next <= now && s.topics.some((t) => t.id === r.topicId))
    .sort((a, b) => a.next - b.next)
    .slice(0, max)
    .map((r) => ({ topicId: r.topicId, step: r.step }));
}

function scheduleRecall(topicId: string, right: boolean) {
  const e = classroom.get().entries[topicId];
  if (!e?.learned_at) return;
  const cur = recallState(topicId, e.learned_at);
  const step = right ? Math.min(cur.step + 1, RECALL_STEPS_DAYS.length - 1) : 0;
  writeLocal(`recall:${topicId}`, JSON.stringify({ step, next: Date.now() + RECALL_STEPS_DAYS[step] * DAY_MS }));
}

export const RECALL_LINE = 'Before today’s lesson, a quick recall from what you learned earlier. Just one or two questions.';

/** "Let's begin!": quick recall first when something is due, then today's chapter. */
export async function beginWithRecall(): Promise<boolean> {
  if (cannotPayCheck()) return false;
  const due = dueRecall();
  if (!due.length) return false;
  const items: RecallItem[] = [];
  for (const d of due) {
    const t = classroom.get().topics.find((x) => x.id === d.topicId);
    if (!t) continue;
    // A different question each time (positions 1, 2, 3 in turn).
    const position = (d.step % 3) + 1;
    const { data } = await supabase().from('class_questions').select('id, position, question').eq('topic_id', t.id).eq('position', position).limit(1);
    const q = ((data as VivaQuestion[] | null) ?? [])[0];
    if (q) items.push({ topicId: t.id, chapterId: t.chapter_id, questionId: q.id, question: q.question, position: q.position });
  }
  if (!items.length) return false;
  classroom.set({ stage: 'recall', recall: items, recallIndex: 0, recallRight: 0, vivaReply: null, vivaError: null, vivaBusy: false, chapterId: items[0].chapterId });
  say('bindu', `${RECALL_LINE} ${items[0].question}`);
  await playVoice(clip('recall'));
  await askAloud(items[0].questionId);
  armIdle();
  return true;
}

/** An answer to a recall question (the server judges it like any class question; Rs 1 spoken, Rs 0.50 typed). */
export async function answerRecall(answer: string): Promise<void> {
  const s = classroom.get();
  const item = s.recall[s.recallIndex];
  const text = answer.trim();
  if (!item || text.length < 2 || s.vivaBusy) return;
  const voiceOn = !s.muted;
  if (!hasCredits(voiceOn ? 'class_answer_voice' : 'class_answer', 'answer the recall question')) return;
  stopVoice();
  clearIdle();
  say('student', text);
  classroom.set({ vivaBusy: true, vivaError: null });
  try {
    const r = await api.classAnswer({ questionId: item.questionId, answer: text, voice: voiceOn, lastPosition: item.position });
    const reply = [r.praise, r.hint ? `${r.result === 'partly' ? 'Almost! ' : ''}${r.hint}` : '', r.reveal ? `Let us read this together. ${r.reveal}` : ''].filter(Boolean).join(' ');
    classroom.set({ vivaBusy: false, vivaReply: r });
    say('bindu', r.done ? reply : `${reply} Try once more.`);
    const src = audioSrc(r.audio);
    if (src) await playVoice(src);
    if (!r.done) { armIdle(); return; }
    const right = r.result === 'right';
    scheduleRecall(item.topicId, right);
    await nextRecall(right);
  } catch (e) {
    classroom.set({ vivaBusy: false, vivaError: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    say('bindu', 'Sorry, I did not catch that. Please answer once more.');
  }
}

async function nextRecall(lastRight: boolean) {
  const s = classroom.get();
  const recallRight = s.recallRight + (lastRight ? 1 : 0);
  const i = s.recallIndex + 1;
  const item = s.recall[i];
  if (item) {
    classroom.set({ recallIndex: i, recallRight, vivaReply: null, chapterId: item.chapterId });
    say('bindu', `Next one. ${item.question}`);
    await askAloud(item.questionId);
    armIdle();
    return;
  }
  classroom.set({ recallRight });
  await endRecall(false);
}

/** "Skip recall" or the end of the recall: on to today's chapter. */
export async function endRecall(skipped = true) {
  stopVoice();
  clearIdle();
  if (skipped) say('student', 'Let’s skip the recall today.');
  else say('bindu', 'Lovely! Your memory is getting stronger. Now, today’s lesson.');
  classroom.set({ stage: 'suggest', recall: [], recallIndex: 0, vivaReply: null, chapterId: null });
  say('bindu', suggestLine());
  armIdle();
}

// ---------------------------------------------------------------------------
// Daily goal + streak + progress (owner 2026-12-02). Honest numbers from the student's saved sections only; gentle
// (minors): a missed day just starts a new streak, never a "you broke it" message.
// ---------------------------------------------------------------------------
const istDay = (t: string | number | Date) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Sections learned today (IST). The daily goal is 1. */
export function learnedToday(s = classroom.get(), now = Date.now()): number {
  const today = istDay(now);
  return Object.values(s.entries).filter((e) => e.learned_at && istDay(e.learned_at) === today).length;
}

/** Days in a row with at least one section learned, ending today (or yesterday, so the streak survives until tonight). */
export function learningStreak(s = classroom.get(), now = Date.now()): number {
  const days = new Set(Object.values(s.entries).filter((e) => e.learned_at).map((e) => istDay(e.learned_at as string)));
  let day = now;
  if (!days.has(istDay(day))) day -= DAY_MS;
  let n = 0;
  while (days.has(istDay(day))) { n++; day -= DAY_MS; }
  return n;
}

/** Per subject: sections learned (at the first try / together), chapters complete, out of the sections that exist. */
export function subjectProgress(s = classroom.get()) {
  return (['physics', 'chemistry', 'biology'] as const).map((subject) => {
    const chapters = s.chapters.filter((c) => c.subject_code === subject && chapterParts(c.id, s).length);
    const parts = chapters.flatMap((c) => chapterParts(c.id, s));
    const learned = parts.filter((t) => isDone(s.entries[t.id]));
    return {
      subject,
      total: parts.length,
      learned: learned.length,
      first: learned.filter((t) => s.entries[t.id]?.learned_how === 'first').length,
      together: learned.filter((t) => s.entries[t.id]?.learned_how === 'reteach').length,
      chaptersDone: chapters.filter((c) => { const p = chapterProgress(c.id, s); return p.total > 0 && p.done === p.total; }).length,
      chapters: chapters.length,
    };
  });
}

// ---------------------------------------------------------------------------
// EXAM CORNER (owner 2026-12-02): per chapter a 3-mark and a 5-mark CBSE-style question; the subject teacher marks the
// answer point by point against NCERT (score = points covered, by code on the server) and shows the missed points with
// their pages. Speak (Dictate, Rs 1 per 30 s, several clips add up) or type (free); marking Rs 2 (Rs 1.50 muted).
// ---------------------------------------------------------------------------
export interface ExamQuestion { id: string; chapter_id: string; marks: 3 | 5; question: string }
export interface ExamResult {
  score: number; outOf: number; feedback: string; nice: string;
  scheme: { id: string; status: 'explained' | 'wrong' | 'missing'; point: string | null; page: string; studentQuote: string | null }[];
  spoken: string; audio: { audioBase64: string; mime: string } | null;
}
export const examStore = createStore({
  exams: [] as ExamQuestion[],
  current: null as ExamQuestion | null,
  draft: '',
  busy: false,
  error: null as string | null,
  result: null as ExamResult | null,
  /** Best score per exam id (this student's attempts). */
  best: {} as Record<string, number>,
  /** The score before "Improve my answer" (the result says "Up from 1 to 3!"); null on a first try. */
  prev: null as number | null,
  /** Per chapter: its questions' marks + best score (null = not tried), for the "Board questions" step box. */
  summary: {} as Record<string, { id: string; marks: 3 | 5; best: number | null }[]>,
});

// Sign-out / another student (student-switch.ts): the teacher stops talking, no nudge fires, and the class + Exam corner
// go back to their empty start. `uid = ''` also makes loadClass / openExams / peekExams drop a load still on its way.
onStudentChange(() => {
  stopVoice();
  clearIdle();
  uid = '';
  pendingMap = null;
  classroom.reset();
  examStore.reset();
});

function examSummary(exams: ExamQuestion[], best: Record<string, number>) {
  return exams.map((q) => ({ id: q.id, marks: q.marks, best: best[q.id] ?? null }));
}

/** A chapter's exam questions + this student's best scores (two small reads, no AI). */
async function loadExamRows(chapterId: string) {
  const db = supabase();
  const q = await db.from('class_exams').select('id, chapter_id, marks, question').eq('chapter_id', chapterId).order('marks');
  const exams = (q.data as ExamQuestion[] | null) ?? [];
  const best: Record<string, number> = { ...examStore.get().best };
  if (exams.length) {
    const a = await db.from('class_exam_attempts').select('exam_id, score').in('exam_id', exams.map((x) => x.id)).limit(200);
    for (const r of (a.data as { exam_id: string; score: number }[] | null) ?? []) best[r.exam_id] = Math.max(best[r.exam_id] ?? 0, r.score);
  }
  return { exams, best, failed: !!q.error };
}

/** The step box on the chapter board reads the chapter's best scores once (no stage change). */
export async function peekExams(chapterId: string) {
  if (examStore.get().summary[chapterId]) return;
  const who = uid;
  const r = await loadExamRows(chapterId);
  if (r.failed || who !== uid) return; // the student changed while loading: drop it
  examStore.set({ best: r.best, summary: { ...examStore.get().summary, [chapterId]: examSummary(r.exams, r.best) } });
}

/** Exam corner for a chapter: its questions + this student's best scores. */
export async function openExams(chapterId: string) {
  stopVoice();
  clearIdle();
  const who = uid;
  const { exams, best, failed } = await loadExamRows(chapterId);
  if (who !== uid) return; // the student changed while loading
  examStore.set({
    exams, current: null, draft: '', result: null, prev: null, best,
    error: failed ? 'Could not open the exam corner. Try again.' : null,
    summary: failed ? examStore.get().summary : { ...examStore.get().summary, [chapterId]: examSummary(exams, best) },
  });
  classroom.set({ stage: 'exam', chapterId, door: null, already: false, lessonStep: null, viva: 'off' });
  say('student', 'Let us practise exam questions.');
  say('bindu', 'Here are two board-exam questions from this chapter: one for 3 marks and one for 5 marks. Pick one, answer it like in the exam, and I will mark it point by point.');
  armIdle();
}

export function pickExam(id: string) {
  const q = examStore.get().exams.find((e) => e.id === id);
  if (!q) return;
  examStore.set({ current: q, draft: readLocal(`exam:${id}`) ?? '', result: null, error: null, prev: null });
  say('student', `I will try the ${q.marks}-mark question.`);
  say('bindu', `${q.question} Take your time. Write or speak your answer in your notebook, then tap Mark my answer.`);
  armIdle();
}

export function setExamDraft(text: string) {
  const s = examStore.get();
  const draft = text.slice(0, MAX_EXPLANATION);
  examStore.set({ draft, result: null });
  if (s.current) writeLocal(`exam:${s.current.id}`, draft || null);
  touch();
}
export function appendExamDictation(text: string) {
  const cur = examStore.get().draft.trimEnd();
  setExamDraft(cur ? `${cur} ${text.trim()}` : text.trim());
}

export async function submitExam(): Promise<void> {
  const s = examStore.get();
  const q = s.current;
  const answer = s.draft.trim();
  if (!q || answer.length < MIN_EXPLANATION || s.busy) return;
  const voiceOn = !classroom.get().muted;
  if (!hasCredits(voiceOn ? 'class_exam_voice' : 'class_exam', 'have your answer marked')) return;
  stopVoice();
  clearIdle();
  say('student', `My answer: “${answer.length > 110 ? `${answer.slice(0, 110).trimEnd()}…` : answer}”`);
  say('bindu', 'Hmm, let me see what you wrote…');
  void playVoice(clip('letmesee'));
  examStore.set({ busy: true, error: null });
  const g = studentGen();
  try {
    const r = await api.classExam({ examId: q.id, answer, voice: voiceOn });
    if (g !== studentGen()) return; // another student signed in while this was marked
    const best = { ...examStore.get().best, [q.id]: Math.max(examStore.get().best[q.id] ?? 0, r.score) };
    const summary = { ...examStore.get().summary, [q.chapter_id]: examSummary(examStore.get().exams, best) };
    examStore.set({ busy: false, result: r, best, summary });
    writeLocal(`exam:${q.id}`, null);
    say('bindu', r.spoken);
    const src = audioSrc(r.audio);
    if (src) await playVoice(src);
    armIdle();
  } catch (e) {
    if (g !== studentGen()) return;
    examStore.set({ busy: false, error: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    say('bindu', 'Oh, my pen stopped working for a moment. Please tap Mark my answer once more.');
  }
}

/** Try the same question again (the answer stays to improve) or go back to the chapter. */
export function examAgain() {
  examStore.set({ prev: examStore.get().result?.score ?? null, result: null });
  say('student', 'Let me improve my answer.');
  say('bindu', 'Good! Add the missing points, then tap Mark my answer again.');
  armIdle();
}

// ---------------------------------------------------------------------------
// Page turns + going back and forth (owner 2026-12-02): moving to another section turns the notebook page instead
// of scrolling; ◀ ▶ in the notebook browse the chapter's open sections. A learned section opens as a finished page
// (listen again, next section); an open section not learned yet starts its lesson; locked ones cannot be opened.
// ---------------------------------------------------------------------------
export const turnStore = createStore({ dir: 'fwd' as 'fwd' | 'back' });

/** The open sections around the current one (null at the ends / when locked). */
export function sectionNeighbours(s = classroom.get()): { prev: ClassTopic | null; next: ClassTopic | null } {
  const cur = s.topics.find((t) => t.id === s.topicId);
  if (!cur) return { prev: null, next: null };
  const parts = chapterParts(cur.chapter_id, s);
  const i = parts.findIndex((t) => t.id === cur.id);
  const prev = parts[i - 1] ?? null;
  const next = parts[i + 1] ?? null;
  return { prev, next: next && isOpen(next, s) ? next : null };
}

export async function browseSection(topicId: string, dir: 'fwd' | 'back') {
  const s = classroom.get();
  const t = s.topics.find((x) => x.id === topicId);
  if (!t || !isOpen(t, s)) return;
  turnStore.set({ dir });
  stopVoice();
  clearIdle();
  if (isDone(s.entries[t.id]) && t.lesson) {
    chooseTopic(t.id, { noAsk: true });
    classroom.set({ lessonStep: 'done', boardShown: (t.board ?? []).length, view: s.entries[t.id]?.fair_text ? 'fair' : 'rough' });
    say('student', `Let me look at ${plainTitle(t)} again.`);
    armIdle();
    return;
  }
  if (!t.lesson) { say('student', `Let’s do ${plainTitle(t)}.`); await startPart(t.id); return; }
  // Owner 2026-12-02: an arrow only OPENS the section; nothing plays until the student taps "Start this section".
  chooseTopic(t.id, { noAsk: true });
  classroom.set({ lessonStep: 'stopped', resumeAt: { step: 'teach', qIndex: 0, qRight: 0 }, ready: true, boardShown: 0 });
}

// ---------------------------------------------------------------------------
// "Save my notebook" (owner 2026-12-02): a clean printable copy of everything learned (the teacher's notes, what I
// understood, stars), opened in a new tab with the print dialog: "Save as PDF" or print. Free, nothing leaves the device.
// ---------------------------------------------------------------------------
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

export function saveNotebook() {
  const s = classroom.get();
  const chapters = [...s.chapters].sort((a, b) => (a.number ?? 99) - (b.number ?? 99));
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  let body = '';
  for (const c of chapters) {
    const parts = chapterParts(c.id, s).filter((t) => s.entries[t.id]);
    if (!parts.length) continue;
    const teacher = teacherForSubject(c.subject_code);
    body += `<h2>Chapter ${c.number}: ${esc(c.title_en)} <small>with ${esc(teacher.title)}</small></h2>`;
    for (const t of parts) {
      const e = s.entries[t.id];
      const star = isDone(e) ? (e.learned_how === 'reteach' ? ' ★ learned together' : ' ★') : '';
      body += `<section><h3>${esc(t.title)}<span class="star">${star}</span></h3>`;
      if (t.board?.length) body += `<p class="label">${esc(teacher.name)}’s notes</p><ul>${t.board.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
      const mine = e.fair_text ?? e.rough_text;
      if (mine) body += `<p class="label">${t.lesson ? 'What I understood' : 'My explanation'}</p><p class="mine">${esc(mine)}</p>`;
      body += '</section>';
    }
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>My notebook - VigyanVerse Online Class</title>
<style>
  body { font: 15px/1.55 Georgia, serif; color: #1f2a44; margin: 32px auto; max-width: 720px; padding: 0 16px; }
  h1 { font-size: 26px; margin: 0; } .sub { color: #666; margin: 4px 0 24px; }
  h2 { font-size: 19px; border-bottom: 2px solid #2e6b4f; padding-bottom: 4px; margin-top: 28px; } h2 small { font-weight: normal; color: #666; font-size: 13px; }
  h3 { font-size: 16px; margin: 16px 0 4px; } .star { color: #b8860b; }
  .label { color: #b8322a; font-size: 13px; margin: 6px 0 2px; } ul { margin: 0 0 4px 18px; padding: 0; }
  .mine { color: #1f3c88; margin: 0; white-space: pre-wrap; } section { break-inside: avoid; }
  .foot { margin-top: 32px; color: #888; font-size: 12px; }
</style></head><body>
<h1>My notebook</h1><p class="sub">${esc(s.name)} · VigyanVerse Online Class · ${esc(today)}</p>
${body || '<p>Nothing saved yet.</p>'}
<p class="foot">Notes follow the NCERT Class 10 Science textbook. vigyanverseai.live</p>
<script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`;
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w) {
    // Pop-ups blocked: download the page instead (it opens in any browser and prints from there).
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-notebook.html';
    a.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
