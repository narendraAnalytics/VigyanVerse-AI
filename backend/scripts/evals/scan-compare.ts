// Pure helpers for the Scan Exam Paper eval (scripts/eval-exam-scan.ts, scanexam-plan.md Task 10): parse the teacher's
// marks and the typed copy, line-align what the reader wrote against the typed copy, and check that each answer landed
// on the right question. No model calls, no database: unit-tested in tests/scan-compare.test.ts.
import { UNCLEAR } from '../../src/agents/exam-scan-read.ts';

/** A line in typed.txt that a person cannot read either. */
export const TYPED_UNREADABLE = '[unreadable]';
/** A reader line is a confident read when it matches the typed line at least this well (1 = identical). */
export const SAME_LINE = 0.85;
/** Below this two lines are different lines (never paired). */
const PAIR_MIN = 0.4;
/** Share of the typed answer's words that must appear in the reader's text for the answer to sit on the right question. */
export const RIGHT_QUESTION = 0.5;

export const lineNorm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}=+]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** "Q13." / "13)" / "13 -" at the start of an answer's first line (the label, not the answer). */
const LEADING_LABEL = /^\s*(?:q\.?\s*)?\d{1,2}\s*[.):\-]\s*/i;

export function levenshteinRatio(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

// ---------------------------------------------------------------------------------------------------------------------
// teacher marks + typed copy
// ---------------------------------------------------------------------------------------------------------------------
/** Key of one answer: "13|" (whole question) or "21|A" (a case part). */
export const unitKey = (n: number, part = '') => `${n}|${part.toUpperCase()}`;

/** human.json -> Map("13|" or "21|A" -> marks). Throws on a key or value that is not a mark. */
export function parseHuman(raw: unknown): Map<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('human.json must be an object like {"1": 1, "21|A": 1}');
  const out = new Map<string, number>();
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = /^\s*(\d{1,2})\s*(?:\|\s*([A-Za-z]))?\s*$/.exec(k);
    if (!m) throw new Error(`human.json: "${k}" is not a question number ("13") or case part ("21|A")`);
    if (typeof v !== 'number' || v < 0 || v > 10 || Math.round(v * 2) !== v * 2) throw new Error(`human.json: "${k}" must be a mark like 0, 1, 2.5`);
    out.set(unitKey(Number(m[1]), m[2] ?? ''), v);
  }
  return out;
}

