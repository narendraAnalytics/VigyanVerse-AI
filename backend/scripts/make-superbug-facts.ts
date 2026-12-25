// Learn & Play, "Superbug Survival": the sources of every reason line that is not in our Class 10 textbook (rule: a badge is set
// by CODE, never typed by hand). Each fact names words that MUST stand on the public page; the script reads the page and writes
// the source's name and address. Words not found = the script fails and writes nothing. No AI call, no database. The NCERT lines
// of this game are in make-cell-facts.ts.
//
//   npx tsx scripts/make-superbug-facts.ts            write frontend/src/components/superbug/health-sources.json
//   npx tsx scripts/make-superbug-facts.ts --check    only compare with the file on disk
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../frontend/src/components/superbug/health-sources.json', import.meta.url));
const PAGE = {
  sheet: { name: 'WHO · Antimicrobial resistance', url: 'https://www.who.int/news-room/fact-sheets/detail/antimicrobial-resistance' },
  survey: { name: 'WHO · Antibiotic resistance survey', url: 'https://www.who.int/news/item/16-11-2015-who-multi-country-survey-reveals-widespread-public-misunderstanding-about-antibiotic-resistance' },
  advice: { name: 'WHO · Advice on antibiotics', url: 'https://www.who.int/hongkongchina/news/detail/16-11-2015-action-needed-now-to-prevent-a-post-antibiotic-future-who' },
  pdb: { name: 'RCSB PDB-101 · Efflux pumps', url: 'https://pdb101.rcsb.org/global-health/antimicrobial-resistance/drugs/antibiotic-resistance-mechanisms/efflux-pumps' },
};
const FACTS: Record<string, { page: keyof typeof PAGE; quote: string }> = {
  pumps: { page: 'pdb', quote: 'All efflux pumps span at least one membrane and expel molecules from the cytoplasm' },
  oneInSix: { page: 'sheet', quote: '1 in 6 laboratory-confirmed bacterial infections worldwide were resistant to antibiotics in 2023' },
  hardToTreat: { page: 'sheet', quote: 'infections become difficult or impossible to treat' },
  notNeeded: { page: 'sheet', quote: 'taking them when they are not needed' },
  cleanWater: { page: 'sheet', quote: 'poor access to clean water, sanitation and hygiene' },
  vaccines: { page: 'sheet', quote: 'limited access to vaccines' },
  noVirus: { page: 'survey', quote: 'antibiotics have no impact on viruses' },
  neverShare: { page: 'advice', quote: 'Never use leftover antibiotics, and never share your antibiotics with others' },
};

const flat = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
const text = Object.fromEntries(await Promise.all(Object.entries(PAGE).map(async ([id, p]) => {
  const r = await fetch(p.url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error(`${p.url}: HTTP ${r.status}`);
  return [id, flat(await r.text())] as const;
})));
const missing = Object.entries(FACTS).filter(([, f]) => !text[f.page].includes(f.quote.toLowerCase()));
if (missing.length) {
  for (const [id, f] of missing) { const w = f.quote.toLowerCase().split(' ').slice(-2).join(' '), at = text[f.page].indexOf(w); console.error(`NOT FOUND ${id}: "${f.quote}"; near: ${at < 0 ? '-' : text[f.page].slice(Math.max(0, at - 160), at + 90)}`); }
  console.error('Nothing written.'); process.exit(1);
}
const json = `${JSON.stringify(Object.fromEntries(Object.entries(FACTS).map(([id, f]) => [id, PAGE[f.page]])), null, 2)}\n`;
if (process.argv.includes('--check')) {
  const same = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === json;
  console.log(same ? 'PASS: every line stands on its page.' : 'FAIL: the file differs from the pages.');
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, json);
console.log(`written: ${Object.keys(FACTS).length} facts`);
