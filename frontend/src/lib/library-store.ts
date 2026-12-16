'use client';

// The Knowledge Library (owner 2026-12-05; plan: featurelib.txt at the repo root).
// Outside: an animated closed book + "Enter the Library". Enter (signed in): the library video plays full-window
// (../remotionvideos composition LibraryLoop, Scratchboard Long Take: corridor -> arch -> the lectern book), then the
// view zooms into the book on the lectern and the book opens for questions. Inside is remembered for this browser tab
// (sessionStorage), so a reload does not replay the walk; "Walk in again" replays it.
// Asking: function library-ask (Rs 5 per answered question, declined questions free); typed or spoken (voice-transcribe).
import { createStore } from './store';
import { onStudentChange, studentGen } from './student-switch';
import { explainerUrl } from './explainers';
import { api, ApiError } from './api';
import { supabase } from './supabase';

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

// ---------------------------------------------------------------- asking (function library-ask, Rs 5 an answer)
export interface LibraryCitation { chapterNumber: number | null; chapterTitle: string; pages: string; section: string | null }
export interface LibraryAnswer {
  /** NCERT part (text with **key words**); null when the textbook does not answer it (then nothing is said about it). */
  textbook: { text: string; citations: LibraryCitation[] } | null;
  knowMore: string;
  indianExample: string;
  didYouKnow: string;
  exploreNext: string[];
  check: { question: string; options: string[]; answerIndex: number };
}
export type LibraryReply =
  | { kind: 'answer'; id: string | null; inBook: 'grounded' | 'weak' | 'none'; answer: LibraryAnswer; balancePaise?: number; pricePaise?: number }
  | { kind: 'declined'; lane: 'other_subject' | 'unsafe' | 'upset'; message: string };

interface AskState {
  draft: string; asked: string; spoken: boolean; sending: boolean; reply: LibraryReply | null; error: string | null; picked: number | null;
  /** When the answer started "writing itself" on the page (ms), and whether the student chose "Show all". */
  typedFrom: number; typedAll: boolean;
  /** Page turns inside the Library (owner 2026-12-06): `turn` changes on every turn (it keys the turning pages),
   *  `dir` = which way. `pages` = this visit's answered questions (oldest first); `at` = the page shown, where
   *  at === pages.length is the empty ask page at the end. Kept in memory only (a reload starts a fresh book). */
  turn: number; dir: 'fwd' | 'back'; pages: LibraryPage[]; at: number;
}
export interface LibraryPage { asked: string; reply: LibraryReply; picked: number | null; /** ISO time it was asked */ when?: string }
const MAX_PAGES = 30;
export const libraryAsk = createStore<AskState>({ draft: '', asked: '', spoken: false, sending: false, reply: null, error: null, picked: null, typedFrom: 0, typedAll: false, turn: 0, dir: 'fwd', pages: [], at: 0 });

const RETRY_MESSAGE = 'Sorry, the librarian could not find that just now. Please ask once more: nothing was charged.';

/** Ask one question. A 'try_again' reply was already refunded by the server, so it is asked once more by itself. */
export async function askLibrary(question: string, spoken = false) {
  const q = question.trim();
  if (q.length < 3 || libraryAsk.get().sending) return;
  libraryAsk.set({ asked: q, spoken, sending: true, error: null, reply: null, picked: null, draft: '' });
  const g = studentGen();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = await api.libraryAsk({ question: q, spoken });
      if (g !== studentGen()) return; // another student signed in: this answer is not theirs
      const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const pages = [...libraryAsk.get().pages, { asked: q, reply, picked: null, when: new Date().toISOString() }].slice(-MAX_PAGES);
      libraryAsk.set({ reply, sending: false, typedFrom: Date.now(), typedAll: reduced, pages, at: pages.length - 1 });
      return;
    } catch (e) {
      if (g !== studentGen()) return;
      const retry = e instanceof ApiError && e.code === 'try_again' && attempt === 0;
      if (retry) { await new Promise((r) => setTimeout(r, 800)); continue; }
      const message = e instanceof ApiError ? (e.code === 'try_again' ? RETRY_MESSAGE : e.message) : 'Something went wrong. Try again.';
      libraryAsk.set({ sending: false, error: message, draft: q });
      return;
    }
  }
}

