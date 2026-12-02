// Bindu's Class topics + key-point checks (pure; tests/class-topics.test.ts). Used by scripts/make-class-keypoints.ts.
// A topic = the deepest NUMBERED NCERT heading of a chunk's section_path ("1.2 Types ... > 1.2.1 Combination Reaction"
// -> 1.2.1). Key points are kept only when their quote is really in the topic's textbook text; the pages come from the
// chunk that holds the quote, never from the model.
import type { KeyPoint } from '../agents/class-check.ts';
import { normalise } from '../agents/class-check.ts';

export interface TopicChunk { chapter_id: string; section_path: string | null; page_start: number; page_end: number; content: string; chunk_index: number }
export interface Topic { chapter_id: string; section_no: string; title: string; sort: number; chunks: TopicChunk[] }

const HEADING = /^(\d{1,2}(?:\.\d{1,2}){1,3})\s+(.{2,160})$/;

/** "1.2 Types of Chemical Reactions > 1.2.1 Combination Reaction" -> { no: '1.2.1', title: 'Combination Reaction' }. */
export function deepestHeading(sectionPath: string | null): { no: string; title: string } | null {
  if (!sectionPath) return null;
  const parts = sectionPath.split('>').map((p) => p.trim()).reverse();
  for (const part of parts) {
    const m = HEADING.exec(part);
    if (m) return { no: m[1], title: m[2].replace(/\s+/g, ' ').trim() };
  }
  return null;
}

/** Book order for "1.10" vs "1.9": compare number by number. */
export function compareSectionNo(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? -1) - (y[i] ?? -1);
    if (d) return d;
  }
  return 0;
}

/** Group chunks into topics (per chapter, book order). Topics with too little text to explain are dropped. */
export function groupTopics(chunks: TopicChunk[], minChars = 400): Topic[] {
  const byKey = new Map<string, Topic>();
  for (const c of [...chunks].sort((a, b) => a.chunk_index - b.chunk_index)) {
    const h = deepestHeading(c.section_path);
    if (!h) continue;
    const key = `${c.chapter_id}|${h.no}`;
    const topic = byKey.get(key) ?? { chapter_id: c.chapter_id, section_no: h.no, title: `${h.no} ${h.title}`, sort: 0, chunks: [] };
    topic.chunks.push(c);
    byKey.set(key, topic);
  }
  const topics = [...byKey.values()].filter((t) => t.chunks.reduce((n, c) => n + c.content.length, 0) >= minChars);
  topics.sort((a, b) => a.chapter_id.localeCompare(b.chapter_id) || compareSectionNo(a.section_no, b.section_no));
  topics.forEach((t, i) => { t.sort = i; });
  return topics;
}

const WORD_STOP = new Set(['the', 'and', 'are', 'is', 'a', 'an', 'of', 'to', 'in', 'or', 'when', 'which', 'called', 'this', 'that', 'with', 'form', 'forms', 'reaction', 'reactions']);
const ideaWords = (t: string) => new Set(normalise(t).split(' ').filter((w) => w.length > 2 && !WORD_STOP.has(w)));
/** Two points state the same idea when most of their content words are shared (Jaccard >= 0.6). */
export function sameIdea(a: string, b: string): boolean {
  const x = ideaWords(a), y = ideaWords(b);
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= 0.6;
}

export interface RawPoint { point: string; quote: string }

/**
 * Keep only points whose quote is in one of the topic's chunks (ignoring case / punctuation / spacing). The page range
 * is that chunk's. Duplicate quotes and too-short quotes are dropped. Returns at most 5, ids p1..p5.
 */
