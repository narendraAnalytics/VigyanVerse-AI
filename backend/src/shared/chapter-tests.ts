// Measured learning (featur1.txt, build step 2): the CODE side of making a chapter's pre / post test QUESTION BANK.
// Owner 2026-12-08: students must not all get the same questions, so instead of two fixed forms each chapter has 10
// SLOTS (section + style + difficulty) with up to 6 checked VERSIONS each. A test = one version per slot; the
// post-test uses versions the student has not seen (start_chapter_test). Versions of a slot test the same skill at the
// same level, so pre and post scores stay comparable; different slots must never test the same fact.
// No model call here (unit tests: tests/chapter-tests.test.ts).
import type { QuizQuestion } from '../agents/quiz.ts';

export const TEST_SIZE = 10;
/** Versions wanted per slot; a slot needs at least MIN_VERSIONS (a pre and an unseen post) to be usable. */
export const VERSIONS = 6;
export const MIN_VERSIONS = 2;

export type Style = 'recall' | 'apply' | 'reason' | 'compare';

export interface Section { no: string; title: string; weight: number }

export interface Slot {
  slot: number;
  section: string;
  sectionTitle: string;
  type: 'mcq' | 'numeric';
  style: Style;
  difficulty: 1 | 2 | 3;
}

// The 10 slots get this mix (CBSE competency style: about half application / reasoning):
// 3 recall (difficulty 1), 4 apply (2, 3, 2, 3), 2 assertion-reason (2), 1 compare (2).
const STYLES: Style[] = ['recall', 'apply', 'reason', 'apply', 'recall', 'compare', 'apply', 'reason', 'apply', 'recall'];

/** The standard CBSE assertion-reason options, always in this order. */
export const AR_OPTIONS = [
  'Both A and R are true, and R is the correct explanation of A.',
  'Both A and R are true, but R is not the correct explanation of A.',
  'A is true, but R is false.',
  'A is false, but R is true.',
] as const;

/** "10.6 Scattering of Light > 10.6.1 Tyndall Effect" -> "10.6.1"; null when the path has no section number. */
export function sectionOf(path: string | null): string | null {
  if (!path) return null;
  const last = path.split('>').pop()!.trim();
  return /^(\d{1,2}(?:\.\d{1,2}){1,3})\b/.exec(last)?.[1] ?? null;
}

/** "10.6.1" -> "10.6" (the top-level section a sub-section belongs to). */
export const topSection = (no: string) => no.split('.').slice(0, 2).join('.');

/**
 * Spread the 10 slots over the chapter's sections by weight (largest remainder), every top-level section first
 * getting one when there is room. Slots come back in NCERT order, numbered 1-10. `numeric` lists sections whose
 * "apply" slots are numericals.
 */
export function planSlots(sections: Section[], numeric: readonly string[] = []): Slot[] {
  if (!sections.length) throw new Error('no sections');
  const order = new Map(sections.map((s, i) => [s.no, i]));
  const count = new Map(sections.map((s) => [s.no, 0]));
  const tops = sections.filter((s) => topSection(s.no) === s.no);
  let left = TEST_SIZE;
  for (const s of [...tops].sort((a, b) => b.weight - a.weight).slice(0, TEST_SIZE)) { count.set(s.no, 1); left--; }
  const total = sections.reduce((n, s) => n + Math.max(s.weight, 0.5), 0);
  while (left > 0) {
    const best = [...sections].sort((a, b) =>
      (Math.max(b.weight, 0.5) / total * TEST_SIZE - count.get(b.no)!) - (Math.max(a.weight, 0.5) / total * TEST_SIZE - count.get(a.no)!)
      || order.get(a.no)! - order.get(b.no)!)[0];
    count.set(best.no, count.get(best.no)! + 1);
    left--;
  }
  return assignStyles(sections.flatMap((s) => Array<Section>(count.get(s.no)!).fill(s)), numeric);
}

/**
 * A hand-made plan: `order` = the 10 section numbers in NCERT order (repeats allowed). Used when a chapter has more
 * sections than slots and the weight plan would leave out exam-core sections (Ch 9: mirror / lens formula, power).
 */
export function planSlotsFrom(sections: Section[], order: readonly string[], numeric: readonly string[] = []): Slot[] {
  if (order.length !== TEST_SIZE) throw new Error(`a slot plan needs ${TEST_SIZE} sections, got ${order.length}`);
  const pos = new Map(sections.map((s, i) => [s.no, i]));
  const list = order.map((no) => {
    const s = sections.find((x) => x.no === no);
    if (!s) throw new Error(`slot plan: no section ${no}`);
    return s;
  });
  for (let i = 1; i < list.length; i++) {
    if (pos.get(list[i].no)! < pos.get(list[i - 1].no)!) throw new Error('slot plan: sections must be in NCERT order');
  }
  return assignStyles(list, numeric);
}

function assignStyles(list: Section[], numeric: readonly string[]): Slot[] {
  let applies = 0;
  return list.map((s, i) => {
    const style = STYLES[i];
    const difficulty: 1 | 2 | 3 = style === 'recall' ? 1 : style === 'apply' && applies % 2 === 1 ? 3 : 2;
    if (style === 'apply') applies++;
    return {
      slot: i + 1, section: s.no, sectionTitle: s.title, style, difficulty,
      type: style === 'apply' && numeric.includes(s.no) ? 'numeric' as const : 'mcq' as const,
    };
  });
}

const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3));

