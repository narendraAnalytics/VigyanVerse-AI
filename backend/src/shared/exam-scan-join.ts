// Scan Exam Paper: JOIN the read pages into answers (pure code, no model; scanexam-plan.md Task 3).
// The page reader gives segments per page ({label as written, continues, lines, diagram}); this matches each label to a
// question of the paper and builds one answer text per question (per part for a case question), ready for
// mock_answers.answer_text and the SAME typed marker.
//   - a segment without a number carries on the answer above it (also across pages);
//   - the same number written twice (an answer added later) -> one answer, both texts in page order, a blank line between;
//   - a number the paper does not have -> kept aside in `unmatched` (shown to the student), never marked;
//   - "(b)" / "c)" alone switches the part of a case question, also as the START OF A LINE under the case number (the
//     reader often keeps parts as lines); inside a normal answer it is just a sub-point;
//   - "[could not read clearly]" stays in the text exactly (the marker never gets a guess).
// No question number anywhere (labelsFound = 0) -> the worker fails the paper with a refund, not a score of 0.
import { UNCLEAR, type ScanSegment } from '../agents/exam-scan-read.ts';
import type { MockKind } from './mock-exams.ts';

export interface PaperSlot { n: number; itemId: string; kind: MockKind; parts: string[] } // parts [] or ['A','B','C']
export interface JoinedAnswer { itemId: string; part: string; text: string }
export interface UnmatchedPart { label: string; text: string }
export interface JoinResult { answers: JoinedAnswer[]; unmatched: UnmatchedPart[]; labelsFound: number }

/** mock_answers.answer_text holds at most 3000 characters. */
export const MAX_ANSWER_CHARS = 3000;
const MAX_UNMATCHED_CHARS = 1000;

// optional "Q" / "Q." / "Ques" / "Ans" / "Answer" (+ "No."), the number, optional part letter a-e with or without brackets
// (live 2026-12-17: a long answer has parts (a)-(e); "16 E" lost its letter). "e.g." after the number is not a letter.
const LABEL = /^(?:q(?:ues(?:tion)?)?|ans(?:wer)?)?\s*[.\-:#]?\s*(?:no\.?\s*)?(\d{1,2})(?!\d)\s*[.):\-]?\s*(?:\(\s*([a-e])\s*\)|([a-e])(?![a-z]|\.[a-z]))?/i;
const PART_ONLY = /^\(?\s*([a-e])\s*\)?\.?$/i;

export function matchLabel(label: string, slots: PaperSlot[]): { itemId: string; part: string } | null {
  const m = LABEL.exec(label.trim());
  if (!m) return null;
  const slot = slots.find((s) => s.n === Number(m[1]));
  if (!slot) return null;
  if (slot.kind !== 'case') return { itemId: slot.itemId, part: '' };
  const letter = (m[2] ?? m[3])?.toUpperCase();
  const part = letter ?? slot.parts[0] ?? 'A';
  return slot.parts.includes(part) ? { itemId: slot.itemId, part } : null;
}

const segmentText = (s: ScanSegment) =>
  [...s.lines.map((l, i) => (i === 0 && s.label ? dropLabel(l.text, s.label) : l.text)), ...(s.diagram ? [`[Diagram] ${s.diagram}`] : [])]
    .join('\n').trim();

/**
 * The reader sometimes repeats the label at the start of the first line (live 2026-12-15: label "1", text "1. (b)", so
 * the MCQ letter was never read). Drop it only when punctuation follows it ("1." "Q3:" "24 A." "24(b)"), so an answer
 * that starts with a real number ("5 kg of water ...") is kept whole.
 */
function dropLabel(text: string, label: string): string {
  const l = label.trim();
  if (!l) return text;
  const esc = l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
  // a label with a letter ("5 (a)") is never the start of a real answer, so a space after it is enough
  const re = /[.):\-]$/.test(l) || labelLetter(l)
    ? new RegExp(`^\\s*${esc}(?:[.):\\-](?!\\d))?(?:\\s+|$)`, 'i')
    : new RegExp(`^\\s*${esc}\\s*[.):\\-](?!\\d)\\s*`, 'i');
  const dropped = text.replace(re, '');
  if (dropped !== text) return dropped;
  // live 2026-12-15: label "1 (b)" but the line says "1. (b) ...": drop only the NUMBER (punctuation must follow, and not
  // a decimal: "5.6 kg" stays), so the letter stays in the answer for the MCQ check
  const n = LABEL.exec(l)?.[1];
  if (!n) return text;
  return text.replace(new RegExp(`^\\s*(?:q(?:ues(?:tion)?)?|ans(?:wer)?)?\\s*[.\\-:#]?\\s*(?:no\\.?\\s*)?${n}\\s*[.):\\-](?!\\d)\\s*`, 'i'), '');
}