export function verifyPoints(raw: RawPoint[], chunks: TopicChunk[]): { points: KeyPoint[]; dropped: string[] } {
  const points: KeyPoint[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  const normChunks = chunks.map((c) => ({ c, text: normalise(c.content) }));
  for (const r of raw) {
    const point = r.point?.replace(/\s+/g, ' ').trim() ?? '';
    const quote = r.quote?.replace(/\s+/g, ' ').trim() ?? '';
    const q = normalise(quote);
    if (point.length < 5 || q.split(' ').length < 4) { dropped.push(`too short: ${point.slice(0, 40)}`); continue; }
    if (seen.has(q)) { dropped.push(`duplicate: ${point.slice(0, 40)}`); continue; }
    if (points.some((p) => sameIdea(p.point, point))) { dropped.push(`same idea: ${point.slice(0, 40)}`); continue; }
    const hit = normChunks.find((n) => n.text.includes(q));
    if (!hit) { dropped.push(`quote not in textbook: ${point.slice(0, 40)}`); continue; }
    seen.add(q);
    points.push({ id: `p${points.length + 1}`, point: point.slice(0, 400), quote: quote.slice(0, 600), page_start: hit.c.page_start, page_end: hit.c.page_end });
    if (points.length === 5) break;
  }
  return { points, dropped };
}

// ---------------------------------------------------------------------------------------------------------------
// Step clues (owner 2026-12-01): one guiding QUESTION per key point. The Socratic leak guard lets questions through on
// purpose, so clues get their own check: a clue that repeats most of the point's content words gives it away
// ("Are products the new substances formed in a reaction?") and is rejected.
// ---------------------------------------------------------------------------------------------------------------
const CLUE_STOP = new Set(['the', 'and', 'are', 'is', 'a', 'an', 'of', 'to', 'in', 'or', 'what', 'which', 'when', 'why', 'how', 'do', 'does', 'did', 'you', 'your', 'we', 'it', 'its', 'this', 'that', 'with', 'for', 'from', 'can', 'there', 'they', 'be']);
const clueWords = (t: string) => new Set(normalise(t).split(' ').filter((w) => w.length > 2 && !CLUE_STOP.has(w)));

export function clueProblem(clue: string, point: string): string | null {
  const c = clue.replace(/\s+/g, ' ').trim();
  if (c.length < 15 || c.length > 170) return 'length';
  if (!c.endsWith('?')) return 'not a question';
  const p = clueWords(point);
  if (p.size === 0) return null;
  const w = clueWords(c);
  let shared = 0;
  for (const x of p) if (w.has(x)) shared++;
  return shared / p.size >= 0.6 ? 'gives the point away' : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Chapter lessons (owner 2026-12-02: an online school; Bindu TEACHES each part first, then asks for doubts, "what did
// you understand?" and two spoken questions; not understood -> she re-teaches with a new example). Her words are made
// ONCE offline (scripts/make-class-lessons.ts) from the verified key points, checked here by code and by a second model,
// read by the owner, then recorded (free for students).
//   intro / recap  per chapter;  lesson = the teaching (~60-90 s);  reteach = "let me explain it another way" with a new
//   everyday example;  board = 3-5 short chalk notes written while she speaks.
// ---------------------------------------------------------------------------------------------------------------
export type LessonLineKind = 'intro' | 'recap' | 'lesson' | 'reteach' | 'board';
const LINE_WORDS: Record<LessonLineKind, [number, number]> = {
  intro: [15, 50], recap: [20, 75], lesson: [80, 210], reteach: [45, 150], board: [1, 12],
};

/** Code check for one spoken line (or one chalk note for 'board'). Null = fine, else the reason. */
export function lessonLineProblem(line: string, kind: LessonLineKind): string | null {
  const l = line.replace(/\s+/g, ' ').trim();
  const words = l.split(' ').filter(Boolean).length;
  const [min, max] = LINE_WORDS[kind];
  if (words < min || words > max) return 'length';
  if (kind === 'board') {
    if (l.length > 70) return 'length';
  } else if (!/[.?!]$/.test(l)) return 'ending';
  if (/[*#_`[\]{}<>]/.test(l)) return 'markup';
  if (/\b(page|pages|pg|p\.)\s*\d|\bpage\b|\bNCERT\b/i.test(l)) return 'page number';
  if (/\b(fig(ure)?|activity|table|section|chapter)\s*\d/i.test(l)) return 'numbering';
  // Spoken text must be speakable: formulas are said in words ("magnesium plus oxygen"), chalk notes may use them.
  if (kind !== 'board' && /\b[A-Z][a-z]?\d|[→⟶]|->|\b[A-Z][a-z]?\s*\+\s*[A-Z]/.test(l)) return 'formula in spoken text';
  return null;
}

/** Safe fallback lines (used when a written chapter line fails both checks twice). Built from titles only: no facts. */
export const lessonTemplates = {
  intro: (chapterTitle: string, parts: number) =>
    `Today we are learning ${chapterTitle}. It has ${parts === 1 ? 'one section' : `${parts} sections`}, and I will teach you each section, one by one. After each section, you tell me what you understood.`,
  recap: (chapterTitle: string) =>
    `We have finished ${chapterTitle}! You listened, asked, and told me what you understood in every section. That is how real learning happens. Read your notebook once more before your next class.`,
};
