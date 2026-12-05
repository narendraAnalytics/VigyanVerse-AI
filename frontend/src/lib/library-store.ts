'use client';

// The Knowledge Library (owner 2026-12-05; plan: featurelib.txt at the repo root).
// Outside: an animated closed book + "Enter the Library". Enter (signed in): the library video plays full-window
// (../remotionvideos composition LibraryLoop, Scratchboard Long Take: corridor -> arch -> the lectern book), then the
// view zooms into the book on the lectern and the book opens for questions. Inside is remembered for this browser tab
// (sessionStorage), so a reload does not replay the walk; "Walk in again" replays it.
// Answers need the library-ask backend (not built yet): until then the ask box says the shelves are being filled.
import { createStore } from './store';
import { explainerUrl } from './explainers';

export const LIBRARY_VIDEO = { video: 'library/library-1080.mp4', seconds: 5 };
export const libraryVideoUrl = () => explainerUrl(LIBRARY_VIDEO.video);

/** Where the lectern book sits in the video's last frame (percent of width / height): the zoom aims here. */
export const BOOK_FOCUS = { x: 50, y: 55 };

/**
 * The Library is CLOSED ("Coming soon") until the library-ask backend works (owner 2026-12-05: the live site must not
 * let students in yet). Open it per environment with NEXT_PUBLIC_LIBRARY_OPEN=1 (frontend/.env.local for testing on
 * localhost; Vercel when it goes live; baked in at build time). Closed: the animated book + a "Coming soon" note only.
 */
export const LIBRARY_OPEN = process.env.NEXT_PUBLIC_LIBRARY_OPEN === '1';

type Phase = 'outside' | 'walking' | 'inside';
const KEY = 'vv-library-inside';

export const library = createStore<{ phase: Phase; decided: boolean }>({ phase: 'outside', decided: false });

/** Once on mount of the library page: stay inside if this tab already walked in. */
export function decideLibrary() {
  if (library.get().decided) return;
  let inside = false;
  try { inside = LIBRARY_OPEN && sessionStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }
  library.set({ decided: true, phase: inside ? 'inside' : 'outside' });
}

export function enterLibrary() {
  if (!LIBRARY_OPEN) return;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) { arriveInside(); return; }
  library.set({ phase: 'walking' });
}

export function arriveInside() {
  try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ }
  library.set({ phase: 'inside' });
}

export function leaveLibrary() {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  library.set({ phase: 'outside' });
}

/** Questions to start with (curiosity beyond the page, each tied back to a Class 10 chapter). */
export const LIBRARY_STARTERS = [
  'Why is the sky blue?',
  'How do solar panels make electricity?',
  'Why do onions make us cry?',
  'How does a rocket reach space?',
  'Why do leaves change colour?',
];
