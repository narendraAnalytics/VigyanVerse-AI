'use client';

import { createStore } from './store';
import { onStudentChange, studentGen } from './student-switch';
import { api, ApiError } from './api';
import { supabase } from './supabase';
import { hasCredits } from './wallet-store';

export type DocKind = 'notes' | 'textbook_page' | 'diagram' | 'question_paper' | 'other';
export interface UploadedDoc {
  id: string;
  kind: DocKind;
  status: 'uploaded' | 'processing' | 'ready' | 'failed';
  needs_review: boolean;
  created_at: string;
  extracted_text?: string | null;
  storage_key?: string;
}

export const KIND_LABEL: Record<DocKind, string> = {
  notes: 'My notes', textbook_page: 'Textbook page', diagram: 'Diagram', question_paper: 'Question paper', other: 'Other',
};

/**
 * A short name for an image, made from the text the vision model already read (no extra AI call):
 * the first real sentence, skipping short header lines like "CBSE Class 10 – Physics" or "Q.3".
 * Null while the image is not read yet (show the kind instead).
 */
export function docName(doc: Pick<UploadedDoc, 'extracted_text'>, max = 60): string | null {
  const lines = (doc.extracted_text ?? '').split(/\n/)
    .map((l) => l.replace(/[*_#>`|]/g, '').replace(/^[\s\-\d.()]+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  // Count only real words ("CBSE Class 10 – Physics" has 3), so short headers are skipped.
  const words = (l: string) => l.split(' ').filter((w) => /\p{L}{2,}/u.test(w)).length;
  let name = lines.find((l) => words(l) >= 5) ?? lines[0];
  if (!name) return null;
  // Stop at the end of the first sentence if that leaves a real name.
  const end = name.search(/[.?!](\s|$)/);
  if (end > 0 && name.slice(0, end).split(' ').length >= 4) name = name.slice(0, end + 1);
  if (name.length <= max) return name;
  const cut = name.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length) + '…';
}

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export const docs = createStore({ list: [] as UploadedDoc[], busy: null as string | null, error: null as string | null });

// Sign-out / another student (student-switch.ts): the photo list goes, and so do the in-browser photo links.
onStudentChange(() => {
  for (const p of photoUrls.values()) void p.then((u) => { if (u) URL.revokeObjectURL(u); });
  photoUrls.clear();
  docs.reset();
});

export async function loadDocs() {
  const g = studentGen();
  const { data } = await supabase().from('uploaded_documents')
    .select('id, kind, status, needs_review, created_at, extracted_text, storage_key').order('created_at', { ascending: false }).limit(20);
  if (g !== studentGen()) return; // another student signed in while this loaded
  docs.set({ list: (data as UploadedDoc[] | null) ?? [] });
}

/** Upload one image, register it, and have the vision model read it. Returns the document id. */
export async function uploadAndRead(file: File, kind: DocKind, userId: string): Promise<string | null> {
  if (!EXT[file.type]) { docs.set({ error: 'Use a PNG, JPEG or WebP photo.' }); return null; }
  if (file.size > MAX_UPLOAD_BYTES) { docs.set({ error: 'That photo is over 4 MB. Try a smaller one.' }); return null; }
  if (!hasCredits('photo_read', 'read a photo of your notes')) return null;
  docs.set({ busy: 'Uploading your photo…', error: null });
  const g = studentGen();
  const client = supabase();
  try {
    const key = `${userId}/${crypto.randomUUID()}.${EXT[file.type]}`;
    const up = await client.storage.from('student-uploads').upload(key, file, { contentType: file.type });
    if (up.error || !up.data) throw new ApiError('upload_failed', 'The upload did not work. If a parent has not allowed uploads yet, ask them first.', 0);
    const row = await client.from('uploaded_documents')
      .insert([{ storage_key: up.data.path ?? key, mime: file.type, size_bytes: file.size, kind }]).select('id');
    const id = (row.data as { id: string }[] | null)?.[0]?.id;
    if (row.error || !id) throw new ApiError('register_failed', 'The photo uploaded, but it could not be added to your notes. Try again.', 0);
    docs.set({ busy: 'Reading your photo…' });
    await loadDocs();
    await api.documentProcess(id);
    await loadDocs();
    return id;
  } catch (e) {
    if (g !== studentGen()) return null;
    docs.set({ error: e instanceof ApiError ? e.message : 'Something went wrong. Try again.' });
    await loadDocs();
    return null;
  } finally {
    if (g === studentGen()) docs.set({ busy: null });
  }
}

const photoUrls = new Map<string, Promise<string | null>>();

/** A private, in-browser link to the student's own photo (downloaded once per page load, never shared). */
export function photoUrl(doc: UploadedDoc): Promise<string | null> {
  if (!doc.storage_key) return Promise.resolve(null);
  let p = photoUrls.get(doc.id);
  if (!p) {
    p = supabase().storage.from('student-uploads').download(doc.storage_key)
      .then(({ data }) => (data ? URL.createObjectURL(data) : null))
      .catch(() => null);
    photoUrls.set(doc.id, p);
  }
  return p;
}

/** Delete the photo and its reading (a student can always remove their own data). */
export async function removeDoc(id: string) {
  const client = supabase();
  const { data } = await client.from('uploaded_documents').select('storage_key').eq('id', id).limit(1);
  const key = (data as { storage_key: string }[] | null)?.[0]?.storage_key;
  if (key) await client.storage.from('student-uploads').remove([key]);
  await client.from('uploaded_documents').delete().eq('id', id);
  await loadDocs();
}
