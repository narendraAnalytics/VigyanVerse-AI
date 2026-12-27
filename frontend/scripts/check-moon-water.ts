// Lunar Mission, mission 4 "Clean the water": the rules of the two machines and the words. Run: npx tsx scripts/check-moon-water.ts
import assert from 'node:assert/strict';
import { ncertBadge } from '../src/lib/cell-rescue-store';
import * as W from '../src/lib/moon-water';

const all = Array.from({ length: 16 }, (_, i) => Object.fromEntries(W.STUFF.map((s, k) => [s, !!(i & (1 << k))])) as W.Gates);
assert.equal(all.filter(W.right).length, 1, 'one way of the gates is right'); const good = all.find(W.right)!;
assert.deepEqual(W.back(good, 99), { water: 99, glucose: 100, salts: 100, urea: 0 }); assert.equal(W.back(good, 100).urea, 100, 'without water the urea stays'); assert.deepEqual(W.SHARES.map(W.lost), [90, 18, 1.8, 0]);
for (const s of W.SMALL) { assert.equal(W.leftIn('full', s, 1), 100); assert.ok(W.leftIn('plain', s, 1) < 10); assert.equal(W.leftIn('good', s, 1) < 10, s === 'urea'); }
for (let i = 0; i < 60; i++) { const m = W.mixed(); assert.notEqual(m[0], 'good'); assert.equal(new Set(m).size, 3); }
const wrong = all.filter((g) => !W.right(g)).map(W.wrongGates), notes = [...Object.values(W.WATER_NOTES), ...wrong, ...[50, 90, 100].map(W.wrongShare), ...(['plain', 'full'] as const).map((f) => W.wrongFluid(f, 'B')), ...(['plain', 'good', 'full'] as const).map((f) => W.tested(f, 'A')), W.filled('A'), ...Object.values(W.WATER_HINTS).flat()];
for (const n of notes) { if (n.fact) assert.match(ncertBadge(n.fact), /^NCERT Ch 5 · p\. 9[67]/, n.fact); assert.ok(n.text.length < 400, `too long: ${n.text}`); assert.doesNotMatch(n.text, /\bjob\b|Mission 6|undefined|NaN/i); }
for (const l of W.LEARNED) { assert.ok(l.fact || l.from); if (l.fact) ncertBadge(l.fact); }
for (const n of wrong) assert.doesNotMatch(n.text, /open the (water|glucose|salts|urea)|close the/i, `gives the answer away: ${n.text}`);
for (const n of [W.WATER_NOTES.share, W.wrongShare(50), W.wrongShare(90), W.wrongShare(100), ...W.WATER_HINTS.share!]) assert.doesNotMatch(n.text, /99|1\.8/);
for (const step of W.WATER_STEPS) { assert.ok(W.WATER_NOTES[step] && W.WATER_PROBLEMS[step]); assert.ok(W.WATER_NEXT[step] || W.waterTip({ step, next: false, near: null, run: false, stale: false, opened: 0, seen: false, looks: 0, on: false }), step); }
console.log('PASS: the gates, the water wheel, the fluids and the words.');
{ // all three fluids are tested and the one in the machine was wrong: the tip must not send him to test again
  const p = { step: 'proof', next: false, near: null, run: false, stale: true, opened: 0, seen: false, looks: 3, on: true } as const;
  assert.match(W.waterTip(p), /another fluid/); assert.match(W.waterTip({ ...p, looks: 1 }), /^Test the other/); assert.match(W.waterTip({ ...p, stale: false }), /^Press Q/);
}
