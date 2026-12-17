// Scan Exam Paper eval (scanexam-plan.md Task 10). Runs the REAL page reader -> join -> examiner (same code as the
// exam-scan-worker) on handwritten papers a teacher has marked, and compares question by question. Nothing is written to
// the database: it only reads the paper's question list (mock_attempts.items / mock_items) with the admin client.
//
// OWNER'S PASS BAR (2026-12-16, fixed BEFORE the first run): >= 90% of questions within 1 mark of the teacher;
// 0 guessed lines; label matching >= 95%.
//
// Folder layout (outside the repo, e.g. D:\scan-eval):
//   <eval dir>/<paper name>/paper.json  {"attempt": "<paper attempt id, or its first 8+ characters>"}
//                                       or {"items": [{"n": 1, "item": "<mock_items id>"}, ...]}
//                       + "saved": true (full attempt id, no photos): starts from the page readings kept in
//                         mock_scan_pages, so ONLY the join + examiner are tested; reading and labels = not measured.
//                           page-1.jpg, page-2.jpg ...  (jpg / jpeg / png, numbered in page order)
//                           human.json  the teacher's mark for EVERY question / case part the student wrote something
//                                       for: {"1": 1, "13": 2.5, "21|A": 1}. A question left blank: leave it out.
//                           typed.txt   (needed for line accuracy and guessed lines) what is written on the paper, per
//                                       answer: a line "## 13" (case part "## 21|A"), then the lines as on paper;
//                                       "[unreadable]" for a line a person cannot read either; skip drawings.
// Usage (run ONE copy at a time; keep the Sarvam buffer ~Rs 30):
//   npx tsx scripts/eval-exam-scan.ts <eval dir> [--only <paper name>] [--key <AICredits key file>] [--check]
//   --check: checks the folders and prints the plan, NO model calls (free).
//   Key: --key, else D:\keys\aicredits.txt.txt, else AICREDITS_API_KEY. Without a key it stops (the marker would
//   silently use the Sarvam backup and the eval would not test the live marker).
// Writes the report to <eval dir>/report-<time>.txt (it holds the transcripts: keep it outside the repo).
// Models get only page photos, question text and scheme points: never names, emails or ids.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adminClient } from './admin.ts';
import { ExamReadError, readExamPage, UNCLEAR, type ScanSegment } from '../src/agents/exam-scan-read.ts';
import { markExamAnswer } from '../src/agents/exam-mark.ts';
import { aicChat } from '../src/shared/aicredits.ts';
import { joinPages, mcqChoice, type PaperSlot } from '../src/shared/exam-scan-join.ts';
import { tooShortToMark, writtenMarks, type MockKind } from '../src/shared/mock-exams.ts';
import { answerScheme, combineMarks, MAX_TRIES, PARALLEL, type MockItem } from '../src/shared/mock-marking.ts';
import {
  alignLines, GUESSED, parseHuman, parseTyped, RIGHT_QUESTION, typedRecall, unitKey, type LinePair,
} from './evals/scan-compare.ts';

const BAR = { within1: 0.9, guessed: 0, labels: 0.95 };
/** The worker reads 4 pages at once (BATCH) and tries a failed page 3 times (MAX_PAGE_TRIES). */
const READ_PARALLEL = 4;
const PAGE_TRIES = 3;
/** Time a marker call may take here (the worker gives each answer its time left; the examiner caps Haiku at 15 s). */
const MARK_TIME_MS = 60_000;
/** The site shrinks each photo before upload (frontend/src/lib/scan-upload.ts): long edge 1800 px, JPEG 0.82. */
const LONG_EDGE = 1800;
const FFMPEG = 'D:/2025/vigyanverseai/remotionvideos/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe';
const DEFAULT_KEY_FILE = 'D:/keys/aicredits.txt.txt';
const DIAGRAM = /\b(draw|diagram|sketch|labell?ed)\b/i;

