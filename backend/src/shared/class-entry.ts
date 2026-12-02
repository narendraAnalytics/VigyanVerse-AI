// Bindu's Class: what to save after a check (pure, unit-tested in tests/class-entry.test.ts).
// class_entries keeps one row per student per topic. The rough copy is always the latest explanation; the fair copy
// is set the first time a check reaches 4 dots and is replaced only by a later 4-dot explanation (never cleared).
import { z } from 'zod';
import type { ClassCheckOutput, KeyPoint, PriorStatus } from '../agents/class-check.ts';

export const KeyPointSchema = z.object({
  id: z.string().regex(/^p[1-5]$/),
  point: z.string().min(5).max(400),
  quote: z.string().min(8).max(600),
  page_start: z.number().int().positive(),
  page_end: z.number().int().positive(),
});
export const KeyPointsSchema = z.array(KeyPointSchema).min(2).max(5);

export interface TopicRow { id: string; chapter_id: string; section_no: string; title: string; points: unknown }

export interface EntryRow {
  rough_text: string;
  fair_text: string | null;
  dots: number;
  best_dots: number;
  statuses: PriorStatus[];
  attempts: number;
  starred_at: string | null;
}

export function parsePoints(points: unknown): KeyPoint[] | null {
  const parsed = KeyPointsSchema.safeParse(points);
  return parsed.success ? parsed.data : null;
}

/** Previous statuses that still match this topic's points (a re-made topic starts fresh). */
export function priorStatuses(entry: Pick<EntryRow, 'statuses'> | null, points: KeyPoint[]): PriorStatus[] {
  if (!entry || !Array.isArray(entry.statuses)) return [];
  const ids = new Set(points.map((p) => p.id));
  return entry.statuses.filter((s) => s && ids.has(s.id) && Number.isInteger(s.fails) && s.fails >= 0);
}

export function nextEntry(prev: EntryRow | null, out: ClassCheckOutput, explanation: string, now: string): EntryRow {
  const fullMarks = out.dots === 4;
  return {
    rough_text: explanation,
    fair_text: fullMarks ? explanation : (prev?.fair_text ?? null),
    dots: out.dots,
    best_dots: Math.max(out.dots, prev?.best_dots ?? 0),
    statuses: out.marks.map((m) => ({ id: m.id, status: m.status, fails: m.fails })),
    attempts: (prev?.attempts ?? 0) + 1,
    starred_at: fullMarks ? (prev?.starred_at ?? now) : (prev?.starred_at ?? null),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Bindu's spoken greeting with the student's bookplate name (owner 2026-12-01). Built ONLY on the server from
// profiles.display_name (never from text the browser sends): first word, letters only, at most 24 characters.
// ---------------------------------------------------------------------------------------------------------------
export type PartOfDay = 'morning' | 'afternoon' | 'evening';

/** India time, whatever the server clock zone is. */
export function partOfDayIST(now = new Date()): PartOfDay {
  const minutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  return minutes < 720 ? 'morning' : minutes < 1020 ? 'afternoon' : 'evening';
}

export function safeFirstName(displayName: string | null | undefined): string | null {
  const first = (displayName ?? '').trim().split(/\s+/)[0] ?? '';
  const clean = first.replace(/[^\p{L}'-]/gu, '').slice(0, 24);
  return clean.length >= 2 ? clean : null;
}

export function greetingText(displayName: string | null | undefined, part: PartOfDay, firstVisit: boolean): string {
  const name = safeFirstName(displayName);
  const hello = `Good ${part}, ${name ?? 'class'}!`;
  const intro = 'Welcome to the VigyanVerse Online Class! We teach you section by section, and then you tell us what you understood.';
  return firstVisit ? `${hello} ${intro} Ask me any doubt. There are no marks here, only learning together.` : `${hello} ${intro}`;
}

/**
 * Which try this is at a question in the current round: 1 + the not-right answers given since the last right one
 * (newest first, only the last few hours, so a new round later starts again at 1).
 */
export function tryNumber(recent: { result: string }[]): number {
  let n = 0;
  for (const r of recent) {
    if (r.result === 'right') break;
    n++;
  }
  return Math.min(20, n + 1);
}
