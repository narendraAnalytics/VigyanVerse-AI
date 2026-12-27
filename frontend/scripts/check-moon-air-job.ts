// Lunar Mission, job 2: plays the whole job without a screen (no browser, no graphics chip). Run: npx tsx scripts/check-moon-air-job.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
const ctx = new Proxy({}, { get: (_t, k) => (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /create.*Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
const el = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} });
Object.assign(globalThis, { document: { createElement: el, createElementNS: el } });
(THREE.PMREMGenerator.prototype as unknown as { fromScene: unknown }).fromScene = () => ({ texture: new THREE.Texture(), dispose() {} });
THREE.PMREMGenerator.prototype.dispose = () => {};

async function main() {
  const { BaseRoom } = await import('../src/components/moon-walk/base'), { AirJob } = await import('../src/components/moon-walk/air'), { moonHud } = await import('../src/lib/moon-store'), { AIR_NOTES, AIR_SAY, LETTERS, NO_HELP, sure } = await import('../src/lib/moon-air'), { beakerAt, METER, portOf, SHELF, SLOT, SWITCH } = await import('../src/components/moon-walk/base');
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
    job.next(); assert.equal(air().step, 'found'); job.next(); assert.equal(air().step, 'fit');
    // step 3: the rack, two wrong filters, then the base
    const rack = (i: number) => go(SHELF[i].x - 0.33, -2.2), slot = () => go(2.82, -1.66), E = (s = 2) => { job.press(); run(s); };
    run(1); assert.equal(air().hose, 'hook'); job.toggle(); assert.equal(air().note.text, AIR_SAY.noFilter);
    const bring = (k: Jar) => { const i = air().rack.indexOf(k); rack(i); assert.match(air().prompt?.e ?? '', /^Take/); E(); assert.equal(air().hold, k); job.toggle(); assert.equal(air().note.text, AIR_SAY.filterInHand); slot(); assert.match(air().prompt?.e ?? '', /in$/); E(); assert.equal(air().slot, k); assert.equal(air().hold, null); assert.ok(room.filters[i].g.position.distanceTo(SLOT) < 0.01, 'the filter is in the slot'); };
    const home = () => { const i = air().rack.indexOf(air().hold as Jar), other = (i + 1) % 3; go(0, 0); job.take(); run(1); assert.notEqual(air().hold, null, 'a filter does not fly back'); assert.match(air().note.text, /its (own )?empty place/); if (i !== 1) go(-3.06, -1.71); else rack(other); assert.equal(air().prompt?.e, 'Put the filter back'); E(); assert.equal(air().hold, null); assert.ok(room.filters[i].g.position.distanceTo(SHELF[i]) < 0.01, 'it stands in its own place'); };
    rack(0); E(); home(); assert.ok(room.filters[0].g.position.distanceTo(SHELF[0]) < 0.01);
    for (const k of ['acid', 'salt'] as const) {
      bring(k); go(-2, 0); job.toggle(); assert.equal(air().note.text, AIR_SAY.fanFar); slot(); const was = air().co2; job.toggle(); run(2.5); assert.ok(air().fan?.on); job.press(); job.take(); job.next(); job.toggle(); assert.ok(air().fan?.on, 'keys do nothing while the fan runs');
      run(4.5); assert.equal(air().step, 'fit'); assert.equal(air().note.text, NO_HELP[k].text); assert.ok(!air().fan!.on && air().co2 >= was && air().fan!.out === air().fan!.into);
      job.toggle(); assert.equal(air().note.text, AIR_SAY.noUse); rack(1); E(); assert.equal(air().note.text, AIR_SAY.full); slot(); E(); assert.equal(air().hold, k); assert.equal(air().prompt?.e, undefined); E(); assert.equal(air().hold, k, 'a tried filter does not go in again'); assert.equal(air().note.text, AIR_SAY.goBack); home(); assert.equal(air().note.text, AIR_SAY.isBack);
    }
    bring('base'); job.toggle(); run(9); assert.equal(air().step, 'clean'); assert.ok(Math.abs(air().co2 - 0.5) < 0.01); run(3); assert.ok(Math.abs(air().co2 - 0.5) < 0.01, 'the fan goes on while the student reads'); job.press(); job.toggle(); job.take(); assert.equal(air().slot, 'base');
    // step 4: the base is used up
    job.next(); assert.equal(air().step, 'spent'); assert.equal(air().next, null, 'first watch'); run(3); assert.ok(!job.alarm); job.next(); assert.equal(air().step, 'spent'); run(6.5); assert.equal(air().note.text, AIR_NOTES.spent.text); assert.equal(air().fan!.left, 0); assert.ok(air().co2 > 0.8 && job.alarm); assert.ok(air().next);
    // step 5: litmus paper, no names
    job.next(); assert.ok(moonHud.get().fade); job.press(); job.toggle(); job.next(); run(2.5); assert.equal(moonHud.get().fade, null); assert.equal(air().step, 'proof'); assert.ok(air().secret && air().slot === null && air().rack[2] !== 'base');
    const dip = (i: number, p: 'red' | 'blue') => { go(beakerAt(i).x - 0.33, -1.76); if (p === 'red') job.press(); else job.take(); run(0.4); assert.ok(job.act); run(2.6); assert.equal(job.act, null); assert.ok(air().dips[air().rack[i]]?.[p]); assert.ok(!room.paper.g.visible); };
    for (const i of [0, 1, 2]) { rack(i); E(); assert.equal(air().hold, null); assert.match(air().note.text, new RegExp(`filter ${LETTERS[i]} holds`)); }
    air().rack.forEach((k, i) => { dip(i, 'blue'); assert.equal(sure(k, air().dips[k]), k === 'acid'); dip(i, 'red'); assert.equal(air().prompt?.e, undefined); assert.equal(job.place()?.name, i === 2 ? 'Filters' : undefined, 'after the last paper the label shows the way to the filters'); });
    for (const k of (order[0] === 'base' ? ['base'] : ['salt', 'acid', 'base']) as Jar[]) { bring(k); job.toggle(); run(8.5); if (k === 'base') break; assert.equal(air().step, 'proof'); assert.match(air().note.text, /No change/); slot(); E(); home(); }
    assert.equal(air().step, 'done'); assert.equal(air().tries, order[0] === 'base' ? 1 : 3); assert.ok(Math.abs(air().co2 - 0.5) < 0.01); job.next(); assert.equal(moonHud.get().phase, 'done');
  }
  // the right glove reaches every place: the arm is 0.66 m long
  for (const [x, z, X, Y, Zz] of [[-1.65, -1.62, -1.32, 1.28, -2.14], [-1.33, -1.62, -1.0, 1.01, -2.1], [-3.18, -2.22, -2.83, 1.36, -2.78], ...SHELF.map((p) => [p.x - 0.33, -2.2, p.x, p.y, p.z + 0.1]), [SLOT.x - 0.33, -1.66, SLOT.x, SLOT.y, SLOT.z + 0.1], [SWITCH.x - 0.33, -1.64, SWITCH.x, SWITCH.y, SWITCH.z + 0.1], ...[0, 1, 2].flatMap((i) => [1.6, 1.46].map((y) => [beakerAt(i).x - 0.33, -1.76, beakerAt(i).x, y, -2.4]))]) { const far = Math.hypot(X - (x + 0.36), Y + 0.045 - 1.48, Zz + 0.085 - z); assert.ok(far < 0.66, `too far for the arm: ${far.toFixed(2)}`); const p = new THREE.Vector3(x, 0, z); room.collide(p, new THREE.Vector3()); assert.ok(Math.hypot(p.x - x, p.z - z) < 0.02, `the feet cannot stand at ${x}, ${z}`); }
  // every screen is in front of its frame (the air meter was hidden behind its own black frame until 2026-12-26)
  const inside = room as unknown as { meter: { map: THREE.Texture }; sign: { map: THREE.Texture }; jars: Record<Jar, { screen: { map: THREE.Texture } }> }, ray = new THREE.Raycaster();
  room.scene.updateMatrixWorld(true);
  const seen = (what: string, map: THREE.Texture, x: number, y: number) => { ray.set(new THREE.Vector3(x, y, -1.6), new THREE.Vector3(0, 0, -1)); const first = ray.intersectObjects(room.scene.children, true).find((h) => h.object instanceof THREE.Mesh && !(h.object.material as THREE.Material).transparent); assert.ok(first && ((first.object as THREE.Mesh).material as THREE.MeshBasicMaterial).map === map, `${what}: something covers the screen`); };
  for (const [dx, dy] of [[0, 0], [-0.45, -0.3], [0.45, -0.3]]) seen('air meter', inside.meter.map, METER.x + dx, METER.y + dy);
  for (const j of ['acid', 'salt', 'base'] as Jar[]) seen(j, inside.jars[j].screen.map, portOf(j).x + 0.38, portOf(j).y);
  for (const dx of [-0.36, 0, 0.36]) seen('air cleaner', inside.sign.map, SLOT.x + dx, 1.72);
  job.begin(); room.scene.updateMatrixWorld(true); SHELF.forEach((p, i) => { for (const dx of [-0.14, 0, 0.14]) seen(`name of filter ${i}`, room.filters[i].face.map, p.x + dx, p.y + 0.145); });
  // nobody walks out of the room or into the bench
  for (let i = 0; i < 4000; i++) { const p = new THREE.Vector3(Math.random() * 12 - 6, 0, Math.random() * 10 - 5); for (let k = 0; k < 3; k++) room.collide(p, new THREE.Vector3()); assert.ok(Math.abs(p.x) < 3.7 && Math.abs(p.z) < 2.7); }
  const used = process.cpuUsage(); console.log(`(${((used.user + used.system) / 1e6).toFixed(0)} s of work)`);
  console.log(`PASS: the whole job in three orders, wrong filters, litmus paper, wrong keys, reach and walls. To draw: ${draws} things, ${Math.round(tris / 1000)}k corners (triangles), ${lamps} lamps.`);
}
void main();
