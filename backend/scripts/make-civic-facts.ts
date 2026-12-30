// Civic Sense, game 1 "Clean City Mission": the sources of the reason lines that are not in our Class 10 textbook (rule: a badge is
// set by CODE, never typed by hand). Each fact names words that MUST stand on the government page; words not found = the script
// fails and writes nothing. No AI call, no database. The NCERT lines of this game are in make-cell-facts.ts.
//
//   npx tsx scripts/make-civic-facts.ts            write frontend/src/components/civic/city/civic-sources.json
//   npx tsx scripts/make-civic-facts.ts --check    only compare with the file on disk
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../../frontend/src/components/civic/city/civic-sources.json', import.meta.url));
const PAGE = {
  coimbatore: { name: 'Solid Waste Management Rules, 2026', url: 'https://coimbatore.nic.in/swm/' },
  sepahijala: { name: 'Solid Waste Management Rules, 2026', url: 'https://sepahijala.nic.in/swm-rules-2026/' },
  duties: { name: 'Constitution of India · Article 51A', url: 'https://www.constitutionofindia.net/articles/article-51a-fundamental-duties/' },
};
const FACTS: Record<string, { page: keyof typeof PAGE; quote: string }> = {
  wetBin: { page: 'coimbatore', quote: 'Wet Waste (Green Bin) Food waste, vegetable and fruit peels, tea leaves, and kitchen waste' },
  dryBin: { page: 'coimbatore', quote: 'Dry Waste (Blue Bin) Paper, cardboard, plastic, glass, and metal' },
  sanitaryBin: { page: 'coimbatore', quote: 'Sanitary Waste (Red Bin) Used sanitary pads, diapers, and other sanitary waste' },
  wrapIt: { page: 'coimbatore', quote: 'Wrap securely and hand over separately' },
  specialBin: { page: 'coimbatore', quote: 'Special Waste (Black) Expired household medicines' },
  bulbs: { page: 'sepahijala', quote: 'bulb' },
  batteries: { page: 'sepahijala', quote: 'batter' },
  publicProperty: { page: 'duties', quote: 'to safeguard public property and to abjure violence' },
};

const flat = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
const text = Object.fromEntries(await Promise.all(Object.entries(PAGE).map(async ([id, p]) => {
  const r = await fetch(p.url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error(`${p.url}: HTTP ${r.status}`);
  return [id, flat(await r.text())] as const;
})));
const missing = Object.entries(FACTS).filter(([, f]) => !text[f.page].includes(f.quote.toLowerCase()));
if (missing.length) {
  for (const [id, f] of missing) { const w = f.quote.toLowerCase().split(' ')[0], at = text[f.page].indexOf(w); console.error(`NOT FOUND ${id}: "${f.quote}"; near: ${at < 0 ? '-' : text[f.page].slice(Math.max(0, at - 60), at + 160)}`); }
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
