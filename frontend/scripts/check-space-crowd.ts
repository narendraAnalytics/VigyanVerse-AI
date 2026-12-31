// Respect Their Space: the crowd copies what the player does, every part can be won, and nobody stands inside anybody.
// Run from frontend/ (parts can run side by side):  ../backend/node_modules/.bin/tsx scripts/check-space-crowd.ts [22 | 34 | lake]
import assert from 'node:assert/strict';
import { CAR, CarMob, Chain, GateMob, LADY, R, STAND, outOfCar, toCar, type One } from '../src/components/civic/space/mob';
import { FRIENDS, DOOR } from '../src/components/civic/space/places';
const DT = 1 / 30, gap = (all: One[]) => { let g = 9; for (const a of all) for (const b of all) if (a !== b) g = Math.min(g, Math.hypot(a.x - b.x, a.z - b.z) - R * 2); return g; };
const PART = process.argv[2]; for (const n of [22, 34]) { if (PART && PART !== String(n)) continue;
  // 1. a player who steps back and asks: the car can go. One who only shouts at the window, or does nothing: it never can.
  const run = (style: 'good' | 'half' | 'shout' | 'idle') => {
    const m = new CarMob(n), me = { x: CAR.x + 0.6, z: CAR.z + 2.45, r: 0.3 }; let t = 0, worst = 9, next = 1, i = 0;
    const round: [number, number][] = [[0.6, 2.75], [3.6, 2.6], [5, 0], [3.9, -2.9], [0, -3], [-3, -3], [0, -3], [3.9, -2.9], [5, 0], [3.6, 2.7], [-0.5, 2.9], [-3.4, 2.7]];
    for (; t < 150; t += DT) {
      if (style === 'half' && m.came) { me.x = CAR.x + 5; me.z = CAR.z + 2.6; } else if (style === 'good' || style === 'half') { const [x, z] = round[i % round.length], dx = CAR.x + x - me.x, dz = CAR.z + z - me.z, d = Math.hypot(dx, dz); if (d > 0.2) { me.x += (dx / d) * 2.6 * DT; me.z += (dz / d) * 2.6 * DT; outOfCar(me, 0.3); } if (t > next && toCar(me.x, me.z) > STAND) { m.call(me); next = t + 1.5; if (d < 0.6) i++; } }
      else { me.x = CAR.x + 0.6; me.z = CAR.z + 1.3; if (style === 'shout' && t > next) { m.call(me); next = t + 1.5; } }
      m.update(DT, me, true); worst = Math.min(worst, gap(m.all)); for (const o of m.all) assert.ok(toCar(o.x, o.z) > R - 0.02, 'somebody stands in the car'); if (m.free) break;
    }
    return { t, worst, free: m.free, away: m.away };
  };
  const half = run('half'); console.log(`car, ${n} people: he begins, then the police clears the rest: free after ${half.t.toFixed(0)} s, closest ${half.worst.toFixed(2)} m`); assert.ok(half.free && half.worst > -0.16, 'the police leaves somebody behind');
  const good = run('good'), shout = run('shout'), idle = run('idle'); console.log(`car, ${n} people: free after ${good.t.toFixed(0)} s, closest ${good.worst.toFixed(2)} m; shouting at the window ${shout.free ? 'WORKS' : 'moves nobody'} (${shout.away.toFixed(2)}); doing nothing ${idle.free ? 'WORKS' : 'moves nobody'}`);
  assert.ok(good.free && good.t > 15 && good.t < 110); assert.ok(!shout.free && !idle.free); assert.ok(good.worst > -0.16, 'two bodies overlap');
  // 2. the gate: holding lifts her, letting go lets the crowd come again, afterwards everybody gets in
  const g = new GateMob(n), me = { x: 0.1, z: LADY.z + 1.25, r: 0.3 }; let up = 0, calm = 0, let2 = false, worst = 9; for (let t = 0; t < 4; t += DT) g.update(DT, me, false); g.fallen = true;
  for (let t = 0; t < 3; t += DT) if (g.update(DT, me, t < 2.6) === 'let') let2 = true; assert.ok(g.lift < 1);
  for (let t = 0; t < 30 && !g.done; t += DT) { const r = g.update(DT, me, !g.guarded, g.guarded); if (r === 'calm') { calm = t; me.x = LADY.x + 0.5; me.z = LADY.z - 0.28; } up = t; worst = Math.min(worst, gap(g.all)); if (r === 'up') break; } assert.ok(calm > 0 && g.chain.length === 2 && g.all.filter((o) => o.hold).length > n * 0.6, 'the people do not stay where they are'); assert.ok(Math.abs(g.chain[1].x - g.chain[0].x - 1.24) < 0.2 && Math.abs(g.chain[1].z - g.chain[0].z) < 0.2, 'the two never reach each other'); assert.ok(!g.all.some((o) => !g.chain.includes(o) && Math.hypot(o.x - LADY.x, o.z - LADY.z - 0.88) < 0.42), 'somebody stands between their hands'); const edge = g.all.filter((o) => o.hold && Math.abs(o.z + 134.2) < 0.18).length; assert.ok(edge <= n * 0.09, `${edge} people stop on the edge of the footpath`); assert.ok(g.done, 'she never gets up'); me.z = -146; me.x = 2; let t = 0; for (; t < 120 && g.all.some((o) => !o.in); t += DT) { g.update(DT, me, false); worst = Math.min(worst, gap(g.all)); }
  console.log(`gate, ${n} people: still after ${calm.toFixed(1)} s, up after ${up.toFixed(1)} s${let2 ? ', letting go is noticed' : ''}, all inside after ${t.toFixed(0)} s, closest ${worst.toFixed(2)} m`); assert.ok(g.all.every((o) => o.in), 'somebody is stuck at the gate'); assert.ok(worst > -0.2);
}
// 3. the address: a player at walking speed stops the chain; without him the door fills up
if (!PART || PART === 'lake') {
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, res: number[] = [];
  for (let k = 0; k < 60; k++) { const c = new Chain(FRIENDS, DOOR, rnd), me = { x: 0, z: 4 }; c.send(0, 4, 2); let talk = 0, t = 0; for (; t < 200 && !c.over; t += DT) { const on = c.friends.map((f, i) => ({ f, i, d: Math.hypot(f.x - me.x, f.z - me.z) })).filter((q) => q.f.state === 'ring').sort((a, b) => a.d - b.d)[0]; let busy = -1; if (on) { if (on.d > 1) { me.x += ((on.f.x - me.x) / on.d) * 3 * DT; me.z += ((on.f.z - me.z) / on.d) * 3 * DT; talk = 0; } else { busy = on.i; talk += DT; if (talk > 1.3) { c.stop(on.i); talk = 0; } } } c.update(DT, busy); } res.push(c.came); }
  const alone = new Chain(FRIENDS, DOOR, rnd); alone.send(0, 4, 2); for (let t = 0; t < 45; t += DT) alone.update(DT); res.sort((a, b) => a - b); console.log(`address: ${res[0]} to ${res[59]} people at the door with a quick player (half of the rounds: ${res[30]} or fewer), ${alone.came} after 45 s without him`); assert.ok(res[30] <= 4 && res[59] < 14 && alone.came > 14);
}
console.log('PASS');
