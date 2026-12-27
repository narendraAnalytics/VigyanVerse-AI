// The porch outside the hatch, where the mission starts: an open steel grating (the Earth is seen through it), a painted round plate
// for the boots, a bent handrail on the left, small lights along the sides, and two brackets that hold it on the station.
import * as THREE from 'three';
import { add, box, canvasTexture, cyl, std } from './kit';
import type { Solids } from './solids';

export interface Floor { y: number; x0: number; x1: number; z0: number; z1: number }

export function porch(s: THREE.Object3D, S: Solids, f: Floor, stand: THREE.Vector3, metal: THREE.Material, rail: THREE.Material): void {
  const wide = f.x1 - f.x0, deep = f.z1 - f.z0, mid = (f.z0 + f.z1) / 2, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const steel = std('#8f96a3', 0.42, 0.8), dark = std('#3a404c', 0.5, 0.6), o = new THREE.Object3D();
  const many = (geo: THREE.BufferGeometry, mat: THREE.Material, places: number[][]) => {
    const m = new THREE.InstancedMesh(geo, mat, places.length);
    places.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = m.receiveShadow = true; s.add(m);
  };
  /** a pipe that is bent, not cut */
  const pipe = (pts: number[][], r: number, mat: THREE.Material) => {
    const path = new THREE.CurvePath<THREE.Vector3>(), P = pts.map(([x, y, z]) => V(x, y, z)), bend = 0.13;
    let from = P[0];
    for (let i = 1; i < P.length; i++) {
      if (i === P.length - 1) { path.add(new THREE.LineCurve3(from, P[i])); break; }
      const a = P[i].clone().add(P[i - 1].clone().sub(P[i]).setLength(bend)), b = P[i].clone().add(P[i + 1].clone().sub(P[i]).setLength(bend));
      path.add(new THREE.LineCurve3(from, a)); path.add(new THREE.QuadraticBezierCurve3(a, P[i], b)); from = b;
    }
    add(s, new THREE.TubeGeometry(path, 72, r, 12), mat);
  };

  // the frame
  for (const x of [f.x0 + 0.045, f.x1 - 0.045]) add(s, box(0.09, 0.13, deep, 0.018), metal, { x, y: f.y - 0.065, z: mid });
  for (const z of [f.z0 + 0.09, f.z1 - 0.045]) add(s, box(wide - 0.1, 0.13, 0.09, 0.018), metal, { y: f.y - 0.066, z });
  add(s, box(0.05, 0.09, deep - 0.2, 0.012), dark, { y: f.y - 0.1, z: mid });
  // the grating: tall thin bars, and round rods across them
  const bars: number[][] = [], rods: number[][] = [];
  for (let x = f.x0 + 0.155; x < f.x1 - 0.12; x += 0.094) bars.push([x, f.y - 0.026, mid]);
  for (let z = f.z0 + 0.24; z < f.z1 - 0.12; z += 0.155) rods.push([0, f.y - 0.012, z]);
  many(new THREE.BoxGeometry(0.02, 0.05, deep - 0.16), steel, bars); many(new THREE.BoxGeometry(wide - 0.16, 0.018, 0.02), steel, rods);
  // bolts in the corners
  const bolts: number[][] = [];
  for (const x of [f.x0 + 0.045, f.x1 - 0.045]) for (const z of [1.7, 2.35, 3, 3.6]) bolts.push([x, f.y + 0.002, z]);
  many(cyl(0.017, 0.012, 6), dark, bolts);

  // the front edge is painted, so that it is seen in time
  const warn = canvasTexture(256, 32, (g, w, h) => {
    g.fillStyle = '#e9b52f'; g.fillRect(0, 0, w, h); g.fillStyle = '#23262e';
    for (let x = -h; x < w + h; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.fill(); }
  });
  warn.wrapS = THREE.RepeatWrapping; warn.repeat.set(5, 1);
  const paint = std('#ffffff', 0.6, 0.15, { map: warn });
  add(s, new THREE.PlaneGeometry(wide - 0.14, 0.06), paint, { y: f.y + 0.002, z: f.z1 - 0.045, rx: -Math.PI / 2, cast: false });
  add(s, new THREE.PlaneGeometry(wide - 0.14, 0.08), paint, { y: f.y - 0.065, z: f.z1 + 0.002, cast: false });

  // the round plate where the astronaut starts: rough, with the marks for two boots
  const plate = canvasTexture(512, 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#4a515e'; g.fillRect(0, 0, w, w); g.fillStyle = '#5b6371';
    for (let y = 8; y < w; y += 20) for (let x = 8 + ((y / 20) % 2 | 0) * 10; x < w; x += 20) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#e9b52f'; g.lineWidth = 16; g.beginPath(); g.arc(c, c, c - 26, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 7;
    for (const k of [-1, 1]) { g.beginPath(); g.roundRect(c + k * 78 - 46, c - 112, 92, 190, 42); g.stroke(); }
  });
  add(s, cyl(0.46, 0.03, 56), dark, { x: stand.x, y: f.y - 0.0145, z: stand.z });
  add(s, new THREE.CircleGeometry(0.45, 56), std('#ffffff', 0.78, 0.2, { map: plate }), { x: stand.x, y: f.y + 0.0025, z: stand.z, rx: -Math.PI / 2, cast: false });

  // soft lights along both sides
  const lamp = std('#dcebff', 0.4, 0, { emissive: '#bcd9ff', emissiveIntensity: 1.5 });
  for (const k of [-1, 1]) add(s, box(0.014, 0.02, deep - 0.62, 0.006), lamp, { x: k * (wide / 2 - 0.1), y: f.y + 0.002, z: mid + 0.1, cast: false });

  // the handrail on the left: one bent pipe, a second bar half way up, and feet screwed on the frame
  const x = f.x0 + 0.045, top = f.y + 1, z0 = 1.98, z1 = 3.52;
  pipe([[x, f.y, z0], [x, top, z0], [x, top, z1], [x, f.y, z1]], 0.032, rail);
  add(s, cyl(0.02, z1 - z0, 10), rail, { x, y: f.y + 0.52, z: mid + 0.225, rx: Math.PI / 2 });
  add(s, cyl(0.024, 1, 10), rail, { x, y: f.y + 0.5, z: 2.75 });
  for (const z of [z0, 2.75, z1]) { add(s, cyl(0.062, 0.02, 20), metal, { x, y: f.y + 0.01, z }); add(s, cyl(0.036, 0.07, 16), dark, { x, y: f.y + 0.05, z }); }
  S.box(0, f.y - 0.06, mid, wide, 0.12, deep);
  S.bar(V(x, top, z0 + 0.06), V(x, top, z1 - 0.06), 0.034, true); S.bar(V(x, f.y + 0.52, z0), V(x, f.y + 0.52, z1), 0.022);
  for (const z of [z0, 2.75, z1]) S.bar(V(x, f.y, z), V(x, top - 0.05, z), 0.033);

  // the brackets below: from the front of the porch back to the round wall of the station
  for (const k of [-1.35, 1.35]) {
    const a = V(k, f.y - 0.13, 3.3), b = V(k, f.y - 0.36, 0.78), d = b.clone().sub(a), m = add(s, cyl(0.045, d.length(), 14), metal);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); S.bar(a, b, 0.047);
    add(s, box(0.16, 0.05, 0.2, 0.015), dark, { x: k, y: f.y - 0.145, z: 3.3 });
    add(s, box(0.16, 0.1, 0.2, 0.02), dark, { x: k, y: f.y - 0.36, z: 0.82 });
  }
}
