// Answer-key test run (owner 2026-12-22): runs the REAL school-key steps (read -> two examiners -> mistake hunt -> second
// look -> code checks, NCERT search for Class 10 like the live function) on fixed papers and compares each key with a
// checked gold key. Run it before and after every change to agents/school-key.ts: what worked must keep working.
// Nothing is stored online; nothing is charged to anyone (only our AICredits use, ~Rs 1.5-2 a paper).
//
// Folder layout (outside the repo, default D:\answerkey-bench):
//   <bench>/<paper name>/paper.pdf   the question paper
//                       /gold.json   {"maxMarks": 25, "from": "who checked it", "mcq": {"1": "b", ...},
//                                     "marks": {"1": 0.5, ..., "19": 3}}   marks per question NUMBER (parts summed)
// Usage (one copy at a time):
//   npx tsx scripts/eval-school-key.ts [<bench dir>] [--only ls3,revision1] [--key <AICredits key file>] [--check]
//   --check: checks the folders and prints the plan, NO model calls (free).
//   Key: --key, else D:\keys\aicredits.txt.txt, else AICREDITS_API_KEY.
// PASS per paper: the paper was read, its marks add up to the printed maximum, every MCQ letter = gold, every question's
// marks = gold, and a Class 10 paper shows NCERT badges (owner rule: the badge must never vanish). "Please check" notes are
// listed for a person to judge (a real mistake caught is good; a doubt on a right answer is noise), they do not fail a paper.
// Report: <bench>/report-<time>.txt + <bench>/<paper>/last-key.json (the whole key, to read the answers).
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { retrieveContext } from '../src/agents/retrieval.ts';
import { checkKey, isClass10, readKeyPaper, solveKey, type KeyCall, type KeyDeps, type KeyItem, type KeyQuestion } from '../src/agents/school-key.ts';
import { aicChat } from '../src/shared/aicredits.ts';
import { adminClient } from './admin.ts';

interface Gold { maxMarks: number; from?: string; mcq: Record<string, string>; marks: Record<string, number> }
const BATCH = { mcq: 16, written: 8 } as const; // as the key page sends them (frontend/src/lib/school-key-store.ts)
const TIMEOUT_MS = 110_000; // as the live function
const CONCURRENT = 3;

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const bench = args.find((a, i) => !a.startsWith('--') && !['--only', '--key'].includes(args[i - 1] ?? '')) ?? 'D:/answerkey-bench';
const only = flag('--only')?.split(',').map((s) => s.trim());
const dryRun = args.includes('--check');

const papers = readdirSync(bench, { withFileTypes: true })
  .filter((d) => d.isDirectory() && (!only || only.includes(d.name)))
  .map((d) => d.name).sort();
const problems: string[] = [];
for (const p of papers) {
  if (!existsSync(join(bench, p, 'paper.pdf'))) problems.push(`${p}: no paper.pdf`);
  if (!existsSync(join(bench, p, 'gold.json'))) problems.push(`${p}: no gold.json`);
}
if (!papers.length) problems.push(`no paper folders in ${bench}${only ? ` matching ${only.join(', ')}` : ''}`);
console.log(`${papers.length} papers in ${bench}: ${papers.join(', ')}`);
if (problems.length) { console.log(`STOP:\n  ${problems.join('\n  ')}`); process.exit(1); }
if (dryRun) { console.log('--check: folders fine, no model calls made.'); process.exit(0); }

const keyFile = flag('--key') ?? 'D:/keys/aicredits.txt.txt';
if (existsSync(keyFile)) process.env.AICREDITS_API_KEY = readFileSync(keyFile, 'utf8').trim();
if (!process.env.AICREDITS_API_KEY) { console.log('STOP: no AICredits key (--key, D:\\keys\\aicredits.txt.txt or AICREDITS_API_KEY).'); process.exit(1); }

// the NCERT search, as the live function does it (read-only); without it a Class 10 paper cannot show badges
let retrieve: KeyDeps['retrieve'];
try {
  const db = adminClient();
  retrieve = async (question) => (await retrieveContext(db, { question }, { board: 'CBSE', limit: 5 })).hits;
} catch (e) {
  console.log(`(no NCERT search: ${(e as Error).message.slice(0, 80)}; badges not tested)`);
}

