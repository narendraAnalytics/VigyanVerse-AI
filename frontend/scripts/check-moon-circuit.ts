// Checks for src/lib/moon-circuit.ts and the words of the Moon jobs. Run from frontend/:
//   ../backend/node_modules/.bin/tsx scripts/check-moon-circuit.ts
import assert from 'node:assert/strict';
import { loops, MACHINES, shapeOf, solve, VOLTS, type MachineId, type Socket, type Wire } from '../src/lib/moon-circuit';
import { explain, tipFor } from '../src/lib/moon-power';

const three: MachineId[] = ['lamp', 'heater', 'radio'], four: MachineId[] = [...three, 'pump'];
const w = (...p: [Socket, Socket][]): Wire[] => p.map(([a, b], id) => ({ id, a, b }));
const near = (a: number, b: number, e = 0.15) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const get = (s: ReturnType<typeof solve>, id: MachineId) => s.machines.find((m) => m.id === id)!;

// one line: the same current everywhere, and the volts add up to 120
const line = w(['+', 'lamp.a'], ['lamp.b', 'heater.a'], ['heater.b', 'radio.a'], ['radio.b', '-']);
let s = solve(line, three);
assert.equal(shapeOf(s), 'line');
const R = three.map((id) => VOLTS / MACHINES.find((m) => m.id === id)!.amps), I = VOLTS / R.reduce((a, b) => a + b);
three.forEach((id, i) => { near(get(s, id).amps, I, 0.01); near(get(s, id).volts, I * R[i]); });
near(s.machines.reduce((a, m) => a + m.volts, 0), VOLTS); near(s.total, I, 0.01);
Object.values(s.wires).forEach((i) => near(Math.abs(i), I, 0.01));
// any order and any side is still one line
assert.equal(shapeOf(solve(w(['+', 'radio.b'], ['radio.a', 'lamp.b'], ['heater.a', 'lamp.a'], ['heater.b', '-']), three)), 'line');
// one machine fails: nothing works
s = solve(line, three, 'radio');
assert.ok(s.machines.every((m) => m.amps === 0)); assert.equal(get(s, 'radio').why, 'broken'); near(s.total, 0, 0.001);

// side by side, as a star from the power box
const star = w(...three.flatMap((m): [Socket, Socket][] => [['+', `${m}.a`], [`${m}.b`, '-']]));
s = solve(star, three);
assert.equal(shapeOf(s), 'side'); near(s.total, 8, 0.02); three.forEach((id) => near(get(s, id).volts, VOLTS));
s = solve(star, three, 'radio');
near(get(s, 'lamp').volts, VOLTS); near(get(s, 'heater').volts, VOLTS); near(s.total, 6, 0.02);
// side by side, passed on from machine to machine (also when one machine is turned round)
const rungs = w(['+', 'lamp.a'], ['lamp.a', 'heater.b'], ['heater.b', 'radio.a'], ['-', 'lamp.b'], ['lamp.b', 'heater.a'], ['heater.a', 'radio.b']);
s = solve(rungs, three);
assert.equal(shapeOf(s), 'side'); near(Math.abs(s.wires[0]), 8, 0.02); near(Math.abs(s.wires[1]), 7, 0.02); near(Math.abs(s.wires[2]), 2, 0.02);
assert.equal(shapeOf(solve(rungs, four)), 'open'); // the pump is not joined yet
assert.equal(shapeOf(solve([...rungs, { id: 9, a: 'pump.a', b: 'radio.a' }, { id: 10, a: 'pump.b', b: 'radio.b' }], four)), 'side');
// the pump put in line with the radio: both get less
s = solve([...star.filter((x) => x.id !== 5), { id: 9, a: 'radio.b', b: 'pump.a' }, { id: 10, a: 'pump.b', b: '-' }], four);
assert.equal(shapeOf(s), 'mixed'); assert.ok(get(s, 'pump').volts < 60 && get(s, 'radio').volts < 80); near(get(s, 'lamp').volts, VOLTS);

