// Electron-dot drawing of an ionic compound (owner 2026-12-22: Q18 "Draw electron-dot structures" only had words). Drawn
// by code from the formula in the marking points: dots = outer electrons, worked out from the atomic number, never by a
// model. Only simple ionic compounds whose charges balance; anything else keeps the words. Checks: scripts/check-dot-diagram.ts.
import { tidyFormulas } from './chem-text';
import type { KeyItem } from './school-key';

const METALS: Record<string, number> = { Li: 3, Na: 11, Mg: 12, Al: 13, K: 19, Ca: 20 };
const NON_METALS: Record<string, number> = { N: 7, O: 8, F: 9, S: 16, Cl: 17 };
const FORMULA = /(?<![A-Za-z)])(Li|Na|Mg|Al|K|Ca)(\d?)(N|O|F|S|Cl)(\d?)(?![A-Za-z0-9(])/g;
export const ASKED = /electron[\s-]*dot|dot (?:and |& )?cross|dot (?:structure|diagram)|lewis|electrons? (?:is |are )?transfer|transfer of (?:the )?electron/i;

export interface Ionic { metal: string; nonMetal: string; m: number; n: number }

/** Electrons shell by shell, 2, 8, 8, 2 (right up to calcium). */
const shellsOf = (z: number) => {
  const out: number[] = [];
  for (const room of [2, 8, 8, 2]) { if (z <= 0) break; out.push(Math.min(z, room)); z -= room; }
  return out;
};
const outer = (z: number) => shellsOf(z).at(-1)!;

/** The compounds to draw for an answer: only when an electron-dot drawing is asked. */
export function ionicOf(q: Pick<KeyItem, 'type' | 'question' | 'diagram' | 'bohr' | 'points'>): Ionic[] {
  if (q.type !== 'written' || q.bohr || !q.diagram || !ASKED.test(`${q.question} ${q.diagram}`)) return [];
  const found = new Map<string, Ionic>();
  for (const [name, metal, a, nonMetal, b] of tidyFormulas(q.points.map((p) => p.text).join(' ; ')).matchAll(FORMULA)) {
    const m = Number(a || 1), n = Number(b || 1);
    // given = taken, or it is not this compound's formula; aluminium chloride is not a simple ionic compound
    if (m * outer(METALS[metal]) !== n * (8 - outer(NON_METALS[nonMetal])) || (metal === 'Al' && nonMetal === 'Cl')) continue;
    found.set(name, { metal, nonMetal, m, n });
  }
  return found.size <= 2 ? [...found.values()] : [];
}

const GIVEN = '#c4511f', OWN = '#1f5f5b', INK = '#221e17';
// the 8 places round a symbol; the first ones are the empty places (they face the metal)
const PLACES: [number, number][] = [[-19, -5], [-19, 5], [-6, -18], [-6, 18], [6, -18], [6, 18], [19, -5], [19, 5]];
const METAL_PLACES: [number, number][] = [[22, -5], [22, 5], [0, -18]];
const ROW = 84;
const dot = (x: number, y: number, colour: string) => `<circle cx="${x}" cy="${y}" r="3" fill="${colour}"/>`;
const word = (x: number, y: number, t: string, size: number, more = '') => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="${INK}" ${more}>${t}</text>`;
const sign = (n: number, s: string) => (n > 1 ? `${n}${s}` : s);

/** Atoms with the electrons moving across, then the ions. Plain SVG text: the page and the printout use the same one. */
export function dotDiagramSvg({ metal, nonMetal, m, n }: Ionic): string {
  const mz = METALS[metal], nz = NON_METALS[nonMetal];
  const gives = outer(mz), has = outer(nz), needs = 8 - has;
  const height = Math.max(m, n) * ROW + 22;
  const ys = (count: number) => Array.from({ length: count }, (_, i) => 22 + (height - 22) / 2 + (i - (count - 1) / 2) * ROW - 10);
  const metalYs = ys(m), otherYs = ys(n);
  const [MX, NX, MI, NI] = [48, 158, 300, 390];
  let s = word((MX + NX) / 2, 13, 'Atoms', 11, 'font-style="italic"') + word((MI + NI) / 2, 13, 'Ions', 11, 'font-style="italic"');

  for (const y of metalYs) {
    s += word(MX, y + 7, metal, 20, 'font-weight="bold"') + word(MX, y + 38, shellsOf(mz).join(', '), 10);
    for (let e = 0; e < gives; e++) s += dot(MX + METAL_PLACES[e][0], y + METAL_PLACES[e][1], GIVEN);
    const kept = shellsOf(mz).slice(0, -1).join(', ');
    s += word(MI, y + 7, metal, 20, 'font-weight="bold"') + word(MI + 21, y - 6, sign(gives, '+'), 12, 'font-weight="bold"') + word(MI, y + 38, `${kept} · cation`, 10);
  }
  for (const y of otherYs) {
    s += word(NX, y + 7, nonMetal, 20, 'font-weight="bold"') + word(NX, y + 38, shellsOf(nz).join(', '), 10);
    s += word(NI, y + 7, nonMetal, 20, 'font-weight="bold"') + word(NI, y + 42, `${[...shellsOf(nz).slice(0, -1), 8].join(', ')} · anion`, 10);
    PLACES.forEach(([dx, dy], k) => {
      if (k >= needs) s += dot(NX + dx, y + dy, OWN);
      s += dot(NI + dx, y + dy, k < needs ? GIVEN : OWN);
    });
    s += `<path d="M${NI - 24} ${y - 26}h-6v52h6M${NI + 24} ${y - 26}h6v52h-6" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
    s += word(NI + 41, y - 18, sign(needs, '−'), 12, 'font-weight="bold"');
  }
  // every given electron goes to the next empty place
  for (let e = 0; e < m * gives; e++) {
    const [a, b] = METAL_PLACES[e % gives], [c, d] = PLACES[e % needs];
    const x1 = MX + a + 5, y1 = metalYs[Math.floor(e / gives)] + b, x2 = NX + c - 3, y2 = otherYs[Math.floor(e / needs)] + d;
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + (y2 > y1 ? 12 : -12);
    const t = Math.atan2(y2 - cy, x2 - cx);
    const tip = (turn: number) => `${(x2 - 7 * Math.cos(t + turn)).toFixed(1)} ${(y2 - 7 * Math.sin(t + turn)).toFixed(1)}`;
    s += `<path d="M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}M${tip(0.45)}L${x2} ${y2}L${tip(-0.45)}" fill="none" stroke="${GIVEN}" stroke-width="1.3"/>`;
  }
  const mid = 22 + (height - 22) / 2 - 10;
  s += `<path d="M206 ${mid}h44m-8 -5l8 5l-8 5" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 446 ${height}" font-family="Arial, sans-serif" role="img" aria-label="Electron-dot structures of ${metal} and ${nonMetal}: ${m} ${metal} and ${n} ${nonMetal}">${s}</svg>`;
}
const low = (n: number) => (n > 1 ? '₀₁₂₃₄₅₆₇₈₉'[n] : '');
/** What the picture shows, in words: the answer-key checker judges THIS, not the model's own drawing note (Set 4 Q18). */
export function dotWords({ metal, nonMetal, m, n }: Ionic): string {
  const gives = outer(METALS[metal]), has = outer(NON_METALS[nonMetal]), needs = 8 - has;
  return `Atoms: ${m} ${metal} (${shellsOf(METALS[metal]).join(',')}) with ${gives} outer dot(s) each and ${n} ${nonMetal} (${shellsOf(NON_METALS[nonMetal]).join(',')}) with ${has} outer dots each. `
    + `One arrow for each electron that moves: ${gives} from each ${metal}, ${m * gives} in all, to ${nonMetal}. `
    + `Ions: ${m} ${metal}${sign(gives, '+')} with no dots, labelled cation, and ${n} ${nonMetal}${sign(needs, '-')} in square brackets with 8 dots, labelled anion.`;
}
export const dotCaption = (c: Ionic) => `Formation of ${c.metal}${low(c.m)}${c.nonMetal}${low(c.n)}. Dots = outer electrons; orange = the electrons that move.`;
