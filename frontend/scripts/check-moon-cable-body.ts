// Lunar Mission, mission 1: the suit never goes through a cable. He walks beside the machines or steps on what lies on the ground. The real
// engine walks here without graphics, and every piece of the suit is measured against the cables that are really drawn.
// Run: npx tsx scripts/check-moon-cable-body.ts [work | walk | carry]  (the parts can run side by side)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : k === 'canvas' ? { width: 8, height: 8 } : () => undefined), set: () => true });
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
swap('kit', { canvasTexture: (w: number, h: number, draw: (c: unknown, w: number, h: number) => void) => { draw(ctx, w, h); return new T.Texture(); } });
swap('exhibit', { Exhibit: class { update() {} show() {} hide() {} dispose() {} } });

type V = import('three').Vector3;
type Lead = { mesh: import('three').Mesh };
const THICK = 0.026, RING = 8, DEEP = 0.03; // up to 3 cm is the soft cloth of the suit (one picture while a cable swings under a boot)
const t0 = performance.now(), took = (what: string) => { if (process.env.TIMES) console.log(`${what}: ${((performance.now() - t0) / 1000).toFixed(1)} s`); };
let seeing = 0;
async function main() {
  const { MoonEngine } = await import('../src/components/moon-walk/engine'), { YARD } = await import('../src/components/moon-walk/moon'), { moonHud } = await import('../src/lib/moon-store');
  const E = new MoonEngine({ host: el(), marker: el(), needle: el(), blip: el(), low: true, onKey() {} } as never) as unknown as {
    startJob(): void; tick(dt: number, on: boolean): void; pos: V; vel: V; heading: number; yaw: number; keys: Set<string>; leaving: number; grips: { k: number }[]; moon: { height(x: number, z: number): number };
    man: { bones: { a: V; b: V; r: number; hand: number; foot: boolean }[]; trace(): void };
    job: { step: string; act: unknown; carry: string | null; live: Lead | null; leads: Map<number, Lead>; reels: { getWorldPosition(v: V): V }; plugs: Map<string, { at: V }>; press(p: V): boolean; take(): void; clear(): void };
  };
  const dt = 1 / 30, part = process.argv[2]; E.startJob(); for (let i = 0; i < 90; i++) E.tick(dt, true); assert.ok(moonHud.get().job && !E.leaving);
  const J = E.job, r = J.reels.getWorldPosition(new T.Vector3()); J.press(r); for (let i = 0; i < 30; i++) E.tick(dt, true); assert.equal(J.step, 'line'); took('yard ready');

  const line = new T.Line3(), near = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), p = new T.Vector3();
  const stat = { frames: 0, bad: 0, worst: 0, where: '', by: {} as Record<string, { d: number; n: number; at: string }> };
  const NAMES = ['arm', 'arm', 'glove', 'arm', 'arm', 'glove', 'leg', 'shin', 'boot', 'boot', 'leg', 'shin', 'boot', 'boot'];
  const middle = (m: Lead['mesh'], i: number, out: V) => { const q = m.geometry.attributes.position; out.set(0, 0, 0); for (let k = 0; k < RING - 1; k++) out.add(p.fromBufferAttribute(q, i * RING + k)); return out.divideScalar(RING - 1); };
  const see = (doing: string) => { const t = performance.now(); look(doing); seeing += performance.now() - t; };
  const look = (doing: string) => {
    stat.frames += 1; E.man.trace(); let deep = 0, what = '';
    const all: [Lead, boolean][] = [...[...J.leads.values()].map((l): [Lead, boolean] => [l, false]), ...(J.live ? [[J.live, true] as [Lead, boolean]] : [])];
    for (const [l, held] of all) {
      const n = l.mesh.geometry.attributes.position.count / RING; middle(l.mesh, 0, a);
      for (let i = 1; i < n; i++, a.copy(b)) {
        middle(l.mesh, i, b); if (Math.min(Math.hypot(a.x - E.pos.x, a.z - E.pos.z), Math.hypot(b.x - E.pos.x, b.z - E.pos.z)) > 1.2) continue;
        const k = Math.max(1, Math.ceil(a.distanceTo(b) / 0.03));
        for (let u = 0; u < k; u++) {
          const q = near.lerpVectors(a, b, u / k).clone();
          E.man.bones.forEach((o, id) => { if (o.hand >= 0 || (held && id < 6) || (E.job.act && id < 6)) return; line.set(o.a, o.b); const d = o.r + THICK - line.closestPointToPoint(q, true, near).distanceTo(q); if (d > 0.02) { const by = (stat.by[`${held ? 'held' : 'lying'} / ${NAMES[id] ?? 'body'}`] ??= { d: 0, n: 0, at: '' }); by.n += 1; if (d > by.d) { by.d = d; const x = q.x - E.pos.x, z = q.z - E.pos.z, c = Math.cos(E.heading), t = Math.sin(E.heading); by.at = `right ${(z * t - x * c).toFixed(2)} front ${(x * t + z * c).toFixed(2)} high ${(q.y - E.pos.y).toFixed(2)}, he is ${(E.pos.z - YARD.z).toFixed(2)} from the machines, looks ${E.heading.toFixed(1)}, ${doing}`; } } if (d > deep) { deep = d; what = `${held ? 'held' : 'plugged'} cable in ${NAMES[id] ?? 'body'} at ${(q.x - YARD.x).toFixed(2)}, ${(q.y - E.pos.y).toFixed(2)}, ${(q.z - YARD.z).toFixed(2)}`; } });
        }
      }
    }
    if (deep > DEEP) stat.bad += 1; if (deep > stat.worst) { stat.worst = deep; stat.where = `${what}; ${doing}, he stands at ${(E.pos.x - YARD.x).toFixed(2)}, ${(E.pos.z - YARD.z).toFixed(2)} and looks ${E.heading.toFixed(2)}`; }
  };
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const walk = (x: number, z: number, s: number, doing: string) => { for (let i = 0; i < s * 30; i++) { const dx = x - E.pos.x, dz = z - E.pos.z; if (Math.hypot(dx, dz) < 0.12) break; E.yaw = Math.atan2(-dx, -dz); E.keys.clear(); E.keys.add('KeyW'); E.tick(dt, true); see(doing); } E.keys.clear(); };
  const wait = (s: number, doing: string) => { for (let i = 0; i < s * 30; i++) { E.tick(dt, true); see(doing); } };
  const goTo = (s: string) => { const at = J.plugs.get(s)!.at; walk(at.x - 0.3, YARD.z + 1.5, 9, `on the way to ${s}`); walk(at.x - 0.3, YARD.z + 0.4, 1.2, `close to ${s}`); wait(0.3, `at ${s}`); };
  const join = (x: string, y: string) => { took(`join ${x} ${y}`); goTo(x); J.press(E.pos); assert.equal(J.carry, x); wait(1.6, `new cable at ${x}`); goTo(y); J.press(E.pos); assert.equal(J.carry, null, `${y} not reached`); wait(1.8, `plug in at ${y}`); };
  const report = (name: string) => { took(`${name}, of it measuring ${(seeing / 1000).toFixed(1)} s`); const ok = stat.bad * 500 <= stat.frames && stat.worst < 0.06; /* a boot may be one picture late when he turns fast with a cable */ console.log(`${ok ? 'ok ' : 'BAD'} ${name}: a cable is in the suit in ${stat.bad} of ${stat.frames} pictures, deepest ${(stat.worst * 100).toFixed(1)} cm ${ok ? '' : stat.where}\n    ${Object.entries(stat.by).map(([k, v]) => `${k} ${(v.d * 100).toFixed(1)} cm (${v.n}): ${v.at}`).join('\n    ')}`); Object.assign(stat, { frames: 0, bad: 0, worst: 0, where: '', by: {} }); return ok; };
  const quick = (x: string, y: string) => { for (const s of [x, y]) { const at = J.plugs.get(s)!.at; E.pos.set(at.x - 0.33, E.moon.height(at.x, YARD.z + 0.9), YARD.z + 0.9); E.vel.set(0, 0, 0); for (let i = 0; i < 4; i++) E.tick(dt, true); J.press(E.pos); for (let i = 0; i < 50; i++) E.tick(dt, true); } };
  const star = [['+', 'lamp.a'], ['lamp.b', '-'], ['+', 'heater.a'], ['heater.b', '-'], ['+', 'radio.a'], ['radio.b', '-']];
  let failed = 0;
  if (!part || part === 'work') { for (const [x, y] of star) join(x, y); for (const s of ['radio.b', 'heater.a', '-']) { goTo(s); J.take(); wait(1.6, `pull out at ${s}`); } if (!report('work')) failed += 1; J.clear(); }
  if (!part || part === 'walk') { for (const [x, y] of star) quick(x, y); assert.equal(J.leads.size, 6); for (let i = 0; i < 40; i++) walk(YARD.x - 6 + rnd() * 10, YARD.z + 0.3 + rnd() * 3.2, 3, 'walks about'); for (const m of ['+', '-', 'lamp.a', 'heater.b', 'radio.b']) { goTo(m); walk(E.pos.x + 1.4, YARD.z + 0.3, 1.5, 'along the machines'); walk(E.pos.x - 1.4, YARD.z + 0.3, 1.5, 'along the machines'); } if (!report('walk')) failed += 1; J.clear(); }
  if (!part || part === 'carry') { for (const s of ['+', 'heater.a', 'radio.b']) for (const v of ['behind', 'eyes'] as const) { moonHud.set({ view: v }); goTo(s); J.press(E.pos); wait(1.6, `new cable at ${s}, ${v}`); for (let i = 0; i < 7; i++) walk(E.pos.x + (rnd() - 0.5) * 5, YARD.z + 0.6 + rnd() * 3.5, 2.5, `walks with a cable, ${v}`); J.take(); wait(0.2, 'lets go'); } moonHud.set({ view: 'behind' }); if (!report('carry')) failed += 1; }
  assert.equal(failed, 0, 'a cable goes through the suit');
  console.log('PASS: no cable goes through the suit.');
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
