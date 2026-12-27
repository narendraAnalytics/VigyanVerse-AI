// Lunar Mission, job 2: the air and the words. Run: npx tsx scripts/check-moon-air.ts
import assert from 'node:assert/strict';
import pages from '../src/components/cell-rescue/ncert-pages.json';
import { after, AIR_HINTS, AIR_NOTES, AIR_PROBLEMS, AIR_SAY, AIR_STEPS, airTip, all, BLOW, blown, dipped, FILTERS, JARS, litmus, NO_HELP, noHelp, RACK, RESULT, rise, shuffled, sure, unsure, USUAL, type AirStep, type Blow, type Hose, type JarId } from '../src/lib/moon-air';

assert.ok(rise(1, 60) > 1); assert.equal(rise(1, 1e6), 1.6); assert.equal(rise(1.7, 1), 1.7);
for (const c of [1, 1.3, 1.6]) { assert.equal(after('acid', c), c); assert.equal(after('salt', c), c); assert.ok(after('base', c) <= 0.1); }
assert.ok(!all({ acid: { into: 1, out: 1 } })); assert.ok(all({ acid: { into: 1, out: 1 }, salt: { into: 1, out: 1 }, base: { into: 1, out: 0.1 } }));
// every badge has a page
for (const n of [...Object.values(AIR_NOTES), ...Object.values(RESULT), ...Object.values(NO_HELP), noHelp('acid', 'A'), noHelp('salt', 'A'), ...Object.values(AIR_HINTS).flat()]) if (n.fact) assert.ok((pages as Record<string, unknown>)[n.fact], `no page for ${n.fact}`);
assert.equal(RESULT.base.fact, 'co2Base'); assert.equal(RESULT.salt.fact, undefined);
// before the tests nothing tells the student which jar is right
const jars = JARS.map((j) => j.id), nears = ['meter', 'hook', ...jars, null] as const;
const early = [AIR_NOTES.meter.text, AIR_NOTES.alarm.text, AIR_NOTES.jars.text, AIR_PROBLEMS.meter, AIR_PROBLEMS.alarm, AIR_PROBLEMS.jars, ...Object.values(AIR_SAY), ...(AIR_HINTS.jars ?? []).map((h) => h.text)];
for (const step of ['meter', 'jars'] as AirStep[]) for (const hose of ['hook', 'hand', ...jars] as Hose[]) for (const near of nears) for (const run of [false, true]) early.push(airTip({ step, next: false, hose, run, near, tests: {} }));
for (const t of early) { assert.ok(t.length > 5); assert.doesNotMatch(t, /calcium|milky|(only|use|choose|take) (the|a) base/i, t); }
assert.match(airTip({ step: 'jars', next: false, hose: 'acid', run: false, near: 'acid', tests: {} }), /Press Q/);
assert.match(airTip({ step: 'jars', next: false, hose: 'acid' as JarId, run: false, near: 'acid', tests: { acid: { into: 1, out: 1 } } }), /take the hose out/);
// every step has a note, a problem and a tip
for (const s of AIR_STEPS) { assert.ok(AIR_NOTES[s].text && AIR_PROBLEMS[s]); }
// the fan: a wrong filter changes nothing; a base cleans the air, is used up, and then the air gets worse
for (const from of [1, 1.3, 1.6]) {
  const no = blown('nothing', 3, from); assert.equal(no.co2, from); assert.equal(no.out, from); assert.equal(no.left, null);
  for (const kind of ['works', 'again'] as Blow[]) { const a = blown(kind, 0, from), z = blown(kind, BLOW[kind], from); assert.equal(a.co2, from); assert.ok(a.out <= 0.1); assert.ok(Math.abs(z.co2 - USUAL) < 1e-9); assert.ok(z.left! > 0.4); }
}
{ let left = 1; for (let t = 0; t <= BLOW.spent; t += 0.1) { const b = blown('spent', t, USUAL); assert.ok(b.left! <= left && b.out <= b.co2 + 1e-9); left = b.left!; } const z = blown('spent', BLOW.spent, USUAL); assert.equal(z.left, 0); assert.ok(z.co2 > 0.8); assert.ok(Math.abs(z.out - z.co2) < 1e-9); }
assert.equal(blown('works', BLOW.works, 1).left, blown('spent', 0, USUAL).left, 'the base goes on from where it was');
// litmus paper, and when a student has seen enough
assert.deepEqual(jars.map((k) => [litmus(k, 'red'), litmus(k, 'blue')]), [['red', 'red'], ['red', 'blue'], ['blue', 'blue']]);
assert.ok(!sure('base') && !sure('base', { blue: true }) && sure('base', { red: true })); assert.ok(!sure('acid', { red: true }) && sure('acid', { blue: true })); assert.ok(!sure('salt', { red: true }) && sure('salt', { red: true, blue: true }));
// the new filters: always all three, and the base never where its jar stood
for (let i = 0; i < 40; i++) { const o = shuffled(); assert.deepEqual([...o].sort(), [...jars].sort()); assert.notEqual(o[2], 'base'); }
assert.deepEqual([...RACK].sort(), [...jars].sort());
// in the last two tasks nothing on the screen names the right filter
const late = [AIR_NOTES.fit.text, AIR_NOTES.proof.text, AIR_PROBLEMS.fit, AIR_PROBLEMS.proof, ...(AIR_HINTS.fit ?? []).map((h) => h.text), ...(AIR_HINTS.proof ?? []).map((h) => h.text), unsure('A').text, ...jars.flatMap((k) => [dipped(k, 'red', 'B').text, dipped(k, 'blue', 'B').text])];
for (const step of ['fit', 'proof'] as AirStep[]) for (const near of ['filter', 'slot', 'beaker', null] as const) for (const hold of [false, true]) for (const slot of [false, true]) for (const tried of [false, true]) for (const tested of [0, 6]) for (const fresh of [false, true]) late.push(airTip({ step, next: false, hose: 'hook', run: false, near, tests: {}, hold, slot, tried, tested, fresh }));
for (const t of late) { assert.ok(t.length > 5); assert.doesNotMatch(t, new RegExp(`${FILTERS.base}|lithium|hydroxide|(acid|base|salt) is in|holds (an acid|a salt|the base)`, 'i'), t); }
console.log('PASS: the air, the three jars, the filters, the litmus paper, the badges and the hints.');
