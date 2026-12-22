// Checks for src/lib/equation.ts (the frontend has no test runner). Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-equation.ts
import assert from 'node:assert/strict';
import { equationPieces } from '../src/lib/equation';

const show = (t: string) => equationPieces(t).map((p) => (typeof p === 'string' ? p : `<${p.left}|${p.over}|${p.right}>`)).join('');
const cases: [string, string][] = [
  ['(c) ZnO + C gives Zn + CO', '(c) <ZnO + C|Heat|Zn + CO>'],
  ['reduce it: ZnO + C → Zn + CO.', 'reduce it: <ZnO + C|Heat|Zn + CO>.'],
  ['(b) ZnCO3 -> ZnO + CO2 (on heating)', '(b) <ZnCO3|Heat|ZnO + CO2>'],
  ['2Cu2S + 3O2 gives 2Cu2O + 2SO2 (heat in air).', '<2Cu2S + 3O2|Heat in air|2Cu2O + 2SO2>.'],
  ['Cu2S + 2Cu2O gives 6Cu + SO2 (heating).', '<Cu2S + 2Cu2O|Heat|6Cu + SO2>.'],
  ['2HgO → 2Hg + O2.', '<2HgO|Heat|2Hg + O2>.'],
  ['3MnO2 + 4Al gives 3Mn(l) + 2Al2O3 (manganese is a liquid).', '<3MnO2 + 4Al||3Mn(l) + 2Al2O3> (manganese is a liquid).'],
  ['chlorine gas: 2Cl- gives Cl2 + 2e-.', 'chlorine gas: <2Cl-||Cl2 + 2e->.'],
  ['Cu2+ + 2e- -> Cu', '<Cu2+ + 2e-||Cu>'],
  ['2Al2O3 -> 4Al + 3O2', '<2Al2O3||4Al + 3O2>'],
  ['Cl2 + 2e− → 2Cl−', '<Cl2 + 2e-||2Cl->'],
  ['2Mg + O₂ → 2MgO', '<2Mg + O2||2MgO>'],
  // sentences stay sentences
  ['K gives away one electron easily', 'K gives away one electron easily'],
  ['Zinc added to copper gives brass first', 'Zinc added to copper gives brass first'],
  ['HgO gives the metal directly', 'HgO gives the metal directly'], ['The reaction gives out heat.', 'The reaction gives out heat.'],
];
for (const [from, to] of cases) assert.equal(show(from), to);
console.log(`equation: ${cases.length} checks passed`);