// ---------------------------------------------------------------------------------------------------------------------
// arguments + key
// ---------------------------------------------------------------------------------------------------------------------
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const evalDir = args[0];
if (!evalDir || evalDir.startsWith('--')) throw new Error('usage: eval-exam-scan.ts <eval dir> [--only <paper>] [--key <file>] [--check]');
const CHECK_ONLY = args.includes('--check');
const ONLY = flag('--only');

const keyFile = flag('--key') ?? (existsSync(DEFAULT_KEY_FILE) ? DEFAULT_KEY_FILE : undefined);
if (keyFile) process.env.AICREDITS_API_KEY = readFileSync(keyFile, 'utf8').trim();
if (!CHECK_ONLY && !process.env.AICREDITS_API_KEY) {
  throw new Error('No AICredits key (--key, D:\\keys\\aicredits.txt.txt or AICREDITS_API_KEY): stopped, the live marker would not be tested.');
}

// ---------------------------------------------------------------------------------------------------------------------
// types
// ---------------------------------------------------------------------------------------------------------------------
interface ItemRow {
  id: string; chapter_id: string; kind: MockKind; marks: number; stem: string; answer_index: number | null; options: string[] | null;
  points: MockItem['points']; parts: MockItem['parts'];
}
interface Paper {
  name: string; dir: string; pages: string[]; saved: ScanSegment[][] | null; slots: (PaperSlot & { item: ItemRow })[];
  human: Map<string, number>; typed: Map<string, string[]> | null;
}
interface MarkedRow {
  n: number; part: string; kind: MockKind; max: number; text: string; ai: number; diagram: boolean;
  note: string | null; pointMarks: { id: string; status: string; lacks?: string }[] | null; sarvam: boolean;
}
interface Call { agent: string; costInr: number; usedFallback?: boolean; error?: string | null }
interface PaperResult {
  paper: Paper; failedPages: number[]; failReason: string | null; rows: MarkedRow[]; unmatched: { label: string; text: string }[];
  aiText: Map<string, string>; calls: Call[]; ms: number; emberReads: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// loading
// ---------------------------------------------------------------------------------------------------------------------
type Db = ReturnType<typeof adminClient>['database'];

async function paperItems(db: Db, spec: { attempt?: string; items?: { n: number; item: string }[] }): Promise<{ n: number; item: string }[]> {
  if (Array.isArray(spec.items) && spec.items.length) return spec.items;
  const id = String(spec.attempt ?? '').trim().toLowerCase();
  if (id.length < 8) throw new Error('paper.json needs "attempt" (8+ characters of the id) or "items"');
  if (id.length === 36) {
    const r = await db.from('mock_attempts').select('id, items').eq('id', id).eq('mode', 'paper').limit(1);
    const a = ((r.data as { id: string; items: { n: number; item: string }[] }[] | null) ?? [])[0];
    if (!a) throw new Error(`no paper attempt ${id}`);
    return a.items;
  }
  // a short id: look it up among paper attempts (ids + question lists only, nothing about the student)
  const r = await db.from('mock_attempts').select('id, items').eq('mode', 'paper').order('created_at', { ascending: false }).limit(1000);
  const hits = ((r.data as { id: string; items: { n: number; item: string }[] }[] | null) ?? []).filter((a) => a.id.startsWith(id));
  if (hits.length !== 1) throw new Error(`attempt "${id}": ${hits.length} paper attempts match (need exactly 1)`);
  return hits[0].items;
}

async function loadPaper(db: Db, name: string, dir: string): Promise<Paper> {
  const spec = JSON.parse(readFileSync(join(dir, 'paper.json'), 'utf8'));
  const list = await paperItems(db, spec);
  const r = await db.from('mock_items').select('id, chapter_id, kind, marks, stem, answer_index, options, points, parts').in('id', list.map((x) => x.item));
  if (r.error) throw new Error(`${name}: mock_items: ${r.error.message}`);
  const items = new Map(((r.data as ItemRow[] | null) ?? []).map((i) => [i.id, i]));
  const slots = list.flatMap(({ n, item }) => {
    const it = items.get(item);
    return it ? [{ n, itemId: item, kind: it.kind, parts: it.kind === 'case' ? (it.parts ?? []).map((p) => p.label) : [], item: it }] : [];
  });
  if (slots.length !== list.length) throw new Error(`${name}: ${list.length - slots.length} questions of the paper are missing in mock_items`);

  const pages = readdirSync(dir)
    .map((f) => ({ f, m: /^page-(\d+)\.(jpe?g|png)$/i.exec(f) }))
    .filter((x) => x.m)
    .sort((a, b) => Number(a.m![1]) - Number(b.m![1]))
    .map((x) => join(dir, x.f));
  let saved: ScanSegment[][] | null = null;
  if (spec.saved) {
    if (String(spec.attempt ?? '').length !== 36) throw new Error(`${name}: "saved" needs the full attempt id`);
    const t = await db.from('mock_scan_pages').select('page_no, transcript').eq('attempt_id', spec.attempt).order('page_no');
    if (t.error) throw new Error(`${name}: mock_scan_pages: ${t.error.message}`);
    saved = ((t.data as { transcript: ScanSegment[] | null }[] | null) ?? []).map((x) => x.transcript ?? []);
    if (!saved.length) throw new Error(`${name}: no saved page readings`);
  }
  if (!saved && !pages.length) throw new Error(`${name}: no page-1.jpg, page-2.jpg ... files`);

  const human = parseHuman(JSON.parse(readFileSync(join(dir, 'human.json'), 'utf8')));
  for (const [k, v] of human) {
    const [n, part] = k.split('|');
    const s = slots.find((x) => x.n === Number(n));
    if (!s) throw new Error(`${name}: human.json "${k}": the paper has no question ${n}`);
    if (part && !s.parts.includes(part)) throw new Error(`${name}: human.json "${k}": question ${n} has no part ${part}`);
    const max = part ? (s.item.parts ?? []).find((p) => p.label === part)!.marks : s.item.marks;
    if (v > max) throw new Error(`${name}: human.json "${k}" = ${v} is above the question's ${max} marks`);
  }
  const typedFile = join(dir, 'typed.txt');
  const typed = existsSync(typedFile) ? parseTyped(readFileSync(typedFile, 'utf8')) : null;
  for (const k of typed?.keys() ?? []) {
    const [n, part] = k.split('|');
    const s = slots.find((x) => x.n === Number(n));
    if (!s || (part && !s.parts.includes(part))) throw new Error(`${name}: typed.txt "## ${k.replace(/\|$/, '')}" is not on the paper`);
  }
  return { name, dir, pages, saved, slots, human, typed };
}

// ---------------------------------------------------------------------------------------------------------------------
// running the real pipeline
// ---------------------------------------------------------------------------------------------------------------------
async function pool<T, R>(xs: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => {
    while (next < xs.length) { const i = next++; out[i] = await f(xs[i], i); }
  }));
  return out;
}

