// Oxygen Zero, job 5 "Fly home": the ship, built from code. Its engine is a glass chamber with room for three loads of gas, so the
// student sees what goes in and what is made. The nose points to +z in the ship's own space; the pod docks there and becomes the cockpit.
import * as THREE from 'three';
import { nameTag } from '../cell-rescue/world';

/** The three places for the loads, in the ship's own space, and the size of a molecule in them. */
export const SEATS = [-1, 0, 1].map((i) => new THREE.Vector3(0, 0, 0.3 + i * 1.32));
export const SMALL = 0.56;
/** The pod's place, and the mouth of the nozzle. */
export const DOCK = new THREE.Vector3(0, 0.05, 4.05);
export const NOZZLE = new THREE.Vector3(0, 0, -4.7);

export interface Ship {
  group: THREE.Group;
  tag: THREE.Sprite;
  /** how brightly the chamber glows, 0-1 */
  heat: (k: number) => void;
  /** the fire behind the nozzle, 0-1 */
  fire: (k: number, time: number) => void;
  /** the little igniter flashes */
  spark: (k: number) => void;
  /** the empty places, 0-2 */
  rings: THREE.MeshBasicMaterial[];
}

export function makeShip(glowMap: THREE.Texture): Ship {
  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = group) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; into.add(m); return m; };
  /** A round part lying along the ship: r at the back, R at the front. */
  const tube = (r: number, R: number, len: number, mat: THREE.Material, z: number, open = false) => { const m = add(new THREE.CylinderGeometry(R, r, len, 44, 1, open), mat, 0, 0, z); m.rotation.x = Math.PI / 2; return m; };
  const white = new THREE.MeshStandardMaterial({ color: '#f1ece1', roughness: 0.42, metalness: 0.08 }), orange = new THREE.MeshStandardMaterial({ color: '#f07a24', roughness: 0.42, metalness: 0.1, emissive: '#7a2c05', emissiveIntensity: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: '#8f97a3', roughness: 0.3, metalness: 0.85 }), dark = new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.55, metalness: 0.5, side: THREE.DoubleSide }), gold = new THREE.MeshStandardMaterial({ color: '#d9a03c', roughness: 0.3, metalness: 0.9 });

  // the glass chamber, held by four golden bars
  const glass = new THREE.MeshStandardMaterial({ color: '#dff6ff', roughness: 0.05, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, emissive: '#6fb8d8', emissiveIntensity: 0.18 });
  tube(1.06, 1.06, 4.2, glass, 0.3, true).castShadow = false;
  // a dark wall behind and below the molecules, so that the white H atoms are easy to see
  const back = add(new THREE.CylinderGeometry(1.02, 1.02, 4.15, 40, 1, true, -Math.PI / 4, Math.PI), new THREE.MeshStandardMaterial({ color: '#1b2c52', roughness: 0.7, side: THREE.DoubleSide }), 0, 0, 0.3); back.rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; add(new THREE.CylinderGeometry(0.06, 0.06, 4.3, 10), gold, Math.cos(a) * 1.12, Math.sin(a) * 1.12, 0.3).rotation.x = Math.PI / 2; }
  for (const z of [-1.85, 2.45]) add(new THREE.TorusGeometry(1.12, 0.13, 14, 50), steel, 0, 0, z);
  const rings = SEATS.map((p) => { const mat = new THREE.MeshBasicMaterial({ color: '#bfefff', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }), m = add(new THREE.RingGeometry(0.5, 0.56, 44), mat, p.x, -0.45, p.z); m.rotation.x = -Math.PI / 2; m.castShadow = false; return mat; });

  // the front: a collar and the docking ring for the pod
  tube(1.1, 0.8, 0.7, white, 2.85); tube(0.82, 0.82, 0.16, orange, 3.22); add(new THREE.TorusGeometry(0.72, 0.09, 12, 44), gold, 0, 0, 3.32);
  // the back: the engine room, its orange belt and the nozzle bell
  tube(0.86, 1.12, 1.3, white, -2.55); tube(0.98, 1.02, 0.2, orange, -2.75); tube(0.5, 0.62, 0.4, steel, -3.35);
  const bell = add(new THREE.LatheGeometry([[0.4, 0], [0.46, 0.25], [0.68, 0.7], [0.88, 1.15]].map(([x, y]) => new THREE.Vector2(x, y)), 44), dark, 0, 0, -3.5); bell.rotation.x = -Math.PI / 2;
  add(new THREE.TorusGeometry(0.88, 0.05, 10, 44), steel, 0, 0, -4.65);
  // two side tanks and four fins
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.32, 1.5, 10, 24), white, s * 1.35, -0.25, -2.5).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.33, 0.05, 10, 30), orange, s * 1.35, -0.25, -2);
    const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(1.5, -0.9); fin.lineTo(1.5, -1.5); fin.lineTo(0, -1.2); fin.closePath();
    const f = add(new THREE.ExtrudeGeometry(fin, { depth: 0.09, bevelEnabled: false }), orange, s * 1.5, -0.2, -2.1); f.rotation.x = Math.PI / 2; f.scale.x = s;
  }
  const up = add(new THREE.BoxGeometry(0.09, 1.1, 0.9), orange, 0, 1.35, -2.8); up.rotation.x = -0.35;
  const lamp = add(new THREE.SphereGeometry(0.09, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 0.8) }), 0, 1.02, 2.8); lamp.castShadow = false;

  const glow = (color: string, x: number, y: number, z: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.set(x, y, z); group.add(s); return s; };
  const warm = glow('#ffb45a', 0, 0, 0.3), flash = glow('#fff0b8', 0, 0.1, -1.6), halo = glow('#8fc8ff', 0, 0, NOZZLE.z - 0.5);
  warm.scale.set(8, 5, 1);
  // a hydrogen flame is pale blue: a wide outer cone and a white one inside
  const cones = ([[0.8, 5.4, new THREE.Color(0.35, 0.85, 1.9), 0.4], [0.5, 3.4, new THREE.Color(1.5, 1.9, 2.4), 0.6]] as const).map(([r, len, color, opacity]) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 28, 1, true).translate(0, len / 2, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(0, 0, NOZZLE.z + 0.25); m.rotation.x = -Math.PI / 2; m.visible = false; group.add(m); return m;
  });

  const tag = nameTag('Your ship home', '#fff6e0', '#43235a', 0.8); tag.position.set(0, 2.5, 0.3); group.add(tag);
  return {
    group, tag, rings,
    heat: (k) => { glass.emissive.set('#6fb8d8').lerp(new THREE.Color('#ffb040'), Math.min(1, k)); glass.emissiveIntensity = 0.18 + k * 0.22; warm.material.opacity = k * 0.26; },
    spark: (k) => { flash.material.opacity = k; flash.scale.setScalar(1 + k * 2.4); },
    fire: (k, time) => {
      const f = k * (0.92 + 0.06 * Math.sin(time * 41) + 0.05 * Math.sin(time * 67));
      for (const c of cones) { c.visible = k > 0.02; c.scale.set(0.5 + k * 0.5, Math.max(0.01, f), 0.5 + k * 0.5); }
      halo.material.opacity = k * 0.55; halo.scale.setScalar(2 + f * 4);
    },
  };
}
