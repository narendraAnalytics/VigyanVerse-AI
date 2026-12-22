// Chemical equations with a real arrow (owner 2026-12-22: not "ZnO + C gives Zn + CO"). Code only, display only: finds
// "formulas gives / -> / → formulas" inside a sentence. Words over the arrow come from the key's own "(on heating)", or
// from the few reactions that always need heat; nothing else is added. Checks: scripts/check-equation.ts.

import { tidyFormulas } from './chem-text';

const EL = 'H|He|Li|Be|B|C|N|O|F|Ne|Na|Mg|Al|Si|P|S|Cl|Ar|K|Ca|Cr|Mn|Fe|Co|Ni|Cu|Zn|Br|Ag|Sn|I|Ba|Pt|Au|Hg|Pb';
const UNIT = String.raw`(?:(?:${EL})\d{0,2}|\((?:(?:${EL})\d{0,2})+\)\d{0,2})`;
// a number in front, the formula, a charge, a state: 2Al2O3, Cu2+, 2e-, Fe(OH)3(s), CuSO4.5H2O
const TERM = String.raw`(?:\d{1,2}\s?)?(?:${UNIT}+(?:\.\d{0,2}${UNIT}+)?[+-]?|e-)(?:\s?\((?:s|l|g|aq)\))?(?![A-Za-z0-9])`;
const SIDE = String.raw`${TERM}(?:\s\+\s${TERM})*`;
const EQUATION = new RegExp(String.raw`(?<![A-Za-z0-9(+-])(${SIDE})\s*(?:→|⟶|[-−–]{1,2}>|=>|\bgives\b|\bto give\b)\s*(${SIDE})(\s*\((?:on |by )?(?:strong )?heat(?:ing|ed)?(?: strongly)?( in (?:limited )?air)?\))?`, 'g');

export interface Equation { left: string; over: string; right: string }
export type Piece = string | Equation;

/** Class 10 reactions that never go without heat: carbon taking the oxygen, carbonates and HgO splitting, sulphides in air. */
function needsHeat(left: string): boolean {
  const terms = left.split(/\s\+\s/).map((t) => t.replace(/^\d+\s?/, '').replace(/\((?:s|l|g|aq)\)$/, '').trim());
  if (terms.length === 1) return terms[0] === 'HgO' || /^(?:Mg|Ca|Zn|Cu|Pb|Fe)CO3$/.test(terms[0]);
  const metal = '(?:Zn|Fe|Pb|Cu|Hg|Mn|Sn)\\d?';
  const oxide = terms.some((t) => new RegExp(`^${metal}O\\d?$`).test(t)), sulphide = terms.some((t) => new RegExp(`^${metal}S\\d?$`).test(t));
  return terms.length === 2 && ((oxide && terms.includes('C')) || (sulphide && terms.includes('O2')) || (oxide && sulphide));
}

/** The sentence cut into plain text and equations. */
export function equationPieces(raw: string): Piece[] {
  const text = tidyFormulas(raw);
  const out: Piece[] = [];
  let from = 0;
  for (const m of text.matchAll(EQUATION)) {
    const [all, left, right, heat, air] = m;
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push({ left: left.trim(), right: right.trim(), over: heat ? `Heat${air ?? ''}` : needsHeat(left) ? 'Heat' : '' });
    from = m.index + all.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
