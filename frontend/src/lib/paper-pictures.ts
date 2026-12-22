// The printed picture of a question, cut out of the teacher's own PDF (owner 2026-12-22: "where is the image?"). All in this
// tab, by code: pdf.js gives every word's place, so the question is found by its words, and the biggest drawing between it
// and the next question is its picture. No AI, nothing is sent. Not found (or photos instead of a PDF) = the words stay.
import type { KeyQuestion } from './school-key';

const SCALE = 3; // sharp enough for the A4 printout
const CELL = 2; // the search works on squares of 2 points
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Word extends Box { text: string }

const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The printed words a question starts with (without the reader's [ picture ] words). */
const startOf = (t: string) => squash(t.replace(/\[[^[\]]*\]?/g, ' ')).slice(0, 28);
export const hasPicture = (q: Pick<KeyQuestion, 'figure' | 'passage' | 'text'>) => q.figure && /\[[^[\]]{12,}\]/.test(`${q.passage} ${q.text}`);

/** Where a question's first words are printed on a page. */
export function findStart(words: Word[], text: string): Word | null {
  const want = startOf(text);
  if (want.length < 8) return null;
  let all = '';
  const from: number[] = [];
  words.forEach((w, i) => { for (const c of squash(w.text)) { all += c; from.push(i); } });
  const at = all.indexOf(want);
  return at < 0 ? null : words[from[at]];
}

/** The part of the page that belongs to a question: down to the next question in its column, as wide as its column. */
export function bandOf(start: Word, others: Word[], page: { w: number; h: number }): Box {
  const right = Math.min(page.w, ...others.filter((o) => o.x0 > start.x0 + page.w * 0.25).map((o) => o.x0 - 30));
  const below = others.filter((o) => o.y0 > start.y0 + 4 && Math.abs(o.x0 - start.x0) < page.w * 0.2).map((o) => o.y0 - 4);
  return { x0: Math.max(0, start.x0 - 30), y0: Math.max(0, start.y0 - 8), x1: right, y1: Math.min(page.h * 0.95, ...below) };
}

const gap = (a: Box, b: Box) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
const join = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const area = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);

/** The biggest drawing in the band. `ink(x, y)` = something is printed there (points); the words are taken out first. */
export function findPicture(ink: (x: number, y: number) => boolean, words: Word[], band: Box): Box | null {
  const w = Math.floor((band.x1 - band.x0) / CELL), h = Math.floor((band.y1 - band.y0) / CELL);
  if (w < 10 || h < 10) return null;
  const inside = words.filter((t) => t.text.trim() && gap(t, band) < 0);
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink(band.x0 + (x + 0.5) * CELL, band.y0 + (y + 0.5) * CELL)) on[y * w + x] = 1;
  for (const t of inside) {
    for (let y = Math.max(0, Math.floor((t.y0 - 2 - band.y0) / CELL)); y <= Math.min(h - 1, (t.y1 + 2 - band.y0) / CELL); y++) {
      for (let x = Math.max(0, Math.floor((t.x0 - 1 - band.x0) / CELL)); x <= Math.min(w - 1, (t.x1 + 1 - band.x0) / CELL); x++) on[y * w + x] = 0;
    }
  }
  // the thin lines between two columns or two questions run right across the band: out, or they would join everything
  const clearLines = (lines: number, along: number, at: (line: number, k: number) => number) => {
    const full = Array.from({ length: lines }, (_, l) => { let c = 0; for (let k = 0; k < along; k++) c += on[at(l, k)]; return c > along * 0.8; });
    for (let l = 0; l < lines; l++) {
      if (!full[l]) continue;
      let end = l;
      while (full[end + 1]) end++;
      if (end - l < 3) for (let i = l; i <= end; i++) for (let k = 0; k < along; k++) on[at(i, k)] = 0;
      l = end;
    }
  };
  clearLines(w, h, (x, y) => y * w + x);
  clearLines(h, w, (y, x) => y * w + x);
  // joined-up shapes (a gap of up to 3 squares still counts as joined)
  const shapes: Box[] = [];
  for (let i = 0; i < on.length; i++) {
    if (on[i] !== 1) continue;
    on[i] = 2;
    const todo = [i];
    let b: Box | null = null;
    while (todo.length) {
      const c = todo.pop()!, cx = c % w, cy = (c - cx) / w;
      const cell = { x0: band.x0 + cx * CELL, y0: band.y0 + cy * CELL, x1: band.x0 + (cx + 1) * CELL, y1: band.y0 + (cy + 1) * CELL };
      b = b ? join(b, cell) : cell;
      for (let y = Math.max(0, cy - 3); y <= Math.min(h - 1, cy + 3); y++) for (let x = Math.max(0, cx - 3); x <= Math.min(w - 1, cx + 3); x++) {
        if (on[y * w + x] === 1) { on[y * w + x] = 2; todo.push(y * w + x); }
      }
    }
    // lines between questions and the coloured bar of a section are not pictures
    const bw = b!.x1 - b!.x0, bh = b!.y1 - b!.y0;
    if (bw > 6 && bh > 6 && !(bw > (band.x1 - band.x0) * 0.8 && bh < 40)) shapes.push(b!);
  }
  shapes.sort((a, b) => area(b) - area(a));
  let pic = shapes[0];
  if (!pic || pic.x1 - pic.x0 < 40 || pic.y1 - pic.y0 < 40) return null;
  // its other pieces (three test tubes side by side), then its labels: short words in it or right beside it
  for (const s of [...shapes.slice(1), ...shapes.slice(1)]) if (gap(s, pic) < 16 && area(s) > 150) pic = join(pic, s);
  const core = pic;
  for (const t of inside) if (gap(t, core) < 0 || (gap(t, core) < 10 && t.text.trim().length <= 24 && !/^\[?\d+\]$|^\(?[a-z]\)$/i.test(t.text.trim()))) pic = join(pic, t);
  const pad = 5;
  return { x0: Math.max(band.x0, pic.x0 - pad), y0: Math.max(band.y0, pic.y0 - pad), x1: Math.min(band.x1, pic.x1 + pad), y1: Math.min(band.y1, pic.y1 + pad) };
}

