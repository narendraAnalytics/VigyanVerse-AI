/**
 * Chemical formulae as the NCERT book prints them (owner 2026-12-09: "h2c4, but 2 and 4 must be low"): the number after
 * an element symbol or a closing bracket is written low (C4H8 -> C₄H₈, Ca(OH)2 -> Ca(OH)₂), a charge is written high
 * (Ca2+ -> Ca²⁺, OH- -> OH⁻). Only real element symbols, so "Ch 4", roll numbers or R1 / R2 are never touched; only
 * Chemistry questions use it (Physics keeps V2 / R1 as they are). Display only: the student types normally.
 * Letters that stand for an element (owner 2026-12-22, "X3+ and Y2- form X2Y3"): X, Y, Z, M, A, inside a formula of two or
 * more parts or as an ion; a lone "X2" or "A-" stays. Checks: scripts/check-chem-text.ts.
 */
const ELEMENTS = 'H|He|Li|Be|B|C|N|O|F|Ne|Na|Mg|Al|Si|P|S|Cl|Ar|K|Ca|Mn|Fe|Co|Ni|Cu|Zn|Br|Ag|Sn|I|Ba|Pt|Au|Hg|Pb|Cr';
const SUB = '₀₁₂₃₄₅₆₇₈₉', SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const toSub = (d: string) => [...d].map((x) => SUB[Number(x)]).join('');
const toSup = (d: string) => [...d].map((x) => SUP[Number(x)]).join('');
// PDFs print the minus as − or – (not the keyboard's -): all of them are a charge (Ls-3 Set 2, "Cl−").
const signOf = (s: string) => (s === '+' || s === '⁺' ? '⁺' : '⁻');
// A charge is only read when a space / punctuation / the end follows, so "C-C bond" or "H-bond" stay as they are.
// String.raw: a plain template string eats the backslashes (`d` would become "d").
const END = String.raw`(?=[\s,.;:?!)\]]|$)`;
// Ions of several atoms first: in "SO42-" the 4 is a count and the 2 is the charge (SO₄²⁻, never SO₄₂-).
const POLY = new RegExp(String.raw`(?<![A-Za-z])(SO4|SO3|S2O3|CO3|PO4|Cr2O7|CrO4|HCO3|HSO4|NO3|NO2|MnO4|NH4|H3O)(\d?)([+\-−–⁻⁺])${END}`, 'g');
const CHARGE = new RegExp(String.raw`(?<![A-Za-z])(OH|${ELEMENTS}|[XYZM])(\d?)([+\-−–⁻⁺])${END}`, 'g');
const CHARGE_A = new RegExp(String.raw`(?<![A-Za-z])(A)(\d)([+\-−–⁻⁺])${END}`, 'g');
// A whole formula (two or more parts): every number in it is low. Needed for CaCl2 / MgCl2 too: COUNT skips a symbol after a
// small letter, so ordinary words stay as they are.
const FORMULA = new RegExp(String.raw`(?<![A-Za-z])(?:(?:${ELEMENTS}|[XYZMA]|\))\d{0,2}|\(){2,}(?![A-Za-z0-9])`, 'g');
const COUNT = new RegExp(String.raw`(?<![a-wyz])(${ELEMENTS}|\))(\d{1,2})(?!\d)`, 'g');

/**
 * One spelling for a formula, however the PDF or the model wrote it: Cl− / Cl– (other minus signs), Cl^-, Ca^{2+}, Ca²+,
 * H_2O, H₂O. Only signs that belong to a formula or to e; dashes in sentences stay.
 */
export function tidyFormulas(text: string): string {
  return text
    .replace(/(?<=[A-Za-z)])[₀-₉]+(?!\d)/g, (d) => [...d].map((x) => SUB.indexOf(x)).join(''))
    .replace(/(?<=[A-Za-z0-9)\]])\^\{?(\d?)([+\-−–])\}?/g, '$1$2')
    .replace(/(?<=[A-Z][a-z]?|\))_\{?(\d{1,2})\}?/g, '$1')
    .replace(new RegExp(String.raw`([²³⁴])([+\-−–])${END}`, 'g'), (_m, n: string, s: string) => n + signOf(s))
    .replace(new RegExp(String.raw`(?<=(?<![A-Za-z])(?:e|(?:[A-Z][a-z]?\d{0,2}|\))+))[−–]${END}`, 'g'), '-');
}

export function chemText(text: string): string {
  const charge = (_m: string, el: string, n: string, sign: string) => el + toSup(n) + signOf(sign);
  let out = tidyFormulas(text).replace(POLY, charge).replace(CHARGE, charge).replace(CHARGE_A, charge);
  out = out.replace(FORMULA, (f) => f.replace(/([A-Za-z)])(\d{1,2})/g, (_m, el: string, n: string) => el + toSub(n)));
  // [Cl]-, [O]2-: the charge after the brackets of an electron-dot ion
  out = out.replace(new RegExp(String.raw`(?<=[A-Za-z][^[\]]*\])(\d?)([+\-−–])${END}`, 'g'), (_m, n: string, s: string) => toSup(n) + signOf(s));
  for (let i = 0; i < 3; i++) out = out.replace(COUNT, (_m, el: string, n: string) => el + toSub(n));
  return out;
}
