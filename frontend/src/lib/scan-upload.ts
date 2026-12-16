'use client';

// SCAN EXAM PAPER (phase 1, "Write on paper"; ../scanexam.txt 5.3): the browser's part of a page photo. Each photo is
// shrunk (long edge 1800 px, JPEG 0.82) and checked BEFORE it is uploaded: too dark, blurred or too small -> "Take it
// again". The thresholds are fixed here and tuned in the eval (scanexam-plan.md Task 10). Uploads go to the private
// bucket exam-scans at <student uid>/<attempt id>/<random>.jpg; the storage policies only let the student add to their
// OWN paper while its upload window is open. judgeQuality is pure (checked by scripts/check-scan-quality.ts).

export type ScanProblem = 'dark' | 'blurred' | 'small';
export interface Quality { ok: boolean; problem: ScanProblem | null }
export interface PhotoStats { meanLuma: number; lapVariance: number; width: number; height: number }

export const QUALITY_LIMITS = { dark: 60, blurred: 80, small: 900 } as const;
const LONG_EDGE = 1800;
const JPEG_QUALITY = 0.82;
/** The sharpness / brightness numbers are measured on a copy this big (fast, and the same for every phone). */
const ANALYSE_EDGE = 1000;

/** Dark first (more light fixes it), then blurred, then too small. */
export function judgeQuality(stats: PhotoStats): Quality {
  if (stats.meanLuma < QUALITY_LIMITS.dark) return { ok: false, problem: 'dark' };
  if (stats.lapVariance < QUALITY_LIMITS.blurred) return { ok: false, problem: 'blurred' };
  if (Math.min(stats.width, stats.height) < QUALITY_LIMITS.small) return { ok: false, problem: 'small' };
  return { ok: true, problem: null };
}

export const PROBLEM_NOTE: Record<ScanProblem, string> = {
  dark: 'This photo is too dark. Turn on a light or move near a window, then take it again.',
  blurred: 'This photo is blurred. Hold the phone still, tap the page to focus, then take it again.',
  small: 'This photo is too small to read. Fill the screen with the page, then take it again.',
};

/** The photo, turned the right way up (the phone's EXIF rotation). */
async function decode(file: Blob): Promise<{ src: CanvasImageSource; width: number; height: number; done: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { src: bmp, width: bmp.width, height: bmp.height, done: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('not_an_image'); }
    return { src: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  }
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Mean brightness (0-255) and the variance of the Laplacian (sharp edges = high) of a greyscale copy. */
function measure(src: CanvasImageSource, width: number, height: number): { meanLuma: number; lapVariance: number } {
  const k = Math.min(1, ANALYSE_EDGE / Math.max(width, height));
  const w = Math.max(3, Math.round(width * k)), h = Math.max(3, Math.round(height * k));
  const ctx = canvas(w, h).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const grey = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0, j = 0; j < grey.length; i += 4, j++) {
    const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    grey[j] = y;
    sum += y;
  }
  let n = 0, mean = 0, m2 = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = grey[i - 1] + grey[i + 1] + grey[i - w] + grey[i + w] - 4 * grey[i];
      n++;
      const d = lap - mean;
      mean += d / n;
      m2 += d * (lap - mean);
    }
  }
  return { meanLuma: sum / grey.length, lapVariance: n > 1 ? m2 / (n - 1) : 0 };
}

/** Long edge 1800 px (never enlarged), JPEG 0.82, plus the numbers judgeQuality needs. */
export async function shrinkPhoto(file: File): Promise<{ blob: Blob; stats: PhotoStats }> {
  const img = await decode(file);
  try {
    const k = Math.min(1, LONG_EDGE / Math.max(img.width, img.height));
    const w = Math.round(img.width * k), h = Math.round(img.height * k);
    const c = canvas(w, h);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; // a transparent PNG would turn black in a JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img.src, 0, 0, w, h);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode_failed'))), 'image/jpeg', JPEG_QUALITY));
    return { blob, stats: { ...measure(img.src, img.width, img.height), width: w, height: h } };
  } finally {
    img.done();
  }
}

/** Upload one page (no overwrite). Returns its storage key <uid>/<attempt>/<uuid>.jpg. */
export async function uploadPage(attemptId: string, blob: Blob): Promise<string> {
  const { supabase } = await import('./supabase');
  const { data } = await supabase().auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) throw new Error('signed_out');
  const key = `${uid}/${attemptId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase().storage.from('exam-scans').upload(key, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return key;
}

/** Delete one page (only while the upload window is open; the policy checks it). */
export async function removePageObject(key: string): Promise<void> {
  const { supabase } = await import('./supabase');
  const { error } = await supabase().storage.from('exam-scans').remove([key]);
  if (error) throw error;
}

/** Short-lived thumbnails for pages uploaded from another device. */
export async function signedThumbs(keys: string[]): Promise<Record<string, string>> {
  if (!keys.length) return {};
  const { supabase } = await import('./supabase');
  const { data } = await supabase().storage.from('exam-scans').createSignedUrls(keys, 900);
  const out: Record<string, string> = {};
  for (const r of data ?? []) if (r.path && r.signedUrl) out[r.path] = r.signedUrl;
  return out;
}