/** Question id -> the picture (PNG data URL). Parts of one case share the picture of their passage. */
export async function cutPictures(dataUrl: string, questions: KeyQuestion[]): Promise<Record<string, string>> {
  const wanted = questions.filter(hasPicture);
  const out: Record<string, string> = {};
  if (!wanted.length) return out;
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const words = wordsOf((await page.getTextContent()).items, view.transform);
      const textOf = (q: KeyQuestion) => q.passage || q.text;
      const mine = wanted.flatMap((q) => { const at = out[q.id] ? null : findStart(words, textOf(q)); return at ? [{ q, at }] : []; });
      if (!mine.length) continue;
      const starts = [...new Set(questions.flatMap((q) => [q.passage || q.text]))].flatMap((t) => findStart(words, t) ?? []);
      const canvas = document.createElement('canvas');
      const big = page.getViewport({ scale: SCALE });
      canvas.width = Math.ceil(big.width);
      canvas.height = Math.ceil(big.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      await page.render({ canvas, canvasContext: ctx, viewport: big }).promise;
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const ink = inkOf(px.data, canvas.width, canvas.height);
      for (const { q, at } of mine) {
        const box = findPicture(ink, words, bandOf(at, starts.filter((s) => s !== at), { w: view.width, h: view.height }));
        if (!box) continue;
        const cut = document.createElement('canvas');
        cut.width = Math.round((box.x1 - box.x0) * SCALE);
        cut.height = Math.round((box.y1 - box.y0) * SCALE);
        cut.getContext('2d')!.drawImage(canvas, box.x0 * SCALE, box.y0 * SCALE, cut.width, cut.height, 0, 0, cut.width, cut.height);
        out[q.id] = cut.toDataURL('image/png');
      }
    }
  } finally {
    void task.destroy();
  }
  return out;
}

/** pdf.js words with their boxes, in points from the top left of the page. */
export function wordsOf(items: readonly object[], view: number[]): Word[] {
  return items.flatMap((i) => {
    if (!('str' in i)) return [];
    const { str, transform: t, width, height } = i as { str: string; transform: number[]; width: number; height: number };
    const x = view[0] * t[4] + view[2] * t[5] + view[4], y = view[1] * t[4] + view[3] * t[5] + view[5];
    return [{ text: str, x0: x, x1: x + width, y0: y - height * 0.85, y1: y + height * 0.25 }];
  });
}

/** Anything darker than near-white around a point (3 x 3 dots, so a hairline is not missed). */
export function inkOf(data: Uint8ClampedArray, width: number, height: number, scale = SCALE) {
  return (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      const px = Math.floor(x * scale) + dx, py = Math.floor(y * scale) + dy;
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const o = (py * width + px) * 4;
      if (data[o + 3] > 0 && Math.min(data[o], data[o + 1], data[o + 2]) < 236) return true;
    }
    return false;
  };
}
