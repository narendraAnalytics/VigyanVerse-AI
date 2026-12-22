// Checks for src/lib/dot-diagram.ts (the frontend has no test runner). Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-dot-diagram.ts
import assert from 'node:assert/strict';
import { dotCaption, dotDiagramSvg, ionicOf } from '../src/lib/dot-diagram';

const q = (question: string, point: string, diagram = 'Show the atoms and ions.') =>
  ({ type: 'written' as const, question, diagram, bohr: null, points: [{ text: point, marks: 1, cite: null }] });
const names = (...a: Parameters<typeof q>) => ionicOf(q(...a)).map((c) => dotCaption(c).split('.')[0]);
const ASK = 'Draw electron-dot structures to show how electrons are transferred.';

assert.deepEqual(names(ASK, '(b) Formula: MgCl2. Ionic bond.'), ['Formation of MgCl₂']);
assert.deepEqual(names(ASK, 'the ionic compound Na2O.'), ['Formation of Na₂O']);
assert.deepEqual(names(ASK, 'Formula: MgCl₂'), ['Formation of MgCl₂'], 'small numbers already there');
assert.deepEqual(names(ASK, 'NaCl and MgO'), ['Formation of NaCl', 'Formation of MgO']);
assert.deepEqual(names(ASK, 'MgCl'), [], 'charges that do not balance');
assert.deepEqual(names(ASK, 'NaClO, Ca(OH)2, H2O, CH4, AlCl3'), [], 'not a simple ionic compound');
assert.deepEqual(names('Draw the refining of copper.', 'NaCl'), [], 'no electron-dot drawing asked');
assert.deepEqual(names(ASK, 'MgCl2', ''), [], 'no drawing in the key');

// every dot is there: atoms (2 + 2 x 7) + ions (2 x 8); two arrows for the two electrons
const svg = dotDiagramSvg({ metal: 'Mg', nonMetal: 'Cl', m: 1, n: 2 });
assert.equal(svg.match(/<circle/g)!.length, 2 + 14 + 16);
assert.equal(svg.match(/Q\d/g)!.length, 2);
console.log('dot-diagram: checks passed');
