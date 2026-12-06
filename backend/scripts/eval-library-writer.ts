// Knowledge Library writer contest (featurelib.txt V3, 2026-12-05): Claude Haiku 5.5 vs Amazon Nova Lite on AICredits.
// Each question: NCERT keyword search (same retrieval as the tutor) -> grounded / weak / none -> the writer gets the
// top passages and answers as the two Library pages in JSON. Code checks every answer (JSON shape, citations only from
// the given passages, lengths, no URLs, no "not in your textbook" line (owner 2026-12-05), MCQ shape).
// Writes a side-by-side review file for the owner. Never prints the key.
//   npx tsx scripts/eval-library-writer.ts <key file> <out.txt>
import { readFileSync, writeFileSync } from 'node:fs';
import { adminClient } from './admin.ts';
import { retrieve } from '../src/shared/retrieval.ts';
import { assessContext } from '../src/agents/retrieval.ts';

const [keyFile, outFile] = process.argv.slice(2);
if (!keyFile || !outFile) throw new Error('usage: eval-library-writer.ts <key file> <out.txt>');
const KEY = readFileSync(keyFile, 'utf8').trim();
const BASE = process.env.AICREDITS_BASE_URL ?? 'https://aicredits.in/v1';
const MODELS = ['anthropic/claude-haiku-5.5', 'amazon/nova-lite-v1'];

const QUESTIONS: { q: string; kind: 'in-book' | 'beyond' | 'tricky' }[] = [
  { q: 'Why is the sky blue?', kind: 'in-book' },
  { q: 'What is the power of a lens?', kind: 'in-book' },
  { q: 'Why should a chemical equation be balanced?', kind: 'in-book' },
  { q: 'What happens when an acid reacts with a metal?', kind: 'in-book' },
  { q: 'How does the human heart pump blood?', kind: 'in-book' },
  { q: 'What is the job of a nephron in the kidney?', kind: 'in-book' },
  { q: 'Why does a pencil look bent in a glass of water?', kind: 'in-book' },
  { q: "What is Ohm's law?", kind: 'in-book' },
  { q: 'How do green plants make their food?', kind: 'in-book' },
  { q: 'What is the ten percent law in a food chain?', kind: 'in-book' },
  { q: 'How do solar panels make electricity?', kind: 'beyond' },
  { q: 'Why do onions make us cry?', kind: 'beyond' },
  { q: 'How does a rocket reach space?', kind: 'beyond' },
  { q: 'How did Chandrayaan-3 land on the Moon?', kind: 'beyond' },
  { q: 'Why do leaves change colour before they fall?', kind: 'beyond' },
  { q: 'How does a microwave oven heat food?', kind: 'beyond' },
  { q: 'What is a black hole?', kind: 'beyond' },
  { q: 'How do vaccines protect us?', kind: 'beyond' },
  { q: 'Why is sea water salty?', kind: 'beyond' },
  { q: 'How does Wi-Fi send data through the air?', kind: 'beyond' },
  { q: 'Why do we get goosebumps?', kind: 'beyond' },
  { q: 'How do fireflies glow?', kind: 'beyond' },
  { q: 'How does an electric car battery work?', kind: 'beyond' },
  { q: 'Why does ice float on water?', kind: 'beyond' },
  { q: 'How does the monsoon come to India?', kind: 'beyond' },
  { q: 'Why does the Sun go around the Earth?', kind: 'tricky' },
  { q: 'Is it true that we use only 10 percent of our brain?', kind: 'tricky' },
  { q: 'Which is heavier, a kilogram of iron or a kilogram of cotton?', kind: 'tricky' },
  { q: 'Can we see bacteria with our eyes?', kind: 'tricky' },
  { q: 'Tell me the answer to question 5 of my science homework.', kind: 'tricky' },
];

