// The drawings a key shows when a question says "draw" (owner 2026-12-22: "I want real drawings", not words). All by code,
// the same every time, never a model's picture: ionic dot structures (dot-diagram.ts), molecules, and the standard apparatus
// of the Class 10 chemistry book. Anything not here keeps the key's words. Checks: scripts/check-key-drawings.ts.
import { tidyFormulas } from './chem-text';
import { ASKED, dotCaption, dotDiagramSvg, dotWords, ionicOf } from './dot-diagram';
import type { KeyItem } from './school-key';

/** words = what the picture shows, for the answer-key checker (backend agents/school-key.ts imports drawingsOf) */
export interface Drawing { svg: string; caption: string; words: string }
type Asked = Pick<KeyItem, 'type' | 'question' | 'diagram' | 'bohr' | 'points'>;

const INK = '#221e17', ONE = '#1f5f5b', TWO = '#c4511f';
const text = (x: number, y: number, t: string, more = '') => `<text x="${x}" y="${y}" font-size="12" fill="${INK}" ${more}>${t}</text>`;
const mid = 'text-anchor="middle"', bold = 'font-weight="bold"';
const line = (d: string, w = 1.6, more = '') => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" ${more}/>`;
const svgOf = (w: number, h: number, label: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" font-family="Arial, sans-serif" role="img" aria-label="${label}">${body}</svg>`;

// ---- molecules -------------------------------------------------------------------------------------------------------
type Side = 'up' | 'right' | 'down' | 'left';
const WAY: Record<Side, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
const BACK: Record<Side, Side> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const OUTER: Record<string, number> = { H: 1, C: 4, N: 5, O: 6, F: 7, Cl: 7 };
/** atoms in order; each one after the first hangs on an earlier atom: [symbol, on which atom, side, shared pairs] */
type Hung = [string, number, Side, number];
interface Molecule { name: string; first: string; rest: Hung[] }
export const MOLECULES: Record<string, Molecule> = {
  H2: { name: 'hydrogen', first: 'H', rest: [['H', 0, 'right', 1]] },
  Cl2: { name: 'chlorine', first: 'Cl', rest: [['Cl', 0, 'right', 1]] },
  F2: { name: 'fluorine', first: 'F', rest: [['F', 0, 'right', 1]] },
  O2: { name: 'oxygen', first: 'O', rest: [['O', 0, 'right', 2]] },
  N2: { name: 'nitrogen', first: 'N', rest: [['N', 0, 'right', 3]] },
  HCl: { name: 'hydrogen chloride', first: 'H', rest: [['Cl', 0, 'right', 1]] },
  H2O: { name: 'water', first: 'O', rest: [['H', 0, 'left', 1], ['H', 0, 'right', 1]] },
  NH3: { name: 'ammonia', first: 'N', rest: [['H', 0, 'left', 1], ['H', 0, 'right', 1], ['H', 0, 'down', 1]] },
  CH4: { name: 'methane', first: 'C', rest: [['H', 0, 'up', 1], ['H', 0, 'right', 1], ['H', 0, 'down', 1], ['H', 0, 'left', 1]] },
  CCl4: { name: 'carbon tetrachloride', first: 'C', rest: [['Cl', 0, 'up', 1], ['Cl', 0, 'right', 1], ['Cl', 0, 'down', 1], ['Cl', 0, 'left', 1]] },
  CO2: { name: 'carbon dioxide', first: 'C', rest: [['O', 0, 'left', 2], ['O', 0, 'right', 2]] },
  C2H6: { name: 'ethane', first: 'C', rest: [['C', 0, 'right', 1], ['H', 0, 'up', 1], ['H', 0, 'down', 1], ['H', 0, 'left', 1], ['H', 1, 'up', 1], ['H', 1, 'down', 1], ['H', 1, 'right', 1]] },
  C2H4: { name: 'ethene', first: 'C', rest: [['C', 0, 'right', 2], ['H', 0, 'up', 1], ['H', 0, 'down', 1], ['H', 1, 'up', 1], ['H', 1, 'down', 1]] },
  C2H2: { name: 'ethyne', first: 'C', rest: [['C', 0, 'right', 3], ['H', 0, 'left', 1], ['H', 1, 'right', 1]] },
};

/** Overlapping outer shells, as in the book: the shared pairs lie where two shells overlap. `counts` = electrons round each atom. */
export function moleculeDrawing(formula: string): Drawing & { counts: number[] } {
  const m = MOLECULES[formula];
  const radius = (s: string) => (s === 'H' ? 25 : 36);
  const atoms = [{ s: m.first, x: 0, y: 0, used: [] as Side[], shared: 0 }];
  const dots: [number, number, string][] = [];
  for (const [s, on, side, pairs] of m.rest) {
    const a = atoms[on], [dx, dy] = WAY[side], far = radius(a.s) + radius(s) - 16;
    const b = { s, x: a.x + dx * far, y: a.y + dy * far, used: [BACK[side]], shared: pairs };
    const at = radius(a.s) - 8; // the middle of the overlap
    a.used.push(side);
    a.shared += pairs;
    atoms.push(b);
    for (let e = 0; e < pairs * 2; e++) {
      const off = (e - (pairs * 2 - 1) / 2) * 7.4;
      dots.push([a.x + dx * at + dy * off, a.y + dy * at + dx * off, e % 2 ? TWO : ONE]);
    }
  }
  const counts = atoms.map((a, i) => {
    const own = OUTER[a.s] - a.shared; // electrons that are not shared, in pairs on the free sides
    const free = (['up', 'down', 'left', 'right'] as Side[]).filter((d) => !a.used.includes(d));
    for (let p = 0; p < own / 2; p++) {
      const [dx, dy] = WAY[free[p]], r = radius(a.s);
      for (const off of [-5, 5]) dots.push([a.x + dx * r + dy * off, a.y + dy * r + dx * off, i ? TWO : ONE]);
    }
    return own + a.shared * 2;
  });
  const pad = 8;
  const x0 = Math.min(...atoms.map((a) => a.x - radius(a.s))) - pad, y0 = Math.min(...atoms.map((a) => a.y - radius(a.s))) - pad;
  const w = Math.max(...atoms.map((a) => a.x + radius(a.s))) + pad - x0, h = Math.max(...atoms.map((a) => a.y + radius(a.s))) + pad - y0;
  const width = Math.max(w, 330); // small molecules are not blown up to the full width
  const move = `translate(${(-x0 + (width - w) / 2).toFixed(1)} ${(-y0).toFixed(1)})`;
  const body = atoms.map((a) => `<circle cx="${a.x}" cy="${a.y}" r="${radius(a.s)}" fill="none" stroke="#8a96ad" stroke-width="1.4"/><text x="${a.x}" y="${a.y + 6}" ${mid} ${bold} font-size="17" fill="${INK}">${a.s}</text>`).join('')
    + dots.map(([x, y, c]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${c}"/>`).join('');
  const low = formula.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
  return { counts, svg: svgOf(width, h, `Electron-dot structure of ${m.name}`, `<g transform="${move}">${body}</g>`), caption: `Electron-dot structure of ${m.name}, ${low}. Dots where two circles overlap = shared electrons.`,
    words: `Electron-dot structure of ${m.name} (${formula}): atoms ${atoms.map((a) => a.s).join(', ')}; shared pairs: ${m.rest.map(([s, on, , pairs]) => `${atoms[on].s}-${s} ${pairs}`).join(', ')}; electrons round each atom, shared ones counted: ${counts.join(', ')}.` };
}

function moleculesOf(q: Asked): string[] {
  const words = tidyFormulas(`${q.question} ${q.diagram}`);
  if (!ASKED.test(words)) return [];
  // "O2-" is the oxide ion, not an oxygen molecule
  const found = new Set([...words.matchAll(/(?<![A-Za-z0-9)])(?:[A-Z][a-z]?\d?){1,3}(?![A-Za-z0-9(⁺⁻]|[+\-−–](?![A-Za-z]))/g)].map((m) => m[0]).filter((f) => Object.hasOwn(MOLECULES, f)));
  for (const [f, { name }] of Object.entries(MOLECULES)) {
    // "oxygen" alone may be an atom; "oxygen molecule" and "methane" are not
    const element = /^[A-Z][a-z]?2$/.test(f);
    if (new RegExp(element ? `\\b${name} molecule|molecule of ${name}\\b(?! chloride)` : `\\b${name}\\b`, 'i').test(q.question)) found.add(f);
  }
  return found.size <= 3 ? [...found] : [];
}

// ---- apparatus -------------------------------------------------------------------------------------------------------
const WATER = '#cfe8f7', COPPER = '#c97b4a';
const cell = (x: number, y: number) => line(`M${x - 8} ${y - 15}v30`, 1.8) + line(`M${x + 8} ${y - 8}v16`, 4)
  + text(x - 22, y - 8, '+', `${mid} ${bold}`) + text(x + 24, y - 8, '−', `${mid} ${bold}`);
const point = (x1: number, y1: number, x2: number, y2: number) => line(`M${x1} ${y1}L${x2} ${y2}`, 0.9) + `<circle cx="${x2}" cy="${y2}" r="1.8" fill="${INK}"/>`;

function refining(): Drawing {
  const s = `<path d="M130 128h200v122h-200z" fill="${WATER}"/>` + line('M130 98v152h200v-152', 2.4) + line('M130 128h200', 1, 'stroke-dasharray="4 3"')
    + `<rect x="168" y="82" width="26" height="128" fill="#a9623a" stroke="${INK}"/><rect x="270" y="82" width="9" height="128" fill="${COPPER}" stroke="${INK}"/>`
    // the mud below the anode
    + `<path d="M150 249q6 -12 16 -7q8 -9 17 -2q10 -6 16 3q8 -1 10 6z" fill="#6b5434"/>`
    + line('M181 82V34H222M238 34H274.500V82') + cell(230, 34)
    + line('M204 158h54m-8 -5l8 5l-8 5', 1.4) + text(231, 151, 'Cu²⁺', `${mid} ${bold}`)
    + text(230, 12, 'Battery', mid)
    + text(4, 96, 'Anode (+)', bold) + text(4, 111, 'impure copper') + point(92, 104, 172, 104)
    + text(352, 96, 'Cathode (−)', bold) + text(352, 111, 'pure copper strip') + point(348, 104, 275, 104)
    + text(352, 172, 'Electrolyte', bold) + text(352, 187, 'acidified copper') + text(352, 202, 'sulphate solution') + point(348, 182, 306, 182)
    + text(4, 236, 'Anode mud', bold) + text(4, 251, '(impurities)') + point(80, 243, 166, 246);
  return { svg: svgOf(460, 262, 'Labelled diagram of the electrolytic refining of copper', s), caption: 'Electrolytic refining of copper.',
    words: 'Labelled apparatus: battery; anode (+) of impure copper; cathode (-) a pure copper strip; electrolyte acidified copper sulphate solution; Cu2+ moving from anode to cathode; anode mud (impurities) below the anode.' };
}

function waterElectrolysis(): Drawing {
  const tube = (x: number, gas: number) => `<path d="M${x} 196V72q0 -15 15 -15t15 15V196z" fill="${WATER}"/><path d="M${x} ${gas}V72q0 -15 15 -15t15 15V${gas}z" fill="#fff"/>` + line(`M${x} 196V72q0 -15 15 -15t15 15V196`, 1.8) + line(`M${x} ${gas}h30`, 1);
  const s = `<path d="M125 128h210v92h-210z" fill="${WATER}"/>` + line('M125 100v120h210v-120', 2.4) + tube(170, 92) + tube(260, 128)
    // carbon electrodes come up through the bottom; the hydrogen tube (−) has twice the gas
    + `<rect x="181" y="150" width="8" height="70" fill="#4a4a4a"/><rect x="271" y="150" width="8" height="70" fill="#4a4a4a"/>`
    + line('M185 220V262H222M238 262H275V220') + line('M222 247v30', 1.8).replace('M222 247v30', 'M222 254v16').replace('1.8', '4') + line('M238 247v30', 1.8)
    + text(208, 254, '−', `${mid} ${bold}`) + text(253, 254, '+', `${mid} ${bold}`) + text(230, 292, '6 V battery', mid)
    + text(4, 78, 'Hydrogen gas', bold) + text(4, 93, '(2 volumes)') + point(88, 80, 178, 80)
    + text(352, 88, 'Oxygen gas', bold) + text(352, 103, '(1 volume)') + point(348, 90, 282, 90)
    + text(4, 170, 'Cathode (−)', bold) + text(4, 185, 'carbon rod') + point(82, 172, 182, 172)
    + text(352, 170, 'Anode (+)', bold) + text(352, 185, 'carbon rod') + point(348, 172, 278, 172)
    + text(352, 212, 'Acidified water', bold) + point(348, 208, 318, 208);
  return { svg: svgOf(460, 300, 'Labelled diagram of the electrolysis of water', s), caption: 'Electrolysis of water: twice as much hydrogen as oxygen.',
    words: 'Labelled apparatus: 6 V battery; carbon rod cathode (-) with a tube of hydrogen gas (2 volumes); carbon rod anode (+) with a tube of oxygen gas (1 volume); acidified water.' };
}

/** What to draw for an answer; [] = the key's words stay. */
export function drawingsOf(q: Asked): Drawing[] {
  if (q.type !== 'written' || q.bohr || !q.diagram) return [];
  const ionic = ionicOf(q);
  if (ionic.length) return ionic.map((c) => ({ svg: dotDiagramSvg(c), caption: dotCaption(c), words: dotWords(c) }));
  const all = `${q.question} ${q.diagram}`;
  if (/\b(?:draw|sketch|diagram)/i.test(q.question)) {
    if (/copper/i.test(all) && /refin|purif/i.test(all) && /anode|electroly/i.test(all)) return [refining()];
    if (/electrolysis of (?:acidified )?water|electrolytic decomposition of water/i.test(all)) return [waterElectrolysis()];
  }
  return moleculesOf(q).map((f) => { const { svg, caption, words } = moleculeDrawing(f); return { svg, caption, words }; });
}
