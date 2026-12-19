// Check my homework (owner 2026-12-12; backend: Edge Function homework-check, agents/homework.ts). The student picks a
// photo of ONE homework answer (question + answer on the page) in the AI Tutor's photo box ("This photo is: My homework").
// The photo is shrunk (max 1600 px, JPEG: this also drops location data), can be turned, and is sent ONCE; it is never
// uploaded to storage. The function answers with a row id at once and works in the background: we poll the student's
// own homework_checks row. A sideways / upside-down photo comes back as 'turn': we turn it and send it again by
// ourselves (that first read was free). Marks come from the server (code), never from here.
import { createStore } from './store';
import { onStudentChange, studentGen } from './student-switch';
import { api, ApiError } from './api';
import { supabase } from './supabase';
import { askTopUp, hasCredits, noteBalance, priceOf, refreshBalance } from './wallet-store';
import type { TeacherId } from './class-teachers';

export type HwStatus = 'working' | 'done' | 'unreadable' | 'turn' | 'face' | 'no_question' | 'declined' | 'no_credits' | 'failed';

export interface HwLine { n: number; text: string; isQuestion: boolean; struck: boolean; unsure: boolean }
export interface HwPoint {
  id: string; marks: number; text: string; source: string; found: boolean; awarded: number; evidence: string; where: string;
  unsure: boolean; why: string; refused: string; secondOpinion: 'agreed' | 'disagreed' | 'unavailable' | null;
  /** 'NCERT Ch 6 · p. 110-111' for a textbook point (reports from 2026-12-12 on), else null / missing */
  cite?: string | null;
  /** earned as half: right, but leaves out 'lacks' (reports from 2026-12-19 on) */
  half?: boolean; lacks?: string;
}
export interface HwReport {
  subject: 'physics' | 'chemistry' | 'biology';
  question: string; totalMarks: number; marks: number; marksFrom: 'page' | 'student' | 'teacher';
  inBook: 'grounded' | 'weak' | 'none';
  citations: { chapterNumber: number | null; chapterTitle: string; pages: string; section: string | null }[];
  photo: { rotation: number; blur: string; light: string; angle: string; handwriting: string; cutOff: boolean };
  lines: HwLine[];
  diagram: { present: boolean; drawing: string; labels: { id: string; text: string; pointsTo: string; correctPlace: boolean | null; why: string; unsure: boolean }[]; issues: string[] };
  points: HwPoint[];
  firstWrongStep: { line: number | null; labelId: string | null; wrote: string; shouldBe: string; why: string; confirmedByCode: boolean } | null;
  mistakeType: string;
  feedback: {
    overall: string; steps: { line?: number | null; labelId?: string | null; verdict: 'good' | 'mistake' | 'missing' | 'crossed_out'; comment: string }[];
    mistakeExplained: string; correctWorking: string[]; checkYourself: string; conceptNote: string; photoNote: string; unclearWords: string[];
    /** 2-3 tips for full marks next time (reports from 2026-12-19 on) */
    nextTime?: string[];
    /** wrong sentences that cost no mark (reports from 2026-12-19 on) */
    watchOut?: string[];
  };
  /** made by code from the points (reports from 2026-12-19 on; older reports have none) */
  lostMarks?: { pointId: string; lost: number; reason: string }[];
  missingIdeas?: { pointId: string; text: string; cite: string | null }[];
}
export interface HwRow {
  id: string; status: HwStatus; teacher: TeacherId | null; message: string | null; detail: Record<string, unknown>;
  report: HwReport | null; created_at: string; balance_paise: number | null;
}

type Phase = 'idle' | 'preparing' | 'preview' | 'sending' | 'working' | 'result';

interface HomeworkState {
  phase: Phase;
  /** the shrunk photo (data URL), shown in the preview and sent */
  image: string | null;
  /** marks for the question: null = "as written on the page" */
  marks: number | null;
  row: HwRow | null;
  /** a note above the drop area (free stops, errors) */
  note: { kind: 'info' | 'error'; text: string } | null;
  /** seconds since the check started (for the waiting screen) */
  seconds: number;
  /** the report is open (portal) */
  open: boolean;
  turnedBySystem: boolean;
  /** a SAVED report opened from the shelf (shown on top; closing it keeps the photo box as it was) */
  viewing: HwRow | null;
}

/** One saved check on the "My checked homework" shelf (numbers only: the report is read when it is opened). */
export interface HwShelfItem {
  id: string; created_at: string; subject: 'physics' | 'chemistry' | 'biology' | null; question: string | null;
  marks: number | null; total_marks: number | null;
}
interface ShelfState {
  /** the account the list belongs to (a different sign-in never sees it) */
  owner: string | null;
  items: HwShelfItem[] | null;
  loading: boolean;
  error: string | null;
  /** the item whose report is being fetched, or whose delete is being asked / done */
  opening: string | null;
  confirmDelete: string | null;
  deleting: string | null;
}

