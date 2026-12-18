'use client';

// The teacher's pages (owner 2026-12-17: Staff room, Students, Papers, Weak chapters). Everything comes from the guarded
// steps of migration 20261217064359_teacher-classes (teacher_classes, teacher_class_overview, teacher_student_results,
// teacher_paper, teacher_mark_change, teacher_class_create, teacher_class_new_code): each checks "active teacher, own
// class, the student is a member NOW". The AI's mark is never changed; a teacher's mark is stored beside it and logged.
// The Papers list is ONE step, teacher_class_papers (migration teacher-auto-link): every student is in the house class.
import { createStore } from './store';
import { supabase } from './supabase';
import { onStudentChange, studentGen } from './student-switch';
import type { PointMark } from './mock-exam-store';

/** is_house = the VigyanVerse class every student joins by themselves (no code, no size limit). */
export interface TeacherClass { id: string; name: string; year: string; kind: string; code: string | null; students: number; is_house?: boolean }
export interface ClassStudent {
  id: string; name: string | null; roll_no: string | null; joined_at: string; papers: number;
  /** checked_score = with the teacher's changed marks (migration teacher-weak-subject); score = the AI's. */
  latest: { paper: string; score: number | null; max: number | null; at: string | null; checked_score?: number | null } | null; weak: string | null;
  /** Papers the student has a marked attempt of: biology / chemistry / physics / final / chapter. */
  wrote?: string[];
  /** The weakest chapter (below 60%): its number, subject and the student's %. */
  weak_detail?: { number: number; subject: string; pct: number } | null;
}
/** teacher_student_chapters: one student's chapters for the Weak chapters page (book order). */
export interface StudentChapter {
  id: string; number: number; title: string; subject: 'physics' | 'chemistry' | 'biology' | string;
  exam: { got: number; max: number; papers: number } | null;
  before: { score: number; max: number } | null; after: { score: number; max: number } | null;
}
export interface StudentChapters { student: { id: string; name: string | null }; chapters: StudentChapter[] }
/** Every chapter the class answered, lowest % first; subject since migration teacher-weak-subject (2026-12-18). */
export interface WeakChapter { chapter: string; number: number; pct: number; students: number; subject?: string }
export interface Overview { class: TeacherClass; students: ClassStudent[]; weak_chapters: WeakChapter[] }
export interface StudentPaper {
  id: string; paper: string; mode: string | null; chapter: string | null; status: string; score: number | null;
  max: number | null; at: string | null; checked_score: number | null; checked: number;
  /** "Send to my teacher": when the student sent it to this class, and when the teacher pressed Done checking. */
  sent_at?: string | null; done_at?: string | null;
}
export interface ChapterCheck {
  chapter: string; number: number; subject: string;
  before: { score: number; max: number } | null; after: { score: number; max: number } | null;
}
export interface StudentResults { student: { id: string; name: string | null; roll_no: string | null }; papers: StudentPaper[]; checks: ChapterCheck[] }
export interface PaperAnswer {
  n: number; item: string; part: string; kind: string; max: number; question: string; part_question: string | null;
  options: string[] | null; answer_index: number | null; selected_index: number | null; answer_text: string | null;
  ai_marks: number | null; ai_note: string | null; verdicts: PointMark[] | null; scheme: { id: string; point: string }[] | null;
  teacher_marks: number | null; teacher_note: string | null;
}
export interface PaperDetail {
  paper: { id: string; student: string; paper: string; mode: string | null; status: string; score: number | null; max: number | null; at: string | null; sent_at?: string | null; done_at?: string | null };
  answers: PaperAnswer[];
}
/** One row of the Papers list: a paper plus whose it is. */
export interface PaperRow extends StudentPaper { studentId: string; studentName: string }

interface TeacherState {
  classes: TeacherClass[] | null;
  classesError: string | null;
  classId: string | null;
  overview: Overview | null;
  overviewError: string | null;
  studentId: string | null;
  student: StudentResults | null;
  studentError: string | null;
  papers: PaperRow[] | null;
  papersError: string | null;
  paperId: string | null;
  paper: PaperDetail | null;
  paperError: string | null;
  /** The open paper as a book (owner 2026-12-17): one answer per page spread, like the Library. */
  page: number;
  pageDir: 'fwd' | 'back';
  /** Weak chapters page: the student whose chapters show on the left page (null = the whole class). */
  focusId: string | null;
  focus: StudentChapters | null;
  focusError: string | null;
  /** Weak chapters page: which subject's chapters show (owner 2026-12-18; 'all' = every subject). */
  subjectView: 'all' | 'physics' | 'chemistry' | 'biology';
  /** Students list shows who wrote the Final (subjectView is then 'all'). */
  wroteFinal: boolean;
}

const EMPTY: TeacherState = {
  classes: null, classesError: null, classId: null, overview: null, overviewError: null,
  studentId: null, student: null, studentError: null, papers: null, papersError: null,
  paperId: null, paper: null, paperError: null, page: 0, pageDir: 'fwd',
  focusId: null, focus: null, focusError: null, subjectView: 'all', wroteFinal: false,
};