/** The part / option letter written in a label ("1 (b)" -> "b"), or null. */
function labelLetter(label: string): string | null {
  const m = LABEL.exec(label.trim());
  return m ? ((m[2] ?? m[3])?.toLowerCase() ?? null) : null;
}

/**
 * A normal (not case) question whose label carries a letter: the reader put the MCQ option or the first sub-part into the
 * label ("1 (b)", text "Gas comes out"). Keep the letter in front of the answer so it is never lost.
 */
function withLabelLetter(text: string, label: string): string {
  const letter = labelLetter(label);
  if (!letter) return text;
  if (new RegExp(`^\\(?\\s*${letter}\\s*(?:[).:\\-]|\\s|$)`, 'i').test(text)) return text;
  return `(${letter}) ${text}`.trim();
}

/** "(b) ..." / "b) ..." at the start of a line (the bracket is needed: "a list of ..." is not a part). */
const PART_LINE = /^\s*(?:\(\s*([a-e])\s*\)|([a-e])\s*\))\s*/i;

/**
 * Live 2026-12-16: the reader often keeps a case question's parts as LINES under one label ("12", lines "(a) ...",
 * "(b) ...", "(c) ..."), so parts B and C were never marked. Split the text where a line starts a part of THIS case; the
 * first run (part null) belongs to the part already open. A diagram line stays with the last run.
 */
function caseRuns(text: string, parts: string[]): { part: string | null; text: string }[] {
  const runs: { part: string | null; lines: string[] }[] = [{ part: null, lines: [] }];
  for (const line of text.split('\n')) {
    const m = PART_LINE.exec(line);
    const letter = (m?.[1] ?? m?.[2])?.toUpperCase();
    if (m && letter && parts.includes(letter)) runs.push({ part: letter, lines: [line.slice(m[0].length)] });
    else runs[runs.length - 1].lines.push(line);
  }
  return runs.map((r) => ({ part: r.part, text: r.lines.join('\n').trim() }));
}