/** Jaccard overlap of the two texts' word sets (0 = nothing shared, 1 = same words). */
export function overlap(a: string, b: string): number {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Put assertion-reason options back in the standard order (the quiz gates shuffle options). null = the options are not
 * exactly the four standard ones, or the stem lacks "Assertion (A)" / "Reason (R)".
 */
export function restoreAssertionReason(q: QuizQuestion): QuizQuestion | null {
  if (q.type !== 'mcq' || !q.options || q.answerIndex === null) return null;
  if (!/assertion\s*\(a\)/i.test(q.stem) || !/reason\s*\(r\)/i.test(q.stem)) return null;
  const want = AR_OPTIONS.map(norm);
  const have = q.options.map(norm);
  if (have.length !== 4 || !want.every((w) => have.includes(w))) return null;
  const answerIndex = want.indexOf(norm(q.options[q.answerIndex]));
  return { ...q, options: [...AR_OPTIONS], answerIndex, answer: AR_OPTIONS[answerIndex] };
}

/** Two versions of one slot must be different questions; nothing may be close to an in-class question. */
export const MAX_SAME_SLOT_OVERLAP = 0.6;
export const MAX_CLASS_OVERLAP = 0.5;
/** Questions of DIFFERENT slots must not test the same thing (see sameThing). */
export const MAX_CROSS_SLOT = 0.6;

/**
 * Checks for one version after it passed the quiz gates. Returns the reasons (empty = fine).
 * `sectionOfChunk` maps a chunk id to its section number; `classTexts` = the chapter's in-class / exam questions.
 */
export function versionProblems(
  slot: Slot, q: QuizQuestion, sectionOfChunk: (chunkId: string) => string | null, classTexts: readonly string[],
): string[] {
  const out: string[] = [];
  if (q.type !== slot.type) out.push(`type ${q.type}, slot wants ${slot.type}`);
  const inSection = q.sourceChunkIds.some((id) => {
    const s = sectionOfChunk(id);
    return s !== null && topSection(s) === topSection(slot.section);
  });
  if (!inSection) out.push(`cites no passage of section ${slot.section}`);
  const near = classTexts.find((t) => overlap(q.stem, t) > MAX_CLASS_OVERLAP);
  if (near) out.push(`too close to a question students see in class ("${near.slice(0, 60)}")`);
  if (/\b(the|this) (passage|text)\b|\btextbook says\b/i.test(q.explanation)) out.push('explanation mentions "the passage" (state the fact)');
  return out;
}

const isAssertionReason = (q: QuizQuestion) => !!q.options && q.options.every((o, i) => o === AR_OPTIONS[i]);

/**
 * How much two questions test the same thing: the highest word overlap of their stems, their explanations (the fact
 * they rest on) and their option lists (assertion-reason options are standard, not compared).
 * Found 2026-12-08: "lens for a near object" and "lens for a far object" in two slots had different stems but the
 * same explanation and the same 4 options, so one test gave the other's answers away.
 */
export function sameThing(x: QuizQuestion, y: QuizQuestion): number {
  const opts = isAssertionReason(x) || isAssertionReason(y) ? 0 : overlap((x.options ?? []).join(' '), (y.options ?? []).join(' '));
  return Math.max(overlap(x.stem, y.stem), overlap(x.explanation, y.explanation), opts);
}

export type Bank = Map<number, QuizQuestion[]>;

/**
 * Can `q` join slot `slotNo` of the bank? Not a near copy of another version of the same slot (stem), and not testing
 * the same thing as any version of another slot (a test takes one version from every slot). null = it can.
 */
/** Two numericals of one slot with different values may share more wording. */
export const MAX_NUMERIC_SLOT_OVERLAP = 0.85;

/** The same given values (ignoring symbol names and order). */
function sameGiven(a: QuizQuestion, b: QuizQuestion): boolean {
  const vals = (q: QuizQuestion) => Object.values(q.work?.given ?? {}).map((x) => norm(String(x))).sort().join('|');
  return vals(a) === vals(b);
}

export function bankConflict(bank: Bank, slotNo: number, q: QuizQuestion): string | null {
  for (const [n, versions] of bank) {
    for (const [i, v] of versions.entries()) {
      if (n === slotNo) {
        // Numericals of one slot share the formula's wording; with different values they are different questions
        // (overlap() ignores 1-2 digit numbers). Found 2026-12-08, Ch 9 mirror / lens formula slots.
        const limit = q.type === 'numeric' && v.type === 'numeric' && !sameGiven(q, v) ? MAX_NUMERIC_SLOT_OVERLAP : MAX_SAME_SLOT_OVERLAP;
        if (overlap(q.stem, v.stem) > limit) return `nearly the same as version ${i + 1} of this slot`;
      } else if (sameThing(q, v) > MAX_CROSS_SLOT) {
        return `tests the same thing as slot ${n} version ${i + 1}`;
      } else if (!isAssertionReason(q) && !isAssertionReason(v) && norm(q.answer) === norm(v.answer)) {
        // Found 2026-12-08: "which colour do air molecules scatter most?" and "fine particles scatter mainly which
        // colour?" (both "Blue") sat in two slots: one test could hold both, and one gives the other away.
        return `same right answer ("${q.answer.slice(0, 40)}") as slot ${n} version ${i + 1}`;
      }
    }
  }
  return null;
}

/** Slots with fewer than MIN_VERSIONS versions (the chapter's tests cannot start until there are none). */
export function shortSlots(slots: Slot[], bank: Bank): number[] {
  return slots.filter((s) => (bank.get(s.slot)?.length ?? 0) < MIN_VERSIONS).map((s) => s.slot);
}
