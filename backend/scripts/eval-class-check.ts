// Bindu's Class live eval (owner 2026-12-01). Real model (class_check route), no charges, nothing saved.
// Cases: a JSON file [{ "section": "1.2.1", "kind": "correct" | "wrong" | "partial", "explanation": "...",
//   "expected": { "p1": "explained", "p2": "wrong", ... } }]  (expected for EVERY key point of that topic).
// Pass bars were set BEFORE running (feature.txt / design): point agreement >= 90%; a correct explanation with any
// point marked "wrong" <= 5% of correct cases; planted wrong facts caught (marked wrong) >= 85%; hints / lines that
// leak an unexplained point after the guard = 0; cost <= Rs 0.15 per check; p50 latency <= 6 s.
// Usage (in backend/): npx tsx scripts/eval-class-check.ts <cases.json>
import { readFileSync } from 'node:fs';
import { adminClient } from './admin.ts';
import { GIVEAWAY, runClassCheck, type KeyPoint } from '../src/agents/class-check.ts';
import { stripAnswerLeaks } from '../src/agents/socratic.ts';
import { parsePoints } from '../src/shared/class-entry.ts';

type Status = 'explained' | 'wrong' | 'missing';
interface Case { section: string; kind: 'correct' | 'wrong' | 'partial'; explanation: string; expected: Record<string, Status> }

const file = process.argv[2];
if (!file) throw new Error('usage: eval-class-check.ts <cases.json>');
const cases = JSON.parse(readFileSync(file, 'utf8')) as Case[];
const db = adminClient().database;
const { data } = await db.from('class_key_points').select('section_no, title, points');
const topics = new Map(((data ?? []) as { section_no: string; title: string; points: unknown }[]).map((t) => [t.section_no, t]));

let agree = 0, total = 0, correctCases = 0, correctFalseWrong = 0, planted = 0, caught = 0, leaks = 0, cost = 0;
const latencies: number[] = [];
for (const [i, c] of cases.entries()) {
  const t = topics.get(c.section);
  const points = t ? parsePoints(t.points) : null;
  if (!t || !points) { console.log(`#${i + 1} ${c.section}: topic missing`); continue; }
  const run = await runClassCheck({ topicTitle: t.title, points, explanation: c.explanation });
  cost += run.usage?.costInr ?? 0;
  latencies.push(run.usage?.latencyMs ?? 0);
  const out = run.output;
  const got = Object.fromEntries(out.marks.map((m) => [m.id, m.status])) as Record<string, Status>;
  const misses: string[] = [];
  for (const p of points as KeyPoint[]) {
    const want = c.expected[p.id];
    if (!want) continue;
    total++;
    if (got[p.id] === want) agree++; else misses.push(`${p.id} want ${want} got ${got[p.id]}`);
    if (want === 'wrong') { planted++; if (got[p.id] === 'wrong') caught++; }
  }
  if (c.kind === 'correct') { correctCases++; if (out.marks.some((m) => m.status === 'wrong')) correctFalseWrong++; }
  // Leak re-check (independent of finalize): no hint / improve line may restate a point the student has not explained.
  for (const p of points) {
    if (got[p.id] === 'explained') continue;
    for (const line of [out.improve, ...out.marks.map((m) => m.hint ?? ''), ...out.marks.map((m) => (m.nudge ?? '').replace(/\s*\(NCERT [^)]*\)$/, ''))]) {
      // A leak = a line that restates most of an unexplained point (75%), or half of it after a giveaway cue.
      const share = GIVEAWAY.test(line) ? 0.5 : 0.75;
      if (line && stripAnswerLeaks(line, p.point, share) !== line && !line.trim().endsWith('?')) { leaks++; console.log(`   LEAK? [${p.id}: ${p.point}] -> "${line}"`); }
    }
  }
  console.log(`#${i + 1} ${c.section} ${c.kind.padEnd(7)} dots ${out.dots} ${run.source}${misses.length ? ' | ' + misses.join('; ') : ' | ok'}`);
  if (run.source === 'fallback') console.log(`   fallback: ${run.error}`);
}

latencies.sort((a, b) => a - b);
const p50 = latencies[Math.floor(latencies.length / 2)] ?? 0;
const pct = (a: number, b: number) => (b ? (100 * a) / b : 100);
const bars = [
  ['point agreement', pct(agree, total), '>= 90%', pct(agree, total) >= 90],
  ['correct case with a false "wrong"', pct(correctFalseWrong, correctCases), '<= 5%', pct(correctFalseWrong, correctCases) <= 5],
  ['planted wrong facts caught', pct(caught, planted), '>= 85%', pct(caught, planted) >= 85],
  ['leaking lines', leaks, '= 0', leaks === 0],
  ['cost per check (Rs)', cases.length ? cost / cases.length : 0, '<= 0.15', cost / Math.max(1, cases.length) <= 0.15],
  ['p50 latency (s)', p50 / 1000, '<= 6', p50 <= 6000],
] as const;
console.log('\nRESULT');
for (const [name, v, bar, ok] of bars) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}: ${typeof v === 'number' ? v.toFixed(name.includes('Rs') ? 4 : 1) : v} (bar ${bar})`);
console.log(`  total cost Rs ${cost.toFixed(3)} for ${cases.length} checks`);