/**
 * Weak chapters: show one subject's chapters, or all ('all'). Both pages follow it: the left page's subject tabs and
 * the right page's Students filter (Physics = who wrote the Physics paper; Final = all subjects + who wrote the Final).
 */
export function setSubjectView(v: TeacherState['subjectView'], final = false): void {
  teacher.set({ subjectView: v, wroteFinal: final && v === 'all' });
}

export const teacher = createStore<TeacherState>(EMPTY);
onStudentChange(() => teacher.reset());

const CLASS_KEY = 'vv-teacher-class';

/** Server words -> plain words for the teacher. */
export function teacherMessage(raw: string | undefined): string {
  const m = raw ?? '';
  if (m.includes('not_a_teacher')) return 'This account is not a teacher account.';
  if (m.includes('not_your_class')) return 'That class is not one of yours.';
  if (m.includes('not_in_your_class')) return 'That student is no longer in your class.';
  if (m.includes('paper_not_marked')) return 'This paper is still being marked. Try again when it is done.';
  if (m.includes('bad_mark')) return 'Give a mark from 0 to the question’s marks, in half steps.';
  if (m.includes('note_too_long')) return 'The note can be at most 300 letters.';
  if (m.includes('not_sent_to_you')) return 'This paper was not sent to you.';
  if (m.includes('bad_year')) return 'Write the school year like 2026-27.';
  if (m.includes('duplicate') || m.includes('unique')) return 'You already have a class with that name and year.';
  return 'Something went wrong. Please try again.';
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw new Error(teacherMessage(error.message));
  return data as T;
}

