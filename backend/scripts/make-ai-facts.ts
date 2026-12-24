// Learn & Play, "The AI Detective": page numbers for every reason line of the game (rule: the NCERT badge is set by CODE, never
// typed by hand). The source is not our Class 10 textbook but NCERT's "An Introductory Module on Computational Thinking and
// Artificial Intelligence" (Classes 9 to 12, October 2026; https://ncert.nic.in/pdf/An_Introductory_Module_AI_CT_UN514.pdf). Each
// fact names words that MUST stand in the module; the script finds them in the PDF and writes the page number PRINTED on that
// page. Words not found, found on two pages, or no printed number = the script fails and writes nothing. No AI call, no database.
//
//   npx tsx scripts/make-ai-facts.ts <the PDF>            write frontend/src/components/ai-detective/module-pages.json
//   npx tsx scripts/make-ai-facts.ts <the PDF> --check    only compare with the file on disk
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractText, getDocumentProxy } from 'unpdf';

const OUT = fileURLToPath(new URL('../../frontend/src/components/ai-detective/module-pages.json', import.meta.url));

/** id -> the module's exact words the fact rests on. */
const FACTS: Record<string, string> = {
  // job 1: follow the video home
  knowPath: 'it is worth knowing the path before you trust',
  forwarded: 'Was it copied, edited, or forwarded before it reached you',
  chainLink: 'Forwarding an unchecked claim makes you a link in the chain that spreads it',
  retelling: 'each retelling can add a little confidence',
  // job 2: search the corridor
  specificCheck: 'A specific factual claim calls for a specific check',
  lookParts: 'it is to build the habit of looking at the parts, and not just trusting the whole',
  lookStart: 'Looking carefully is the start of the work, not the whole of it',
  // job 3: ask two real sources
  twoSources: 'compare against at least two independent sources',
  notSamePage: 'Look for a different source, not just another page on the same site',
  goToSource: 'go to that source and check whether it really says what the AI claims',
  aiInvents: 'AI assistants sometimes invent references or attribute them wrongly',
  // job 4: enter the AI machine
  trainingData: 'Training data are the examples a learning system is shown',
  feedLearns: 'what you feed a system determines what it learns',
  newImages: 'it learns patterns that can be used to produce new images',
  // job 5: tell the town
  rereadFirst: 'pause and re-read what you are about to send',
  myName: 'am I confident enough in this to put my name to it',
  sayHowSure: 'If you do pass an output on, say how sure you are',
  letJudge: 'is a perfectly good thing to say, and it lets the next person judge for themselves',
  soundSurer: 'If you sound more confident than you really are, uncertain information starts to look certain',
};

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!file) { console.error('Usage: npx tsx scripts/make-ai-facts.ts <the PDF> [--check]'); process.exit(1); }
const { text } = await extractText(await getDocumentProxy(new Uint8Array(readFileSync(file))), { mergePages: false });
const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/[‘’]/g, "'").toLowerCase();
const pdf = (text as string[]).map((raw) => ({ words: flat(raw), lines: raw.split('\n').map((l) => l.trim()) }));

const pages: Record<string, number> = {}, wrong: string[] = [];
for (const [id, quote] of Object.entries(FACTS)) {
  const at = pdf.flatMap((p, i) => (p.words.includes(flat(quote)) ? [i] : []));
  if (at.length !== 1) { wrong.push(`${id}: found on ${at.length} pages`); continue; }
  // the printed number stands alone on a line, or behind the running head; the pages before and after must fit it
  const printed = (i: number) => (pdf[i]?.lines ?? []).flatMap((l) => { const m = /^[A-Z ]*?(\d{1,3})$/.exec(l); return m ? [Number(m[1])] : []; });
  const no = printed(at[0]).find((n) => printed(at[0] - 1).includes(n - 1) || printed(at[0] + 1).includes(n + 1));
  if (no) pages[id] = no; else wrong.push(`${id}: PDF page ${at[0] + 1} has no printed number`);
}
if (wrong.length) { console.error(`${wrong.join('\n')}\nNothing written.`); process.exit(1); }
const json = `${JSON.stringify(pages, null, 2)}\n`;
if (process.argv.includes('--check')) {
  const same = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === json;
  console.log(same ? 'PASS: every page number matches the module.' : 'FAIL: the file differs from the module.');
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, json);
console.log(json);
