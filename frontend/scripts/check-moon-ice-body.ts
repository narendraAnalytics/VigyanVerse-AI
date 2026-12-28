// Lunar Mission, mission 3: the suit never goes into a stand of the ice yard. The real engine walks here without graphics, and every piece of
// the suit is measured against what is really drawn. Run: npx tsx scripts/check-moon-ice-body.ts [mirrors | wheels | small]  (the parts can run side by side)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, dataset: {}, clientWidth: 1280, clientHeight: 720, getContext: () => ctx, addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {}, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) });
const none = { addEventListener() {}, removeEventListener() {} }, g = globalThis as unknown as Record<string, unknown>;
Object.assign(g, { document: { ...none, createElement: el, createElementNS: el }, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0, Audio: class { paused = true; currentTime = 0; addEventListener() {} removeEventListener() {} removeAttribute() {} load() {} pause() {} play() { return Promise.resolve(); } }, cancelAnimationFrame() {}, matchMedia: () => ({ matches: true }) });
g.window = { ...none, devicePixelRatio: 1, matchMedia: g.matchMedia, setTimeout, clearTimeout };
const load = createRequire(import.meta.url), T = load('three') as typeof import('three');
const any: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'domElement' ? el() : any), set: () => true, apply: () => any });
load.cache[load.resolve('three')]!.exports = { ...T, WebGLRenderer: class { constructor() { return any as object; } } }; // a renderer that draws nothing
(T.PMREMGenerator.prototype as unknown as { fromScene: unknown }).fromScene = () => ({ texture: new T.Texture(), dispose() {} });
T.PMREMGenerator.prototype.dispose = () => {};
const swap = (name: string, with_: Record<string, unknown>) => { const at = load.resolve(`../src/components/moon-walk/${name}`), real = load(at) as object; load.cache[at]!.exports = { ...real, ...with_ }; };
swap('kit', { canvasTexture: (w: number, h: number, draw: (c: unknown, w: number, h: number) => void) => { if (w === 256 && h === 160) draw(ctx, w, h); return new T.Texture(); } }); // only the thermometer needs its canvas
swap('exhibit', { Exhibit: class { update() {} show() {} hide() {} dispose() {} } });
swap('power', { PowerJob: class { active = false; hit = false; busy = false; act = null; carry = false; press() { return false; } look() {} over() { return 0; } end() {} dispose() {} } });