// ---------------------------------------------------------------- saved questions (owner 2026-12-06)
// Every answered question is saved by library-ask in library_questions (the student's own rows, RLS). Walking in loads
// the last SAVED_PAGES as earlier pages, so ◀ goes back through them after a reload or on another device. A plain
// read: no AI call, nothing charged. Loaded once per signed-in user per tab.
const SAVED_PAGES = 10;
let savedFor: string | null = null;
export async function loadSavedPages(userId: string) {
  if (savedFor === userId) return;
  savedFor = userId;
  const { data, error } = await supabase().from('library_questions')
    .select('id, question, in_book, answer, created_at').order('created_at', { ascending: false }).limit(SAVED_PAGES);
  if (savedFor !== userId) return; // another student signed in while this loaded
  if (error || !data) { savedFor = null; return; }
  const loaded: LibraryPage[] = (data as { id: string; question: string; in_book: 'grounded' | 'weak' | 'none'; answer: LibraryAnswer; created_at: string }[])
    .filter((r) => r.answer && typeof r.answer.knowMore === 'string' && r.answer.check)
    .reverse()
    .map((r) => ({ asked: r.question, reply: { kind: 'answer', id: r.id, inBook: r.in_book, answer: r.answer }, picked: null, when: r.created_at }));
  const s = libraryAsk.get();
  const have = new Set(s.pages.map((pg) => (pg.reply.kind === 'answer' ? pg.reply.id : null)).filter(Boolean));
  const older = loaded.filter((pg) => pg.reply.kind === 'answer' && !have.has(pg.reply.id));
  if (!older.length) return;
  const pages = [...older, ...s.pages].slice(-MAX_PAGES);
  // stay on the same page (the ask page stays the ask page; an answer page keeps its place)
  libraryAsk.set({ pages, at: s.at + (pages.length - s.pages.length) });
}
/** Signed out / another account: forget this book's pages. */
// Sign-out / another student (student-switch.ts): even when the Library page is not open.
onStudentChange(() => { savedFor = null; libraryAsk.reset(); });

export function forgetPages() {
  savedFor = null;
  libraryAsk.set({ pages: [], at: 0, asked: '', reply: null, picked: null, error: null, draft: '' });
}

/**
 * Turn to page `i` (0 = first question; pages.length = the empty ask page). Earlier answers show at once (no typing
 * again) with the self-check as the student left it. Nothing is asked or charged.
 */
export function goToPage(i: number) {
  const s = libraryAsk.get();
  if (s.sending || i < 0 || i > s.pages.length || i === s.at) return;
  const dir = i < s.at ? 'back' : 'fwd';
  const page = s.pages[i];
  libraryAsk.set(page
    ? { asked: page.asked, reply: page.reply, picked: page.picked, error: null, typedAll: true, at: i, dir, turn: s.turn + 1 }
    : { asked: '', reply: null, picked: null, error: null, typedFrom: 0, typedAll: false, at: i, dir, turn: s.turn + 1 });
}

/** Next question (owner 2026-12-06): turn to the empty ask page at the end, its box empty or with an Explore-next topic. */
export function nextQuestion(draft?: string) {
  const s = libraryAsk.get();
  if (s.sending) return;
  if (s.at === s.pages.length) { if (draft !== undefined) libraryAsk.set({ draft }); return; }
  goToPage(s.pages.length);
  if (draft !== undefined) libraryAsk.set({ draft });
}

const escHtml = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** **key words** -> highlighted, everything else escaped. */
const markedHtml = (t: string) => t.split('**').map((p, i) => (i % 2 ? `<mark>${escHtml(p)}</mark>` : escHtml(p))).join('');

/** One saved page as printable HTML (question, textbook part + NCERT citation, Know more, From the Library, Did you
 *  know?, Explore next, the self-check with its answer). */
function pageHtml(pg: LibraryPage, n: number): string {
  if (pg.reply.kind !== 'answer') return '';
  const a = pg.reply.answer;
  const cite = (a.textbook?.citations ?? [])
    .map((c) => `NCERT Class 10 Science, Ch ${c.chapterNumber ?? ''} · p. ${c.pages}${c.section ? ' · ' + c.section.split(' > ').pop() : ''}`)
    .join(' | ');
  const when = pg.when ? ' · ' + new Date(pg.when).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  let body = `<p class="pno">Page ${n}${escHtml(when)}</p><p class="label">My question</p><p class="q">${escHtml(pg.asked)}</p>`;
  if (a.textbook) body += `<p class="label">From your textbook</p><p class="a">${markedHtml(a.textbook.text)}</p><p class="cite">${escHtml(cite)}</p>`;
  body += `<p class="label">${a.textbook ? 'Let’s understand it' : 'From the Library'}</p><p class="a">${markedHtml(a.knowMore)}</p>`;
  if (a.indianExample) body += `<p class="lib"><b>${a.textbook ? 'From the Library' : 'In real life'}:</b> ${escHtml(a.indianExample)}</p>`;
  if (a.didYouKnow) body += `<p class="dyk"><b>Did you know?</b> ${escHtml(a.didYouKnow)}</p>`;
  if (a.exploreNext.length) body += `<p class="label">Explore next</p><p class="ex">${a.exploreNext.map(escHtml).join(' · ')}</p>`;
  body += `<div class="check"><p class="label">Check yourself</p><p>${escHtml(a.check.question)}</p>`
    + `<ol type="A">${a.check.options.map((o) => `<li>${escHtml(o)}</li>`).join('')}</ol>`
    + `<p class="ans">Answer: ${'ABCD'[a.check.answerIndex]}</p></div>`;
  return `<section>${body}</section>`;
}

