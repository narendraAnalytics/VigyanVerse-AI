'use client';

// "Other schools" answer key (owner 2026-12-21, scankey.txt). The paper and the key live ONLY here, in this tab's memory:
// nothing is saved on our server or in the browser's storage. Closing or refreshing the tab loses them (the page warns).
// Steps: read (Edge Function) -> the teacher confirms the list -> solve + check, a few questions per request -> the key.
import { api, ApiError } from './api';
import { shrink } from './homework-store';
import { cutPictures } from './paper-pictures';
import { createStore } from './store';
import { onStudentChange, studentGen } from './student-switch';
import { dayTime, keyPages, waiting, type KeyHeading, type KeyItem, type KeyQuestion } from './school-key';

const MAX_PHOTOS = 6;
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const BATCH = { mcq: 16, written: 8 } as const; // the server takes at most 16 at a time
const AT_ONCE = 3;

export type KeyPhase = 'idle' | 'reading' | 'confirm' | 'solving' | 'key';
interface Batch { questions: KeyQuestion[]; state: 'waiting' | 'solving' | 'checking' | 'done'; items: KeyItem[] }

export interface SchoolKeyState {
  phase: KeyPhase;
  /** what the teacher picked; `url` is an object URL (PDF) or the shrunk photo itself */
  files: { name: string; url: string; pdf: boolean; data: string }[];
  head: KeyHeading | null;
  questions: KeyQuestion[];
  batches: Batch[];
  items: KeyItem[];
  /** question id -> its printed picture, cut out of the PDF in this tab (lib/paper-pictures.ts) */
  pictures: Record<string, string>;
  page: number;
  dir: 'fwd' | 'back';
  /** day and time it was approved, as printed */
  approved: string | null;
  printed: boolean;
  error: string | null;
}

export const schoolKey = createStore<SchoolKeyState>({
  phase: 'idle', files: [], head: null, questions: [], batches: [], items: [], pictures: {}, page: 0, dir: 'fwd', approved: null, printed: false, error: null,
});
const { get, set } = schoolKey;

// Every new paper (or Clear, or another account) moves this on: an answer for the old one is dropped.
let run = 0;
const token = () => `${run}:${studentGen()}`;
const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

export function clearSchoolKey() {
  run += 1;
  for (const f of get().files) if (f.pdf) URL.revokeObjectURL(f.url);
  schoolKey.reset();
}
onStudentChange(clearSchoolKey);

const asDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).replace(/^data:[^;,]*/, 'data:application/pdf'));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});

/** One PDF, or the photos of the pages in order. */
export async function pickPaper(list: FileList | null) {
  const files = [...(list ?? [])];
  if (!files.length) return;
  clearSchoolKey();
  const mine = token();
  const pdf = files.find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (pdf && files.length > 1) return set({ error: 'Choose one PDF, or photos of the pages. Not both.' });
  if (pdf && pdf.size > MAX_PDF_BYTES) return set({ error: 'That PDF is too big. Keep it under 5 MB.' });
  if (files.length > MAX_PHOTOS) return set({ error: `Choose up to ${MAX_PHOTOS} photos.` });
  try {
    const ready = pdf
      ? [{ name: pdf.name, url: URL.createObjectURL(pdf), pdf: true, data: await asDataUrl(pdf) }]
      : await Promise.all(files.map(async (f) => { const data = await shrink(f); return { name: f.name, url: data, pdf: false, data }; }));
    if (mine === token()) set({ files: ready, error: null });
  } catch {
    if (mine === token()) set({ error: 'That file could not be opened. Choose a PDF or a photo.' });
  }
}

