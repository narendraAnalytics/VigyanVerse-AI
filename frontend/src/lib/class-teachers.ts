// Bindu's Class teachers (owner 2026-12-02: "2 female and 1 male teacher"). Mirrors backend/src/shared/class-teachers.ts
// (the voices live there). Bindu is the head of the class (she greets everyone) and teaches Chemistry; Arjun Sir teaches
// Physics; Tulsi Ma'am teaches Biology. Each teacher's recorded lines are in explainers/class/t/<id>/ (Bindu's: class/).
export type TeacherId = 'bindu' | 'arjun' | 'tulsi';
export interface Teacher { id: TeacherId; name: string; title: string; subject: string; pronoun: 'she' | 'he' }

export const TEACHERS: Record<string, Teacher> = {
  chemistry: { id: 'bindu', name: 'Bindu', title: 'Bindu Ma’am', subject: 'Chemistry', pronoun: 'she' },
  physics: { id: 'arjun', name: 'Arjun', title: 'Arjun Sir', subject: 'Physics', pronoun: 'he' },
  biology: { id: 'tulsi', name: 'Tulsi', title: 'Tulsi Ma’am', subject: 'Biology', pronoun: 'she' },
};
export const HEAD_TEACHER = TEACHERS.chemistry;

/** "him" / "her" for a teacher (screen text that talks about the teacher). */
export const himOrHer = (t: Teacher) => (t.pronoun === 'he' ? 'him' : 'her');
/** "He" / "She" at the start of a sentence. */
export const HeOrShe = (t: Teacher) => (t.pronoun === 'he' ? 'He' : 'She');

export function teacherForSubject(subject: string | null | undefined): Teacher {
  return (subject && TEACHERS[subject]) || HEAD_TEACHER;
}
export function teacherById(id: TeacherId | undefined): Teacher {
  return Object.values(TEACHERS).find((t) => t.id === id) ?? HEAD_TEACHER;
}
