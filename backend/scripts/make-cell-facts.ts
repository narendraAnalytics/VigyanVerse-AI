// Learn & Play games (Cell Rescue, Oxygen Zero, The Race): NCERT page numbers for every reason line shown in the game (rule: the NCERT badge is set by CODE from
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
const FACTS: Record<string, { search: string; quote: string; subject?: 'chemistry' | 'physics' }> = {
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
  // Oxygen Zero (mission 2)
  rodsBattery: { subject: 'chemistry', search: 'electrolysis of water carbon electrodes battery sulphuric acid drops', quote: 'Connect these electrodes to a 6 volt battery' },
  pureWater: { subject: 'chemistry', search: 'distilled water does not conduct electricity', quote: 'Why does distilled water not conduct electricity' },
  noIons: { subject: 'chemistry', search: 'acid solution conducts electricity bulb glow ions glucose alcohol', quote: 'glucose and alcohol solutions do not conduct electricity' },
  electrolysis: { subject: 'chemistry', search: 'electrolysis of water volume of gas collected same both test tubes', quote: 'Electrolysis of water' },
  gasVolume: { subject: 'chemistry', search: 'volume of the gas collected same both test tubes', quote: 'Is the volume of the gas collected the same in both the test tubes' },
  candleTest: { subject: 'chemistry', search: 'burning candle close to the mouth of the test tubes gas electrolysis', quote: 'bringing a burning candle close to the mouth of the test tubes' },
  oppositeRods: { subject: 'chemistry', search: 'ions move to the opposite electrodes when electricity is passed', quote: 'move to the opposite electrodes when electricity is passed through the solution' },
  h2Pair: { subject: 'chemistry', search: 'hydrogen molecule two atoms share electrons single bond', quote: 'two hydrogen atoms share their electrons to form a molecule of hydrogen' },
  o2Pair: { subject: 'chemistry', search: 'two oxygen atoms double bond molecule O2 share electrons', quote: 'the formation of a double bond between two oxygen atoms' },
  sameAtoms: { subject: 'chemistry', search: 'number of atoms of each element same before and after chemical reaction balanced equation', quote: 'the number of atoms of each element remains the same, before and after a chemical reaction' },
  acidIons: { subject: 'chemistry', search: 'electric current carried through acidic solution by ions', quote: 'The electric current is carried through the acidic solution by ions' },
  waterForms: { subject: 'chemistry', search: 'combination reaction formation of water from hydrogen and oxygen', quote: 'Formation of water from' },
  heatOut: { subject: 'chemistry', search: 'exothermic chemical reactions heat is released along with the formation of products', quote: 'Reactions in which heat is released along with the formation of products are called exothermic' },
  // The Race (mission 3), job 1
  plasmaCarries: { search: 'plasma transports food carbon dioxide nitrogenous wastes dissolved form', quote: 'Plasma transports food, carbon dioxide and nitrogenous wastes in dissolved form' },
  redOxygen: { search: 'plasma transports food oxygen carried by red blood corpuscles', quote: 'Oxygen is carried by the red blood' },
  co2Lungs: { search: 'nitrogenous wastes urea removed from blood kidneys', quote: 'is removed from the blood in the lungs' },
  ureaKidneys: { search: 'nitrogenous wastes urea removed from blood kidneys', quote: 'nitrogenous waste such as urea or uric acid are removed from blood in the kidneys' },
  // The Race, job 2
  glucoseBreak: { search: 'breakdown of glucose six-carbon molecule three-carbon molecule pyruvate cytoplasm', quote: 'into a three-carbon molecule called pyruvate. This process takes place in the cytoplasm' },
  pyruvateMito: { search: 'breakdown of pyruvate using oxygen takes place in the mitochondria', quote: 'pyruvate using oxygen takes place in the mitochondria' },
  nucleusDna: { search: 'chromosomes in the nucleus DNA information inheritance of features', quote: 'chromosomes in the nucleus of a cell contain information for inheritance of features' },
  // The Race, job 3
  pyruvateCo2: { search: 'breaks up three-carbon pyruvate molecule three molecules of carbon dioxide other product water', quote: 'to give three molecules of carbon dioxide' },
  oxygenMore: { search: 'release of energy in this aerobic process is a lot greater than in the anaerobic process', quote: 'release of energy in this aerobic process is a lot greater' },
  // The Race, job 4
  atpMake: { search: 'energy released respiration used to make ATP molecule from ADP and inorganic phosphate', quote: 'is used to make an ATP molecule from ADP and inorganic phosphate' },
  atpMuscle: { search: 'ATP can be used in the cells for the contraction of muscles protein synthesis', quote: 'ATP can be used in the cells for the contraction of muscles' },
  atpFuel: { search: 'energy released during cellular respiration immediately used to synthesise ATP fuel all other activities', quote: 'immediately used to synthesise a molecule called ATP which is used to fuel all other activities in the cell' },
  // The Race, job 5
  atpBreak: { search: 'terminal phosphate linkage in ATP broken using water energy released', quote: 'When the terminal phosphate linkage in ATP is broken using water' },
  muscleShort: { search: 'muscle cells move by changing their shape so that they shorten', quote: 'muscle cells will move by changing their shape so that they shorten' },
  // The AI Detective, job 2 (its other pages come from NCERT's AI module: make-ai-facts.ts)
  sharpShadow: { subject: 'physics', search: 'small source of light casts a sharp shadow of an opaque object straight-line path of light', quote: 'a small source of light casts a sharp shadow of an opaque object points to this straight-line path of light' },
  // Superbug Survival (mission 5; its other sources: make-superbug-facts.ts)
  bugSplit: { search: 'binary fission bacteria split equal halves cell division', quote: 'Many bacteria and protozoa simply split into two equal halves during cell division' },
  bugDiffer: { search: 'bacterium divides two individuals minor differences asexual reproduction', quote: 'generated due to small inaccuracies in DNA copying' },
  fewLive: { search: 'variation bacteria temperate waters heat resistant variants survive global warming', quote: 'most of these bacteria would die, but the few variants resistant to heat would survive and grow further' },
  selection: { search: 'selection of variants by environmental factors evolutionary processes', quote: 'Selection of variants by environmental factors forms the basis for evolutionary processes' },
  // Lunar Mission (mission 6), job 1 "Power"
  closedPath: { subject: 'physics', search: 'continuous and closed path of electric current is called electric circuit switch torch bulb', quote: 'A continuous and closed path of an electric current is called an electric circuit' },
  seriesSame: { subject: 'physics', search: 'series combination of resistors current is the same in every part of the circuit', quote: 'in a series combination of resistors the current is the same in every part of the circuit' },
  seriesShare: { subject: 'physics', search: 'potential difference series combination sum of individual resistors', quote: 'the total potential difference across a combination of resistors in series is equal to the sum of potential difference across the individual resistors' },
  seriesHeater: { subject: 'physics', search: 'series circuit bulb heater impracticable component fails circuit broken parallel divides current gadgets', quote: 'impracticable to connect an electric bulb and an electric heater in series' },
  seriesFail: { subject: 'physics', search: 'series circuit bulb heater impracticable component fails circuit broken parallel divides current gadgets', quote: 'when one component fails the circuit is broken and none of the components works' },
  parallelSplit: { subject: 'physics', search: 'series circuit bulb heater impracticable component fails circuit broken parallel divides current gadgets', quote: 'a parallel circuit divides the current through the electrical gadgets' },
  parallelVolts: { subject: 'physics', search: 'each appliance equal potential difference connected parallel domestic circuits', quote: 'In order that each appliance has equal potential difference, they are connected parallel to each other' },
  shortCircuit: { subject: 'physics', search: 'fuse overloading live wire neutral wire direct contact short-circuiting', quote: 'In such a situation, the current in the circuit abruptly increases. This is called short-circuiting' },
  // Lunar Mission, job 2 "Clean air"
  breathOut: { search: 'lime water milky exhaled air carbon dioxide breathing out', quote: 'the amount of carbon dioxide in the air that we breathe out' },
  neverTaste: { subject: 'chemistry', search: 'Never taste or touch', quote: 'Never taste or touch them' },
  co2Base: { subject: 'chemistry', search: 'non-metallic oxides acidic react with bases calcium hydroxide carbon dioxide salt water', quote: 'Calcium hydroxide, which is a base, reacts with carbon dioxide to produce a salt and water' },
  co2Acidic: { subject: 'chemistry', search: 'non-metallic oxides acidic react with bases calcium hydroxide carbon dioxide salt water', quote: 'non-metallic oxides are acidic in nature' },
  limeWall: { subject: 'chemistry', search: 'quick lime calcium oxide water slaked lime', quote: 'Calcium hydroxide reacts slowly with the carbon dioxide in air to form a thin layer of calcium carbonate' },
  litmus: { subject: 'chemistry', search: 'acids sour blue litmus red bases bitter red litmus blue', quote: 'change the colour of blue litmus to red, whereas, bases are bitter and change the colour of the red litmus to blue' },
  hydroxideIons: { subject: 'chemistry', search: 'metal hydroxides bases sodium hydroxide calcium hydroxide OH ions', quote: 'Bases generate hydroxide (OH' },
  neutralSalt: { subject: 'chemistry', search: 'neutral salt pH 7 strong acid strong base litmus', quote: 'Salts of a strong acid and a strong base are neutral' },
  // Lunar Mission 3 "Water from ice"
  concaveIn: { subject: 'physics', search: 'concave mirror reflecting surface curved inwards faces towards the centre of the sphere', quote: 'curved inwards, that is, faces towards the centre of the sphere, is called a concave mirror' },
  convexOut: { subject: 'physics', search: 'convex mirror reflecting surface curved outwards', quote: 'curved outwards, is called a convex mirror' },
  sunNever: { subject: 'physics', search: 'Do not look at the Sun directly or even into a mirror reflecting sunlight', quote: 'Do not look at the Sun directly or even into a mirror reflecting sunlight' },
  sunSpot: { subject: 'physics', search: 'light from the Sun is converged at a point sharp bright spot by the mirror paper burn', quote: 'The light from the Sun is converged at a point, as a sharp, bright spot by the mirror' },
  focusPoint: { subject: 'physics', search: 'principal focus of the concave mirror rays parallel to the principal axis', quote: 'This point is called the principal focus of the concave mirror' },
  focalLength: { subject: 'physics', search: 'distance between the pole and the principal focus focal length', quote: 'The distance between the pole and the principal focus of a spherical mirror is called the focal length' },
  halfRadius: { subject: 'physics', search: 'radius of curvature equal to twice the focal length small apertures', quote: 'the radius of curvature is found to be equal to twice the focal length' },
  planeImage: { subject: 'physics', search: 'Image formed by a plane mirror always virtual and erect size equal to object', quote: 'Image formed by a plane mirror is always virtual and erect. The size of the image is equal to that of the object' },
  faceLarger: { subject: 'physics', search: 'uses of concave mirrors shaving mirrors larger image of the face', quote: 'shaving mirrors to see a larger image of the face' },
  solarFurnace: { subject: 'physics', search: 'large concave mirrors concentrate sunlight heat solar furnaces', quote: 'Large concave mirrors are used to concentrate sunlight to produce heat in solar furnaces' },
  convexSmall: { subject: 'physics', search: 'convex mirrors rear-view erect though diminished image', quote: 'they always give an erect, though diminished, image' },
  // Lunar Mission 4 "Clean the water"
  filterUnit: { search: 'nephron filtration glucose amino acids salts water selectively re-absorbed urine', quote: 'is a cluster of very thin-walled blood capillaries' },
  takeBack: { search: 'nephron filtration glucose amino acids salts water selectively re-absorbed urine', quote: 'such as glucose, amino acids, salts and a major amount of water, are selectively re-absorbed' },
  waterDepends: { search: 'amount of water re-absorbed depends excess water dissolved waste', quote: 'The amount of water re-absorbed depends on how much excess water there is in the body, and on how much of dissolved waste there is to be excreted' },
  dayLitres: { search: 'initial filtrate 180 L daily litre or two urine', quote: 'the initial filtrate in the kidneys is about 180 L daily' },
  fluidSame: { search: 'artificial kidney hemodialysis dialysing fluid urea', quote: 'This fluid has the same osmotic pressure as blood, except that it is devoid of nitrogenous wastes' },
  wasteSpreads: { search: 'artificial kidney hemodialysis dialysing fluid urea', quote: 'the waste products from the blood pass into dialysing fluid by diffusion' },
  noTakeBack: { search: 'artificial kidney hemodialysis dialysing fluid urea', quote: 'it is different since there is no re-absorption involved' },
  // Civic Sense, game 1 "Clean City Mission" (components/civic/city)
  bioRots: { search: 'biodegradable substances broken down by biological processes waste', quote: 'Substances that are broken down by biological processes are said to be biodegradable' },
  staysLong: { search: 'non-biodegradable substances inert persist in the environment for a long time', quote: 'persist in the environment for a long time' },
};

interface Hit { chunk_id: string; chapter_number: number; page_start: number; page_end: number; content: string }
const flat = (s: string) => s.replace(/\s+/g, ' ').toLowerCase();

const db = adminClient().database;
const pages: Record<string, { chapter: number; from: number; to: number; chunk: string }> = {};
const missing: string[] = [];
await Promise.all(Object.entries(FACTS).map(async ([id, f]) => {
  const { data, error } = await db.rpc('match_chunks_weighted', {
    p_query: f.search, p_board: 'CBSE', p_subject: f.subject ?? 'biology', p_chapter: null, p_language: 'en', p_match_count: 12,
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