export const homework = createStore<HomeworkState>({
  phase: 'idle', image: null, marks: null, row: null, note: null, seconds: 0, open: false, turnedBySystem: false, viewing: null,
});
export const homeworkShelf = createStore<ShelfState>({
  owner: null, items: null, loading: false, error: null, opening: null, confirmDelete: null, deleting: null,
});
export const SHELF_SIZE = 10;
// Sign-out / another student (student-switch.ts): the open photo / report and the shelf go; a check still being
// marked stops polling (studentGen) and is never shown to the next student (it stays on the first one's shelf).
onStudentChange(() => { homework.reset(); homeworkShelf.reset(); });

const MAX_SIDE = 1600;
const POLL_MS = 2500;
const GIVE_UP_MS = 170_000; // the server stops at 150 s

async function drawTo(source: CanvasImageSource, w: number, h: number, quarterTurns: number): Promise<string> {
  const turns = ((quarterTurns % 4) + 4) % 4;
  const canvas = document.createElement('canvas');
  canvas.width = turns % 2 ? h : w;
  canvas.height = turns % 2 ? w : h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(source, -w / 2, -h / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.86);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = url;
  });
}

/** A picked file -> a shrunk JPEG (EXIF orientation applied, location data dropped). */
export async function pickHomeworkPhoto(file: File) {
  homework.set({ phase: 'preparing', note: null, row: null, turnedBySystem: false });
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const image = await drawTo(bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale), 0);
    bitmap.close();
    homework.set({ phase: 'preview', image });
  } catch {
    homework.set({ phase: 'idle', note: { kind: 'error', text: 'That file could not be opened as a photo. Please try a PNG, JPEG or WebP picture.' } });
  }
}

/** Turn the preview a quarter turn clockwise (times = 1, 2 or 3). */
export async function turnHomeworkPhoto(times = 1) {
  const { image } = homework.get();
  if (!image) return;
  const img = await loadImage(image);
  homework.set({ image: await drawTo(img, img.naturalWidth, img.naturalHeight, times) });
}

export function setHomeworkMarks(marks: number | null) {
  homework.set({ marks });
}

export function clearHomework() {
  homework.set({ viewing: null, phase: 'idle', image: null, row: null, note: null, open: false, seconds: 0, turnedBySystem: false });
}

const FREE_NOTE: Partial<Record<HwStatus, string>> = {
  face: 'I can see a person in this photo. Please take it again with only your notebook in it. Nothing was charged.',
  no_question: 'I could not find the question on the page. Write the question above your answer and take the photo again. Nothing was charged.',
  failed: 'Sorry, your teacher could not finish this check. Nothing was charged: please try once more.',
};

export async function sendHomework(): Promise<void> {
  const s = homework.get();
  if (!s.image || s.phase === 'sending' || s.phase === 'working') return;
  if (!hasCredits('homework_check', 'check your homework')) return;
  homework.set({ phase: 'sending', note: null, seconds: 0 });
  const g = studentGen();
  let id: string;
  try {
    id = (await api.homeworkCheck({ image: s.image, marks: s.marks })).id;
    if (g !== studentGen()) return;
  } catch (e) {
    if (g !== studentGen()) return;
    const err = e instanceof ApiError ? e : null;
    if (err?.code === 'no_credits') askTopUp('check your homework', priceOf('homework_check'));
    homework.set({ phase: 'preview', note: { kind: 'error', text: err?.message ?? 'The check could not start. Please try again.' } });
    return;
  }
  homework.set({ phase: 'working' });
  const started = Date.now();
  const tick = window.setInterval(() => homework.set({ seconds: Math.round((Date.now() - started) / 1000) }), 1000);
  try {
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const res = await supabase().from('homework_checks')
        .select('id, status, teacher, message, detail, report, created_at, balance_paise').eq('id', id).limit(1);
      if (g !== studentGen()) return; // another student signed in: stop here
      const row = (res.data as HwRow[] | null)?.[0];
      if (row && row.status !== 'working') { await finish(row); return; }
      if (Date.now() - started > GIVE_UP_MS) {
        homework.set({ phase: 'preview', note: { kind: 'error', text: 'This is taking too long. Please try again in a minute: if you were charged, it will be refunded.' } });
        return;
      }
    }
  } finally {
    window.clearInterval(tick);
  }
}