export async function readPaper() {
  const { files, phase } = get();
  if (!files.length || phase === 'reading' || phase === 'solving') return;
  const mine = token();
  set({ phase: 'reading', error: null });
  try {
    const { paper } = await api.schoolKeyRead(files.map((f) => f.data));
    if (mine !== token()) return;
    const { questions, ...head } = paper;
    set({ phase: 'confirm', head, questions });
    // a picture that cannot be cut out is no error: its description stays
    if (files[0].pdf) cutPictures(files[0].data, questions).then((pictures) => { if (mine === token()) set({ pictures }); }, (e) => console.warn('paper pictures', e));
  } catch (e) {
    if (mine === token()) set({ phase: 'idle', error: message(e) });
  }
}

export const setHead = (patch: Partial<KeyHeading>) => set((s) => (s.head ? { head: { ...s.head, ...patch }, printed: false } : {}));
export const setQuestionMarks = (id: string, marks: number) => set((s) => ({ questions: s.questions.map((q) => (q.id === id ? { ...q, marks } : q)) }));

/** Write the key (or carry on with the batches that did not finish). */
export async function writeKey() {
  const s = get();
  if (!s.head || (s.phase !== 'confirm')) return;
  const mine = token();
  if (!s.batches.some((b) => b.state === 'done')) {
    const batches: Batch[] = [];
    for (const type of ['mcq', 'written'] as const) {
      const qs = s.questions.filter((q) => q.type === type);
      for (let i = 0; i < qs.length; i += BATCH[type]) batches.push({ questions: qs.slice(i, i + BATCH[type]), state: 'waiting', items: [] });
    }
    set({ batches });
  }
  set({ phase: 'solving', error: null });
  const head = { className: s.head.className, subject: s.head.subject, chapter: s.head.chapter }; // no school or teacher name
  const patch = (i: number, p: Partial<Batch>) => set((x) => ({ batches: x.batches.map((b, k) => (k === i ? { ...b, ...p } : b)) }));
  const todo = get().batches.flatMap((b, i) => (b.state === 'done' ? [] : [i]));
  let failed: string | null = null;

  const one = async (i: number) => {
    const { questions } = get().batches[i];
    for (let attempt = 1; ; attempt++) {
      try {
        patch(i, { state: 'solving' });
        const solved = await api.schoolKeySolve({ head, questions });
        if (mine !== token()) return;
        patch(i, { state: 'checking' });
        const { items } = await api.schoolKeyCheck({ head, questions, ...solved });
        if (mine === token()) patch(i, { state: 'done', items });
        return;
      } catch (e) {
        if (mine !== token()) return;
        if (attempt === 1 && e instanceof ApiError && e.code === 'try_again') continue;
        patch(i, { state: 'waiting' });
        failed = message(e);
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (todo.length && !failed && mine === token()) await one(todo.shift()!);
  }));
  if (mine !== token()) return;
  if (failed) return set({ phase: 'confirm', error: failed });
  const order = new Map(s.questions.map((q, i) => [q.id, i]));
  const items = get().batches.flatMap((b) => b.items).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  set({ phase: 'key', items, page: 0, dir: 'fwd', approved: null, printed: false });
}

export function goToKeyPage(page: number) {
  const s = get();
  const last = keyPages(s.items).length - 1;
  const to = Math.max(0, Math.min(last, page));
  if (to !== s.page) set({ page: to, dir: to < s.page ? 'back' : 'fwd' });
}
export const goToQuestion = (index: number) => goToKeyPage(keyPages(get().items).findIndex((p) => p.includes(index)));

/** The teacher's own change, or "Looks right". An approved key goes back to draft when an answer changes. */
export function saveAnswer(id: string, change: Partial<KeyItem> | null) {
  set((s) => ({
    items: s.items.map((i) => (i.id !== id ? i : change ? { ...i, ...change, teacher: 'edited' } : { ...i, teacher: i.teacher ?? 'seen' })),
    ...(change ? { approved: null, printed: false } : {}),
  }));
}

export function approveKey() {
  if (get().items.some(waiting)) return;
  set({ approved: dayTime(), printed: false });
}
export const markPrinted = () => set({ printed: true });
