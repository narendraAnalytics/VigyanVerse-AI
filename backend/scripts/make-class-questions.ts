// Bindu's Class "go deeper": make 3 viva questions per topic ONCE (owner 2026-12-01, about Rs 4 for all topics).
// Real model (class_keypoints route). Every answer's quote is checked against the topic's textbook text by code
// (verifyPoints); pages come from the chunk. Topics with < 2 verified questions are skipped.
// Usage (in backend/): npx tsx scripts/make-class-questions.ts --only 1.2.1     (dry run: printed, not saved)
//                      npx tsx scripts/make-class-questions.ts --save [--skip-existing]
import { adminClient } from './admin.ts';
import { z } from 'zod';
import { extractJson } from '../src/agents/kit.ts';
import { chat } from '../src/shared/llm.ts';
import { groupTopics, verifyPoints, type TopicChunk } from '../src/shared/class-topics.ts';

const args = process.argv.slice(2);
const SAVE = args.includes('--save');
const SKIP_EXISTING = args.includes('--skip-existing');
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined;
const MAX_TEXT = 7000;
const db = adminClient().database;

const SYSTEM = [
  'You help a Class 10 science teacher in India hold a short viva after a student explained a topic.',
  'From the NCERT textbook section below, write 3 questions a teacher would ask to go DEEPER than the definition:',
  'one "why" or "how" question, one question about an example or observation from the text, and one that applies the idea.',
  'Each question: one short sentence a Class 10 student can answer in one or two sentences, from this text only.',
  'For each question give "answer": the expected answer in one short plain sentence (at most 25 words), and "quote":',
  'a sentence or phrase copied EXACTLY, word for word, from the textbook text that proves the answer (8 to 40 words).',
  'Never just ask for the definition again. Never mention activity, figure, table or page numbers: describe the',
  'situation instead (e.g. "when water is added to quick lime"). Do not change any word of the quote.',
  'Reply with JSON only: {"questions":[{"question":"...","answer":"...","quote":"..."}]}',
].join('\n');
const Reply = z.object({ questions: z.array(z.object({ question: z.string(), answer: z.string(), quote: z.string() })).min(1).max(6) });

const { data: topicRows, error } = await db.from('class_key_points').select('id, chapter_id, section_no, title').order('sort');
if (error) throw new Error('topics query failed');
let topics = (topicRows ?? []) as { id: string; chapter_id: string; section_no: string; title: string }[];
if (ONLY) topics = topics.filter((t) => t.section_no === ONLY);

const chunks: TopicChunk[] = [];
for (let from = 0; ; from += 500) {
  const { data, error: e } = await db.from('document_chunks')
    .select('chapter_id, section_path, page_start, page_end, content, chunk_index')
    .eq('language', 'en').not('section_path', 'is', null).range(from, from + 499);
  if (e) throw new Error('chunks query failed');
  chunks.push(...(data as TopicChunk[]));
  if ((data as unknown[]).length < 500) break;
}
const byKey = new Map(groupTopics(chunks).map((t) => [`${t.chapter_id}|${t.section_no}`, t]));

let done = new Set<string>();
if (SKIP_EXISTING) {
  const { data } = await db.from('class_questions').select('topic_id');
  done = new Set(((data ?? []) as { topic_id: string }[]).map((r) => r.topic_id));
}
console.log(`${topics.length} topic(s) ${SAVE ? '(SAVING)' : '(dry run: nothing saved)'}`);

let cost = 0, saved = 0, skipped = 0;
for (const t of topics) {
  if (done.has(t.id)) continue;
  const g = byKey.get(`${t.chapter_id}|${t.section_no}`);
  if (!g) { skipped++; continue; }
  const text = g.chunks.map((c) => c.content).join('\n\n').slice(0, MAX_TEXT);
  let raw: { question: string; answer: string; quote: string }[] = [];
  let model = '';
  try {
    const r = await chat('class_keypoints', [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Section ${t.title}\n\nTEXTBOOK TEXT:\n${text}` },
    ]);
    cost += r.costInr;
    model = r.model;
    const parsed = Reply.safeParse(extractJson(r.content));
    if (parsed.success) raw = parsed.data.questions;
  } catch (e) {
    console.log(`  ${t.title}: model error ${e instanceof Error ? e.message.slice(0, 80) : ''}`);
  }
  // verifyPoints checks the quote (and drops duplicate answers); keep the question that belongs to each kept answer.
  const { points, dropped } = verifyPoints(raw.map((q) => ({ point: q.answer, quote: q.quote })), g.chunks);
  const rows = points.slice(0, 3).map((p, i) => {
    const q = raw.find((x) => x.answer.replace(/\s+/g, ' ').trim() === p.point)!;
    return { topic_id: t.id, position: i + 1, question: q.question.replace(/\s+/g, ' ').trim().slice(0, 300), answer: p.point, quote: p.quote, page_start: p.page_start, page_end: p.page_end, model };
  }).filter((r) => r.question.length >= 8);
  console.log(`\n${t.title} | ${rows.length} question(s)${dropped.length ? ` | dropped ${dropped.length}` : ''}`);
  for (const r of rows) console.log(`  Q${r.position} ${r.question}\n     -> ${r.answer} (p. ${r.page_start})`);
  if (rows.length < 2) { skipped++; continue; }
  if (SAVE) {
    await db.from('class_questions').delete().eq('topic_id', t.id);
    const { error: e } = await db.from('class_questions').insert(rows);
    if (e) console.log(`  SAVE FAILED: ${e.message}`); else saved++;
  }
}
console.log(`\ncost Rs ${cost.toFixed(3)} | saved ${saved} | skipped ${skipped}`);