type V = import('three').Vector3;
const CELL = 0.25, key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
async function main() {
  const { MoonEngine } = await import('../src/components/moon-walk/engine'), { ICE } = await import('../src/components/moon-walk/moon'), { PLACES, stand } = await import('../src/components/moon-walk/ice'), { moonHud } = await import('../src/lib/moon-store');
  const E = new MoonEngine({ host: el(), marker: el(), needle: el(), blip: el(), low: true, onKey() {} } as never) as unknown as {
    startIce(): void; tick(dt: number, on: boolean): void; pos: V; vel: V; heading: number; yaw: number; keys: Set<string>; leaving: number; grips: { k: number }[]; moon: { height(x: number, z: number): number };
    man: { bones: { a: V; b: V; r: number; hand: number }[]; trace(): void }; ice: { yard: import('three').Group; act: unknown; hold: unknown; shot: boolean; press(): boolean; leave(): void };
  };
  const t0 = performance.now(), took = (what: string) => { if (process.env.TIMES) console.log(`${what}: ${((performance.now() - t0) / 1000).toFixed(1)} s`); };
  const dt = 1 / 30; E.startIce(); for (let i = 0; i < 90; i++) E.tick(dt, true); assert.ok(moonHud.get().ice && !E.leaving); took('yard built');

  // points on everything that is drawn in the yard, one for every 2.5 cm (not the light, the glow, the ice and the water)
  const grid = new Map<string, V[]>(), full = new Set<string>(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(); let points = 0;
  E.ice.yard.updateMatrixWorld(true);
  E.ice.yard.traverse((o) => {
    const m = o as import('three').Mesh; if (!m.isMesh || (o as import('three').InstancedMesh).isInstancedMesh || (m.material as import('three').Material).transparent) return;
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, at = (v: V, i: number) => v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      at(a, i); at(b, i + 1); at(c, i + 2); const k = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.03));
      for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) { const q = new T.Vector3().addScaledVector(a, u / k).addScaledVector(b, v / k).addScaledVector(c, 1 - (u + v) / k); const h = q.y - E.ice.yard.position.y; if (h < 0.14 || h > 2.2) continue; const spot = `${Math.round(q.x * 40)},${Math.round(q.y * 40)},${Math.round(q.z * 40)}`; if (full.has(spot)) continue; full.add(spot); const id = `${key(q.x, q.z)}`; const cell = grid.get(id) ?? grid.set(id, []).get(id)!; cell.push(q); points += 1; }
    }
  });

  took('points'); const line = new T.Line3(), near = new T.Vector3(); let frames = 0, bad = 0, worst = 0, where = '';
  const see = (free: boolean) => {
    frames += 1; E.man.trace(); let deep = 0, what = '';
    E.man.bones.forEach((q, i) => {
      if (q.hand >= 0 && !free) return; // this glove holds the rail or the wheel
      line.set(q.a, q.b); const r = q.r - 0.02, x0 = Math.floor((Math.min(q.a.x, q.b.x) - r) / CELL), x1 = Math.floor((Math.max(q.a.x, q.b.x) + r) / CELL), z0 = Math.floor((Math.min(q.a.z, q.b.z) - r) / CELL), z1 = Math.floor((Math.max(q.a.z, q.b.z) + r) / CELL);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (const p of grid.get(`${x},${z}`) ?? []) { const d = r - line.closestPointToPoint(p, true, near).distanceTo(p); if (d > deep) { deep = d; what = `piece ${i} at ${(p.x - ICE.x).toFixed(2)}, ${(p.y - E.ice.yard.position.y).toFixed(2)}, ${(p.z - ICE.z).toFixed(2)}`; } }
    });
    if (deep > 0.005) bad += 1; if (deep > worst) { worst = deep; where = `${what}; he stands at ${(E.pos.x - ICE.x).toFixed(2)}, ${(E.pos.z - ICE.z).toFixed(2)} and looks ${E.heading.toFixed(2)}`; if (process.env.TIMES) { const c = Math.cos(E.heading), s = Math.sin(E.heading); where += E.man.bones.slice(0, 6).map((q, i) => [q.a, q.b].map((v) => { const x = v.x - E.pos.x, z = v.z - E.pos.z; return `\n   ${i}: side ${(x * c - z * s).toFixed(2)} front ${(x * s + z * c).toFixed(2)} high ${(v.y - E.pos.y).toFixed(2)}`; }).join('')).join(''); } }
  };
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const walk = (x: number, z: number, s: number) => { for (let i = 0; i < s * 30; i++) { const dx = x - E.pos.x, dz = z - E.pos.z; if (Math.hypot(dx, dz) < 0.12) break; E.yaw = Math.atan2(-dx, -dz); E.keys.clear(); E.keys.add('KeyW'); E.tick(dt, true); see(E.grips.every((q) => q.k < 0.02)); } E.keys.clear(); };
  const parts: Record<string, [string[], number[]]> = { mirrors: [['c0', 'c1', 'c2'], [5.2, 11.2, -3, 0.4]], wheels: [['meter', 'aim', 'rail'], [-2.6, 5.8, -4, 1]], small: [['t0', 't1', 't2'], [-8.6, -2.2, -1, 4.4]] };
  let failed = 0;
  for (const [name, [spots, [x0, x1, z0, z1]]] of Object.entries(parts)) {
    if (process.argv[2] && process.argv[2] !== name) continue;
    frames = bad = worst = 0; where = '';
    for (const s of spots) { // he walks to the stand, then turns round and leaves on all sides
      const at = stand(s as keyof typeof PLACES).add(ICE);
      for (let k = 0; k < 7; k++) { E.pos.set(at.x, 0, at.z + 1.6); E.pos.y = E.moon.height(E.pos.x, E.pos.z); walk(at.x, at.z - 0.6, 2.5); const w = (k / 7) * 6.283; walk(E.pos.x + Math.sin(w) * 1.6, E.pos.z + Math.cos(w) * 1.6, 1.4); }
    }
    for (let i = 0; i < 60; i++) walk(ICE.x + x0 + rnd() * (x1 - x0), ICE.z + z0 + rnd() * (z1 - z0), 2.6);
    took(name); const ok = bad === 0; if (!ok) failed += 1;
    console.log(`${ok ? 'ok ' : 'BAD'} ${name}: the suit is in a stand in ${bad} of ${frames} pictures, deepest ${(worst * 100).toFixed(1)} cm ${where} (${points} points)`);
  }
  // the glove goes round with the wheel while D is pressed, and the arm is long enough all the way round
  if (!process.argv[2] || process.argv[2] === 'wheels') for (const [name, step] of [['aim', 'aim'], ['rail', 'focus']] as const) {
    const I = E.ice as unknown as { step: string; lit: boolean; tilt: number; d: number; act: { at: V } | null; hold: string | null; spun: Record<string, number>; press(): boolean; leave(): void }, at = stand(name).add(ICE);
    E.keys.clear(); I.step = step; I.lit = true; I.tilt = 0.3; I.d = 3.2; E.pos.set(at.x, E.moon.height(at.x, at.z), at.z); E.vel.set(0, 0, 0); for (let i = 0; i < 10; i++) E.tick(dt, true);
    I.press(); for (let i = 0; i < 60; i++) E.tick(dt, true); assert.equal(I.hold, name);
    const from = I.spun[name]; let off = 0, low = 9, high = -9; E.keys.add('KeyD');
    for (let i = 0; i < 60; i++) { E.tick(dt, true); if (!I.act) break; E.man.trace(); const wrist = E.man.bones[5].a, y = wrist.y - E.ice.yard.position.y; low = Math.min(low, y); high = Math.max(high, y); if (i > 8) off = Math.max(off, wrist.distanceTo(I.act.at)); }
    E.keys.clear(); const round = (I.spun[name] - from) / 6.283; I.leave();
    console.log(`${name}: the wheel turns ${round.toFixed(2)} times, the left wrist goes from ${low.toFixed(2)} to ${high.toFixed(2)} m high, at most ${(off * 100).toFixed(0)} cm from the handle`);
    assert.ok(round > 0.6 && high - low > 0.2 && off < 0.2, 'the hand does not turn the wheel');
  }
  assert.equal(failed, 0, 'the suit goes into a stand');
  console.log('PASS: the suit stays out of every stand of the ice yard.');
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
