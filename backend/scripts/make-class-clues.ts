// Bindu's Class step-by-step guiding: make ONE clue question per key point, ONCE (owner 2026-12-01, about Rs 3 for all).
// Real model (class_keypoints route). Every clue is checked by code (clueProblem: a question, 15-170 characters, does
// not repeat most of the point); a rejected clue gets one retry, else a safe page pointer question.
// Usage (in backend/): npx tsx scripts/make-class-clues.ts --only 1.1        (dry run: printed, not saved)
//                      npx tsx scripts/make-class-clues.ts --save [--skip-existing]
import { adminClient } from './admin.ts';
import { z } from 'zod';
import { extractJson } from '../src/agents/kit.ts';
import { chat } from '../src/shared/llm.ts';
import { parsePoints } from '../src/shared/class-entry.ts';
import { clueProblem } from '../src/shared/class-topics.ts';
import { pageOf } from '../src/agents/class-check.ts';

const args = process.argv.slice(2);
const SAVE = args.includes('--save');
const SKIP_EXISTING = args.includes('--skip-existing');
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined;
const db = adminClient().database;

const SYSTEM = [
  'You help a kind Class 10 science teacher in India guide a student through a topic ONE IDEA AT A TIME.',
  'For EACH key point below, write ONE short guiding question (10 to 25 words) that leads the student to say that idea',
  'in their own words. The question must NOT contain the answer: do not repeat the point\'s words, and never ask a',
  'yes / no question that states it. Ask about what they see, why, how, or what happens, like a real teacher.',
  'Use simple Class 10 English. No page numbers.',
  'Reply with JSON only: {"clues":[{"id":"p1","clue":"...?"}]}',
].join('\n');
const Reply = z.object({ clues: z.array(z.object({ id: z.string(), clue: z.string() })).min(1).max(8) });

let q = db.from('class_key_points').select('id, section_no, title, points, clues').order('sort');
if (ONLY) q = q.eq('section_no', ONLY);
const { data, error } = await q;
if (error) throw new Error('topics query failed');
const topics = (data ?? []) as { id: string; section_no: string; title: string; points: unknown; clues: unknown }[];
console.log(`${topics.length} topic(s) ${SAVE ? '(SAVING)' : '(dry run: nothing saved)'}`);

async function ask(title: string, pts: { id: string; point: string }[]): Promise<Record<string, string>> {
  const r = await chat('class_keypoints', [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `Topic: ${title}\n\nKEY POINTS:\n${pts.map((p) => `${p.id}: ${p.point}`).join('\n')}` },
  ]);
  cost += r.costInr;
  const parsed = Reply.safeParse(extractJson(r.content));
  return parsed.success ? Object.fromEntries(parsed.data.clues.map((c) => [c.id, c.clue.replace(/\s+/g, ' ').trim()])) : {};
}

let cost = 0, saved = 0, fallbacks = 0;
for (const t of topics) {
  if (SKIP_EXISTING && Array.isArray(t.clues) && t.clues.length) continue;
  const points = parsePoints(t.points);
  if (!points) continue;
  let got: Record<string, string> = {};
  try { got = await ask(t.title, points); } catch { /* retried below */ }
  const bad = points.filter((p) => !got[p.id] || clueProblem(got[p.id], p.point));
  if (bad.length) {
    try {
      const again = await ask(t.title, bad);
      for (const p of bad) if (again[p.id] && !clueProblem(again[p.id], p.point)) got[p.id] = again[p.id];
    } catch { /* fall back below */ }
  }
  const clues = points.map((p) => {
    const c = got[p.id];
    if (c && !clueProblem(c, p.point)) return { id: p.id, clue: c };
    fallbacks++;
    return { id: p.id, clue: `Look at NCERT ${pageOf(p)}. What is the next important idea there, in your own words?` };
  });
  console.log(`\n${t.title}`);
  for (const c of clues) console.log(`  ${c.id} ${c.clue}`);
  if (SAVE) {
    const { error: e } = await db.from('class_key_points').update({ clues }).eq('id', t.id);
    if (e) console.log(`  SAVE FAILED: ${e.message}`); else saved++;
  }
}
console.log(`\ncost Rs ${cost.toFixed(3)} | saved ${saved} | fallback clues ${fallbacks}`);