// mistakes
assert.equal(shapeOf(solve(w(['+', '-']), three)), 'short');
assert.equal(shapeOf(solve([...star, { id: 9, a: 'lamp.a', b: 'lamp.b' }], three)), 'short');
assert.equal(shapeOf(solve([], three)), 'open');
assert.equal(shapeOf(solve(line.slice(0, 3), three)), 'open');
s = solve([...line, { id: 9, a: 'radio.a', b: 'radio.b' }], three);
assert.equal(get(s, 'radio').why, 'bypass'); near(get(s, 'lamp').volts + get(s, 'heater').volts, VOLTS);
// both sides of the pump on −: nothing, and not "weak"
assert.equal(get(solve([...star, { id: 9, a: 'pump.a', b: 'lamp.b' }, { id: 10, a: 'pump.b', b: '-' }], four), 'pump').why, 'bypass');
assert.ok(solve(w(['lamp.a', 'heater.a'], ['lamp.b', 'heater.b']), three).machines.every((m) => m.amps === 0)); // a ring without the power box

// an empty + or − is named first, also when a machine's own sides are joined (the owner's circuit, 2026-12-26)
const tangle = w(['-', 'lamp.a'], ['-', 'lamp.b'], ['-', 'heater.a'], ['lamp.a', 'heater.b'], ['heater.a', 'radio.a'], ['heater.b', 'radio.b']), said = (x: Wire[]) => explain(solve(x, three), 'full', x).text;
assert.match(said(tangle), /^Nothing is plugged into \+/); assert.deepEqual(loops(tangle, three), three);
assert.match(said(w(['+', 'lamp.a'])), /^Nothing is plugged into −/); assert.match(said(w(['lamp.b', 'heater.a'])), /power box/);
assert.match(said([...line, { id: 9, a: 'radio.a', b: 'radio.b' }]), /^The radio gets nothing/); assert.deepEqual(loops([...line, { id: 9, a: 'radio.a', b: 'radio.b' }], three), ['radio']);
// a short circuit always comes with the safety line
assert.match(said(w(['+', '-'])), /short circuit\. At home, never touch bare wires or sockets\.$/);
// Test 2 starts with the old cables in: the hint says so, power on or off, until a cable changes
const tip = (x: object) => tipFor({ step: 'full', far: false, on: false, carry: false, near: true, same: false, wires: 4, old: true, ...x });
for (const on of [true, false]) assert.match(tip({ on }), /^Test 2 has started\. Click Clear cables/);
assert.doesNotMatch(tip({ old: false }), /Test 2/); assert.doesNotMatch(tip({ carry: true }), /Test 2/);
// right circuits have no red dots; in a short circuit only the machine with a cable straight across it has them
for (const x of [line, star, rungs]) assert.deepEqual(loops(x, three), []);
assert.deepEqual(loops([...star, { id: 9, a: 'lamp.a', b: 'lamp.b' }], three), ['lamp']); assert.deepEqual(loops([...star, { id: 9, a: '+', b: '-' }], three), []);

// every possible set of 4 cables gives real numbers, never more than 120 V
const sockets: Socket[] = ['+', '-', ...three.flatMap((m): Socket[] => [`${m}.a`, `${m}.b`])], pairs = sockets.flatMap((a, i) => sockets.slice(i + 1).map((b): [Socket, Socket] => [a, b]));
let n = 0;
for (let a = 0; a < pairs.length; a++) for (let b = a + 1; b < pairs.length; b++) for (let c = b + 1; c < pairs.length; c++) for (let d = c + 1; d < pairs.length; d++) {
  const r = solve(w(pairs[a], pairs[b], pairs[c], pairs[d]), three);
  n++; assert.ok(Number.isFinite(r.total) && r.machines.every((m) => m.volts >= 0 && m.volts < VOLTS + 0.1));
  near(r.machines.reduce((x, m) => x + m.volts * m.amps, 0), r.total * VOLTS, 2); // the power that goes in comes out
}
console.log(`PASS: line ${R.map((x) => Math.round(x * I)).join(' / ')} V, and ${n} other circuits.`);
