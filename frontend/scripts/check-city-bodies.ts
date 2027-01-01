// Clean City Mission: nobody walks through anybody, everything can still be reached, and the feet stay on the ground.
// Run from frontend/:  ../backend/node_modules/.bin/tsx scripts/check-city-bodies.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BAG, BODY, Crowd, NIGHT_END, NIGHT_GAP, nightPath, nightSpot, push, thingsAt, type Round } from '../src/components/civic/city/crowd';
import { Shop } from '../src/components/civic/city/shop';
import { BIN_Z, CART, DRAIN, FRONT, NEAR, SHOP, STANDS, type Block } from '../src/components/civic/city/lane';
import { HOLDS, TOOLS, bendAt, hold, wield } from '../src/components/civic/city/grip';
import { Person, type Pose } from '../src/components/civic/city/person';
import { LITTER, WHY, type FixId, type Why } from '../src/lib/city-store';
import type { Paints } from '../src/components/civic/city/paint';
import { readFileSync } from 'node:fs';

// the blocks are read from lane.ts itself: a Lane needs a browser
const src = readFileSync('src/components/civic/city/lane.ts', 'utf8'), list = src.slice(src.indexOf('readonly blocks: Block[] = [') + 27, src.indexOf('];', src.indexOf('readonly blocks')) + 1);
const blocks = new Function('CART', 'BIN_Z', 'DRAIN', `return ${list}`)(CART, BIN_Z, DRAIN) as Block[]; assert.ok(blocks.length >= 10);
const still: Round[] = [...STANDS], ME = 0.32;
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const inBlock = (x: number, z: number, r: number) => blocks.some((b) => Math.abs(x - b.x) < b.w / 2 + r - 1e-3 && Math.abs(z - b.z) < b.d / 2 + r - 1e-3);