/** This school year: April to March (2026-27 from April 2026). */
export function schoolYear(now = new Date()): string {
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

export async function loadClasses(): Promise<void> {
  const g = studentGen();
  try {
    const list = await rpc<TeacherClass[]>('teacher_classes');
    if (g !== studentGen()) return;
    const accounts = list.filter((c) => c.kind === 'accounts');
    let pick = teacher.get().classId;
    if (!pick) { try { pick = localStorage.getItem(CLASS_KEY); } catch { /* storage blocked */ } }
    if (!accounts.some((c) => c.id === pick)) pick = accounts[0]?.id ?? null;
    teacher.set({ classes: accounts, classesError: null, classId: pick });
  } catch (e) {
    if (g === studentGen()) teacher.set({ classesError: (e as Error).message });
  }
}

export function selectClass(id: string): void {
  if (teacher.get().classId === id) return;
  try { localStorage.setItem(CLASS_KEY, id); } catch { /* storage blocked */ }
  teacher.set({ classId: id, overview: null, studentId: null, student: null, papers: null, paperId: null, paper: null, focusId: null, focus: null });
}

export async function createClass(name: string, year: string): Promise<{ id: string; code: string }> {
  const made = await rpc<{ id: string; code: string }>('teacher_class_create', { p_name: name.trim(), p_year: year.trim() });
  try { localStorage.setItem(CLASS_KEY, made.id); } catch { /* storage blocked */ }
  teacher.set({ classId: made.id, overview: null, papers: null });
  await loadClasses();
  return made;
}

export async function newCode(classId: string): Promise<string> {
  const code = await rpc<string>('teacher_class_new_code', { p_class: classId });
  teacher.set((s) => ({
    classes: s.classes?.map((c) => (c.id === classId ? { ...c, code } : c)) ?? null,
    overview: s.overview && s.overview.class.id === classId ? { ...s.overview, class: { ...s.overview.class, code } } : s.overview,
  }));
  return code;
}

export async function loadOverview(force = false): Promise<void> {
  const { classId, overview } = teacher.get();
  if (!classId || (!force && overview?.class.id === classId)) return;
  const g = studentGen();
  try {
    const o = await rpc<Overview>('teacher_class_overview', { p_class: classId });
    if (g !== studentGen() || teacher.get().classId !== classId) return;
    teacher.set({ overview: o, overviewError: null });
  } catch (e) {
    if (g === studentGen()) teacher.set({ overviewError: (e as Error).message });
  }
}

export async function openStudent(studentId: string | null): Promise<void> {
  teacher.set({ studentId, student: null, studentError: null, paperId: null, paper: null });
  const { classId } = teacher.get();
  if (!studentId || !classId) return;
  const g = studentGen();
  try {
    const r = await rpc<StudentResults>('teacher_student_results', { p_class: classId, p_student: studentId });
    if (g !== studentGen() || teacher.get().studentId !== studentId) return;
    teacher.set({ student: r });
  } catch (e) {
    if (g === studentGen()) teacher.set({ studentError: (e as Error).message });
  }
}

/** The class's papers in one step: "to check" first (oldest first), then the newest 300 others. */
export async function loadPapers(force = false): Promise<void> {
  const { classId, papers } = teacher.get();
  if (!classId || (papers && !force)) return;
  const g = studentGen();
  try {
    const list = await rpc<(StudentPaper & { student_id: string; student_name: string | null })[]>('teacher_class_papers', { p_class: classId });
    if (g !== studentGen() || teacher.get().classId !== classId) return;
    const rows: PaperRow[] = list.map(({ student_id, student_name, ...p }) => ({ ...p, studentId: student_id, studentName: student_name ?? 'A student' }));
    teacher.set({ papers: rows, papersError: null });
  } catch (e) {
    if (g === studentGen()) teacher.set({ papersError: (e as Error).message });
  }
}

export async function openPaper(paperId: string | null): Promise<void> {
  teacher.set({ paperId, paper: null, paperError: null, page: 0, pageDir: 'fwd' });
  const { classId } = teacher.get();
  if (!paperId || !classId) return;
  const g = studentGen();
  try {
    const p = await rpc<PaperDetail>('teacher_paper', { p_class: classId, p_attempt: paperId });
    if (g !== studentGen() || teacher.get().paperId !== paperId) return;
    teacher.set({ paper: p });
  } catch (e) {
    if (g === studentGen()) teacher.set({ paperError: (e as Error).message });
  }
}

/** The paper's total with the teacher's marks in place of the AI's where changed. */
export function checkedTotal(p: PaperDetail): number {
  return p.answers.reduce((sum, a) => sum + Number(a.teacher_marks ?? a.ai_marks ?? 0), 0);
}

export async function changeMark(a: PaperAnswer, marks: number, note: string): Promise<void> {
  const { classId, paper } = teacher.get();
  if (!classId || !paper) return;
  await rpc('teacher_mark_change', {
    p_class: classId, p_attempt: paper.paper.id, p_item: a.item, p_part: a.part, p_marks: marks, p_note: note.trim() || null,
  });
  const cleanNote = note.trim() || null;
  teacher.set((s) => {
    if (!s.paper || s.paper.paper.id !== paper.paper.id) return {};
    const answers = s.paper.answers.map((x) => (x.item === a.item && x.part === a.part ? { ...x, teacher_marks: marks, teacher_note: cleanNote } : x));
    const next = { ...s.paper, answers };
    const total = checkedTotal(next);
    const checked = answers.filter((x) => x.teacher_marks !== null).length;
    const patch = (p: StudentPaper) => (p.id === paper.paper.id ? { ...p, checked_score: total, checked } : p);
    return {
      paper: next,
      papers: s.papers?.map((p) => ({ ...p, ...patch(p) })) ?? null,
      student: s.student ? { ...s.student, papers: s.student.papers.map(patch) } : null,
      overview: null, // weak chapters use the changed marks: read again next time
    };
  });
}

/** "Done checking" on a paper the student sent: the student's result then says "Checked by your teacher". */
export async function markPaperDone(): Promise<void> {
  const { classId, paper } = teacher.get();
  if (!classId || !paper) return;
  const done = await rpc<string>('teacher_paper_done', { p_class: classId, p_attempt: paper.paper.id });
  const patch = <T extends { id: string; done_at?: string | null }>(p: T): T => (p.id === paper.paper.id ? { ...p, done_at: done } : p);
  teacher.set((s) => ({
    paper: s.paper && s.paper.paper.id === paper.paper.id ? { ...s.paper, paper: { ...s.paper.paper, done_at: done } } : s.paper,
    papers: s.papers?.map(patch) ?? null,
    student: s.student ? { ...s.student, papers: s.student.papers.map(patch) } : null,
  }));
}

/** Papers waiting for the teacher (arrived by themselves, not Done yet). */
export const waitingCount = (papers: PaperRow[] | null) => (papers ?? []).filter((p) => p.sent_at && !p.done_at).length;

/**
 * Keep the Papers list fresh for the navbar count (owner 2026-12-17): read it now, when the teacher comes back to the
 * tab, and every 2 minutes while the tab is visible. Returns the clean-up.
 */
export function watchTeacherPapers(): () => void {
  let busy = false;
  const refresh = async () => {
    if (busy || document.visibilityState !== 'visible') return;
    busy = true;
    try {
      if (!teacher.get().classes) await loadClasses();
      await loadPapers(true);
    } finally { busy = false; }
  };
  void refresh();
  const onVis = () => void refresh();
  document.addEventListener('visibilitychange', onVis);
  const timer = window.setInterval(onVis, 120_000);
  return () => { document.removeEventListener('visibilitychange', onVis); window.clearInterval(timer); };
}

/** Weak chapters page: show one student's chapters on the left page (null = back to the whole class). */
export async function openFocus(studentId: string | null): Promise<void> {
  teacher.set({ focusId: studentId, focus: null, focusError: null });
  const { classId } = teacher.get();
  if (!studentId || !classId) return;
  const g = studentGen();
  try {
    const r = await rpc<StudentChapters>('teacher_student_chapters', { p_class: classId, p_student: studentId });
    if (g !== studentGen() || teacher.get().focusId !== studentId) return;
    teacher.set({ focus: r });
  } catch (e) {
    if (g === studentGen() && teacher.get().focusId === studentId) teacher.set({ focusError: (e as Error).message });
  }
}

/** Turn the open paper to another answer page. */
export function goToAnswer(page: number): void {
  const { paper, page: now } = teacher.get();
  if (!paper || page < 0 || page >= paper.answers.length || page === now) return;
  teacher.set({ page, pageDir: page > now ? 'fwd' : 'back' });
}