const root = (id: string) => id.replace(/\(.*$/, '').replace(/-\d+$/, '').trim();
const fmt = (n: number) => String(+n.toFixed(2));

async function runPaper(name: string) {
  const gold = JSON.parse(readFileSync(join(bench, name, 'gold.json'), 'utf8')) as Gold;
  const calls: KeyCall[] = [];
  const deps: KeyDeps = { aic: aicChat, retrieve };
  const t0 = Date.now();
  const pdf = `data:application/pdf;base64,${readFileSync(join(bench, name, 'paper.pdf')).toString('base64')}`;
  const r = await readKeyPaper([pdf], deps, calls, TIMEOUT_MS);
  if (r.kind !== 'ok') return { name, gold, fail: [`could not read the paper (${r.kind})`], items: [] as KeyItem[], calls, secs: 0, maxMarks: 0, cls: '' };
  const { questions, ...head } = r.paper;
  const batches: KeyQuestion[][] = [];
  for (const type of ['mcq', 'written'] as const) {
    const qs = questions.filter((q) => q.type === type);
    for (let i = 0; i < qs.length; i += BATCH[type]) batches.push(qs.slice(i, i + BATCH[type]));
  }
  const items = (await Promise.all(batches.map(async (b) => {
    const s = await solveKey(head, b, deps, calls, TIMEOUT_MS);
    return checkKey(head, b, s.first, s.second, deps, calls, TIMEOUT_MS);
  }))).flat();
  const order = new Map(questions.map((q, i) => [q.id, i]));
  items.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  writeFileSync(join(bench, name, 'last-key.json'), JSON.stringify({ ...r.paper, items }, null, 1));

  const fail: string[] = [];
  const total = items.reduce((t, i) => t + i.marks, 0);
  if (Math.abs(total - (r.paper.maxMarks || gold.maxMarks)) > 0.001) fail.push(`marks add up to ${fmt(total)}, the paper says ${r.paper.maxMarks || gold.maxMarks}`);
  for (const [id, letter] of Object.entries(gold.mcq)) {
    const got = items.find((i) => i.id === id);
    if (!got) fail.push(`MCQ ${id}: not found in the key`);
    else if (got.option !== letter) fail.push(`MCQ ${id}: key says (${got.option || '?'}), gold (${letter})`);
  }
  const marks = new Map<string, number>();
  for (const i of items) marks.set(root(i.id), (marks.get(root(i.id)) ?? 0) + i.marks);
  for (const [id, m] of Object.entries(gold.marks)) {
    if (Math.abs((marks.get(id) ?? 0) - m) > 0.001) fail.push(`Q${id}: ${fmt(marks.get(id) ?? 0)} marks, the paper gives ${m}`);
  }
  const badges = items.reduce((t, i) => t + (i.cite ? 1 : 0) + i.points.filter((p) => p.cite).length, 0);
  if (isClass10(head.className) && retrieve && !badges) fail.push('Class 10 paper but no NCERT badge anywhere');
  return { name, gold, fail, items, calls, secs: Math.round((Date.now() - t0) / 1000), maxMarks: r.paper.maxMarks, cls: head.className, badges };
}

type Result = Awaited<ReturnType<typeof runPaper>>;
const results: Result[] = [];
const queue = [...papers];
await Promise.all(Array.from({ length: Math.min(CONCURRENT, queue.length) }, async () => {
  for (let name = queue.shift(); name; name = queue.shift()) {
    console.log(`  ${name}: running...`);
    const res = await runPaper(name).catch((e) => ({ name, fail: [`crashed: ${(e as Error).message}`], items: [], calls: [] } as unknown as Result));
    results.push(res);
    console.log(`  ${name}: ${res.fail.length ? 'FAIL' : 'PASS'}`);
  }
}));
results.sort((a, b) => a.name.localeCompare(b.name));

const lines: string[] = [`Answer-key test run ${new Date().toISOString()}  (${bench})`, ''];
let cost = 0;
for (const r of results) {
  const rs = r.calls.reduce((t, c) => t + c.costInr, 0);
  cost += rs;
  const check = r.items.filter((i) => i.status === 'check');
  const pics = r.items.filter((i) => i.picture);
  lines.push(`${r.fail.length ? 'FAIL' : 'PASS'}  ${r.name}  (class ${r.cls ?? '?'}, ${r.items.length} questions, ${r.items.length - check.length} OK, ${check.length} Please check, `
    + `${r.badges ?? 0} NCERT badges, ${pics.length} picture lines, Rs ${rs.toFixed(2)}, ${r.secs ?? 0}s)`);
  for (const f of r.fail) lines.push(`      FAIL: ${f}`);
  for (const i of check) lines.push(`      Please check Q${i.id}: ${i.notes.join(' | ')}`);
  for (const c of r.calls.filter((x) => x.error)) lines.push(`      call failed: ${c.agent} ${c.model} ${c.error}`);
}
const passed = results.filter((r) => !r.fail.length).length;
const notes = results.reduce((t, r) => t + r.items.filter((i) => i.status === 'check').length, 0);
lines.push('', `${passed} of ${results.length} papers PASS · ${notes} Please check notes to judge · Rs ${cost.toFixed(2)} in all`);
const report = lines.join('\n');
const out = join(bench, `report-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`);
writeFileSync(out, `${report}\n`);
console.log(`\n${report}\n\nReport: ${out}`);
process.exit(passed === results.length ? 0 : 1);
