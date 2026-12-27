// Lunar Mission, mission 4: plays the whole mission without a screen (no browser, no graphics chip). 
// Run: npx tsx scripts/check-moon-water-job.ts [right | wrong | room]  (one part only; the parts can run side by side)
import assert from 'node:assert/strict';
import * as THREE from 'three';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} });
Object.assign(globalThis, { document: { createElement: el, createElementNS: el } });
(THREE.PMREMGenerator.prototype as unknown as { fromScene: unknown }).fromScene = () => ({ texture: new THREE.Texture(), dispose() {} });
THREE.PMREMGenerator.prototype.dispose = () => {};

async function main() {
  const { WaterRoom, RUN } = await import('../src/components/moon-walk/water-room'), { WaterJob, STAND, FILMS, STEP_BACK } = await import('../src/components/moon-walk/water'), { moonHud } = await import('../src/lib/moon-store'), W = await import('../src/lib/moon-water');
  const room = new WaterRoom({} as THREE.WebGLRenderer, false), job = new WaterJob(room, new Proxy({}, { get: () => () => {} }) as never), hud = () => moonHud.get().water!;
  type Dot = { kind: string; goes: string; here: boolean; to: THREE.Vector3 };
  const inner = room as unknown as { run: Dot[]; t: number; dots: THREE.InstancedMesh; blocks: { x: number; z: number; hx: number; hz: number }[]; big: { map: THREE.Texture }; tank: { map: THREE.Texture }; plates: { map: THREE.Texture }[]; levers: { plate: { map: THREE.Texture } }[] };
  let draws = 0, tris = 0, lamps = 0;
  room.scene.traverse((o) => { if (o instanceof THREE.Light) lamps += 1; if (o instanceof THREE.Mesh) { draws += 1; const g = o.geometry as THREE.BufferGeometry, n = (g.index?.count ?? g.attributes.position.count) / 3; tris += o instanceof THREE.InstancedMesh ? n * o.count : n; for (const v of g.attributes.position.array as Float32Array) assert.ok(!Number.isNaN(v)); } });
  const pos = new THREE.Vector3(0, 0, 1.9), eye = new THREE.Vector3(0, 2, 2), none = new THREE.Vector3(), dt = 1 / 30;
  const run = (s: number) => { for (let i = 0; i < s * 30; i++) { if (job.act) { pos.x += (job.act.stand.x - pos.x) * 0.3; pos.z += (job.act.stand.z - pos.z) * 0.3; } room.collide(pos, none); job.look(pos, true); job.update(dt, true); room.update(dt, i * dt, eye); } };
  const go = (s: keyof typeof STAND) => { pos.copy(STAND[s]); run(0.1); }, E = (s = 1.6) => { job.press(); run(s); };
  const set = (g: string) => W.STUFF.forEach((s, i) => { if (hud().gates[s] !== (g[i] === '1')) { go(`g${i}`); assert.match(hud().prompt?.e ?? '', new RegExp(W.STUFF_NAMES[s])); E(); assert.equal(hud().gates[s], g[i] === '1'); } });
  /** the pump: keys do nothing while it runs, and at the end every dot lies where lib/moon-water.ts says */
  const pump = (s: number) => { job.toggle(); assert.ok(hud().run && job.shot && job.watch); run(1); job.press(); job.toggle(); job.next(); job.take(); assert.ok(hud().run, 'keys do nothing while the pump runs'); run(s + STEP_BACK - 1.4); };
  const arrived = () => { const moves = inner.run.filter((d) => d.goes !== 'stay'); assert.ok(inner.t < RUN.tube && moves.every((d) => d.here), `the last dots come too late: ${moves.filter((d) => !d.here).length}`); };
  const count = (kind: string, goes: string) => inner.run.filter((d) => d.kind === kind && d.goes === goes).length;

  const part = process.argv[2], does = (p: string) => !part || part === p;
  for (const [gates, wheel, clever] of ([[['1110'], [2], true], [['0000', '1111', '0110', '1000', '1010', '1110'], [0, 3, 1, 2], false]] as [string[], number[], boolean][]).filter((g) => does(g[2] ? 'right' : 'wrong'))) {
    job.begin(); pos.set(0, 0, 1.9); run(0.3); job.press(); job.toggle(); job.next(); job.take(); run(0.5); assert.equal(hud().step, 'tank', 'nothing happens far from the tank'); assert.equal(job.place()?.name, 'Used water');
    go('tank'); assert.ok(hud().prompt?.e); E(); assert.equal(hud().step, 'known'); job.toggle(); assert.ok(!hud().run); job.next(); assert.equal(hud().step, 'filter'); pump(RUN.filter); run(1); assert.equal(hud().step, 'through'); assert.ok(inner.run.every((d) => d.goes === 'stay')); job.next(); assert.equal(hud().step, 'tube');
    for (const g of gates) {
      set(g); run(0.2); pump(RUN.tube); arrived(); run(0.8); const r = hud().result!;
      for (const [i, s] of W.STUFF.entries()) { assert.equal(r[s] > 0, g[i] === '1'); assert.equal(count(s, 'back') > 0, r[s] > 0, `${g}: the dots of ${s} show the same as the numbers`); }
      if (g === '1110') { assert.equal(hud().step, 'chosen'); continue; }
      assert.equal(hud().step, 'tube'); assert.equal(hud().note.tone, 'no'); job.toggle(); assert.equal(hud().note.text, W.WATER_SAY.again); assert.ok(!hud().run);
    }
    job.next(); assert.equal(hud().step, 'share'); go('wheel'); job.take(); assert.equal(hud().note.text, W.WATER_SAY.least);
    for (const w of wheel) {
      const at = () => W.SHARES.indexOf(hud().share as never); while (at() !== w) { go('wheel'); if (at() < w) E(); else { assert.ok(hud().prompt?.x); job.take(); run(1.6); } } if (w === 3) { go('wheel'); job.press(); assert.equal(hud().note.text, W.WATER_SAY.most); }
      assert.equal(hud().result, null, 'no numbers before the pump has run'); pump(RUN.tube); arrived(); run(0.8); assert.equal(count('urea', 'waste') > 0, w !== 3, 'without water the urea cannot leave'); assert.equal(count('water', 'waste') > 0, w !== 3); assert.equal(hud().step, w === 2 ? 'enough' : 'share');
    }
    job.next(); assert.ok(moonHud.get().fade); job.press(); job.toggle(); run(2.3); assert.equal(moonHud.get().fade, null); assert.equal(hud().step, 'proof'); assert.notEqual(hud().rack[0], 'good');
    job.toggle(); assert.equal(hud().note.text, W.WATER_SAY.noFluid);
    for (const f of clever ? ['good'] : ['plain', 'full', 'good']) {
      const i = hud().rack.indexOf(f as never); go(`f${i}`); if (!hud().looks[i]) { assert.match(hud().prompt?.e ?? '', /^Test/); E(); assert.equal(hud().note.text, W.tested(f as never, W.ABC[i]).text); assert.notEqual(hud().on, i); }
      assert.match(hud().prompt?.e ?? '', /^Use/); E(); assert.equal(hud().on, i); pump(RUN.spare); assert.ok(hud().left); run(1); for (const s of W.SMALL) { assert.equal(hud().left![s], W.leftIn(f as never, s, 1)); assert.equal(room.left(s), hud().left![s]); }
      if (f !== 'good') {
        assert.equal(hud().step, 'proof'); assert.equal(hud().note.tone, 'no'); job.toggle(); assert.equal(hud().note.text, W.WATER_SAY.again);
        // he takes another fluid and then this one again: the note says "start the pump", so the pump must start
        if (f === 'full') { const other = hud().rack.indexOf('plain'); go(`f${other}`); E(); go(`f${i}`); E(); assert.equal(hud().on, i); pos.set(0, 0, 1.9); run(0.3); assert.match(hud().tip, /^Press Q/); pump(RUN.spare); run(1); assert.equal(hud().note.tone, 'no'); }
      }
    }
    assert.equal(hud().step, 'done'); assert.equal(hud().tries, clever ? 1 : 4); job.next(); assert.equal(moonHud.get().phase, 'done');
  }
  if (does('room')) {
  // the right glove reaches every place (the arm is 0.66 m long), and the feet can stand there
  const { BUTTON, fluidAt, gateAt } = await import('../src/components/moon-walk/water-room');
  for (const [k, p] of [['tank', BUTTON], ...[0, 1, 2, 3].map((i) => [`g${i}`, gateAt(i)]), ...[0, 1, 2].map((i) => [`f${i}`, fluidAt(i)])] as [keyof typeof STAND, THREE.Vector3][]) { const s = STAND[k], far = Math.hypot(p.x - s.x - 0.36, p.y + 0.045 - 1.48, p.z + 0.185 - s.z); assert.ok(far < 0.66, `too far for the arm at ${k}: ${far.toFixed(2)}`); const q = s.clone(); room.collide(q, none); assert.ok(q.distanceTo(s) < 0.02, `the feet cannot stand at ${k}`); }
  // while the pump runs he stays in the picture, and he never stands between the eye and a coloured dot
  const SUIT = [[2.02, 0.3], [1.8, 0.54]], TALL = 2.02, M4 = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3(), turn = new THREE.Quaternion(), way = new THREE.Vector3();
  for (const [what, f] of Object.entries(FILMS)) for (const aspect of [1.6, 1.78, 2.4]) {
    room.reset(); if (what === 'spare') { room.swap(true, ['plain', 'good', 'full']); [0, 1, 2].forEach((i) => room.tested(i)); room.fill(0); } else room.start(what as 'filter' | 'tube', { water: true, glucose: true, salts: true, urea: false }, 99);
    const cam = new THREE.PerspectiveCamera(52, aspect, 0.05, 50), eye2 = new THREE.Vector3(...f.eye); cam.position.copy(eye2); cam.lookAt(new THREE.Vector3(...f.look)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let hidden = 0, dots = 0, out2 = 0, gap = 9;
    for (let t = 0; t < RUN[what as 'filter']; t += 0.2) {
      room.pumping(true); if (what === 'spare') room.clean(t / RUN.spare); room.update(0.2, t, eye2);
      for (let i = 0; i < inner.dots.count; i++) {
        inner.dots.getMatrixAt(i, M4); M4.decompose(at, turn, size); if (size.x < 0.001 || (what === 'spare' && at.x < 0.5) || (what === 'tube' && at.x < -2.55) || (what === 'filter' && (at.x > -1.7 || (at.x < -2.8 && at.y < 2)))) continue;
        dots += 1; const ndc = way.copy(at).project(cam); if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) out2 += 1;
        for (const x of [f.x[0], (f.x[0] + f.x[1]) / 2, f.x[1]]) { way.copy(at).sub(eye2); const k = ((x - eye2.x) * way.x + (f.z - eye2.z) * way.z) / (way.x ** 2 + way.z ** 2), off = Math.hypot(eye2.x + way.x * k - x, eye2.z + way.z * k - f.z); let hit = false; for (const [tall, wide] of SUIT) if (off < wide) for (const d of [-wide, wide]) { const q = k + d / Math.hypot(way.x, way.z); if (q > 0 && q < 1) { const y = eye2.y + way.y * q; gap = Math.min(gap, y - tall); hit ||= y < tall; } } if (hit) hidden += 1; }
      }
    }
    const heads = f.x.map((x) => { const top = new THREE.Vector3(x, TALL, f.z).project(cam), belt = new THREE.Vector3(x, 1, f.z).project(cam); return [top.x, top.y, belt.y].map((n) => +n.toFixed(2)); });
    console.log(`film ${what} ${aspect}: ${hidden} of ${dots} dots hidden by him (smallest gap ${gap.toFixed(2)} m), ${out2} outside the picture; head x, head y, belt y: ${heads.join(' | ')}`);
    assert.equal(hidden, 0, 'he stands in front of the dots'); assert.ok(heads.every(([x, y]) => Math.abs(x) < 0.85 && y < 0.95 && y > -0.7), 'he is not in the picture'); assert.ok(out2 / dots < 0.02, 'dots outside the picture');
  }
  room.reset();
  // no screen is covered: in the first machine and in the spare one
  const ray = new THREE.Raycaster(), shows = (o: THREE.Object3D | null): boolean => !o || (o.visible && shows(o.parent));
  const seen = (what: string, map: THREE.Texture, x: number, y: number) => { ray.set(new THREE.Vector3(x, y, -1.6), new THREE.Vector3(0, 0, -1)); const first = ray.intersectObjects(room.scene.children, true).find((h) => h.object instanceof THREE.Mesh && !(h.object instanceof THREE.InstancedMesh) && shows(h.object) && !(h.object.material as THREE.Material).transparent); assert.ok(first && ((first.object as THREE.Mesh).material as THREE.MeshBasicMaterial).map === map, `${what}: something covers the screen`); };
  room.reset(); room.swap(true, ['plain', 'good', 'full']); room.scene.updateMatrixWorld(true); for (const dx of [-0.2, 0, 0.2]) { [0, 1, 2].forEach((i) => seen(`fluid ${i}`, inner.plates[i].map, fluidAt(i).x + 0.32 + dx, 0.99)); seen('big screen', inner.big.map, 0.1 + dx * 5, 2.27); seen('used water', inner.tank.map, -3.2 + dx, 1.35); }
  job.begin(); room.scene.updateMatrixWorld(true); [0, 1, 2, 3].forEach((i) => { for (const dx of [-0.15, 0, 0.15]) seen(`gate ${i}`, inner.levers[i].plate.map, gateAt(i).x + dx, 1.235); });
  // backpack and shoulders stay out of the furniture, everywhere
  let into = 0, where = '', seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 1200; i++) {
    let way = rnd() * 6.3; pos.set(0, 0, 0); const a = rnd() * 6.3, turn = rnd() * 6 - 3; for (let k = 0; k < 190; k++) { if (k < 130) { pos.x += Math.cos(a) * 1.15 * dt; pos.z += Math.sin(a) * 1.15 * dt; } else if (k < 160) way += turn * dt; room.collide(pos, none); room.settle(pos, way, false, dt); }
    const c = Math.cos(way), s = Math.sin(way); for (const [X, Z] of [[-0.2, -0.44], [0.2, -0.44], [0.46, 0], [-0.46, 0]]) for (const b of inner.blocks) { const k = Math.min(b.hx - Math.abs(pos.x + X * c + Z * s - b.x), b.hz - Math.abs(pos.z - X * s + Z * c - b.z)); if (k > into) { into = k; where = `${X}, ${Z} at ${pos.x.toFixed(2)}, ${pos.z.toFixed(2)} block ${b.x.toFixed(2)}, ${b.z}`; } }
  }
  console.log(`deepest place of the suit in the furniture: ${(into * 100).toFixed(1)} cm ${where}`); assert.ok(into < 0.03);
  }
  job.begin();
  job.end(); assert.equal(moonHud.get().water, null); assert.ok(!job.active);
  console.log(`PASS (${part ?? 'all: the whole mission twice, right at once and with eleven wrong tries, wrong keys, dots, reach, screens and walls'}). To draw: ${draws} things, ${Math.round(tris / 1000)}k corners (triangles), ${lamps} lamps.`);
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