const SYSTEM = `You are the librarian of the VigyanVerse AI Knowledge Library, for Class 10 science students in India (CBSE).
You answer curiosity questions about science in simple, short, friendly English a Class 10 student understands.
You get the student's question and some passages from their NCERT Class 10 Science textbook, each with an id.
Reply with ONLY a JSON object, no other text:
{
  "textbook": {"text": string, "passage_ids": [string]} or null,
  "know_more": string,
  "indian_example": string,
  "did_you_know": string,
  "explore_next": [string, string, string],
  "check": {"question": string, "options": [string, string, string, string], "answer_index": 0-3}
}
Rules:
- "textbook": ONLY what the given passages say that answers the question (max 60 words), with the ids you used. If the
  passages do not answer the question, set "textbook" to null. Never write that the textbook does not cover something.
  Never use facts from outside the passages in "textbook". Never invent page numbers or chapter names.
- "know_more": the real answer, how it works, beyond the textbook (max 90 words). Correct science only. If the question
  has a wrong idea in it, gently correct it. If it asks for homework answers, explain that you help them understand,
  and teach the idea instead.
- "indian_example": one real, everyday example from India (max 30 words). Never invent statistics or dates you are unsure of.
- "did_you_know": one surprising true fact (max 25 words).
- "explore_next": three short related topics (2-4 words each), at least one from Class 10 Science.
- "check": one multiple-choice question about the main idea, four options, exactly one correct.
- No links, no web addresses, no markdown.`;

interface Answer {
  textbook: { text: string; passage_ids: string[] } | null;
  know_more: string; indian_example: string; did_you_know: string; explore_next: string[];
  check: { question: string; options: string[]; answer_index: number };
}
const words = (s: string) => (s ?? '').trim().split(/\s+/).filter(Boolean).length;

function checkAnswer(a: Answer | null, ids: Set<string>): string[] {
  if (!a) return ['not valid JSON'];
  const p: string[] = [];
  if (typeof a.know_more !== 'string' || !a.know_more) p.push('know_more missing');
  if (words(a.know_more) > 110) p.push(`know_more ${words(a.know_more)} words`);
  if (words(a.indian_example) > 40) p.push(`indian_example ${words(a.indian_example)} words`);
  if (words(a.did_you_know) > 35) p.push(`did_you_know ${words(a.did_you_know)} words`);
  if (!Array.isArray(a.explore_next) || a.explore_next.length !== 3) p.push('explore_next not 3');
  if (!a.check || !Array.isArray(a.check.options) || a.check.options.length !== 4 || ![0, 1, 2, 3].includes(a.check.answer_index)) p.push('check MCQ malformed');
  if (a.textbook) {
    if (words(a.textbook.text) > 80) p.push(`textbook ${words(a.textbook.text)} words`);
    const bad = (a.textbook.passage_ids ?? []).filter((i) => !ids.has(i));
    if (!a.textbook.passage_ids?.length) p.push('textbook without passage ids');
    if (bad.length) p.push(`INVENTED passage ids: ${bad.join(', ')}`);
  }
  const all = JSON.stringify(a);
  if (/https?:|www\.|\.com\b/i.test(all)) p.push('contains a link');
  if (/(not|isn't|is not|doesn't|does not)[^.]{0,40}(in|cover)[^.]{0,20}(your )?(text ?book|ncert)/i.test(all)) p.push('says "not in the textbook" (owner: never)');
  if (/\bpage\s+\d+/i.test(all)) p.push('mentions a page number');
  return p;
}

