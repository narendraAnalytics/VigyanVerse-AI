// Game "Cell Rescue": NCERT page numbers for every reason line shown in the game (rule: the NCERT badge is set by CODE from
// the retrieved chunk's metadata, never typed by hand). Each fact names words that MUST stand in the textbook chunk; the
// script finds that chunk in the live textbook index and writes its chapter + pages. Words not found = the script fails and
// writes nothing. No AI call, read-only on the database.
//
//   npx tsx scripts/make-cell-facts.ts            write frontend/src/components/cell-rescue/ncert-pages.json
//   npx tsx scripts/make-cell-facts.ts --check    only compare with the file on disk
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { adminClient } from './admin.ts';

const OUT = fileURLToPath(new URL('../../frontend/src/components/cell-rescue/ncert-pages.json', import.meta.url));

/** id -> the search words and the exact textbook words the fact rests on. */
const FACTS: Record<string, { search: string; quote: string }> = {
  guardSwell: { search: 'guard cells swell water stomatal pore open', quote: 'The guard cells swell when water flows into them, causing the stomatal pore to open' },
  guardShrink: { search: 'guard cells shrink pore closes', quote: 'the pore closes if the guard cells shrink' },
  poreGas: { search: 'stomata tiny pores gaseous exchange leaves photosynthesis', quote: 'gaseous exchange takes place in the leaves through these pores' },
  waterLoss: { search: 'large amounts water lost stomata closes pores carbon dioxide', quote: 'Since large amounts of water can also be lost through these stomata' },
  rawMaterials: { search: 'photosynthesis carbon dioxide water carbohydrates sunlight chlorophyll', quote: 'carbon dioxide and water which is converted into carbohydrates in the presence of sunlight and chlorophyll' },
  xylemWater: { search: 'xylem moves water minerals soil', quote: 'the xylem moves water and minerals obtained from the soil' },
  chloroplast: { search: 'chloroplasts green dots cell organelles chlorophyll', quote: 'cell organelles called chloroplasts which contain chlorophyll' },
  absorbLight: { search: 'absorption light energy chlorophyll', quote: 'Absorption of light energy by chlorophyll' },
  splitWater: { search: 'splitting water molecules hydrogen oxygen light chemical energy', quote: 'splitting of water molecules into hydrogen and oxygen' },
  reduceCo2: { search: 'reduction carbon dioxide carbohydrates', quote: 'Reduction of carbon dioxide to carbohydrates' },
  starch: { search: 'carbohydrates stored starch internal energy reserve', quote: 'stored in the form of starch, which serves as the internal energy reserve' },
  oxygenOut: { search: 'oxygen release day night photosynthesis exchange', quote: 'oxygen release is the major event at this time' },
};

interface Hit { chunk_id: string; chapter_number: number; page_start: number; page_end: number; content: string }
const flat = (s: string) => s.replace(/\s+/g, ' ').toLowerCase();

const db = adminClient().database;
const pages: Record<string, { chapter: number; from: number; to: number; chunk: string }> = {};
const missing: string[] = [];
await Promise.all(Object.entries(FACTS).map(async ([id, f]) => {
  const { data, error } = await db.rpc('match_chunks_weighted', {
    p_query: f.search, p_board: 'CBSE', p_subject: 'biology', p_chapter: null, p_language: 'en', p_match_count: 12,
  });
  if (error) throw new Error(`${id}: ${error.message}`);
  const hit = (data as Hit[]).find((h) => flat(h.content).includes(flat(f.quote)));
  if (!hit) { missing.push(id); return; }
  pages[id] = { chapter: hit.chapter_number, from: hit.page_start, to: hit.page_end, chunk: hit.chunk_id };
}));

if (missing.length) {
  console.error(`NOT FOUND in the textbook: ${missing.join(', ')}. Nothing written.`);
  process.exit(1);
}
const json = `${JSON.stringify(Object.fromEntries(Object.keys(FACTS).map((id) => [id, pages[id]])), null, 2)}\n`;
if (process.argv.includes('--check')) {
  const same = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === json;
  console.log(same ? 'PASS: every page number matches the textbook index.' : 'FAIL: the file differs from the textbook index.');
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, json);
console.log(json);
