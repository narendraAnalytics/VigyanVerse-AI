// Lunar Mission, job 2: plays part 1 without a screen (no browser, no graphics chip). Run: npx tsx scripts/check-moon-air-job.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} });
Object.assign(globalThis, { document: { createElement: el, createElementNS: el } });
(THREE.PMREMGenerator.prototype as unknown as { fromScene: unknown }).fromScene = () => ({ texture: new THREE.Texture(), dispose() {} });
THREE.PMREMGenerator.prototype.dispose = () => {};

async function main() {
  const { BaseRoom } = await import('../src/components/moon-walk/base'), { AirJob } = await import('../src/components/moon-walk/air'), { moonHud } = await import('../src/lib/moon-store'), { AIR_SAY } = await import('../src/lib/moon-air');
  type Jar = 'acid' | 'salt' | 'base';
  const room = new BaseRoom({} as THREE.WebGLRenderer, false), quiet = new Proxy({}, { get: () => () => {} });
  let draws = 0, tris = 0;
  room.scene.traverse((o) => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) { draws += 1; const g = o.geometry as THREE.BufferGeometry; tris += (g.index?.count ?? g.attributes.position?.count ?? 0) / 3; for (const n of Object.keys(g.attributes)) assert.ok(!Number.isNaN((g.attributes[n].array as Float32Array)[0]), n); } });
  const lamps = room.scene.children.filter((o) => o instanceof THREE.Light).length;
  const job = new AirJob(room, quiet as never), pos = new THREE.Vector3(0, 0, 1.9), hand = new THREE.Vector3(), eye = new THREE.Vector3(0, 2, 5), air = () => moonHud.get().air!;
  const run = (s: number) => { for (let i = 0; i < s * 30; i++) { if (job.act) { const a = job.act; pos.x += (a.stand.x - pos.x) * 0.3; pos.z += (a.stand.z - pos.z) * 0.3; hand.copy(a.at); } else hand.set(pos.x + 0.3, 1.14, pos.z - 0.4); room.collide(pos, new THREE.Vector3()); job.look(pos, true); job.update(1 / 30, hand, Math.PI, true); room.update(1 / 30, i / 30, eye, true); } };
  const go = (x: number, z: number) => { pos.set(x, 0, z); run(0.2); }, bench = (j: Jar) => ({ acid: -1.3, salt: -0.2, base: 0.9 })[j];
  for (const order of [['acid', 'salt', 'base'], ['base', 'acid', 'salt'], ['salt', 'base', 'acid']] as Jar[][]) {
    job.begin(); pos.set(0, 0, 1.9); run(0.3);
    job.press(); job.toggle(); job.next(); job.take(); run(1); assert.equal(air().step, 'meter', 'nothing happens far from the meter');
    go(-3.1, -1.9); assert.ok(air().prompt?.e); job.press(); run(2); assert.equal(air().step, 'alarm');
    job.press(); job.toggle(); assert.equal(air().step, 'alarm'); job.next(); assert.equal(air().step, 'jars');
    job.toggle(); assert.equal(air().note.text, AIR_SAY.noHose);
    go(-1.6, -1.5); job.press(); run(2); assert.equal(air().hose, 'hand'); job.toggle(); assert.equal(air().note.text, AIR_SAY.inHand);
    job.take(); run(0.5); assert.equal(air().hose, 'hook'); go(-1.6, -1.5); job.press(); run(2);
    go(2.9, 2.4); run(0.3); assert.equal(air().hose, 'hook', 'the hose goes back when it is too short'); go(-1.6, -1.5); job.press(); run(2);
    order.forEach((j, i) => {
      go(bench(j), -1.5); assert.match(air().prompt?.e ?? '', new RegExp(j)); job.press(); run(2); assert.equal(air().hose, j);
      assert.ok(job.act === null); job.toggle(); run(2.5); assert.equal(air().run, j); job.press(); job.toggle(); job.next(); assert.equal(air().run, j, 'keys do nothing while the pump runs');
      run(4); const t = air().tests[j]!; assert.equal(air().run, null); if (j === 'base') assert.ok(t.out <= 0.1); else assert.equal(t.out, t.into);
      assert.equal(!!air().next, i === 2, 'the button comes after all three');
      if (i < 2) { job.toggle(); assert.equal(air().note.text, AIR_SAY.tested); go(bench(j), -1.5); job.press(); run(2); assert.equal(air().hose, 'hand'); }
    });
    job.next(); assert.equal(air().step, 'found'); job.next(); assert.equal(air().step, 'done'); assert.equal(moonHud.get().phase, 'done');
  }
  // the right glove reaches every place: the arm is 0.66 m long
  for (const [x, z, X, Y, Zz] of [[-1.65, -1.62, -1.32, 1.28, -2.14], [-1.33, -1.62, -1.0, 1.01, -2.1], [-3.18, -2.22, -2.83, 1.36, -2.78]]) { const far = Math.hypot(X - (x + 0.36), Y + 0.045 - 1.48, Zz + 0.085 - z); assert.ok(far < 0.66, `too far for the arm: ${far.toFixed(2)}`); const p = new THREE.Vector3(x, 0, z); room.collide(p, new THREE.Vector3()); assert.ok(Math.hypot(p.x - x, p.z - z) < 0.02, `the feet cannot stand at ${x}, ${z}`); }
  // every screen is in front of its frame (the air meter was hidden behind its own black frame until 2026-12-26)
  const { METER, portOf } = await import('../src/components/moon-walk/base'), inside = room as unknown as { meter: { map: THREE.Texture }; jars: Record<Jar, { screen: { map: THREE.Texture } }> }, ray = new THREE.Raycaster();
  room.scene.updateMatrixWorld(true);
  const seen = (what: string, map: THREE.Texture, x: number, y: number) => { ray.set(new THREE.Vector3(x, y, -1.6), new THREE.Vector3(0, 0, -1)); const first = ray.intersectObjects(room.scene.children, true).find((h) => h.object instanceof THREE.Mesh && !(h.object.material as THREE.Material).transparent); assert.ok(first && ((first.object as THREE.Mesh).material as THREE.MeshBasicMaterial).map === map, `${what}: something covers the screen`); };
  for (const [dx, dy] of [[0, 0], [-0.45, -0.3], [0.45, -0.3]]) seen('air meter', inside.meter.map, METER.x + dx, METER.y + dy);
  for (const j of ['acid', 'salt', 'base'] as Jar[]) seen(j, inside.jars[j].screen.map, portOf(j).x + 0.38, portOf(j).y);
  // nobody walks out of the room or into the bench
  for (let i = 0; i < 4000; i++) { const p = new THREE.Vector3(Math.random() * 12 - 6, 0, Math.random() * 10 - 5); for (let k = 0; k < 3; k++) room.collide(p, new THREE.Vector3()); assert.ok(Math.abs(p.x) < 3.7 && Math.abs(p.z) < 2.7); }
  console.log(`PASS: part 1 in three orders, wrong keys, reach and walls. To draw: ${draws} things, ${Math.round(tris / 1000)}k corners (triangles), ${lamps} lamps.`);
}
void main();
