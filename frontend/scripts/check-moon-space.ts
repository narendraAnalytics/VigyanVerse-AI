// Lunar Mission, part 1: outside the station nothing goes through anything. The real engine flies here without graphics:
// the suit must stay out of the station and the solar panels, the rope out of the suit and the station, and the three places are reached.
// Run: npx tsx scripts/check-moon-space.ts [goals | panels | around | end]  (one part only; the parts can run side by side)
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

// only the station and the astronaut are needed: no painted pictures, no Moon
const swap = (name: string, with_: Record<string, unknown>) => { const at = load.resolve(`../src/components/moon-walk/${name}`), real = load(at) as object; load.cache[at]!.exports = { ...real, ...with_ }; };
swap('kit', { canvasTexture: () => new T.Texture() });
swap('moon', { MoonScene: class { scene = new T.Scene(); parked = {}; } });
swap('buggy', { Buggy: class { root = new T.Group(); reels = []; pos = new T.Vector3(); heading = 0; } });
swap('exhibit', { Exhibit: class {} });
swap('power', { PowerJob: class { active = false; hit = false; busy = false; act = null; dispose() {} } });

type V = import('three').Vector3;
async function main() {
  const { MoonEngine } = await import('../src/components/moon-walk/engine'), { moonHud } = await import('../src/lib/moon-store'), { Hit } = await import('../src/components/moon-walk/solids'), { ROPE } = await import('../src/components/moon-walk/rope');
  const part = process.argv[2], does = (p: string) => !part || part === p, dt = 1 / 30, log: string[] = [];
  let failed = 0;
  for (const run of ['goals', 'panels', 'around', 'end']) {
    if (!does(run)) continue;
    const E = new MoonEngine({ host: el(), marker: el(), needle: el(), blip: el(), low: true, onKey() {} } as never) as unknown as {
      start(): void; tick(dt: number, on: boolean): void; pos: V; vel: V; yaw: number; keys: Set<string>; grips: { k: number }[]; leaving: number;
      man: { root: import('three').Group; arms: { root: import('three').Group; mid: import('three').Group; end: import('three').Group }[] };
      space: { solids: { near(p: V, h: unknown): number }; anchor: V; line: { mesh: import('three').Mesh } };
    };
    const built = performance.now();
    E.start();
    const S = E.space, hit = new Hit(), p = new T.Vector3(), q = new T.Vector3(), m4 = new T.Matrix4();
    const meshes: import('three').Mesh[] = []; E.man.root.traverse((o) => { if ((o as import('three').Mesh).isMesh) meshes.push(o as import('three').Mesh); });
    const handOf = new Map(meshes.map((m) => { let o: import('three').Object3D | null = m, i = -1; while (o) { i = E.man.arms.findIndex((a) => a.end === o || a.mid === o); if (i >= 0) break; o = o.parent; } return [m, i] as const; }));
    const ball = (m: import('three').Mesh) => { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere!; };
    /** is a point (in the space of the mesh) inside its shape? how deep? */
    const inside = (m: import('three').Mesh, v: V): number => {
      const g = m.geometry as unknown as { type: string; parameters: Record<string, number> }, k = g.parameters;
      if (k.depth !== undefined && k.width !== undefined) return Math.min(k.width / 2 - Math.abs(v.x), k.height / 2 - Math.abs(v.y), k.depth / 2 - Math.abs(v.z));
      if (g.type === 'CapsuleGeometry') { const h = k.height ?? k.length; return k.radius - Math.hypot(v.x, v.y - Math.max(-h / 2, Math.min(h / 2, v.y)), v.z); }
      if (g.type === 'SphereGeometry') return k.radius - v.length();
      return -1;
    };
    /** the middle line of the rope as it is drawn */
    const line = (): V[] => {
      const out: V[] = [], r = S.line.mesh;
      const a = r.geometry.attributes.position, round = r.geometry.userData.round as number;
      for (let i = 0; i + round <= a.count; i += round) { const c = new T.Vector3(); for (let j = 0; j < round - 1; j++) c.add(q.fromBufferAttribute(a, i + j)); out.push(c.divideScalar(round - 1)); }
      return out;
    };
    let frames = 0, looks = 0, badSuit = 0, deepSuit = 0, whereSuit = '', badRope = 0, deepRope = 0, whereRope = '', badWall = 0, deepWall = 0, whereWall = '', jump = 0, slack = 0, wound = 0, coils = 0, last: V[] = [];
    const look = () => {
      looks += 1; E.man.root.updateMatrixWorld(true);
      let worst = 0;
      for (const m of meshes) {
        const h = handOf.get(m)!; if (h >= 0 && E.grips[h].k > 0) continue; // a hand that holds a rail is meant to touch it
        if (S.solids.near(q.copy(ball(m).center).applyMatrix4(m.matrixWorld), hit) > ball(m).radius) continue; // nothing is near this part
        const a = m.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 14));
        for (let i = 0; i < a.count; i += step) { const d = S.solids.near(p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld), hit); if (d < worst) { worst = d; if (d < deepSuit) { deepSuit = d; whereSuit = `${m.geometry.type} of ${E.man.arms.some((a) => a.root === m.parent) ? 'an upper arm' : h >= 0 ? 'a hand' : 'the body'} at ${p.toArray().map((v) => v.toFixed(2))}, picture ${frames}`; } } }
      }
      if (worst < -0.035) badSuit += 1;
      const pts = line(); let deep = 0, wall = 0;
      const by = pts.filter((r) => r.distanceToSquared(E.pos) < 2.2);
      for (const m of meshes) { q.copy(ball(m).center).applyMatrix4(m.matrixWorld); const near = by.filter((r) => r.distanceTo(q) < ball(m).radius); if (!near.length) continue; m4.copy(m.matrixWorld).invert(); for (const r of near) { const d = inside(m, p.copy(r).applyMatrix4(m4)); if (d > deep) { deep = d; if (d > deepRope) { deepRope = d; whereRope = `${m.geometry.type} ${JSON.stringify(p.toArray().map((v) => +v.toFixed(2)))} at ${r.toArray().map((v) => v.toFixed(2))}`; } } } }
      if (deep > 0.02) badRope += 1;
      for (const r of pts) { if (r.distanceTo(S.anchor) < 0.3) continue; const d = S.solids.near(r, hit); if (d < wall) { wall = d; if (d < deepWall) { deepWall = d; whereWall = r.toArray().map((v) => v.toFixed(2)).join(); } } }
      if (wall < -0.035) badWall += 1;
      let len = 0; pts.forEach((r, i) => { if (i) len += r.distanceTo(pts[i - 1]); }); slack = Math.max(slack, len - ROPE); const r0 = round(); wound = Math.max(wound, r0); if (r0 > 270) coils += 1;
      if (last.length === pts.length) jump = Math.max(jump, ...pts.map((r, i) => r.distanceTo(last[i]))); last = pts;
    };
    /** how far the rope goes round him, in degrees (near his body only) */
    const round = (): number => {
      let sum = 0, old: number | null = null, most = 0;
      for (const r of line()) { p.copy(r).sub(E.pos); const far = Math.hypot(p.x, p.z); if (far > 0.75 || Math.abs(p.y) > 1) { old = null; sum = 0; continue; } const a = Math.atan2(p.x, p.z); if (old !== null) sum += Math.atan2(Math.sin(a - old), Math.cos(a - old)); old = a; most = Math.max(most, Math.abs(sum) * 57.3); }
      return most;
    };
    const frame = () => { E.tick(dt, true); frames += 1; if (E.leaving < 1.3 && frames % 3 === 0) look(); };
    const wait = (s: number) => { E.keys.clear(); for (let i = 0; i < s * 30; i++) frame(); };
    /** fly to a place as a student does: look there, press W, Space or C, brake near it */
    const to = (x: number, y: number, z: number, s: number, near = 0.5): boolean => {
      const at = new T.Vector3(x, y, z);
      for (let i = 0; i < s * 30; i++) {
        const d = p.copy(at).sub(E.pos), flat = Math.hypot(d.x, d.z), far = d.length(); E.keys.clear();
        if (far < near) return true;
        const want = q.copy(d).multiplyScalar(Math.min(1.5, far) / far).sub(E.vel);
        E.yaw = Math.atan2(-want.x, -want.z);
        if (Math.hypot(want.x, want.z) > 0.15 && flat > 0.1) E.keys.add('KeyW');
        if (want.y > 0.15) E.keys.add('Space'); else if (want.y < -0.15) E.keys.add('KeyC');
        frame();
        if (E.leaving) return true;
      }
      E.keys.clear(); return false;
    };
    wait(3);
    if (run === 'goals') {
      for (let k = 0; k < 450; k++) E.tick(dt, false); // the student reads the opening page: the loops must still be there after it
      const first = line(); let len = 0; first.forEach((r, i) => { if (i) len += r.distanceTo(first[i - 1]); });
      log.push(`  at the start: ${len.toFixed(1)} m of rope for a way of ${first[0].distanceTo(first[first.length - 1]).toFixed(1)} m`);
      assert.ok(len > 4.5, 'the rope is long and loose'); assert.ok(round() < 200, 'the rope lies round him');
      assert.ok(E.pos.distanceTo(new T.Vector3(0.2, -0.22, 3)) < 0.15, 'he stands still on the porch');
      E.vel.set(0, 0, 0); E.keys.add('Space'); (E as unknown as { winding: number }).winding = 0.001; for (let i = 0; i < 20; i++) frame();
      to(4, 0.9, 3.4, 12); to(7.6, 0.9, 2.4, 14); assert.equal(moonHud.get().goal, 1, 'the handrail light is reached');
      wait(1); to(9.2, 3, 3.2, 12); to(9.6, 4.6, 2, 12); assert.equal(moonHud.get().goal, 2, 'the antenna is reached');
      to(8, 3, 3.6, 12); to(1.5, 0.6, 4, 16); to(0, -0.1, 2.6, 12); assert.ok(E.leaving > 0, 'back at the hatch');
    }
    if (run === 'panels') {
      to(2, 1.5, 5, 9); to(8, 2.4, 5, 10);
      // against the near edge of the panel at every height of the body, from below, from the end and from above
      for (const y of [1.6, 1.9, 2.2, 2.5, 2.8, 3.1, 3.4, 3.7]) { to(9.6, y, 4.2, 6, 0.25); to(12.6, y, 4.4, 3); }
      to(9.6, 1, 4, 6); to(11.6, 1, 3.4, 5); for (const x of [11.4, 11.9, 12.4]) { to(x, 1, 3.2, 4); to(x, 5, 3.4, 4); }
      to(9.4, 5, 3.6, 8); for (const x of [11.6, 12.1]) { to(x, 5, 3, 4); to(x, 0.5, 3, 4); }
      to(9, 4, 5, 6);
    }
    if (run === 'around') {
      let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 22; i++) { to(-7 + rnd() * 16, -3 + rnd() * 8, -1 + rnd() * 6, 5); if (i % 4 === 0) wait(1); }
      to(0, 5, 2.5, 8); to(0, 5, -4, 8); to(3, 0, -5, 8); to(3, -3.5, -2, 7); to(3, -3.5, 4, 7); to(0.4, -0.3, 4, 8); // the rope goes round the station and back
    }
    if (run === 'end') {
      // the owner 2026-12-27: Space held at the end of the rope must not shake him, also when the rope goes round a corner
      const W = E as unknown as { stood: unknown; noHold: number };
      for (const [x, y, z] of [[0.2, 6, 3], [7.6, 4, 2.5], [9.6, 5, 2.2], [3, 5, -2], [0, 3, -4], [6, 0, -3]]) {
        W.stood = null; W.noHold = 1e9; E.pos.set(0.2, 1, 4); E.vel.set(0, 0, 0); wait(0.7);
        if (z < 0) { to(x, 5, 2.5, 7); to(x, 5, z, 7); }
        to(x, y, z, 8); E.keys.clear(); E.keys.add('Space');
        let jerks = 0, big = 0; const prev = new T.Vector3(), before = E.man.root.position.clone(), step = new T.Vector3();
        for (let k = 0; k < 270; k++) { frame(); step.copy(E.man.root.position).sub(before).divideScalar(dt); if (k > 5) { const d = step.distanceTo(prev); if (d > 0.3 && k > 120) jerks += 1; big = Math.max(big, d); } prev.copy(step); before.copy(E.man.root.position); }
        log.push(`  Space held from ${[x, y, z].join()}: ${jerks} jerks, biggest ${big.toFixed(1)} m/s, end ${E.pos.toArray().map((v) => v.toFixed(1)).join()}`);
        if (jerks > 3) failed += 1; // counted from the 4th second on: by then he hangs at the end of the rope, and only a soft bounce is left
      }
    }
    log.push(`${run}: ${frames} pictures in ${((performance.now() - built) / 1000).toFixed(0)} s (building ${(built / 1000).toFixed(0)} s). Suit in the station: ${badSuit} of ${looks} (deepest ${(-deepSuit * 100).toFixed(0)} cm, ${whereSuit}). Rope in the suit: ${badRope} (deepest ${(deepRope * 100).toFixed(0)} cm, ${whereRope}). Rope in the station: ${badWall} (deepest ${(-deepWall * 100).toFixed(0)} cm at ${whereWall}). Most round him ${wound.toFixed(0)} degrees, a whole coil in ${coils}. Longest move of the rope ${jump.toFixed(2)} m, stretched ${Math.max(0, slack).toFixed(2)} m`);
    // in the flight 'end' the check itself puts him back to the start in one jump: there the rope is not judged
    if (badSuit || (run !== 'end' && (badRope > looks * 0.002 || badWall || coils > looks * 0.03))) failed += 1;
  }
  console.log(log.join('\n'));
  assert.equal(failed, 0, 'something goes through something');
  console.log('PASS: the suit, the rope and the station stay out of each other, and the three places are reached.');
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
