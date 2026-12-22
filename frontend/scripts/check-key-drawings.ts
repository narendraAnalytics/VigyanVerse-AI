// Checks for src/lib/key-drawings.ts (the frontend has no test runner). Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-key-drawings.ts
import assert from 'node:assert/strict';
import { drawingsOf, MOLECULES, moleculeDrawing } from '../src/lib/key-drawings';

// a full outer shell round every atom: 2 for hydrogen, 8 for the others
for (const [f, m] of Object.entries(MOLECULES)) {
  const { counts, svg } = moleculeDrawing(f);
  const atoms = [m.first, ...m.rest.map((r) => r[0])];
  assert.deepEqual(counts, atoms.map((s) => (s === 'H' ? 2 : 8)), f);
  const outer: Record<string, number> = { H: 1, C: 4, N: 5, O: 6, F: 7, Cl: 7 };
  assert.equal(svg.match(/r="3"/g)!.length, atoms.reduce((n, s) => n + outer[s], 0), `${f}: every outer electron once`);
}
const shown = (question: string, diagram = 'What must be drawn.', point = '') =>
  drawingsOf({ type: 'written', question, diagram, bohr: null, points: [{ text: point, marks: 1, cite: null }] }).map((d) => d.caption.split(/[.:,]/)[0]);
assert.deepEqual(shown('Purification of copper. (a) Draw a labelled diagram of the apparatus used to refine copper by electrolysis.'), ['Electrolytic refining of copper']);
assert.deepEqual(shown('Draw a labelled diagram of the electrolysis of water.'), ['Electrolysis of water']);
assert.deepEqual(shown('Draw the electron dot structure of methane and CO2.').sort(), ['Electron-dot structure of carbon dioxide', 'Electron-dot structure of methane']);
assert.deepEqual(shown('Draw the electron-dot structure of an oxygen molecule.'), ['Electron-dot structure of oxygen']);
assert.deepEqual(shown('Draw electron-dot structures of sodium and oxygen atoms.', 'dots', 'Na2O forms'), ['Formation of Na₂O']);
assert.deepEqual(shown('Draw the electron-dot structures of the ions.', 'Na+ with no dots; O2- with eight dots'), [], 'O2- is an ion, not O2');
assert.deepEqual(shown('How is copper refined by electrolysis?', ''), [], 'no drawing asked');
assert.deepEqual(shown('Draw the apparatus to show the action of steam on a metal.'), [], 'not known: the words stay');
console.log('key-drawings: checks passed');