/** Shrink a photo the way the site does before upload (no ffmpeg: the original is sent, with a warning). */
function shrink(file: string, outDir: string, i: number): string {
  if (!existsSync(FFMPEG)) return file;
  const out = join(outDir, `page-${i + 1}.jpg`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', file,
    '-vf', `scale=w='min(${LONG_EDGE},iw)':h='min(${LONG_EDGE},ih)':force_original_aspect_ratio=decrease`, '-q:v', '3', out]);
  return out;
}

const dataUrl = (file: string) => `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;

async function runPaper(p: Paper): Promise<PaperResult> {
  const calls: Call[] = [];
  const shrunkDir = join(tmpdir(), 'scan-eval-shrunk', p.name.replace(/[^\w-]/g, '_'));
  mkdirSync(shrunkDir, { recursive: true });
  const files = p.pages.map((f, i) => shrink(f, shrunkDir, i));
  const t0 = Date.now();

  // 1. read every page (like the worker: 4 at once, a page that errors is tried up to 3 times; unreadable = failed)
  let emberReads = 0;
  const reads = p.saved ?? await pool(files, READ_PARALLEL, async (file): Promise<ScanSegment[] | null> => {
    for (let t = 1; t <= PAGE_TRIES; t++) {
      try {
        const r = await readExamPage(dataUrl(file), { aic: aicChat });
        calls.push(...r.calls);
        if (r.model && r.model.includes('ember')) emberReads++;
        return r.readable ? r.segments : null;
      } catch (e) {
        if (!(e instanceof ExamReadError)) throw e;
        calls.push(...e.calls);
        if (e.kind === 'quota') throw new Error('The AI service is out of credit (quota): eval stopped. Top up, then run again.');
      }
    }
    return null;
  });
  const failedPages = reads.flatMap((r, i) => (r === null ? [i + 1] : []));

  // 2. join (as the worker: a paper with no question numbers, not blank, fails with a refund)
  const joined = joinPages(reads.map((r) => r ?? []), p.slots);
  const blankPaper = reads.every((r) => r !== null && !r.length);
  const failReason = reads.every((r) => r === null) ? 'unreadable' : joined.labelsFound === 0 && !blankPaper ? 'no_labels' : null;
  const text = new Map(joined.answers.map((a) => [`${a.itemId}|${a.part}`, a.text.trim()]));

  // 3. mark (MCQ / AR by code; written answers by the examiner, 5 at once, up to 3 tries; code counts the marks)
  const jobs = p.slots.flatMap((s) => {
    const it = s.item;
    const parts = it.kind === 'case' ? (it.parts ?? []).map((x) => ({ label: x.label, marks: x.marks, q: x.question })) : [{ label: '', marks: it.marks, q: '' }];
    return parts.map((part) => ({ s, it, part, text: text.get(`${s.itemId}|${part.label}`) ?? '' }));
  });
  const rows = failReason ? [] : await pool(jobs, PARALLEL, async ({ s, it, part, text: t }): Promise<MarkedRow> => {
    const base = { n: s.n, part: part.label, kind: it.kind, max: part.marks, text: t, diagram: DIAGRAM.test(`${it.stem} ${part.q}`), sarvam: false };
    if (it.kind === 'mcq' || it.kind === 'ar') {
      const sel = t && it.options ? mcqChoice(t, it.options) : null;
      return { ...base, ai: sel !== null && sel === it.answer_index ? it.marks : 0, note: t && sel === null ? 'no clear choice' : null, pointMarks: null };
    }
    if (tooShortToMark(t)) return { ...base, ai: 0, note: t ? 'too short' : null, pointMarks: null };
    const sch = answerScheme(it as unknown as MockItem, part.label, t);
    if (!sch) return { ...base, ai: 0, note: 'no scheme', pointMarks: null };
    let modelMarks: { id: string; status: string; studentQuote: string | null; lacks?: string }[] = [];
    let sarvam = false;
    if (sch.concept.length) {
      let ok = false;
      for (let tr = 1; tr <= MAX_TRIES && !ok; tr++) {
        const run = await markExamAnswer({ question: sch.question, points: sch.concept, answerText: t }, MARK_TIME_MS);
        calls.push(...run.calls);
        if (run.ok) {
          ok = true;
          modelMarks = run.marks;
          sarvam = run.calls.some((c) => c.usedFallback && !c.error);
        }
      }
      if (!ok) return { ...base, ai: 0, note: 'NOT CHECKED (marker failed 3 times)', pointMarks: null };
    }
    const all = combineMarks(sch.scheme, modelMarks, sch.calc);
    return { ...base, ai: writtenMarks(all, part.marks), note: null, pointMarks: all as MarkedRow['pointMarks'], sarvam };
  });

  // reader text per answer unit, by question number (for the typed-copy checks)
  const aiText = new Map<string, string>();
  for (const s of p.slots) {
    const partTexts = s.parts.map((pl) => text.get(`${s.itemId}|${pl}`) ?? '');
    aiText.set(unitKey(s.n), s.parts.length ? partTexts.filter(Boolean).join('\n') : text.get(`${s.itemId}|`) ?? '');
    s.parts.forEach((pl, i) => aiText.set(unitKey(s.n, pl), partTexts[i]));
  }
  return { paper: p, failedPages, failReason, rows, unmatched: joined.unmatched, aiText, calls, ms: Date.now() - t0, emberReads };
}

// ---------------------------------------------------------------------------------------------------------------------
// comparing
// ---------------------------------------------------------------------------------------------------------------------
interface QRow { paper: string; n: number; kind: MockKind; max: number; teacher: number; ai: number; diagram: boolean; rows: MarkedRow[] }

function questionRows(r: PaperResult): QRow[] {
  const out: QRow[] = [];
  for (const s of r.paper.slots) {
    const mine = r.rows.filter((x) => x.n === s.n);
    const teacherKeys = [...r.paper.human.keys()].filter((k) => k.startsWith(`${s.n}|`));
    const attempted = teacherKeys.length > 0;
    const aiWrote = mine.some((x) => x.text.trim());
    if (!attempted && !aiWrote) continue; // blank on paper and blank in the reading: nothing to compare
    out.push({
      paper: r.paper.name, n: s.n, kind: s.kind, max: s.item.marks,
      teacher: teacherKeys.reduce((t, k) => t + r.paper.human.get(k)!, 0),
      ai: mine.reduce((t, x) => t + x.ai, 0), diagram: mine.some((x) => x.diagram), rows: mine,
    });
  }
  return out;
}

interface LabelCheck { paper: string; n: string; verdict: 'right' | 'missed' | 'misplaced' | 'wrong_text'; recall: number | null }

/**
 * Did each answer land on the right question? Per question; per PART for a case question whose parts are in typed.txt
 * (2026-12-16: a whole-question check missed parts B and C being filed under part A).
 */
function labelChecks(r: PaperResult): LabelCheck[] {
  const out: LabelCheck[] = [];
  const typed = r.paper.typed;
  for (const s of r.paper.slots) {
    const typedParts = s.parts.filter((p) => typed?.has(unitKey(s.n, p)));
    const units = typedParts.length ? s.parts.map((p) => unitKey(s.n, p)) : [unitKey(s.n)];
    for (const u of units) {
      const whole = u.endsWith('|');
      const attempted = whole
        ? [...r.paper.human.keys()].some((k) => k.startsWith(`${s.n}|`))
        : r.paper.human.has(u) || (r.paper.human.has(unitKey(s.n)) && !!typed?.has(u));
      const read = r.aiText.get(u) ?? '';
      const found = read.trim().length > 0;
      const n = u.replace(/\|$/, '');
      if (!attempted && !found) continue;
      if (attempted && !found) { out.push({ paper: r.paper.name, n, verdict: 'missed', recall: null }); continue; }
      if (!attempted && found) { out.push({ paper: r.paper.name, n, verdict: 'misplaced', recall: null }); continue; }
      const typedLines = whole ? [...(typed?.entries() ?? [])].filter(([k]) => k.startsWith(`${s.n}|`)).flatMap(([, v]) => v) : typed?.get(u) ?? [];
      if (!typedLines.length) { out.push({ paper: r.paper.name, n, verdict: 'right', recall: null }); continue; }
      const recall = typedRecall(typedLines, read);
      out.push({ paper: r.paper.name, n, verdict: recall >= RIGHT_QUESTION ? 'right' : 'wrong_text', recall: Number(recall.toFixed(2)) });
    }
  }
  return out;
}

function linePairs(r: PaperResult): (LinePair & { paper: string; unit: string })[] {
  if (!r.paper.typed) return [];
  return [...r.paper.typed.entries()].flatMap(([k, typed]) =>
    alignLines(typed, (r.aiText.get(k) ?? '').split('\n')).map((p) => ({ ...p, paper: r.paper.name, unit: k.replace(/\|$/, '') })));
}

// ---------------------------------------------------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------------------------------------------------
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}% (${a}/${b})` : 'n/a (0)');
const rs = (x: number) => `Rs ${x.toFixed(2)}`;
const short = (t: string, n = 140) => t.replace(/\s+/g, ' ').trim().slice(0, n);

