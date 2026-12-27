// Lunar Mission, mission 3 "Water from ice": the light of the mirrors and the words. Run: npx tsx scripts/check-moon-ice.ts
import assert from 'node:assert/strict';
import { at, BIG, caught, COLD, face, fresh, goal, melts, small, SMALL_AT, trace, width, type Kind } from '../src/lib/moon-mirror';
import * as W from '../src/lib/moon-ice';
import { ncertBadge } from '../src/lib/cell-rescue-store';

// the law of reflection holds at every place of every mirror, turned or not
for (const m of [small('plane'), small('convex'), small('concave'), BIG, fresh('concave')]) for (const tilt of [0, 0.1, -0.28]) for (const y of [-1, -0.3, 0.4, 1]) for (const z of [-0.6, 0, 0.5]) {
  const r = trace(m, tilt, y * m.half, z * m.half), [a, b, c] = r.way; assert.ok(Math.abs(Math.hypot(a, b, c) - 1) < 1e-9);
  const n = [a + 1, b, c], len = Math.hypot(...n), k = m.kind === 'concave' ? 1 : -1; // halfway between in and out = straight away from the surface
  if (m.kind === 'plane') { assert.ok(Math.abs(n[0] / len - Math.cos(tilt)) < 1e-9); continue; }
  const mid = [k * m.R * Math.cos(tilt) - r.hit[0], k * m.R * Math.sin(tilt) - r.hit[1], -r.hit[2]]; assert.ok(Math.abs(Math.hypot(...mid) - m.R) < 1e-9, 'on the ball');
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(n[i] / len - (k * mid[i]) / m.R) < 1e-9, 'in and out make the same angle');
}
// the narrowest place is R / 2, to a few centimetres
for (const m of [BIG, fresh('concave')]) { let best = 0, w = 9; for (let d = 0.9; d <= 3.4; d += 0.01) if (width(m, d) < w) { w = width(m, d); best = d; } assert.ok(Math.abs(best - m.R / 2) < 0.05 && w < 0.06, `${m.R}: ${best} ${w}`); console.log(`R ${m.R} m: narrowest at ${best.toFixed(2)} m, ${(w * 100).toFixed(1)} cm wide`); }
// where ice melts: near the focus only, and never with a plane or convex mirror
const range = (m: ReturnType<typeof fresh>) => { const ok: number[] = []; for (let d = 0.9; d <= 3.4; d += 0.01) if (melts(caught(m, 0, d))) ok.push(d); return ok; };
const a = range(BIG), b = range(fresh('concave')); console.log(`ice melts at ${a[0].toFixed(2)} to ${a.at(-1)!.toFixed(2)} m (R 4.0), ${b[0].toFixed(2)} to ${b.at(-1)!.toFixed(2)} m (R 3.0)`);
assert.ok(a[0] > 1.6 && a.at(-1)! < 2.4 && b[0] > 1.2 && b.at(-1)! < 1.8); for (const wrong of [1, 2, 3]) assert.ok(!melts(caught(fresh('concave'), 0, wrong)));
for (const k of ['plane', 'convex'] as Kind[]) assert.equal(range(fresh(k)).length, 0);
assert.ok(Math.abs(goal(0) - COLD) < 1e-9 && goal(1) > 20 && goal(1) < 60); console.log(`ice box: ${[0, 0.05, 0.2, 0.5, 1].map((k) => `${k} -> ${goal(k).toFixed(0)}`).join(', ')} C`);
console.log('small mirrors, light at 0.6 m:', (['plane', 'convex', 'concave'] as Kind[]).map((k) => `${k} ${width(small(k), SMALL_AT).toFixed(2)}`).join(', '));
assert.ok(width(small('concave'), SMALL_AT) < 0.05 && Math.abs(width(small('plane'), SMALL_AT) - 0.6) < 0.02 && width(small('convex'), SMALL_AT) > 1.1);
// a turned mirror misses the box; from 1 degree on it hits it
assert.ok(caught(BIG, 16 / 57.3, 3.2) === 0); assert.ok(at(trace(BIG, 16 / 57.3, 0, 0), 2)![0] > 1);
// the helmet in the three mirrors
const [c, p, v] = (['concave', 'plane', 'convex'] as Kind[]).map((k) => face(fresh(k), 1)); assert.ok(c.size > 1.5 && p.size === 1 && v.size < 0.8 && c.looks > 1.3 && v.looks < 0.85); console.log(`helmet at 1 m looks ${c.looks.toFixed(2)}, 1, ${v.looks.toFixed(2)}`);
// words: every badge has a page, no answer is given away
const notes = [...Object.values(W.ICE_NOTES), ...Object.values(W.SEEN), ...Object.values(W.ICE_HINTS).flat(), W.MELTING, W.halfNote(1.9), W.placed('A'), ...(['plane', 'convex', 'concave'] as Kind[]).flatMap((k) => [W.looked(k, 'B'), ...[1, 1.2, 2, 2.5, 3].map((d) => W.missed(k, d, 'C'))])];
for (const n of notes) { if (n.fact) assert.match(ncertBadge(n.fact), /^NCERT Ch 9 · p\. 1[34]\d/, n.fact); assert.ok(n.text.length < 400, `too long: ${n.text}`); assert.doesNotMatch(n.text, /\bjob\b|Mission 6|undefined|NaN/i); }
for (const l of W.LEARNED) { assert.ok(l.fact || l.from); if (l.fact) ncertBadge(l.fact); }
const quiet = [W.ICE_NOTES.proof, W.placed('A'), W.looked('concave', 'A'), ...W.ICE_HINTS.proof!, ...[1, 2, 2.5, 3].map((d) => W.missed('concave', d, 'A')), { text: W.ICE_PROBLEMS.proof }]; for (const n of quiet) assert.doesNotMatch(n.text, /1\.5|concave/, `gives the answer away: ${n.text}`);
for (const n of [W.ICE_NOTES.mirrors, W.ICE_NOTES.focus, ...W.ICE_HINTS.focus!, ...W.ICE_HINTS.aim!]) assert.doesNotMatch(n.text, /2\.0/);
for (let i = 0; i < 40; i++) assert.notEqual(W.mixed()[2], 'concave');
for (const s of W.ICE_STEPS) { assert.ok(W.ICE_NOTES[s] && W.ICE_PROBLEMS[s]); assert.ok(W.ICE_NEXT[s] || ['ice', 'mirrors', 'aim', 'focus', 'proof'].includes(s)); }
console.log('PASS: the light, the ice and the words.');
