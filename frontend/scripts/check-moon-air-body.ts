// Lunar Mission, job 2: the air hose never goes through the astronaut, and he never goes into the furniture. No browser, no
// graphics chip. Run: npx tsx scripts/check-moon-air-body.ts [glove | jars | furniture]  (one part only; the parts can run side by side)
import assert from 'node:assert/strict';
import * as THREE from 'three';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} });
Object.assign(globalThis, { document: { createElement: el, createElementNS: el } });
(THREE.PMREMGenerator.prototype as unknown as { fromScene: unknown }).fromScene = () => ({ texture: new THREE.Texture(), dispose() {} });
THREE.PMREMGenerator.prototype.dispose = () => {};

async function main() {
  const { BaseRoom, portOf } = await import('../src/components/moon-walk/base'), { AirJob } = await import('../src/components/moon-walk/air'), { moonHud } = await import('../src/lib/moon-store');
  const room = new BaseRoom({} as THREE.WebGLRenderer, false), job = new AirJob(room, new Proxy({}, { get: () => () => {} }) as never), air = () => moonHud.get().air!;
  const hose = () => ((room as unknown as { hose: THREE.Mesh<THREE.TubeGeometry> }).hose.geometry.parameters.path as THREE.CatmullRomCurve3).getPoints(120);
  const inner = room as unknown as { blocks: { x: number; z: number; hx: number; hz: number }[] };
  const pos = new THREE.Vector3(0, 0, 1.9), vel = new THREE.Vector3(), hand = new THREE.Vector3(), eye = new THREE.Vector3(0, 2, 4), dt = 1 / 30;
  let way = Math.PI, seed = 5, frames = 0, bad = 0, deep = 0, jump = 0, worst = '', last: THREE.Vector3[] = [];
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const local = (x: number, z: number) => { const c = Math.cos(way), s = Math.sin(way), dx = x - pos.x, dz = z - pos.z; return [dx * c - dz * s, dx * s + dz * c]; };
  /** one picture: walk towards (tx, tz) as the engine does */
  const frame = (tx: number, tz: number, watch: boolean) => {
    if (job.act) { const a = job.act; pos.x += (a.stand.x - pos.x) * 0.3; pos.z += (a.stand.z - pos.z) * 0.3; const d = Math.PI - way; way += Math.atan2(Math.sin(d), Math.cos(d)) * 0.3; hand.lerp(a.at, 0.6); }
    else {
      const dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
      if (d > 0.1) { vel.set((dx / d) * 1.15, 0, (dz / d) * 1.15); const to = Math.atan2(dx, dz) - way; way += Math.atan2(Math.sin(to), Math.cos(to)) * Math.min(1, dt * 6); } else vel.set(0, 0, 0);
      pos.addScaledVector(vel, dt);
    }
    room.collide(pos, vel); if (!job.act) { room.settle(pos, way, job.load, dt); hand.set(pos.x - 0.24 * Math.cos(way) + 0.46 * Math.sin(way), 1.14, pos.z + 0.24 * Math.sin(way) + 0.46 * Math.cos(way)); }
    job.look(pos, true); job.update(dt, hand, way, true); room.update(dt, 0, eye, false);
    if (!watch) return;
    const pts = hose(); frames += 1; let n = 0;
    for (const q of pts) {
      const [X, Z] = local(q.x, q.z), y = q.y;
      if (y > 0.95 && y < 1.75 ? Math.abs(X) < 0.29 && Z > -0.45 && Z < 0.24 : y > 0.13 && y <= 0.95 && Math.abs(X) < 0.25 && Math.abs(Z) < 0.17) n += 1;
      assert.ok(y > 0, 'the hose is above the floor');
    }
    if (n) { bad += 1; if (n > deep) { deep = n; const q = pts.find((v) => { const [X, Z] = local(v.x, v.z); return v.y > 0.13 && v.y < 1.75 && Math.abs(X) < 0.29 && Z > -0.45 && Z < 0.24; })!; worst = `hose ${q.toArray().map((v) => v.toFixed(2))}, ` + `${air().hose} at ${pos.x.toFixed(2)}, ${pos.z.toFixed(2)}, way ${way.toFixed(2)}`; } }
    if (last.length) jump = Math.max(jump, ...pts.map((q, i) => q.distanceTo(last[i]))); last = pts;
  };
  const go = (x: number, z: number, s: number, watch = true) => { for (let i = 0; i < s * 30; i++) { if (!job.act && Math.hypot(x - pos.x, z - pos.z) < 0.1 && i > 6) break; frame(x, z, watch); } }, press = () => { job.press(); for (let i = 0; i < 60; i++) frame(pos.x, pos.z, true); };

  const part = process.argv[2], does = (p: string) => !part || part === p;
  // the hose in the glove: walk about, turn, walk round and round, and to the jars
  job.begin(); go(-3.18, -2.1, 8, false); press(); assert.equal(air().step, 'alarm'); job.next(); last = [];
  go(-1.65, -1.62, 5); press(); assert.equal(air().hose, 'hand');
  if (does('glove')) {
  for (let i = 0; i < 60; i++) go(-2.6 + rnd() * 4.6, -1.5 + rnd() * 2.6, 6);
  for (let i = 0; i < 48; i++) go(-0.6 + Math.cos(i / 2) * 0.8, -0.4 + Math.sin(i / 2) * 0.8, 1);
  for (let i = 48; i > 0; i--) go(-0.6 + Math.cos(i / 2) * 0.8, -0.4 + Math.sin(i / 2) * 0.8, 1);
  assert.equal(air().hose, 'hand');
  }
  const held = `${bad} of ${frames}`;
  // the hose in a jar: walk along the bench, close to it, both ways
  if (does('jars')) for (const j of ['acid', 'salt', 'base'] as const) {
    go(portOf(j).x - 0.33, -1.6, 9); press(); assert.equal(air().hose, j);
    for (let k = 0; k < 2; k++) { go(-1.9, -1.5, 5); go(-1.2, -2, 2); go(2, -2, 5); go(1.9, -1.2, 2); go(-1.9, -2, 6); }
    go(portOf(j).x - 0.33, -1.2, 6); go(portOf(j).x - 0.33, -1.6, 2); press(); assert.equal(air().hose, 'hand', j);
  }
  console.log(`hose in the suit: ${held} pictures in the glove, ${bad} of ${frames} in all${worst ? ` (worst: ${deep} places, ${worst})` : ''}; longest move in one picture ${jump.toFixed(2)} m`);
  assert.equal(bad, 0, 'the hose goes through the astronaut'); assert.ok(jump < 0.45, 'the hose jumps');

  // backpack and shoulders: he turns everywhere, close to every machine
  let into = 0, where = '';
  if (does('furniture')) for (let i = 0; i < 1200; i++) {
    // he walks from the middle of the room to any place, then turns on the spot
    pos.set(0, 0, 0); way = rnd() * 6.3; const a = rnd() * 6.3, turn = rnd() * 6 - 3;
    for (let k = 0; k < 190; k++) { if (k < 130) { pos.x += Math.cos(a) * 1.15 * dt; pos.z += Math.sin(a) * 1.15 * dt; } else if (k < 160) way += turn * dt; room.collide(pos, vel.set(0, 0, 0)); room.settle(pos, way, i % 2 === 0, dt); }
    const c = Math.cos(way), s = Math.sin(way);
    for (const [X, Z] of [[-0.2, -0.44], [0.2, -0.44], [0.46, 0], [-0.46, 0], ...(i % 2 ? [] : [[-0.24, 0.84]])]) { const x = pos.x + X * c + Z * s, z = pos.z - X * s + Z * c; for (const b of inner.blocks) { const k = Math.min(b.hx - Math.abs(x - b.x), b.hz - Math.abs(z - b.z)); if (k > into) { into = k; where = `${X}, ${Z} at ${pos.x.toFixed(2)}, ${pos.z.toFixed(2)} way ${way.toFixed(2)} block ${b.x}, ${b.z}`; } } }
  }
  console.log(`deepest place of the suit in the furniture: ${(into * 100).toFixed(1)} cm ${where}`); assert.ok(into < 0.03);
  console.log('PASS: the hose goes round the astronaut, and he stays out of the furniture.');
}
void main();
