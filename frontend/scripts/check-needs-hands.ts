// Needs vs Wants: when the mother strokes his head, her hand lies ON his hair: not in it, and not in the air above it.
// It runs the real movement (NeedsEngine.give) without a picture. Run from frontend/:  ../backend/node_modules/.bin/tsx scripts/check-needs-hands.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Person } from '../src/components/civic/city/person';
import { HAND, INDEX, INDEX2, JOINT, KNUCKLE } from '../src/components/civic/city/face';
import type { Paints } from '../src/components/civic/city/paint';
import { faced } from '../src/components/civic/space/folk';
import { ME_LOOK, MUM_LOOK, NeedsEngine } from '../src/components/civic/needs/engine';
import { STOOL } from '../src/components/civic/needs/places';

const paints = { toy: new THREE.MeshStandardMaterial() } as unknown as Paints, who = (k: typeof ME_LOOK, mood: 'calm' | 'smile') => new Person(paints, faced(k, 2, mood), null as unknown as THREE.Texture), V = () => new THREE.Vector3();
const me = who(ME_LOOK, 'calm'), mother = who(MUM_LOOK, 'calm'), scene = new THREE.Scene(), HEAD = 2; scene.add(me.root, mother.root);
const game = Object.assign(Object.create(NeedsEngine.prototype), { me, mother, paid: true, got: true, movie: { t: 0 }, time: 0, pos: new THREE.Vector3(STOOL.x - 0.06, 0, STOOL.z - 0.74), packet: new THREE.Mesh(), tmp: V(), from: V(), path: V(), glad: null, proud: null });
const skinOf = (p: Person) => p.root.children[0] as THREE.SkinnedMesh, mine = skinOf(me), hers = skinOf(mother), LEFT = new Set([HAND[0], KNUCKLE[0], JOINT[0], INDEX[0], INDEX2[0]]);
const pick = (m: THREE.SkinnedMesh, ok: (bone: number) => boolean) => { const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out: number[] = []; for (let i = 0; i < si.count; i++) { let all = true; for (let q = 0; q < 4; q++) if (sw.getComponent(i, q) > 0.02 && !ok(si.getComponent(i, q))) all = false; if (all) out.push(i); } return out; };
// his head seen from its middle: how far out the hair goes in each direction
const head = pick(mine, (b) => b === HEAD).map((i) => V().fromBufferAttribute(mine.geometry.attributes.position, i)), box = new THREE.Box3().setFromPoints(head), mid = box.getCenter(V()), dirs = head.map((v) => { const d = v.clone().sub(mid), r = d.length(); return { d: d.normalize(), r }; }).filter((x) => x.d.y > 0);
const hand = pick(hers, (b) => LEFT.has(b)); assert.ok(hand.length > 100 && dirs.length > 200);
const edge = (d: THREE.Vector3) => { let r = 0, near = -1, at = 0; for (const x of dirs) { const c = x.d.dot(d); if (c > 0.995 && x.r > r) r = x.r; if (c > near) { near = c; at = x.r; } } return r || at; };
let deep = -9, air = 9, worst = 0, high = 0; const rows: string[] = [];
for (let t = 0, n = 0; t < 5.8; t += 1 / 60, n++) {
  game.movie.t = t; game.time += 1 / 60; me.root.position.copy(game.pos); game.give(1 / 60); mother.update(1 / 60, 0); me.update(1 / 60, 0); if (n % 6 || t < 1.9 || t > 5.2) continue; scene.updateMatrixWorld(true);
  const back = mine.skeleton.bones[HEAD].matrixWorld.clone().multiply(mine.skeleton.boneInverses[HEAD]).invert(); let in1 = -9; hers.skeleton.update(); for (const i of hand) { const p = hers.getVertexPosition(i, V()).applyMatrix4(hers.matrixWorld).applyMatrix4(back).sub(mid), r = p.length(); if (p.y <= 0) continue; in1 = Math.max(in1, edge(p.normalize()) - r); }
  if (in1 > deep) { deep = in1; worst = t; } if (t > 2.9 && t < 4) { air = Math.min(air, in1); high = Math.max(high, -in1); } rows.push(`${t.toFixed(1)}s ${(in1 * 1000).toFixed(0)}`);
}
console.log(`deepest point of her hand in his hair, mm (below 0 = above it): ${rows.join(' | ')}`); console.log(`deepest ${(deep * 1000).toFixed(0)} mm at ${worst.toFixed(1)} s`);
assert.ok(deep < 0.012, 'her hand sinks into his hair'); assert.ok(high < 0.012, 'her hand hangs in the air over his head'); console.log('PASS');
