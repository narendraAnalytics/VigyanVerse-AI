// Scan Exam Paper (scanexam-plan.md Task 1, Step 6): which chapters have enough WRITTEN questions in the mock bank for
// the optional chapter written test? Read-only. Mirrors public.mock_chapter_ready (migration exam-scan): per chapter
// at least 2 x short2, 2 x short3, 1 x long5, 1 x case among ACTIVE mock_items (= 19 marks). A chapter that is not
// ready keeps its "Try the written test" button hidden until the bank-maker adds the missing kinds.
//   npx tsx scripts/check-chapter-written-bank.ts
import { adminClient } from './admin.ts';

const NEED: Record<string, number> = { short2: 2, short3: 2, long5: 1, case: 1 };

const db = adminClient().database;
const ready = await db.rpc('chapter_tests_ready');
if (ready.error) throw new Error(`chapter_tests_ready: ${ready.error.message}`);
const ids = ((ready.data ?? []) as (string | { chapter_tests_ready: string })[])
  .map((r) => (typeof r === 'string' ? r : r.chapter_tests_ready));

const ch = await db.from('chapters').select('id, number, title_en, subject_code').in('id', ids).order('number');
if (ch.error) throw new Error(`chapters: ${ch.error.message}`);
const items = await db.from('mock_items').select('chapter_id, kind').eq('active', true).in('chapter_id', ids);
if (items.error) throw new Error(`mock_items: ${items.error.message}`);

let readyCount = 0;
for (const c of (ch.data ?? []) as { id: string; number: number; title_en: string; subject_code: string }[]) {
  const counts: Record<string, number> = { short2: 0, short3: 0, long5: 0, case: 0 };
  for (const it of (items.data ?? []) as { chapter_id: string; kind: string }[]) {
    if (it.chapter_id === c.id && it.kind in counts) counts[it.kind]++;
  }
  const missing = Object.entries(NEED).filter(([k, n]) => counts[k] < n).map(([k, n]) => `${k} ${n - counts[k]}`);
  if (missing.length === 0) readyCount++;
  const have = Object.keys(NEED).map((k) => `${k}=${counts[k]}`).join(' ');
  console.log(`${c.subject_code.padEnd(9)} ch${String(c.number).padEnd(3)} ${missing.length ? 'NOT READY' : 'ready    '}  ${have}` +
    (missing.length ? `  (needs ${missing.join(', ')})` : '') + `  ${c.title_en}`);
}
console.log(`\n${readyCount} of ${(ch.data ?? []).length} assessed chapters are ready for the chapter written test.`);
