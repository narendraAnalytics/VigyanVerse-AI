// Lunar Mission, job 2: the air and the words. Run: npx tsx scripts/check-moon-air.ts
import assert from 'node:assert/strict';
import pages from '../src/components/cell-rescue/ncert-pages.json';
import { after, AIR_HINTS, AIR_NOTES, AIR_PROBLEMS, AIR_SAY, airTip, all, cabin, JARS, RESULT, type AirStep, type Hose, type JarId } from '../src/lib/moon-air';

assert.equal(cabin(0), 1); assert.ok(cabin(60) > cabin(0)); assert.equal(cabin(1e6), 1.6);
for (const c of [1, 1.3, 1.6]) { assert.equal(after('acid', c), c); assert.equal(after('salt', c), c); assert.ok(after('base', c) <= 0.1); }
assert.ok(!all({ acid: { into: 1, out: 1 } })); assert.ok(all({ acid: { into: 1, out: 1 }, salt: { into: 1, out: 1 }, base: { into: 1, out: 0.1 } }));
// every badge has a page
for (const n of [...Object.values(AIR_NOTES), ...Object.values(RESULT)]) if (n.fact) assert.ok((pages as Record<string, unknown>)[n.fact], `no page for ${n.fact}`);
assert.equal(RESULT.base.fact, 'co2Base'); assert.equal(RESULT.salt.fact, undefined);
// before the tests nothing tells the student which jar is right
const jars = JARS.map((j) => j.id), nears = ['meter', 'hook', ...jars, null] as const;
const early = [AIR_NOTES.meter.text, AIR_NOTES.alarm.text, AIR_NOTES.jars.text, AIR_PROBLEMS.meter, AIR_PROBLEMS.alarm, AIR_PROBLEMS.jars, ...Object.values(AIR_SAY), ...(AIR_HINTS.jars ?? [])];
for (const step of ['meter', 'jars'] as AirStep[]) for (const hose of ['hook', 'hand', ...jars] as Hose[]) for (const near of nears) for (const run of [false, true]) early.push(airTip({ step, next: false, hose, run, near, tests: {} }));
for (const t of early) { assert.ok(t.length > 5); assert.doesNotMatch(t, /calcium|milky|(only|use|choose|take) (the|a) base/i, t); }
assert.match(airTip({ step: 'jars', next: false, hose: 'acid', run: false, near: 'acid', tests: {} }), /Press Q/);
assert.match(airTip({ step: 'jars', next: false, hose: 'acid' as JarId, run: false, near: 'acid', tests: { acid: { into: 1, out: 1 } } }), /take the hose out/);
console.log('PASS: the air, the three jars, the badges and the hints.');
