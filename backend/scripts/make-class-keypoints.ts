// Bindu's Class: make the key points of every NCERT topic ONCE (owner 2026-12-01). Real model (class_keypoints route,
// Sarvam 105B), about Rs 0.02-0.05 per topic. Every quote is checked against the textbook chunk text by code
// (src/shared/class-topics.ts verifyPoints); pages come from the chunk. Topics with < 2 verified points are skipped.
//
// Usage (in backend/):
//   npx tsx scripts/make-class-keypoints.ts --only 1.2.1            one topic, printed, NOT saved (dry run is default)
//   npx tsx scripts/make-class-keypoints.ts --chapter 1 --save      one chapter, saved to class_key_points
//   npx tsx scripts/make-class-keypoints.ts --save [--skip-existing]  every topic
import { adminClient } from './admin.ts';
import { z } from 'zod';
import { extractJson } from '../src/agents/kit.ts';
import { chat } from '../src/shared/llm.ts';
import { groupTopics, verifyPoints, type TopicChunk } from '../src/shared/class-topics.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const SAVE = flag('--save');
const ONLY = value('--only');
const CHAPTER = value('--chapter') ? Number(value('--chapter')) : undefined;
const SKIP_EXISTING = flag('--skip-existing');
const MAX_TEXT = 7000;

const admin = adminClient().database;

const SYSTEM = [
  'You help a Class 10 science teacher in India. From the NCERT textbook section below, pick the 2 to 4 CORE IDEAS a',
  'teacher expects in a good short oral explanation of this topic (not side facts or uses). Ignore activities,',
  'questions, boxes and figure captions',
  'unless they state a key fact. Each point: ONE short plain sentence, at most 20 words, Class 10 level, saying',
  'only what the quote says.',
  'Every point must be a DIFFERENT idea (never the same definition twice). If the text gives a worked example (a',
  'named reaction, organism, device), make one point the example. Prefer: definition, how / why it happens, example,',
  'one important consequence or condition.',
  'For each point add "quote": a sentence or phrase copied EXACTLY, word for word, from the textbook text that supports',
  'the WHOLE point (8 to 40 words): the quote alone must prove the point. Do not change any word of the quote.',
  'Reply with JSON only: {"points":[{"point":"...","quote":"..."}]}',
].join('\n');
const Reply = z.object({ points: z.array(z.object({ point: z.string(), quote: z.string() })).min(1).max(8) });

const { data: chapters, error: chErr } = await admin.from('chapters').select('id, number, title_en, subject_code').eq('board_code', 'CBSE');
if (chErr || !chapters) throw new Error('chapters query failed');
const chapterById = new Map((chapters as { id: string; number: number; title_en: string }[]).map((c) => [c.id, c]));

const chunks: TopicChunk[] = [];
for (let from = 0; ; from += 500) {
  const { data, error } = await admin.from('document_chunks')
    .select('chapter_id, section_path, page_start, page_end, content, chunk_index')
    .eq('language', 'en').not('section_path', 'is', null).range(from, from + 499);
  if (error) throw new Error('chunks query failed');
  chunks.push(...(data as TopicChunk[]));
  if ((data as unknown[]).length < 500) break;
}

let topics = groupTopics(chunks);
if (CHAPTER !== undefined) topics = topics.filter((t) => chapterById.get(t.chapter_id)?.number === CHAPTER);
if (ONLY) topics = topics.filter((t) => t.section_no === ONLY);
let existing = new Set<string>();
if (SKIP_EXISTING) {
  const { data } = await admin.from('class_key_points').select('chapter_id, section_no');
  existing = new Set(((data ?? []) as { chapter_id: string; section_no: string }[]).map((r) => `${r.chapter_id}|${r.section_no}`));
}
console.log(`${topics.length} topic(s) ${SAVE ? '(SAVING)' : '(dry run: nothing saved)'}`);

let cost = 0, saved = 0, skipped = 0;
for (const t of topics) {
  if (existing.has(`${t.chapter_id}|${t.section_no}`)) continue;
  const ch = chapterById.get(t.chapter_id);
  const text = t.chunks.map((c) => c.content).join('\n\n').slice(0, MAX_TEXT);
  let raw: { point: string; quote: string }[] = [];
  let model = '';
  try {
    const r = await chat('class_keypoints', [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Chapter ${ch?.number} ${ch?.title_en}\nSection ${t.title}\n\nTEXTBOOK TEXT:\n${text}` },
    ]);
    cost += r.costInr;
    model = r.model;
    const parsed = Reply.safeParse(extractJson(r.content));
    if (parsed.success) raw = parsed.data.points;
  } catch (e) {
    console.log(`  ${t.title}: model error ${e instanceof Error ? e.message.slice(0, 80) : ''}`);
  }
  const { points, dropped } = verifyPoints(raw, t.chunks);
  console.log(`\nCh ${ch?.number} | ${t.title} | ${points.length} point(s)${dropped.length ? ` | dropped ${dropped.length}: ${dropped.join('; ')}` : ''}`);
  for (const p of points) console.log(`  ${p.id} ${p.point}\n     "${p.quote}" (p. ${p.page_start}${p.page_end > p.page_start ? `-${p.page_end}` : ''})`);
  if (points.length < 2) { skipped++; continue; }
  if (SAVE) {
    const { error } = await admin.from('class_key_points').upsert([{
      chapter_id: t.chapter_id, section_no: t.section_no, title: t.title, sort: t.sort, points, model,
    }], { onConflict: 'chapter_id,section_no' });
    if (error) console.log(`  SAVE FAILED: ${error.message}`); else saved++;
  }
}
console.log(`\ncost Rs ${cost.toFixed(3)} | saved ${saved} | skipped (< 2 verified points) ${skipped}`);