// 1. six minutes in the lane, the boy runs about, stands still, and gets in the way on purpose
{
  const c = new Crowd(5), me = { x: -7.4, z: 1.6 }; let gap = 9, goal = { x: 0, z: 1 }, hold = 0, laps = 0; const last = c.all.map((w) => w.x), stuck = c.all.map(() => 0); let worst = 0, visits = 0; const way = c.all.map((w) => w.way);
  const litter = LITTER.map((l) => ({ x: l.at[0], z: l.at[1], r: 0.24 }));
  for (let t = 0; t < 360; t += 1 / 30) {
    hold -= 1 / 30; const d = Math.hypot(goal.x - me.x, goal.z - me.z); if (hold < 0 && (d < 0.4 || rnd() < 0.005)) { const w = c.all[Math.floor(rnd() * 5)]; goal = rnd() < 0.4 ? { x: w.x + w.dir * 2, z: w.z } : { x: rnd() * 46 - 23, z: rnd() * 9 - 4.2 }; hold = rnd() < 0.3 ? 3 : 0; }
    c.update(1 / 30, { ...me, r: ME }, blocks, [...still, ...litter]);
    if (hold <= 0 && d > 0.3) { me.x += ((goal.x - me.x) / d) * 0.2; me.z += ((goal.z - me.z) / d) * 0.2; push(me, ME, blocks, [...still, ...c.all.filter((w) => w.here).map((w) => ({ x: w.x, z: w.z, r: BODY }))]); me.z = Math.min(NEAR + 0.7, Math.max(FRONT + 0.55, me.z)); }
    c.all.forEach((w, i) => { if (!w.here) { laps++; last[i] = w.x; return; } if (w.way === 'counter' && way[i] !== 'counter') visits++; way[i] = w.way; if (w.shop >= 0 && w.way === 'counter') { stuck[i] = 0; if (w.t > 14) c.leave(w); } gap = Math.min(gap, Math.hypot(w.x - me.x, w.z - me.z) - ME - BODY); for (const o of c.all) if (o !== w && o.here) gap = Math.min(gap, Math.hypot(w.x - o.x, w.z - o.z) - 2 * BODY); for (const s of [...still, ...litter]) gap = Math.min(gap, Math.hypot(w.x - s.x, w.z - s.z) - s.r - BODY); assert.ok(!inBlock(w.x, w.z, BODY), `a neighbour stands in a thing at ${w.x}, ${w.z}`); if (Math.abs(w.x - last[i]) > 0.5 || (w.shop >= 0 && Math.abs(w.vz) > 0.1)) { last[i] = w.x; stuck[i] = 0; } else worst = Math.max(worst, (stuck[i] += 1 / 30)); });
  }
  console.log('lane: smallest gap', gap.toFixed(3), 'm; longest wait', worst.toFixed(1), 's; walks through the lane', laps, '; at the counter', visits); assert.ok(visits > 6, 'nobody shops'); assert.ok(gap > -0.06, 'two bodies overlap'); assert.ok(worst < 12, 'a neighbour is stuck'); assert.ok(laps > 8);
}
// 2. the night film, for every mix of visitors who go on and visitors who turn back
{
  let low = 9, at = ''; for (let mask = 0; mask < 64; mask++) for (let t = 0; t < NIGHT_GAP * 6 + NIGHT_END; t += 0.02) { const on: { i: number; x: number; z: number }[] = []; for (let i = 0; i < 6; i++) { const q = t - i * NIGHT_GAP; if (q >= 0 && q < NIGHT_END) on.push({ i, ...nightPath(i, !!(mask & (1 << i)), q) }); } for (const a of on) { const boy = Math.hypot(a.x + 15.4, a.z - 3.4); if (boy < low) { low = boy; at = `boy and ${a.i}`; } for (const b of on) if (a.i < b.i) { const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < low) { low = d; at = `${a.i} and ${b.i}, mask ${mask}, t ${t.toFixed(2)}`; } } } }
  console.log('night: nearest', low.toFixed(2), 'm between', at); assert.ok(low >= 0.62, 'night visitors merge');
}
// 3. every piece of litter and every tool can be reached
{
  const eng = readFileSync('src/components/civic/city/engine.ts', 'utf8'), tools = [...eng.match(/TOOL_AT[^=]*= \{(.*?)\};/)![1].matchAll(/(\w+): \[([-\d.]+), ([-\d.]+)\]/g)].map((m) => ({ name: m[1], x: +m[2], z: +m[3], far: 1.5 }));
  for (const g of [...LITTER.map((l) => ({ name: l.name, x: l.at[0], z: l.at[1], far: 1.25 })), ...tools]) { let best = 9; for (let a = 0; a < 6.28; a += 0.2) for (let r = 0; r < g.far; r += 0.1) { const p = { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r }; if (p.z < FRONT + 0.78 || p.z > NEAR + 0.7) continue; const q = { ...p }; push(q, ME, blocks, still); if (Math.hypot(q.x - p.x, q.z - p.z) < 1e-6) best = Math.min(best, r); } assert.ok(best < g.far - 0.15, `${g.name} cannot be reached`); }
  console.log('reach: all litter and tools');
}
// 4. the feet: they never sink, one of them always carries (walking), and the one that carries does not slide
for (const [tall, shorts] of [[1.58, true], [1.75, false]] as const) for (const speed of [0, 1.2, 4.5, 7]) {
  const p = new Person({ toy: new THREE.MeshStandardMaterial() } as unknown as Paints, { shirt: '#fff', legs: '#fff', tall, shorts }, null as unknown as THREE.Texture), mesh = p.root.children[0] as THREE.SkinnedMesh, sole = [9, 12].map((i) => mesh.skeleton.bones[i]), v = new THREE.Vector3(); let low = 9, slide = 0, n = 0, high = 0; const was = [0, 0], wasY = [9, 9], floor = 0.0805 * (tall / 1.55) + 0.0002;
  for (let t = 0; t < 4; t += 1 / 60) { p.update(1 / 60, speed); p.root.updateMatrixWorld(true); const y = sole.map((b) => b.getWorldPosition(v).y); low = Math.min(low, ...y); const z = sole.map((b) => b.getWorldPosition(v).z), k = y[0] < y[1] ? 0 : 1; if (t > 1 && y[k] < floor && wasY[k] < floor) { high = Math.max(high, y[k]); slide += Math.abs(speed + (z[k] - was[k]) * 60); n++; } was[0] = z[0]; was[1] = z[1]; wasY[0] = y[0]; wasY[1] = y[1]; }
  console.log(`feet: ${tall} m at ${speed} m/s, ankle ${low.toFixed(3)} to ${high.toFixed(3)}, slides ${(slide / n).toFixed(2)} m/s`); assert.ok(low > 0.07 * (tall / 1.55), 'a foot sinks'); assert.ok(slide / n < Math.max(0.05, speed * 0.2), 'the feet slide');
}
// 5. nothing hovers: both hands are on whatever is lifted, carried, put down, scrubbed or pulled with
{
  const boy = () => new Person({ toy: new THREE.MeshStandardMaterial() } as unknown as Paints, { shirt: '#fff', legs: '#fff', tall: 1.58, shorts: true }, null as unknown as THREE.Texture), v = new THREE.Vector3(), O = new THREE.Vector3();
  const gap = (p: Person, pose: Pose, bend: number, set: () => void) => { p.pose = pose; p.bend = bend; p.grip = 1; for (let i = 0; i < 90; i++) { set(); p.update(1 / 30, 0); } p.root.updateMatrixWorld(true); const m = p.root.children[0] as THREE.SkinnedMesh; return Math.max(...[4, 6].map((b, i) => m.skeleton.bones[b].localToWorld(v.set(0, -0.28, 0)).distanceTo(p.reach[i]))); };
  const say: string[] = []; let worst = 0; const note = (name: string, g: number) => { worst = Math.max(worst, g); say.push(`${name} ${(g * 100).toFixed(0)}`); };
  for (const [id, h] of Object.entries(HOLDS)) for (const k of [0, 0.5, 1]) { const p = boy(), g = new THREE.Group(); note(`${id} ${k}`, gap(p, 'carry', bendAt(h, k), () => { hold(g, h, k, O, 0); g.updateMatrixWorld(true); h.hands(k).forEach((q, i) => g.localToWorld(p.reach[i].set(...q))); })); }
  const w = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), left: new THREE.Vector3(), right: new THREE.Vector3() };
  for (const [name, pose, turn, x, y, z] of [['brush low', 'scrub', 0.42, 0, 0.25, 0.91], ['brush middle', 'scrub', 0.42, 0, 1.35, 0.91], ['brush high', 'scrub', 0.42, 0, 2.45, 0.91], ['hook in the drain', 'pull', 0.42, 0, 0.05, 1], ['hook carries', 'carry', 0, 0, 0.62, 0.95], ['hook over the cart', 'carry', 0, 0, 1.08, 1.3]] as const) { const p = boy(); p.root.rotation.y = turn; const tip = new THREE.Vector3(x, y, z); note(name, gap(p, pose, TOOLS[name.startsWith('b') ? 'brush' : 'hook'].bend(y), () => { wield(TOOLS[name.startsWith('b') ? 'brush' : 'hook'], O, tip, w); p.reach[0].copy(w.left); p.reach[1].copy(w.right); })); assert.ok(w.right.distanceTo(tip) <= TOOLS[name.startsWith('b') ? 'brush' : 'hook'].long + 1e-6); }
  console.log('hands: gap in cm:', say.join(', ')); assert.ok(worst < 0.06, 'a hand does not reach what it holds');
}
// 6. the bags of the night: with every choice of three things, no bag lies in a thing, on another bag or where the visitors walk
{
  const eng = readFileSync('src/components/civic/city/engine.ts', 'utf8'), night = [...eng.match(/const NIGHT: Why\[\] = \[(.*?)\]/)![1].matchAll(/'(\w+)'/g)].map((m) => m[1] as Why), all: FixId[] = ['fine', 'lamp', 'bigbin', 'times', 'garden']; let n = 0; assert.equal(night.length, 6);
  // every choice of three, and the second night: what did not help stays in the corner beside two that do
  const sets: FixId[][] = []; for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 5; c++) sets.push([all[a], all[b], all[c]]); const good: FixId[] = ['lamp', 'times', 'garden']; for (const g of good) sets.push(['fine', 'bigbin', ...good.filter((q) => q !== g)]);
  for (const w of ['dark', 'truck', 'ugly']) assert.ok(night.filter((q) => q === w).length > 1, `${w}: the big bin alone must not win`);
  for (const placed of sets) {
    const things = thingsAt(placed), bags: { x: number; z: number }[] = []; let full = !placed.includes('bigbin');
    night.forEach((w, i) => { if (placed.includes(WHY[w].by)) return; if (!full) { full = true; return; } const s = nightSpot(i, things, bags), name = `${placed.join(' + ')}, bag ${i}`; for (const t of things) assert.ok(Math.abs(s.x - t.x) >= t.w / 2 + BAG - 1e-6 || Math.abs(s.z - t.z) >= t.d / 2 + BAG - 1e-6, `${name} lies in a thing`); for (const o of bags) assert.ok(Math.hypot(s.x - o.x, s.z - o.z) > BAG * 2 - 0.03, `${name} lies on a bag`); assert.ok(s.z + BAG <= -2.7 - BODY + 0.05, `${name} lies in the way`); bags.push(s); n++; });
  }
  console.log('bags of the night:', n, 'checked');
}
// 7. the general store: people come, are served and go; hands hold what they carry; the shopkeeper stays in the room behind the counter
{
  const paints = { toy: new THREE.MeshStandardMaterial() } as unknown as Paints, scene = new THREE.Scene(), who = (tall: number, more = {}) => { const p = new Person(paints, { shirt: '#fff', legs: '#fff', tall, ...more }, null as unknown as THREE.Texture); scene.add(p.root); return p; };
  const c = new Crowd(5), people = [1.76, 1.61, 1.75, 1.4, 1.68, 1.62].map((t) => who(t)), keeper = who(1.74), shop = new Shop(paints, scene, keeper, c, people), v = new THREE.Vector3(), q = new THREE.Vector3(); let full = 0, far = 0, jump = 0, longest = 0; const bags = scene.children.filter((g) => g instanceof THREE.Group && !people.some((p) => p.root === g) && g !== keeper.root), was = bags.map((b) => b.position.clone()), seen = bags.map(() => false), stay = bags.map(() => 0), dt = 1 / 30;
  for (let t = 0; t < 240; t += dt) {
    c.update(dt, { x: -12, z: 3, r: ME }, blocks, still); shop.act(dt); c.all.forEach((w, i) => { const p = people[i]; p.root.position.set(w.x, w.y, w.z); const s = Math.hypot(w.v, w.vz); if (s > 0.12) p.face(w.dir * w.v, w.vz, dt, w.shop < 0 ? 7 : 4); p.update(dt, s); }); shop.place(); scene.updateMatrixWorld(true);
    const k = keeper.root.position; assert.ok(k.x > SHOP.x - SHOP.w / 2 + 0.25 && k.x < SHOP.x + SHOP.w / 2 - 0.25 && k.z <= SHOP.desk + 1e-6 && k.z >= SHOP.shelf - 1e-6, `the shopkeeper leaves his room: ${k.x}, ${k.z}`);
    bags.forEach((b, i) => { const w = c.all[i]; if (b.visible && seen[i] && t > 0.5 && w.shop >= 0) jump = Math.max(jump, b.position.distanceTo(was[i])); was[i].copy(b.position); seen[i] = b.visible; stay[i] = w.way === 'counter' && w.shop >= 0 ? stay[i] + dt : 0; longest = Math.max(longest, stay[i]); if (b.visible) { people[i].hand.getWorldPosition(v); const held = v.distanceTo(b.position), lies = w.shop >= 0 ? q.set(SHOP.slots[w.shop] + SHOP.bag.dx, SHOP.bag.y + 0.35, SHOP.bag.z).distanceTo(b.position) : 9; far = Math.max(far, Math.min(held, lies)); } });
    full = c.all.filter((w) => w.here && w.bag === 2).length;
  }
  console.log('shop: served', shop.sold, '; full bags now in the lane', full, '; a bag moves at most', (jump * 100).toFixed(0), 'cm in a picture; hovers at most', (far * 100).toFixed(0), 'cm; longest stay', longest.toFixed(0), 's'); assert.ok(shop.sold >= 8, 'too few customers'); assert.ok(far < 0.06, 'a bag hovers'); assert.ok(jump < 0.16, 'a bag jumps'); assert.ok(longest < 38, 'a customer waits too long');
}
console.log('ok');