function report(results: PaperResult[]): string {
  const L: string[] = [];
  const say = (s = '') => L.push(s);
  const qs = results.flatMap(questionRows);
  // a paper run from saved readings has no photo to check against: its labels and lines are not evidence
  const photo = results.filter((r) => !r.paper.saved);
  const labels = photo.flatMap(labelChecks);
  const unmatchedCount = photo.reduce((t, r) => t + r.unmatched.length, 0);
  const failedPapers = results.filter((r) => r.failReason);
  const lines = results.flatMap(linePairs);
  const noTyped = results.filter((r) => !r.paper.typed).map((r) => r.paper.name);

  const within1 = qs.filter((q) => Math.abs(q.ai - q.teacher) <= 1).length;
  const guessed = lines.filter((l) => GUESSED.includes(l.verdict));
  const labelRight = labels.filter((l) => l.verdict === 'right').length;
  // every question of a failed (refunded) paper the student answered counts as a label error
  const failedAnswered = failedPapers.filter((r) => !r.paper.saved).reduce((t, r) => t + [...new Set([...r.paper.human.keys()].map((k) => k.split('|')[0]))].length, 0);
  const labelTotal = labels.length + unmatchedCount + failedAnswered;

  const bar1 = qs.length > 0 && within1 / qs.length >= BAR.within1;
  const bar2 = noTyped.length ? null : guessed.length <= BAR.guessed;
  const bar3 = photo.length ? labelTotal > 0 && labelRight / labelTotal >= BAR.labels : null;
  const result = !bar1 || bar2 === false || bar3 === false ? 'FAIL' : bar2 === null || bar3 === null ? 'INCOMPLETE (reading not measured for some papers)' : 'PASS';
  const mark = (b: boolean | null) => (b === null ? 'NOT MEASURED' : b ? 'PASS' : 'FAIL');

  say(`SCAN EXAM PAPER EVAL  ${new Date().toISOString().slice(0, 16).replace('T', ' ')}  papers: ${results.length}`);
  say('PASS BAR (owner 2026-12-16, fixed before the run):');
  say(`  questions within 1 mark of the teacher  >= 90%   ${pct(within1, qs.length)}  ${mark(bar1)}`);
  say(`  guessed lines                            = 0     ${noTyped.length ? `not measured: no typed.txt in ${noTyped.join(', ')}` : guessed.length}  ${mark(bar2)}`);
  say(`  label matching                          >= 95%   ${pct(labelRight, labelTotal)}  ${mark(bar3)}`);
  say(`RESULT: ${result}`);
  say();

  const written = qs.filter((q) => q.kind !== 'mcq' && q.kind !== 'ar');
  const choice = qs.filter((q) => q.kind === 'mcq' || q.kind === 'ar');
  const diag = qs.filter((q) => q.diagram);
  const over = qs.filter((q) => q.ai > q.teacher), under = qs.filter((q) => q.ai < q.teacher);
  const sum = (xs: QRow[], f: (q: QRow) => number) => xs.reduce((t, q) => t + f(q), 0);
  const readable = lines.filter((l) => l.typed !== null && !['unreadable_flagged', 'unreadable_guessed', 'unreadable_skipped'].includes(l.verdict));
  const unreadable = lines.filter((l) => ['unreadable_flagged', 'unreadable_guessed', 'unreadable_skipped'].includes(l.verdict));
  say('ALSO:');
  say(`  exact agreement (all questions)          ${pct(qs.filter((q) => q.ai === q.teacher).length, qs.length)}`);
  say(`  MCQ / assertion-reason exact             ${pct(choice.filter((q) => q.ai === q.teacher).length, choice.length)}`);
  say(`  written questions within 1 mark          ${pct(written.filter((q) => Math.abs(q.ai - q.teacher) <= 1).length, written.length)}`);
  say(`  diagram questions within 1 mark / exact  ${pct(diag.filter((q) => Math.abs(q.ai - q.teacher) <= 1).length, diag.length)} / ${pct(diag.filter((q) => q.ai === q.teacher).length, diag.length)}`);
  say(`  marks wrongly given (AI above teacher)   +${sum(over, (q) => q.ai - q.teacher)} marks over ${over.length} questions`);
  say(`  marks wrongly refused (AI below teacher) -${sum(under, (q) => q.teacher - q.ai)} marks over ${under.length} questions`);
  say(`  line transcription accuracy              ${pct(readable.filter((l) => l.verdict === 'correct').length, readable.length)}` +
    `  (flagged ${readable.filter((l) => l.verdict === 'flagged').length}, misread ${readable.filter((l) => l.verdict === 'misread').length}, missed ${readable.filter((l) => l.verdict === 'missed').length})`);
  say(`  truly unreadable lines flagged           ${pct(unreadable.filter((l) => l.verdict === 'unreadable_flagged').length, unreadable.length)}`);
  say(`  extra reader lines (not in typed copy)   ${lines.filter((l) => l.verdict === 'extra').length} confident, ${lines.filter((l) => l.verdict === 'extra_flagged').length} flagged (check below: invented, or the typed copy skipped them?)`);
  say(`  lines shown as "${UNCLEAR}"   ${countUnclear(results)}`);
  say(`  answers marked by the Sarvam backup      ${results.flatMap((r) => r.rows).filter((x) => x.sarvam).length} (should be 0: Haiku is the live marker)`);
  say(`  pages read by the Ember backup           ${results.reduce((t, r) => t + r.emberReads, 0)}`);
  say(`  failed pages                             ${results.flatMap((r) => r.failedPages.map((n) => `${r.paper.name} p${n}`)).join(', ') || 'none'}`);
  say(`  failed papers (refund)                   ${failedPapers.map((r) => `${r.paper.name}: ${r.failReason}`).join(', ') || 'none'}`);
  say();
  say('PER PAPER (time = this PC running the worker steps back to back; live adds up to ~1 min for the queue):');
  for (const r of results) {
    const q = qs.filter((x) => x.paper === r.paper.name);
    const cost = r.calls.reduce((t, c) => t + c.costInr, 0);
    say(`  ${r.paper.name}: teacher ${sum(q, (x) => x.teacher)} / AI ${sum(q, (x) => x.ai)}   pages ${r.paper.saved ? `${r.paper.saved.length} (saved readings)` : r.paper.pages.length}   ` +
      `${(r.ms / 60_000).toFixed(1)} min   ${rs(cost)} (read ${rs(r.calls.filter((c) => c.agent.startsWith('exam_')).reduce((t, c) => t + c.costInr, 0))})`);
  }
  const mins = results.map((r) => r.ms / 60_000).sort((a, b) => a - b);
  if (mins.length) say(`  typical (median) minutes per paper: ${mins[Math.floor(mins.length / 2)].toFixed(1)}   total cost ${rs(results.reduce((t, r) => t + r.calls.reduce((u, c) => u + c.costInr, 0), 0))}`);
  say();

  say('QUESTIONS WHERE AI AND TEACHER DIFFER:');
  for (const q of qs.filter((x) => x.ai !== x.teacher)) {
    say(`  ${q.paper} Q${q.n} ${q.kind} ${q.max}m${q.diagram ? ' [diagram]' : ''}: teacher ${q.teacher}, AI ${q.ai}${Math.abs(q.ai - q.teacher) > 1 ? '   <-- more than 1 mark' : ''}`);
    for (const x of q.rows) {
      say(`     ${x.part ? `part ${x.part}: ` : ''}"${short(x.text || '(nothing read)')}" -> ${x.ai}/${x.max}${x.note ? ` (${x.note})` : ''}`);
      if (x.pointMarks) say(`       ${x.pointMarks.map((m) => `${m.id}=${m.status}${m.lacks ? ` (lacks: ${m.lacks})` : ''}`).join(' | ')}`);
    }
  }
  say();
  say('LABEL ERRORS:');
  for (const l of labels.filter((x) => x.verdict !== 'right')) {
    say(`  ${l.paper} Q${l.n}: ${l.verdict === 'missed' ? 'student answered it, the reader found nothing there' : l.verdict === 'misplaced' ? 'text landed on a question the student did not answer' : `the text there is not this answer (recall ${l.recall})`}`);
  }
  for (const r of results) for (const u of r.unmatched) say(`  ${r.paper.name}: unmatched part label "${u.label}": "${short(u.text, 100)}"`);
  for (const r of failedPapers) say(`  ${r.paper.name}: paper failed (${r.failReason}): all its answers count as label errors`);
  say();
  say('GUESSED LINES (confident read that differs from what is written):');
  for (const l of guessed) say(`  ${l.paper} Q${l.unit}: written "${l.typed}" | read "${l.read}"${l.similarity !== null ? ` (similarity ${l.similarity})` : ''}`);
  if (!guessed.length) say('  none');
  say();
  say('EXTRA CONFIDENT LINES (check: invented, or missing from typed.txt?):');
  for (const l of lines.filter((x) => x.verdict === 'extra')) say(`  ${l.paper} Q${l.unit}: "${l.read}"`);
  return L.join('\n');
}