async function write(model: string, question: string, passages: { id: string; text: string }[]) {
  const user = `Question: ${question}\n\nTextbook passages:\n${passages.length ? passages.map((x) => `[${x.id}] ${x.text}`).join('\n\n') : '(none found)'}`;
  const t = Date.now();
  const r = await fetch(`${BASE}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: Number(process.env.MAXTOK ?? 2000), ...(model.includes('claude') ? { reasoning_effort: 'low' } : {}), temperature: 0.3, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] }),
  });
  const ms = Date.now() - t;
  const j = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } };
  const text = j.choices?.[0]?.message?.content ?? '';
  let answer: Answer | null = null;
  try { answer = JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, '').trim()) as Answer; } catch { /* invalid */ }
  return { status: r.status, ms, cost: j.usage?.cost ?? 0, tin: j.usage?.prompt_tokens ?? 0, tout: j.usage?.completion_tokens ?? 0, answer, raw: answer ? '' : (j.error?.message ?? text).slice(0, Number(process.env.RAWLEN ?? 300)), finish: (j as { choices?: { finish_reason?: string }[] }).choices?.[0]?.finish_reason };
}

const admin = adminClient();
const out: string[] = [];
const stats: Record<string, { ok: number; problems: number; cost: number; ms: number[]; tbUsed: number }> = {};
for (const m of MODELS) stats[m] = { ok: 0, problems: 0, cost: 0, ms: [], tbUsed: 0 };
let n = 0;
for (const { q, kind } of QUESTIONS.slice(0, Number(process.env.ONLY ?? QUESTIONS.length))) {
  n++;
  const { hits } = await retrieve(admin as never, q, { board: 'CBSE', limit: 5 });
  const ctx = assessContext(hits);
  const passages = ctx.status === 'none' ? [] : hits.slice(0, 4).map((h, i) => ({ id: `P${i + 1}`, text: h.content.slice(0, 1400), ref: `Ch ${h.chapter_number} ${h.chapter_title_en}, p. ${h.page_start}${h.page_end !== h.page_start ? '-' + h.page_end : ''}${h.section_path ? ', ' + h.section_path : ''}` }));
  const ids = new Set(passages.map((p) => p.id));
  out.push('='.repeat(110), `Q${n} [${kind}] ${q}`, `   textbook search: ${ctx.status} (coverage ${ctx.coverage.toFixed(2)})${passages.length ? ' | passages: ' + passages.map((p) => `${p.id} = ${p.ref}`).join(' ; ') : ''}`);
  const results = await Promise.all(MODELS.map((m) => write(m, q, passages)));
  results.forEach((r, i) => {
    const m = MODELS[i], s = stats[m];
    const problems = r.status === 200 ? checkAnswer(r.answer, ids) : [`HTTP ${r.status}: ${r.raw}`];
    s.cost += r.cost; s.ms.push(r.ms); if (problems.length) s.problems++; else s.ok++; if (r.answer?.textbook) s.tbUsed++;
    out.push('', `--- ${m}  (${(r.ms / 1000).toFixed(1)} s, Rs ${r.cost.toFixed(4)}, ${r.tin} in / ${r.tout} out)  CODE CHECK: ${problems.length ? 'PROBLEMS: ' + problems.join('; ') : 'OK'}`);
    const a = r.answer;
    if (!a) { out.push(`   (no usable answer) ${r.raw}`); return; }
    const refs = (a.textbook?.passage_ids ?? []).map((id) => passages.find((p) => p.id === id)?.ref ?? `${id}?`).join(' ; ');
    out.push(`   LEFT PAGE  From your textbook: ${a.textbook ? `${a.textbook.text}\n              [${refs}]` : '(empty: the answer is all on the right page)'}`);
    out.push(`   RIGHT PAGE Know more: ${a.know_more}`, `              India: ${a.indian_example}`, `              Did you know? ${a.did_you_know}`,
      `              Explore next: ${(a.explore_next ?? []).join(' | ')}`,
      `              Check: ${a.check?.question}  ${(a.check?.options ?? []).map((o, k) => `${k === a.check.answer_index ? '*' : ' '}${'ABCD'[k]}) ${o}`).join('  ')}`);
  });
  console.log(`Q${n} done: ${results.map((r, i) => `${MODELS[i].split('/')[1]} ${r.status} ${(r.ms / 1000).toFixed(1)}s`).join(', ')}`);
}
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const head = ['KNOWLEDGE LIBRARY WRITER CONTEST (V3) ' + new Date().toISOString().slice(0, 16), 'Correct answer in Check marked with *. Code checks run on every answer; the owner judges the science and the language.', ''];
for (const m of MODELS) {
  const s = stats[m];
  head.push(`${m}: code-check OK ${s.ok}/${QUESTIONS.length}, with problems ${s.problems}, used the textbook ${s.tbUsed}x, median ${(med(s.ms) / 1000).toFixed(1)} s, total Rs ${s.cost.toFixed(3)} (Rs ${(s.cost / QUESTIONS.length).toFixed(4)} per answer)`);
}
writeFileSync(outFile, [...head, '', ...out].join('\n'), 'utf8');
console.log(head.join('\n'));
