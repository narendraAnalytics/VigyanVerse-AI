'use client';

// Sharing exam papers with the VigyanVerse teacher (owner 2026-12-17, migration teacher-auto-link). No class codes for
// students: the server links every student account to the teacher's class by itself. Account has one switch
// ("Share my exam papers with my teacher"); off = the teacher sees nothing at once and the server never links the
// student again by itself. Guarded steps my_teacher_share / teacher_share_set (the server checks who is asking).
// NOT lib/class-store.ts (that is the Online Class leader).
import { createStore } from './store';
import { supabase } from './supabase';
import { onStudentChange, studentGen } from './student-switch';

interface ShareState {
  loaded: boolean;
  /** Papers go to the teacher. */
  on: boolean;
  /** There is a teacher to share with at all. */
  available: boolean;
  teacher: string | null;
  busy: boolean;
  error: string | null;
}

export const teacherShare = createStore<ShareState>({ loaded: false, on: false, available: false, teacher: null, busy: false, error: null });
onStudentChange(() => teacherShare.reset());

interface ShareReply { on: boolean; available: boolean; teacher: string | null }

export async function loadTeacherShare(): Promise<void> {
  const g = studentGen();
  const r = await supabase().rpc('my_teacher_share');
  if (g !== studentGen()) return;
  const d = (r.data as ShareReply | null) ?? null;
  teacherShare.set(r.error || !d
    ? { loaded: true }
    : { loaded: true, on: d.on, available: d.available, teacher: d.teacher, error: null });
}

export async function setTeacherShare(on: boolean): Promise<void> {
  const g = studentGen();
  teacherShare.set({ busy: true, error: null });
  const r = await supabase().rpc('teacher_share_set', { p_on: on });
  if (g !== studentGen()) return;
  const d = r.data as ShareReply | null;
  if (r.error || !d) teacherShare.set({ busy: false, error: 'That did not work just now. Please try again.' });
  else teacherShare.set({ busy: false, on: d.on, available: d.available, teacher: d.teacher });
}