function countUnclear(results: PaperResult[]): number {
  return results.reduce((t, r) => t + r.rows.reduce((u, x) => u + x.text.split('\n').filter((l) => l.includes(UNCLEAR)).length, 0), 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------------------------------------------------
const db = adminClient().database;
const names = readdirSync(evalDir).filter((d) => statSync(join(evalDir, d)).isDirectory() && (!ONLY || d === ONLY)).sort();
if (!names.length) throw new Error(`no paper folders in ${evalDir}${ONLY ? ` named ${ONLY}` : ''}`);
const papers: Paper[] = [];
for (const name of names) papers.push(await loadPaper(db, name, join(evalDir, name)));

console.log(`Papers: ${papers.length}${existsSync(FFMPEG) ? '' : '   WARNING: ffmpeg not found, photos are sent unshrunk (not like the site)'}`);
for (const p of papers) {
  const written = p.slots.reduce((t, s) => t + (s.kind === 'mcq' || s.kind === 'ar' ? 0 : Math.max(1, s.parts.length)), 0);
  console.log(`  ${p.name}: ${p.slots.length} questions, ${p.saved ? `${p.saved.length} saved page readings` : `${p.pages.length} pages`}, teacher marks ${p.human.size}, typed copy ${p.typed ? `${p.typed.size} answers` : 'NONE (guessed lines not measured)'}` +
    `   rough cost <= Rs ${(p.pages.length * 0.25 + written * 0.04).toFixed(2)}`);
}
if (CHECK_ONLY) {
  console.log('--check: folders OK, no model calls made.');
  process.exit(0);
}

const results: PaperResult[] = [];
for (const p of papers) {
  console.log(`Running ${p.name} ...`);
  results.push(await runPaper(p)); // one paper at a time, like one student's paper in the worker
}
const text = report(results);
console.log(`\n${text}`);
const out = join(evalDir, `report-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`);
writeFileSync(out, `${text}\n`);
console.log(`\nReport saved: ${out}`);
