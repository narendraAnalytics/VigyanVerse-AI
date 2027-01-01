// A friendly invitation to Civic Sense before an Online Class lesson (owner 2027-01-01). Never a lock: "Start my lesson"
// always goes on. Only for a student with no finished Civic Sense game on this device, and at most once a day.
import { cellRescue, loadCellRescue } from './cell-rescue-store';
import { cannotPayCheck, classUid } from './class-store';
import { createStore } from './store';
import { onStudentChange } from './student-switch';

/** The missions of the five Civic Sense games (lib/civic-copy.ts). */
const CIVIC_MISSIONS = [7, 8, 9, 10, 11];

/** `go` = the lesson the student asked for; null = no card. */
export const civicNudge = createStore<{ go: null | (() => void) }>({ go: null });
onStudentChange(() => civicNudge.reset());

/** Wrap every button that starts a lesson. Without credits the class shows its own top-up note, so no card then. */
export function beforeLesson(go: () => void): void {
  const uid = classUid();
  if (!uid || cannotPayCheck()) { go(); return; }
  loadCellRescue(uid);
  const { best } = cellRescue.get();
  if (CIVIC_MISSIONS.some((m) => best[m])) { go(); return; }
  const key = `vv-civic-nudge:${uid}`, today = new Date().toDateString();
  try {
    if (localStorage.getItem(key) === today) { go(); return; }
    localStorage.setItem(key, today);
  } catch { go(); return; /* storage blocked: we could not remember, so do not ask */ }
  civicNudge.set({ go });
}
