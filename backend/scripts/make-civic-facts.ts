// Civic Sense, games 1 "Clean City Mission", 2 "Road Safety Hero", 3 "Respect Their Space" and 4 "Needs vs Wants": the sources of the reason lines that are not in our Class 10 textbook (rule: a badge is
// set by CODE, never typed by hand). Each fact names words that MUST stand on the government page; words not found = the script
// fails and writes nothing. No AI call, no database. The NCERT lines of this game are in make-cell-facts.ts.
//
//   npx tsx scripts/make-civic-facts.ts            write civic/city/civic-sources.json, civic/road/road-sources.json and civic/space/space-sources.json
//   npx tsx scripts/make-civic-facts.ts --check    only compare with the files on disk
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractText, getDocumentProxy } from 'unpdf';

const file = (path: string) => fileURLToPath(new URL(`../../frontend/src/components/civic/${path}`, import.meta.url));
const CITY = file('city/civic-sources.json'), ROAD = file('road/road-sources.json'), SPACE = file('space/space-sources.json'), WANTS = file('needs/needs-sources.json');
const PAGE = {
  coimbatore: { name: 'Solid Waste Management Rules, 2026', url: 'https://coimbatore.nic.in/swm/' },
  sepahijala: { name: 'Solid Waste Management Rules, 2026', url: 'https://sepahijala.nic.in/swm-rules-2026/' },
  // Vikaspedia is the Government of India's knowledge portal (C-DAC). Its page carries the whole text of G.S.R. 634(E). The numbers of
  // the regulations differ from copy to copy, so the badge names the regulations and no number.
  driving: { name: 'Motor Vehicles (Driving) Regulations, 2017', url: 'https://socialwelfare.vikaspedia.in/viewcontent/social-welfare/social-awareness/consumer-education/safe-driving/motor-vehicles-driving-regulations-2017?lgn=en' },
  // National Disaster Management Authority, 2014: a PDF, the quotes stand on its pages 14 and 78
  crowds: { name: 'NDMA guide · Managing Crowd, 2014', url: 'https://sdma.goa.gov.in/sites/default/files/2022-05/managingcrowdsguide.pdf' },
  // Reserve Bank of India, booklet for school children: a PDF, "Message 1: Needs versus Wants" stands on its page 3
  rbi: { name: 'RBI booklet · Financial Literacy for School Children, p. 3', url: 'https://rbi.org.in/FinancialEducation/content/01SCHOOL20042018.pdf' },
  duties: { name: 'Constitution of India · Article 51A', url: 'https://www.constitutionofindia.net/articles/article-51a-fundamental-duties/' },
};
type Facts = Record<string, { page: keyof typeof PAGE; quote: string }>;
const CITY_FACTS: Facts = {
  wetBin: { page: 'coimbatore', quote: 'Wet Waste (Green Bin) Food waste, vegetable and fruit peels, tea leaves, and kitchen waste' },
  dryBin: { page: 'coimbatore', quote: 'Dry Waste (Blue Bin) Paper, cardboard, plastic, glass, and metal' },
  sanitaryBin: { page: 'coimbatore', quote: 'Sanitary Waste (Red Bin) Used sanitary pads, diapers, and other sanitary waste' },
  wrapIt: { page: 'coimbatore', quote: 'Wrap securely and hand over separately' },
  specialBin: { page: 'coimbatore', quote: 'Special Waste (Black) Expired household medicines' },
  bulbs: { page: 'sepahijala', quote: 'bulb' },
  batteries: { page: 'sepahijala', quote: 'batter' },
  publicProperty: { page: 'duties', quote: 'to safeguard public property and to abjure violence' },
};
const ROAD_FACTS: Facts = {
  giveWay: { page: 'driving', quote: 'While approaching an uncontrolled pedestrian crossing, the driver shall slowdown, stop and give way to pedestrians' },
  noOvertaking: { page: 'driving', quote: 'at junctions, intersections and pedestrian crossings' },
  noStopping: { page: 'driving', quote: 'on, or five meters before, a pedestrian crossing' },
  stopLine: { page: 'driving', quote: 'the driver shall stop the vehicle before the stop line preceding the pedestrian crossing' },
  schoolSpeed: { page: 'driving', quote: 'twenty-five kilometre per hour or such lower speed as may be specified on the road signage while passing by a construction site or a school' },
  weakest: { page: 'driving', quote: 'ensure the safety of the most vulnerable road users such as pedestrians, cyclists, children' },
};
const SPACE_FACTS: Facts = {
  fallen: { page: 'crowds', quote: 'should hold on till the fallen person is either lifted or brought to a safe position' },
  normal: { page: 'crowds', quote: 'request the crowd behind not to rush and move normally' },
  glimpse: { page: 'crowds', quote: 'Tussle to catching a glimpse/autograph of a celebrity' },
};
const WANTS_FACTS: Facts = {
  postpone: { page: 'rbi', quote: 'WANTS can be postponed and acquired later' },
  mustHave: { page: 'rbi', quote: 'NEEDS are a must-have, whereas WANTS are good to have' },
  budget: { page: 'rbi', quote: 'The surplus generated, if any, can be invested for future needs' },
};
const FACTS: Facts = { ...CITY_FACTS, ...ROAD_FACTS, ...SPACE_FACTS, ...WANTS_FACTS };

const flat = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').toLowerCase();
const text = Object.fromEntries(await Promise.all(Object.entries(PAGE).map(async ([id, p]) => {
  const r = await fetch(p.url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error(`${p.url}: HTTP ${r.status}`);
  if (p.url.endsWith('.pdf')) return [id, flat((await extractText(await getDocumentProxy(new Uint8Array(await r.arrayBuffer())), { mergePages: true })).text)] as const;
  const body = await r.text(); // Vikaspedia keeps its text as data inside a script
  return [id, flat(id === 'driving' ? body.replace(/<\/?script[^>]*>/g, ' ').replace(/\\u003c/g, '<').replace(/\\u003e/g, '>').replace(/\\n/g, ' ') : body)] as const;
})));
const missing = Object.entries(FACTS).filter(([, f]) => !text[f.page].includes(f.quote.toLowerCase()));
if (missing.length) {
  for (const [id, f] of missing) { const w = f.quote.toLowerCase().split(' ')[0], at = text[f.page].indexOf(w); console.error(`NOT FOUND ${id}: "${f.quote}"; near: ${at < 0 ? '-' : text[f.page].slice(Math.max(0, at - 60), at + 160)}`); }
  console.error('Nothing written.'); process.exit(1);
}
const write = process.argv.includes('--check') ? null : writeFileSync; let ok = true;
for (const [out, facts] of [[CITY, CITY_FACTS], [ROAD, ROAD_FACTS], [SPACE, SPACE_FACTS], [WANTS, WANTS_FACTS]] as const) {
  const json = `${JSON.stringify(Object.fromEntries(Object.entries(facts).map(([id, f]) => [id, PAGE[f.page]])), null, 2)}\n`;
  if (write) { write(out, json); console.log(`written: ${Object.keys(facts).length} facts`); }
  else if (readFileSync(out, 'utf8').replace(/\r\n/g, '\n') !== json) { ok = false; console.log(`FAIL: ${out} differs from the pages.`); }
}
if (!write && ok) console.log('PASS: every line stands on its page.');
process.exit(ok ? 0 : 1);