export function joinPages(pages: ScanSegment[][], slots: PaperSlot[]): JoinResult {
  const answers = new Map<string, JoinedAnswer>();
  const unmatched: UnmatchedPart[] = [];
  let labelsFound = 0;
  // where unnumbered text goes: an answer (its key) or an unmatched bucket (its index)
  let current: { key: string } | { stray: number } | null = null;

  const add = (target: { text: string }, text: string, sep: string) => {
    if (!text) return;
    target.text = target.text ? `${target.text}${sep}${text}` : text;
  };
  const openAnswer = (itemId: string, part: string, text: string) => {
    const key = `${itemId}|${part}`;
    const a = answers.get(key);
    if (a) add(a, text, current && 'key' in current && current.key === key ? '\n' : '\n\n');
    else answers.set(key, { itemId, part, text });
    current = { key };
  };
  const openStray = (label: string, text: string) => {
    unmatched.push({ label, text });
    current = { stray: unmatched.length - 1 };
  };
  const caseSlot = (itemId: string) => {
    const s = slots.find((x) => x.itemId === itemId);
    return s && s.kind === 'case' ? s : null;
  };
  /** Text of a case question: opens `part` (open) or carries on the open answer (sep), then any parts its lines start. */
  const routeCase = (itemId: string, parts: string[], text: string, to: { open: string } | { carry: JoinedAnswer; sep: string }) => {
    const [first, ...rest] = caseRuns(text, parts);
    if ('open' in to) {
      // a label alone (text on the next lines / page) still opens its part, so what follows lands there
      if (first.text || !rest.length) openAnswer(itemId, to.open, first.text);
    } else {
      add(to.carry, first.text, to.sep);
    }
    for (const r of rest) openAnswer(itemId, r.part!, r.text);
  };

  for (const page of pages) {
    page.forEach((seg, i) => {
      const text = segmentText(seg);
      const label = seg.label?.trim() ?? '';
      const sep = seg.continues || i > 0 ? '\n' : '\n\n';
      const cur = current;
      if (label) {
        const m = matchLabel(label, slots);
        if (m) {
          labelsFound++;
          const cs = caseSlot(m.itemId);
          if (cs) routeCase(m.itemId, cs.parts, text, { open: m.part });
          else openAnswer(m.itemId, m.part, withLabelLetter(text, label));
          return;
        }
        const letter = PART_ONLY.exec(label)?.[1]?.toUpperCase();
        if (letter && cur && 'key' in cur) {
          const a = answers.get(cur.key)!;
          const slot = slots.find((s) => s.itemId === a.itemId)!;
          if (slot.kind === 'case' && slot.parts.includes(letter)) { routeCase(a.itemId, slot.parts, text, { open: letter }); return; }
          add(a, `(${letter.toLowerCase()}) ${text}`.trim(), '\n');
          return;
        }
        if (letter && cur && 'stray' in cur) { add(unmatched[cur.stray], `(${letter.toLowerCase()}) ${text}`.trim(), '\n'); return; }
        openStray(label, text);
        return;
      }
      if (cur && 'key' in cur) {
        const a = answers.get(cur.key)!;
        const cs = caseSlot(a.itemId);
        if (cs) routeCase(a.itemId, cs.parts, text, { carry: a, sep });
        else add(a, text, sep);
      } else if (cur && 'stray' in cur) add(unmatched[cur.stray], text, sep);
      else if (text) openStray('', text);
    });
  }

  const order = (a: JoinedAnswer) => {
    const s = slots.find((x) => x.itemId === a.itemId)!;
    return s.n * 10 + Math.max(0, s.parts.indexOf(a.part));
  };
  return {
    answers: [...answers.values()]
      .map((a) => ({ ...a, text: a.text.trim().slice(0, MAX_ANSWER_CHARS) }))
      .filter((a) => a.text.length > 0)
      .sort((x, y) => order(x) - order(y)),
    unmatched: unmatched
      .map((u) => ({ label: u.label.slice(0, 20), text: u.text.trim().slice(0, MAX_UNMATCHED_CHARS) }))
      .filter((u) => u.text.length > 0),
    labelsFound,
  };
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The option a handwritten MCQ / assertion-reason answer chose (0-3), or null when blank, unreadable or ambiguous. */
export function mcqChoice(text: string, options: string[]): number | null {
  const t = text.trim().replace(/^(?:ans(?:wer)?|option|choice)\s*[.:\-]?\s*/i, '').trim();
  if (!t || t.includes(UNCLEAR)) return null;
  const whole = norm(t);
  const byText = options.findIndex((o) => norm(o) === whole);
  if (byText >= 0) return byText;
  // `s`: a reason that runs on to the next line still counts (live 2026-12-15)
  const m = /^\(?\s*([a-z])\s*\)?(?=[\s.):\-]|$)[\s.):\-]*(.*)$/is.exec(t);
  if (!m) return null;
  const idx = m[1].toLowerCase().charCodeAt(0) - 97;
  if (idx < 0 || idx >= options.length) return null;
  const rest = m[2].trim();
  // two answers ("a and c", "(b) or (d)", "b, d") = no answer. The word "a" inside a written reason ("so a new substance")
  // is NOT a second answer (live 2026-12-15): after the joining word the letter must be bracketed or end the text.
  if (/(?:\b(?:and|or)\b|[,&/])\s*(?:\(\s*[a-d]\s*\)|[a-d]\s*\)|[a-d]\s*\.?\s*$)/i.test(rest)) return null;
  // two letters marked on the printed paper: "(b) (d)" (owner 2026-12-15)
  if (/^\(\s*[a-d]\s*\)/i.test(rest)) return null;
  const r = norm(rest);
  if (!r) return idx;
  const mine = norm(options[idx] ?? '');
  if (mine && (mine === r || mine.includes(r) || r.includes(mine))) return idx;
  // the letter says one option, the words say another: ambiguous
  if (options.some((o, j) => j !== idx && norm(o) === r)) return null;
  return idx;
}
