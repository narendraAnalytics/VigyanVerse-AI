// Checks for src/lib/chem-text.ts (the frontend has no test runner). Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-chem-text.ts
import assert from 'node:assert/strict';
import { chemText } from '../src/lib/chem-text';

const cases: [string, string][] = [
  // letters that stand for an element (school paper, 2026-12-22)
  ['formed from X3+ and Y2- ions?', 'formed from X³⁺ and Y²⁻ ions?'],
  ['X3Y2', 'X₃Y₂'], ['XY3', 'XY₃'], ['XY', 'XY'],
  ['combine as X2Y3, since 2 x (+3) + 3 x (-2) = 0.', 'combine as X₂Y₃, since 2 x (+3) + 3 x (-2) = 0.'],
  ['M2+ gives MCl2, M2O3 and X2(SO4)3', 'M²⁺ gives MCl₂, M₂O₃ and X₂(SO₄)₃'], ['A2B3', 'A₂B₃'],
  // ions of several atoms
  ['SO42- and CO32- ions', 'SO₄²⁻ and CO₃²⁻ ions'], ['NO3-, NH4+, PO43-', 'NO₃⁻, NH₄⁺, PO₄³⁻'],
  // every way a paper or the model writes a charge (Ls-3 Set 2: "Cl−" with the PDF's own minus sign stayed plain)
  ['Cl− Cl– Cl- Cl^- Cl⁻', 'Cl⁻ Cl⁻ Cl⁻ Cl⁻ Cl⁻'], ['Ca2+ Ca^2+ Ca^{2+} Ca²+ Ca²⁺', 'Ca²⁺ Ca²⁺ Ca²⁺ Ca²⁺ Ca²⁺'],
  ['O2−, SO42−, X3+ and Y2−', 'O²⁻, SO₄²⁻, X³⁺ and Y²⁻'], ['H_2O, [Cl]−, [O with eight dots]2-', 'H₂O, [Cl]⁻, [O with eight dots]²⁻'],
  ['Sections 3.3–3.5, a metal – like iron, 5 − 3', 'Sections 3.3–3.5, a metal – like iron, 5 − 3'],
  ['SO₄²⁻, MgCl₂, C₄H₈', 'SO₄²⁻, MgCl₂, C₄H₈'],
  // as before
  ['C4H8 Ca(OH)2 Al2(SO4)3', 'C₄H₈ Ca(OH)₂ Al₂(SO₄)₃'], ['Ca2+ + 2Cl- -> CaCl2', 'Ca²⁺ + 2Cl⁻ -> CaCl₂'],
  ['2MgCl2, CaCl2(aq), Ag2S, CuSO4.5H2O, H2O', '2MgCl₂, CaCl₂(aq), Ag₂S, CuSO₄.5H₂O, H₂O'],
  // never touched
  ['C-C bond, H-bond, X-ray', 'C-C bond, H-bond, X-ray'], ['R1 and R2, V2, Ch 4, Q12 A', 'R1 and R2, V2, Ch 4, Q12 A'],
  ['Tube A2, grade A-', 'Tube A2, grade A-'],
];
for (const [from, to] of cases) assert.equal(chemText(from), to);
console.log(`chem-text: ${cases.length} checks passed`);