async function finish(row: HwRow) {
  if (row.balance_paise != null) noteBalance(row.balance_paise);
  else void refreshBalance();
  const s = homework.get();
  switch (row.status) {
    case 'done':
      homework.set({ phase: 'result', row, open: true });
      void loadHomeworkShelf();
      return;
    case 'turn': {
      // the reader saw a sideways / upside-down page (free): turn it and send once more, by ourselves
      const rotation = Number(row.detail?.rotation ?? 0);
      if (!s.turnedBySystem && [90, 180, 270].includes(rotation)) {
        await turnHomeworkPhoto(rotation / 90);
        homework.set({ phase: 'preview', turnedBySystem: true, note: { kind: 'info', text: 'Your photo was turned, so I set it upright and am checking it again (the first look was free).' } });
        await sendHomework();
        return;
      }
      homework.set({ phase: 'preview', note: { kind: 'error', text: 'Your photo still looks turned. Use the Turn button until the writing is upright, then press Check. Nothing was charged.' } });
      return;
    }
    case 'unreadable':
      homework.set({ phase: 'preview', note: { kind: 'error', text: `${row.message || 'I could not read this photo clearly.'} ${String(row.detail?.tip ?? '')} Nothing was charged.`.trim() } });
      return;
    case 'declined':
      homework.set({ phase: 'preview', note: { kind: 'info', text: row.message ?? 'This does not look like science homework. Nothing was charged.' } });
      return;
    case 'no_credits':
      homework.set({ phase: 'preview' });
      askTopUp('check your homework', Number(row.detail?.pricePaise ?? priceOf('homework_check')), row.balance_paise ?? undefined);
      return;
    default:
      homework.set({ phase: 'preview', note: { kind: 'error', text: FREE_NOTE[row.status] ?? FREE_NOTE.failed! } });
  }
}

export function openHomeworkReport(open: boolean) {
  homework.set({ open });
}

/** Close whatever report is on screen: a saved one just closes; the new one gives a fresh photo box (owner 2026-12-13). */
export function closeHomeworkReport() {
  if (homework.get().viewing) homework.set({ viewing: null });
  else clearHomework();
}

// ---------------------------------------------------------------- the shelf: the last SHELF_SIZE finished checks
// RLS: a student reads / deletes only their own homework_checks rows. The photo was never stored.
export async function loadHomeworkShelf(): Promise<void> {
  const { data: auth } = await supabase().auth.getSession();
  const uid = auth.session?.user.id ?? null;
  if (!uid) { homeworkShelf.set({ owner: null, items: null, loading: false, error: null }); return; }
  const first = homeworkShelf.get().owner !== uid;
  homeworkShelf.set(first ? { owner: uid, items: null, loading: true, error: null, confirmDelete: null } : { loading: true, error: null });
  const { data, error } = await supabase().from('homework_checks')
    .select('id, created_at, subject, question, marks, total_marks')
    .eq('status', 'done').order('created_at', { ascending: false }).limit(SHELF_SIZE);
  if (homeworkShelf.get().owner !== uid) return;
  if (error) { homeworkShelf.set({ loading: false, error: 'Your shelf could not be loaded. Please try again.' }); return; }
  homeworkShelf.set({ loading: false, items: (data as HwShelfItem[] | null) ?? [] });
}

/** Open a saved report again (free: no AI call, it is read from the student's own row). */
export async function openSavedHomework(id: string): Promise<void> {
  if (homeworkShelf.get().opening) return;
  homeworkShelf.set({ opening: id, error: null, confirmDelete: null });
  const g = studentGen();
  const { data, error } = await supabase().from('homework_checks')
    .select('id, status, teacher, message, detail, report, created_at, balance_paise').eq('id', id).limit(1);
  if (g !== studentGen()) return;
  homeworkShelf.set({ opening: null });
  const row = (data as HwRow[] | null)?.[0];
  if (error || !row?.report) { homeworkShelf.set({ error: 'That report could not be opened. Please try again.' }); return; }
  homework.set({ viewing: row });
}

export function askDeleteHomework(id: string | null) {
  homeworkShelf.set({ confirmDelete: id });
}

export async function deleteSavedHomework(id: string): Promise<void> {
  homeworkShelf.set({ deleting: id, error: null });
  const { error } = await supabase().from('homework_checks').delete().eq('id', id);
  const st = homeworkShelf.get();
  if (error) { homeworkShelf.set({ deleting: null, error: 'It could not be deleted. Please try again.' }); return; }
  homeworkShelf.set({ deleting: null, confirmDelete: null, items: (st.items ?? []).filter((i) => i.id !== id) });
  if (homework.get().viewing?.id === id) homework.set({ viewing: null });
  if (homework.get().row?.id === id) clearHomework();
  void loadHomeworkShelf(); // an older check moves up into the 10
}

// Dev only: window.__hwLast() reopens your latest finished report (to check the report's look without a new check).
if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
  (window as unknown as { __hwLast: () => Promise<void> }).__hwLast = async () => {
    const { data } = await supabase().from('homework_checks').select('*').eq('status', 'done').order('created_at', { ascending: false }).limit(1);
    if (data?.[0]) homework.set({ row: data[0] as HwRow, phase: 'result', open: true });
  };
}
