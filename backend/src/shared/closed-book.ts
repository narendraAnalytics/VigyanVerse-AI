// Closed book (measured learning, owner 2026-12-08, featur1.txt 4.3): while a student has a chapter pre / post test open
// and still in time, the AI helpers refuse (tutor, Library, Online Class teacher, photo / voice, practice quizzes), so
// the gain is measured without help. The database decides (chapter_test_open(), service_role only).
// Fails OPEN on a database error (logged): a hiccup must not block all tutoring; the test screen hides the helpers too.
import { adminBackend, type Backend } from './backend.ts';
import { json } from './http.ts';

export const TEST_IN_PROGRESS = {
  error: 'test_in_progress',
  message: 'Finish your chapter test first. Your teacher, the tutor and the Library are back right after it.',
} as const;

/** HTTP 423 while the student is in a chapter test; null when the request may go on. */
export async function closedBook(studentId: string, slug: string, admin: Pick<Backend, 'database'> = adminBackend()): Promise<Response | null> {
  const r = await admin.database.rpc('chapter_test_open', { p_student: studentId });
  if (r.error) {
    console.error(`${slug}: closed-book check failed`);
    return null;
  }
  return r.data === true ? json(TEST_IN_PROGRESS, 423) : null;
}