/**
 * Save Library pages as a PDF (owner 2026-12-06: "this page / all pages / choose pages"). `indexes` = positions in
 * `pages`; each question starts on a new A4 sheet. Same way as the Online Class notebook: a new tab opens the print
 * dialog (Save as PDF); pop-ups blocked = the page is downloaded instead. Declined questions are never pages here.
 */
export function saveLibraryPages(indexes: number[]) {
  const s = libraryAsk.get();
  const chosen = [...new Set(indexes)].sort((x, y) => x - y).filter((i) => s.pages[i]?.reply.kind === 'answer');
  if (!chosen.length) return;
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const title = chosen.length === 1 ? s.pages[chosen[0]].asked.slice(0, 60) : `${chosen.length} questions`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Knowledge Library - ${escHtml(title)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font: 15px/1.6 Georgia, serif; color: #16171b; margin: 28px auto; max-width: 720px; padding: 0 16px; background: #fbf7ea; }
  h1 { font-size: 24px; margin: 0; } .sub { color: #7a5a1c; margin: 2px 0 18px; border-bottom: 2px solid #c4332b; padding-bottom: 8px; }
  section + section { break-before: page; margin-top: 40px; }
  .pno { margin: 0 0 4px; font-size: 12px; color: #9e2a24; letter-spacing: 0.08em; text-transform: uppercase; }
  .label { color: #7a5a1c; font-size: 13px; margin: 16px 0 2px; letter-spacing: 0.02em; }
  .q { color: #c4332b; font-size: 19px; margin: 0; } .a { color: #1f6b45; margin: 0; } .ex { margin: 0; }
  mark { background: #ffe680; color: #b3261e; font-weight: bold; padding: 0 2px; }
  .cite { display: inline-block; margin: 6px 0 0; padding: 2px 10px; font-size: 12px; color: #fff; background: #c4332b; }
  .lib { border-left: 3px solid #1f6b45; padding-left: 10px; color: #1f6b45; margin-top: 16px; }
  .dyk { background: #fbe6a2; padding: 8px 12px; border-radius: 4px; color: #6b4a12; }
  .check { border: 1px solid #d8ceb2; border-radius: 6px; padding: 2px 14px 10px; margin-top: 16px; break-inside: avoid; }
  .check ol { margin: 4px 0; } .ans { color: #1f6b45; font-weight: bold; margin: 6px 0 0; }
  .foot { margin-top: 28px; color: #888; font-size: 12px; }
</style></head><body>
<h1>VigyanVerse AI Knowledge Library</h1><p class="sub">Ask, Discover &amp; Learn · ${escHtml(today)}</p>
${chosen.map((i) => pageHtml(s.pages[i], i + 1)).join('\n')}
<p class="foot">Written by AI to help you learn. The textbook part and its page come from the NCERT Class 10 Science book. vigyanverseai.live</p>
<script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) {
    // Pop-ups blocked: download the page instead (it opens in any browser and prints from there).
    const link = document.createElement('a');
    link.href = url;
    link.download = 'knowledge-library.html';
    link.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function pickCheck(i: number) {
  const s = libraryAsk.get();
  if (s.picked !== null) return;
  const pages = s.pages.map((p, k) => (k === s.at ? { ...p, picked: i } : p));
  libraryAsk.set({ picked: i, pages });
}

// ---------------------------------------------------------------- the answer "writes itself" (display only, free)
// The full answer arrives and is checked by the server first; the page then reveals it like a pen writing, block after
// block in reading order, at TYPE_CPS characters a second. "Show all" (or reduced motion) shows everything at once.
export const TYPE_CPS = 95;
export type TypedBlock = 'textbook' | 'knowMore' | 'india' | 'dyk';
const plainLength = (s: string) => s.replace(/\*\*/g, '').length;
/** Character offset of each block in the writing order (textbook first when there is one). */
export function typingPlan(a: LibraryAnswer): { offsets: Record<TypedBlock, number>; total: number } {
  const order: [TypedBlock, string][] = [['textbook', a.textbook?.text ?? ''], ['knowMore', a.knowMore], ['india', a.indianExample], ['dyk', a.didYouKnow]];
  const offsets = {} as Record<TypedBlock, number>;
  let at = 0;
  for (const [k, text] of order) { offsets[k] = at; at += plainLength(text); }
  return { offsets, total: at };
}
export function showAllTyping() { libraryAsk.set({ typedAll: true }); }