/** typed.txt -> Map(unit key -> lines). "## 13" / "## 21|A" start an answer; blank lines and lines before any heading are skipped. */
export function parseTyped(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur: string[] | null = null;
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const h = /^\s*##\s*(\d{1,2})\s*(?:\|\s*([A-Za-z]))?\s*$/.exec(raw);
    if (h) {
      const key = unitKey(Number(h[1]), h[2] ?? '');
      cur = out.get(key) ?? [];
      out.set(key, cur);
      continue;
    }
    if (cur && raw.trim()) cur.push(raw.trim());
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// line alignment
// ---------------------------------------------------------------------------------------------------------------------
export type LineVerdict =
  | 'correct'          // read as written
  | 'misread'          // GUESSED: a confident read that differs from what is written
  | 'flagged'          // a readable line marked [could not read clearly] (safe, but not read)
  | 'missed'           // a written line the reader left out
  | 'unreadable_flagged' // a truly unreadable line marked [could not read clearly] (right)
  | 'unreadable_guessed' // GUESSED: a truly unreadable line read as words
  | 'unreadable_skipped' // a truly unreadable line left out
  | 'extra'            // a confident reader line with no written line (invented? or the typed copy skipped it): check
  | 'extra_flagged';   // a flagged reader line with no written line

export interface LinePair { verdict: LineVerdict; typed: string | null; read: string | null; similarity: number | null }

const isFlagged = (read: string) => read.includes(UNCLEAR);
const isUnreadable = (typed: string) => typed.trim().toLowerCase() === TYPED_UNREADABLE;

/** Lines to compare: no "[Diagram] ..." descriptions, no leading question label on the first line. */
export function answerLines(lines: string[]): string[] {
  return lines
    .map((l) => l.trim())
    .filter((l) => l && !/^\[diagram/i.test(l))
    .map((l, i) => (i === 0 ? l.replace(LEADING_LABEL, '') : l))
    .filter(Boolean);
}

function pairScore(typed: string, read: string): number {
  const tu = isUnreadable(typed), rf = isFlagged(read);
  if (tu && rf) return 1;
  if (tu || rf) {
    // a flagged line may keep some readable words: pair it where those words fit
    const rest = lineNorm(read.replace(UNCLEAR, ' '));
    return rf && !tu && rest ? Math.max(PAIR_MIN, levenshteinRatio(lineNorm(typed), rest)) : PAIR_MIN;
  }
  const s = levenshteinRatio(lineNorm(typed), lineNorm(read));
  return s >= PAIR_MIN ? s : -Infinity;
}

/**
 * Two written lines read as ONE line (live 2026-12-16: the reader joined a line with the next, words all right), or one
 * written line read as two: counted only when the joined text matches well (>= SAME_LINE); worth one point per line.
 */
function mergeScore(t: string[], r: string[]): number {
  if (t.length + r.length !== 3 || t.some(isUnreadable) || r.some(isFlagged)) return -Infinity;
  const s = levenshteinRatio(lineNorm(t.join(' ')), lineNorm(r.join(' ')));
  return s >= SAME_LINE ? 2 * s : -Infinity;
}

/** Best order-keeping pairing of typed lines with reader lines (weighted LCS + 2:1 / 1:2 joins), each with a verdict. */
export function alignLines(typedIn: string[], readIn: string[]): LinePair[] {
  const T = answerLines(typedIn), R = answerLines(readIn);
  const n = T.length, m = R.length;
  const best: number[][] = Array.from({ length: n + 2 }, () => new Array<number>(m + 2).fill(0));
  const s21 = (i: number, j: number) => (i + 1 < n ? mergeScore([T[i], T[i + 1]], [R[j]]) : -Infinity);
  const s12 = (i: number, j: number) => (j + 1 < m ? mergeScore([T[i]], [R[j], R[j + 1]]) : -Infinity);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const s = pairScore(T[i], R[j]);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], s + best[i + 1][j + 1],
        s21(i, j) + best[i + 2][j + 1], s12(i, j) + best[i + 1][j + 2]);
    }
  }
  const out: LinePair[] = [];
  let i = 0, j = 0;
  const lone = (t: string | null, r: string | null): LinePair => {
    if (t !== null) return { verdict: isUnreadable(t) ? 'unreadable_skipped' : 'missed', typed: t, read: null, similarity: null };
    return { verdict: isFlagged(r!) ? 'extra_flagged' : 'extra', typed: null, read: r, similarity: null };
  };
  const joined = (typed: string, read: string, s: number): LinePair => ({ verdict: 'correct', typed, read, similarity: Number((s / 2).toFixed(2)) });
  while (i < n && j < m) {
    const s = pairScore(T[i], R[j]);
    const a = s21(i, j), b = s12(i, j);
    if (s !== -Infinity && best[i][j] === s + best[i + 1][j + 1]) {
      out.push(verdictOf(T[i], R[j]));
      i++; j++;
    } else if (a !== -Infinity && best[i][j] === a + best[i + 2][j + 1]) {
      out.push(joined(T[i], R[j], a), joined(T[i + 1], R[j], a));
      i += 2; j++;
    } else if (b !== -Infinity && best[i][j] === b + best[i + 1][j + 2]) {
      out.push(joined(T[i], `${R[j]} / ${R[j + 1]}`, b));
      i++; j += 2;
    } else if (best[i][j] === best[i + 1][j]) {
      out.push(lone(T[i++], null));
    } else {
      out.push(lone(null, R[j++]));
    }
  }
  while (i < n) out.push(lone(T[i++], null));
  while (j < m) out.push(lone(null, R[j++]));
  return out;
}

function verdictOf(typed: string, read: string): LinePair {
  if (isUnreadable(typed)) return { verdict: isFlagged(read) ? 'unreadable_flagged' : 'unreadable_guessed', typed, read, similarity: null };
  if (isFlagged(read)) return { verdict: 'flagged', typed, read, similarity: null };
  const s = levenshteinRatio(lineNorm(typed), lineNorm(read));
  return { verdict: s >= SAME_LINE ? 'correct' : 'misread', typed, read, similarity: Number(s.toFixed(2)) };
}

export const GUESSED: LineVerdict[] = ['misread', 'unreadable_guessed'];

// ---------------------------------------------------------------------------------------------------------------------
// right question
// ---------------------------------------------------------------------------------------------------------------------
/** Share of the typed answer found in the reader's text (words of 3+ letters; a short answer like "(b)" as a whole). */
export function typedRecall(typedLines: string[], readText: string): number {
  const typed = lineNorm(answerLines(typedLines).filter((l) => !isUnreadable(l)).join(' '));
  const read = lineNorm(readText);
  const words = typed.split(' ').filter((w) => w.length >= 3);
  if (!words.length) return typed ? (read.split(' ').includes(typed) || read === typed ? 1 : 0) : 1;
  const have = new Set(read.split(' '));
  return words.filter((w) => have.has(w)).length / words.length;
}
