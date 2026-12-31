// Road Safety Hero: how the vehicles look. Every kind is built once in code (front = +x) and drawn as ONE instanced mesh per colour, so a
// busy road costs about twenty drawings. Riders wear helmets; nobody has a face (owner).
import * as THREE from 'three';
import { Build, Paints } from '../city/paint';
import { SIZE, type Kind, type Vehicle } from './traffic';

const F0 = { foot: 0 }, DARK = '#24222a', GLASS = '#33444f', RIM = '#b9bcc2', SKIN = ['#a8683f', '#8f5733', '#c08a5e'];
const wheelsOf: Record<Kind, [number, number, number, number][]> = { // x, z, radius, width
  car: [[1.18, 0.72, 0.31, 0.2], [1.18, -0.72, 0.31, 0.2], [-1.2, 0.72, 0.31, 0.2], [-1.2, -0.72, 0.31, 0.2]], auto: [[1.0, 0, 0.23, 0.11], [-0.78, 0.54, 0.23, 0.11], [-0.78, -0.54, 0.23, 0.11]],
  bus: [[3.1, 1.08, 0.49, 0.28], [3.1, -1.08, 0.49, 0.28], [-3, 1.08, 0.49, 0.28], [-3, -1.08, 0.49, 0.28]], truck: [[2.6, 0.98, 0.48, 0.28], [2.6, -0.98, 0.48, 0.28], [-2, 0.98, 0.48, 0.3], [-2, -0.98, 0.48, 0.3]],
  bike: [[0.68, 0, 0.31, 0.1], [-0.66, 0, 0.31, 0.12]], scooter: [[0.62, 0, 0.23, 0.1], [-0.6, 0, 0.23, 0.11]], cycle: [[0.55, 0, 0.33, 0.05], [-0.55, 0, 0.33, 0.05]],
};
/** Lamps: [x, y, z of the pair]. The red ones shine when the driver brakes, the yellow ones blink before a turn. */
const LAMPS: Record<Kind, { back: [number, number, number]; front: [number, number, number] }> = {
  car: { back: [-1.96, 0.76, 0.62], front: [1.95, 0.68, 0.6] }, auto: { back: [-1.36, 0.72, 0.5], front: [1.12, 0.95, 0.3] }, bus: { back: [-5.22, 0.95, 1.02], front: [5.22, 0.86, 1.0] }, truck: { back: [-4.02, 0.8, 0.95], front: [4.02, 0.86, 0.92] },
  bike: { back: [-0.98, 0.78, 0.1], front: [0.86, 0.95, 0.12] }, scooter: { back: [-0.88, 0.72, 0.09], front: [0.72, 0.86, 0.1] }, cycle: { back: [-0.9, 0.6, 0.02], front: [0.7, 0.8, 0.02] },
};
const shade = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);
/** A block whose top is drawn in: bonnets, cabins, roofs. */
export function hull(b: Build, x: number, y: number, z: number, w: number, h: number, d: number, c: THREE.ColorRepresentation, top: [number, number, number] = [1, 1, 0], foot = 0): void {
  const g = new THREE.BoxGeometry(w, h, d, 3, 2, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = p.getY(i) / h + 0.5, round = 1 - 0.05 * Math.pow(Math.abs((p.getX(i) / w) * 2), 4) * Math.pow(Math.abs((p.getZ(i) / d) * 2), 2); p.setX(i, p.getX(i) * (1 + (top[0] - 1) * k) + top[2] * k); p.setZ(i, p.getZ(i) * (1 + (top[1] - 1) * k) * round); } g.computeVertexNormals(); b.add(g, c, x, y + h / 2, z, { foot });
}
const limb = (b: Build, a: THREE.Vector3Tuple, c: THREE.Vector3Tuple, r: number, col: THREE.ColorRepresentation) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...c), d = q.clone().sub(p), l = d.length(), g = new THREE.CapsuleGeometry(r, l, 3, 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); b.add(g, col, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, F0); };
/** Somebody who sits: hips at (x, y), hands at (hx, hy), feet at (fx, fy). */
function rider(b: Build, x: number, y: number, hx: number, hy: number, fx: number, fy: number, shirt: string, legs: string, helmet: string | null, skin: string, half = 0.24, z = 0): void {
  const s = [x + 0.12, y + 0.5] as const; b.add(new THREE.CapsuleGeometry(0.155, 0.3, 4, 12), shirt, x + 0.05, y + 0.27, z, { ...F0, rz: -0.22, s: [0.8, 1, 1.12] });
  for (const k of [-1, 1]) { const kx = (x + fx) / 2 + 0.16, ky = Math.max(y + 0.02, (y + fy) / 2 + 0.2); limb(b, [x, y + 0.06, z + k * 0.09], [kx, ky, z + k * 0.15], 0.072, legs); limb(b, [kx, ky, z + k * 0.15], [fx, fy, z + k * 0.13], 0.056, legs); b.ball(fx + 0.05, fy - 0.02, z + k * 0.13, 0.06, '#3a2620', { ...F0, s: [1.7, 0.7, 0.8], seg: 8 }); const ex = (s[0] + hx) / 2 - 0.02, ey = (s[1] + hy) / 2 - 0.09; limb(b, [s[0], s[1] - 0.05, z + k * 0.17], [ex, ey, z + k * (half * 0.55 + 0.11)], 0.046, shirt); limb(b, [ex, ey, z + k * (half * 0.55 + 0.11)], [hx, hy, z + k * half], 0.036, skin); }
  b.cyl(x + 0.14, y + 0.52, z, 0.052, 0.12, skin, { ...F0, seg: 8 }); const hy2 = y + 0.72; if (helmet) b.ball(x + 0.17, hy2, z, 0.142, helmet, { ...F0, s: [1.1, 1.02, 0.95], seg: 16 }).ball(x + 0.235, hy2 - 0.02, z, 0.108, '#1e2a33', { ...F0, s: [0.88, 0.62, 1], seg: 12 }); else b.ball(x + 0.17, hy2, z, 0.115, skin, { ...F0, s: [0.95, 1.12, 0.85], seg: 14 }).ball(x + 0.15, hy2 + 0.035, z, 0.12, '#231815', { ...F0, s: [1, 0.95, 0.9], seg: 14 });
}
const plate = (b: Build, x: number, y: number, back = false) => b.box(x, y, 0, 0.02, 0.12, 0.42, back ? '#f4c21f' : '#f3efe2', F0);

const CARS = ['#d9d7d0', '#a3282c', '#2f5d8c', '#8d939b'], TWO: [string, string, string, string, string][] = [['#a3282c', '#e9d3a2', '#33506e', '#f4a620', SKIN[0]], ['#26455f', '#c86a5a', '#4a4046', '#e8e4da', SKIN[1]], ['#2b2a33', '#4fb0a5', '#5a4a3a', '#8e1d3f', SKIN[2]]];
const MAKE: Record<Kind, { n: number; f: (b: Build, i: number) => void }> = {
  car: { n: 4, f: (b, i) => {
    const c = CARS[i]; hull(b, 0, 0.26, 0, 3.86, 0.42, 1.66, c, [0.985, 0.98, 0], 0.5); hull(b, 0, 0.62, 0, 3.7, 0.2, 1.6, c, [0.93, 0.9, 0]); hull(b, -0.22, 0.8, 0, 2.5, 0.58, 1.46, GLASS, [0.66, 0.84, -0.08]); hull(b, -0.33, 1.35, 0, 1.62, 0.07, 1.23, c, [0.9, 0.92, 0]);
    for (const z of [-1, 1]) { b.box(-0.28, 0.8, z * 0.66, 0.07, 0.58, 0.05, c, { ...F0, rx: -z * 0.2 }).box(0.62, 0.93, z * 0.85, 0.16, 0.12, 0.12, c, F0).box(-0.28, 0.55, z * 0.822, 0.012, 0.28, 0.012, shade(c, 0.5), F0).box(0.1, 0.62, z * 0.825, 0.16, 0.03, 0.025, RIM, F0); for (const x of [1.18, -1.2]) b.add(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 18), '#17161c', x, 0.32, z * 0.8, { ...F0, rx: Math.PI / 2 }); }
    b.box(1.93, 0.42, 0, 0.05, 0.14, 1.0, '#22212a', F0).box(1.95, 0.3, 0, 0.04, 0.06, 1.4, shade(c, 0.6), F0); plate(b, 1.96, 0.3); plate(b, -1.95, 0.42, true);
  } },
  auto: { n: 1, f: (b) => {
    const g = '#1f7a45', y = '#f0b51c'; hull(b, -0.42, 0.26, 0, 1.7, 0.6, 1.24, g, [0.97, 0.97, 0], 0.5); hull(b, 0.72, 0.28, 0, 0.95, 0.44, 0.92, g, [0.72, 0.7, 0.05], 0.5); hull(b, 0.98, 0.66, 0, 0.34, 0.42, 0.72, g, [0.5, 0.86, -0.1]); b.box(0.68, 1.06, 0, 0.03, 0.56, 1.02, '#9cc3c9', { ...F0, rz: 0.2 }); hull(b, -0.3, 1.6, 0, 1.96, 0.17, 1.28, y, [0.86, 0.84, -0.02]);
    for (const z of [-1, 1]) b.box(0.66, 0.7, z * 0.53, 0.06, 0.98, 0.05, DARK, { ...F0, rz: 0.2 }).box(-0.36, 0.86, z * 0.58, 0.06, 0.76, 0.05, DARK, F0).box(-0.86, 0.86, z * 0.59, 0.74, 0.22, 0.05, g, F0).box(-0.42, 0.66, z * 0.622, 1.66, 0.05, 0.02, y, F0); b.box(-1.24, 0.86, 0, 0.06, 0.78, 1.2, y, F0).box(-0.72, 0.84, 0, 0.62, 0.16, 1.05, '#6a2f28', F0).box(-1.02, 0.98, 0, 0.14, 0.44, 1.05, '#6a2f28', F0).box(0.06, 0.8, 0, 0.42, 0.12, 0.6, '#6a2f28', F0);
    rider(b, 0.04, 0.9, 0.52, 1.12, 0.5, 0.44, '#c9a676', '#8a7455', null, SKIN[1]); plate(b, 1.2, 0.44); plate(b, -1.29, 0.4, true);
  } },
  bus: { n: 2, f: (b, i) => {
    const c = ['#b8372e', '#2a6a8c'][i], l = '#efe3c4'; hull(b, 0, 0.42, 0, 10.36, 1.05, 2.46, c, [1, 0.995, 0], 0.5); b.box(0, 1.44, 0, 10.3, 0.1, 2.44, l, F0); hull(b, 0, 1.54, 0, 10.24, 0.98, 2.38, GLASS, [0.995, 0.97, 0]); hull(b, 0, 2.52, 0, 10.34, 0.4, 2.42, l, [0.98, 0.9, 0]); hull(b, 0, 2.9, 0, 9.6, 0.14, 1.9, shade(l, 0.92), [0.95, 0.85, 0]);
    for (const z of [-1, 1]) for (let k = 0; k < 8; k++) b.box(-4.5 + k * 1.25, 1.54, z * 1.19, 0.1, 0.98, 0.06, c, F0); b.box(5.1, 1.54, 0, 0.06, 0.98, 0.09, c, F0).box(5.14, 2.56, 0, 0.06, 0.28, 1.5, '#1c1b22', F0).box(5.17, 2.62, 0, 0.02, 0.15, 1.15, '#ffb347', F0).box(5.2, 0.5, 0, 0.08, 0.2, 2.3, DARK, F0);
    for (const x of [3.1, -3]) for (const z of [-1, 1]) b.add(new THREE.CylinderGeometry(0.6, 0.6, 0.04, 20), '#15141a', x, 0.5, z * 1.225, { ...F0, rx: Math.PI / 2 }); b.box(4.2, 0.5, -1.235, 0.95, 1.98, 0.03, '#3c4a52', F0).box(4.2, 0.5, -1.25, 0.05, 1.98, 0.03, l, F0); for (const z of [-1, 1]) b.box(5.32, 1.75, z * 1.3, 0.05, 0.42, 0.2, DARK, F0); plate(b, 5.25, 0.55); plate(b, -5.2, 0.6, true);
  } },
  truck: { n: 1, f: (b) => truckBody(b) },
  bike: { n: 3, f: (b, i) => {
    const [c, shirt, legs, helmet, skin] = TWO[i]; hull(b, 0.12, 0.66, 0, 0.5, 0.2, 0.24, c, [0.8, 0.7, -0.04]); b.box(-0.32, 0.72, 0, 0.62, 0.09, 0.24, '#1f1d24', F0).box(0.02, 0.32, 0, 0.42, 0.3, 0.24, '#7c8088', F0).box(-0.82, 0.62, 0, 0.3, 0.05, 0.16, c, { ...F0, rz: -0.25 }).box(0.68, 0.62, 0, 0.36, 0.03, 0.12, c, F0); limb(b, [0.68, 0.32, 0.07], [0.44, 1.0, 0.07], 0.022, RIM); limb(b, [0.68, 0.32, -0.07], [0.44, 1.0, -0.07], 0.022, RIM); limb(b, [0.4, 1.03, -0.32], [0.4, 1.03, 0.32], 0.016, DARK); limb(b, [-0.1, 0.36, 0.17], [-0.86, 0.38, 0.17], 0.04, RIM); limb(b, [-0.25, 0.66, 0], [-0.62, 0.32, 0], 0.03, DARK); b.ball(0.6, 0.9, 0, 0.11, c, F0); for (const z of [-1, 1]) limb(b, [0.42, 1.04, z * 0.24], [0.38, 1.2, z * 0.34], 0.012, DARK);
    rider(b, -0.26, 0.8, 0.38, 1.07, 0.08, 0.36, shirt, legs, helmet, skin, 0.3); if (i === 1) rider(b, -0.62, 0.84, -0.3, 1.02, -0.32, 0.42, '#e0ac2e', '#5a3a5e', '#d9d7d0', SKIN[0], 0.17);
  } },
  scooter: { n: 3, f: (b, i) => {
    const [c, shirt, legs, helmet, skin] = [['#c9574b', '#6fa06a', '#4a4046', '#efe9da', SKIN[2]], ['#d9d2c0', '#8e4a8a', '#33506e', '#c23b2f', SKIN[0]], ['#4f8a96', '#e58a4a', '#5a4a3a', '#2f5d8c', SKIN[1]]][i]; hull(b, -0.46, 0.36, 0, 0.84, 0.36, 0.34, c, [0.9, 0.8, -0.02], 0.4); b.box(-0.38, 0.72, 0, 0.72, 0.1, 0.27, '#2a2228', F0).box(0.14, 0.28, 0, 0.56, 0.06, 0.32, shade(c, 0.6), F0); hull(b, 0.46, 0.3, 0, 0.12, 0.62, 0.4, c, [1, 0.62, -0.08]); b.ball(0.5, 0.98, 0, 0.14, c, { ...F0, s: [1.05, 0.72, 1.1] }).box(0.62, 0.44, 0, 0.42, 0.04, 0.14, c, F0); limb(b, [0.42, 1.0, -0.3], [0.42, 1.0, 0.3], 0.017, DARK); for (const z of [-1, 1]) limb(b, [0.44, 1.02, z * 0.22], [0.4, 1.17, z * 0.32], 0.012, DARK);
    rider(b, -0.32, 0.8, 0.4, 1.04, 0.18, 0.36, shirt, legs, helmet, skin, 0.27);
  } },
  cycle: { n: 1, f: (b) => { const c = '#2f6a4a'; for (const [a, d] of [[[-0.55, 0.33, 0], [-0.08, 0.3, 0]], [[-0.08, 0.3, 0], [0.36, 0.82, 0]], [[-0.22, 0.82, 0], [0.36, 0.82, 0]], [[-0.08, 0.3, 0], [-0.24, 0.92, 0]], [[-0.55, 0.33, 0], [-0.22, 0.82, 0]], [[0.55, 0.33, 0], [0.34, 0.98, 0]]] as [THREE.Vector3Tuple, THREE.Vector3Tuple][]) limb(b, a, d, 0.02, c); limb(b, [0.32, 1.0, -0.25], [0.32, 1.0, 0.25], 0.015, DARK); b.box(-0.26, 0.9, 0, 0.26, 0.06, 0.15, '#2a2228', F0); rider(b, -0.26, 0.92, 0.3, 1.04, 0.02, 0.3, '#f2efe2', '#33506e', '#c23b2f', SKIN[0], 0.22); } },
};
/** The painted truck: also the one that stands at the first road. */
export function truckBody(b: Build): void {
  const c = '#e07a1f', w = '#8a4a1e'; hull(b, 2.95, 0.5, 0, 2.05, 1.15, 2.24, c, [1, 0.99, 0], 0.4); hull(b, 2.86, 1.62, 0, 1.78, 0.82, 2.2, GLASS, [0.86, 0.95, -0.08]); hull(b, 2.75, 2.42, 0, 1.75, 0.34, 2.24, '#2f6f8a', [0.9, 0.9, -0.05]); b.box(3.99, 0.72, 0, 0.05, 0.5, 1.5, '#23222a', F0).box(4.02, 0.52, 0, 0.1, 0.18, 2.2, DARK, F0);
  for (const z of [-1, 1]) b.box(3.75, 1.6, z * 1.06, 0.1, 0.85, 0.08, c, F0).box(2.1, 1.6, z * 1.08, 0.1, 0.85, 0.08, c, F0).box(4.05, 1.65, z * 1.22, 0.05, 0.45, 0.2, DARK, F0);
  b.box(-1.05, 0.78, 0, 5.85, 0.16, 2.2, '#3a2c26', F0).box(-1.05, 0.5, 0, 6, 0.28, 0.9, '#28222a', F0); for (const z of [-1, 1]) { b.box(-1.05, 0.94, z * 1.11, 5.85, 1.95, 0.07, w, F0); for (let k = 0; k < 9; k++) b.box(-3.75 + k * 0.68, 0.94, z * 1.16, 0.07, 1.98, 0.04, k % 2 ? '#d9b13a' : '#2f6f8a', F0); for (const y of [1.35, 2.05, 2.75]) b.box(-1.05, y, z * 1.155, 5.85, 0.08, 0.05, '#c8452a', F0); for (let k = 0; k < 8; k++) b.add(new THREE.CircleGeometry(0.17, 12), ['#f4d35e', '#f07fb0'][k % 2], -3.4 + k * 0.68, 1.72, z * 1.17, { ...F0, ry: z > 0 ? 0 : Math.PI }); }
  for (const x of [-3.96, 1.86]) b.box(x, 0.94, 0, 0.07, 1.95, 2.2, w, F0); b.box(-1.05, 2.5, 0, 5.7, 0.34, 2.1, '#6f6a4a', F0).box(-4.02, 1.3, 0, 0.03, 0.5, 1.7, '#f4d35e', F0); plate(b, 4.06, 0.55); plate(b, -4.03, 0.62, true);
}
/** One vehicle as a normal mesh, with its wheels: things that stand. */
export function still(kind: Kind, i: number, p: Paints): THREE.Mesh { const b = new Build(); MAKE[kind].f(b, i); for (const [x, z, r, w] of wheelsOf[kind]) b.add(new THREE.CylinderGeometry(r, r, w, 18), '#1d1c22', x, r, z, { foot: 0, rx: Math.PI / 2 }).add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12), RIM, x, r, z, { foot: 0, rx: Math.PI / 2 }); return b.mesh(p.toy, true); }

/** Three friends on one motorbike, nobody with a helmet: only for the driver's part. */
export function trio(m: THREE.Material): THREE.Mesh { const b = new Build(); MAKE.bike.f(b, 0); rider(b, -0.6, 0.84, -0.28, 1.02, -0.3, 0.42, '#e0ac2e', '#5a3a5e', null, SKIN[0], 0.17); rider(b, -0.93, 0.88, -0.62, 1.06, -0.64, 0.44, '#8e1d3f', '#33506e', null, SKIN[1], 0.17); for (const [x, z, r, w] of wheelsOf.bike) b.add(new THREE.CylinderGeometry(r, r, w, 18), '#1d1c22', x, r, z, { foot: 0, rx: Math.PI / 2 }).add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12), RIM, x, r, z, { foot: 0, rx: Math.PI / 2 }); return b.mesh(m, true); }
const MAX: Record<Kind, number> = { car: 16, auto: 22, bus: 12, truck: 10, bike: 16, scooter: 16, cycle: 10 }, M = new THREE.Matrix4(), N = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Draws the whole traffic. */
export class Fleet {
  readonly root = new THREE.Group(); private readonly kinds = new Map<Kind, THREE.InstancedMesh[]>(); private readonly wheels: THREE.InstancedMesh; private readonly lamps: THREE.InstancedMesh; private readonly shades: THREE.InstancedMesh; private readonly dip = new WeakMap<Vehicle, number>();
  private readonly red = new THREE.Color('#ff2a14').multiplyScalar(2.4); private readonly dim = new THREE.Color('#5c1512'); private readonly amber = new THREE.Color('#ff9a10').multiplyScalar(2.2); private readonly white = new THREE.Color('#fff2cf');
  constructor(p: Paints, shadow: THREE.Texture) {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const q = new THREE.InstancedMesh(g, m, n); q.count = 0; q.frustumCulled = false; this.root.add(q); return q; };
    for (const kind of Object.keys(MAKE) as Kind[]) this.kinds.set(kind, Array.from({ length: MAKE[kind].n }, (_, i) => { const b = new Build(); MAKE[kind].f(b, i); return inst(b.geo(), p.toy, MAX[kind]); }));
    const w = new Build().add(new THREE.CylinderGeometry(1, 1, 1, 18), '#1d1c22', 0, 0, 0, { foot: 0, rx: Math.PI / 2 }).add(new THREE.CylinderGeometry(0.6, 0.6, 1.06, 14), '#8e9198', 0, 0, 0, { foot: 0, rx: Math.PI / 2 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; w.box(Math.cos(a) * 0.32, Math.sin(a) * 0.32 - 0.05, 0, 0.1, 0.1, 1.1, '#2d2c34', { foot: 0 }); }
    this.wheels = inst(w.geo(), p.toy, 320); this.lamps = inst(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 480); this.lamps.setColorAt(0, this.dim);
    this.shades = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }), 90); this.shades.renderOrder = 1;
  }
  draw(all: readonly Vehicle[], dt: number, time: number): void {
    const n = new Map<THREE.InstancedMesh, number>(); let w = 0, l = 0, s = 0; const blink = time % 0.8 < 0.42;
    for (const v of all) {
      const list = this.kinds.get(v.kind)!, m = list[v.look % list.length], i = n.get(m) ?? 0; if (i >= MAX[v.kind]) continue; n.set(m, i + 1); const z = SIZE[v.kind], two = v.kind === 'bike' || v.kind === 'scooter' || v.kind === 'cycle';
      const dip = THREE.MathUtils.damp(this.dip.get(v) ?? 0, THREE.MathUtils.clamp(v.a * (two ? 0.007 : 0.0045), -0.05, 0.03), 7, dt); this.dip.set(v, dip); const yaw = Math.atan2(-v.dz, v.dx), rock = Math.sin(time * 5 + v.id) * 0.004 * Math.min(1, v.v / 6);
      Q.setFromEuler(E.set(rock, yaw, dip, 'YXZ')); M.compose(P.set(v.x, 0, v.z), Q, S.set(1, 1, 1)); m.setMatrixAt(i, M); Q.setFromAxisAngle(UP, yaw); M.compose(P, Q, S);
      for (const [x, wz, r, wide] of wheelsOf[v.kind]) if (w < 320) this.wheels.setMatrixAt(w++, N.compose(P.set(x, r, wz), Q.setFromEuler(E.set(0, 0, -v.s / r)), S.set(r, r, wide)).premultiply(M));
      const lamp = (x: number, y: number, lz: number, size: number, c: THREE.Color) => { if (l < 480) { this.lamps.setMatrixAt(l, N.compose(P.set(x, y, lz), Q.identity(), S.set(0.04, size, size * 1.5)).premultiply(M)); this.lamps.setColorAt(l++, c); } }, { back, front } = LAMPS[v.kind], big = two ? 0.045 : 0.08;
      if (v.kind !== 'cycle') for (const k of two ? [0] : [-1, 1]) { lamp(back[0], back[1], back[2] * k, big, v.braking ? this.red : this.dim); lamp(front[0], front[1], front[2] * k, big * 1.15, this.white); if (v.blink && k === v.blink && blink) { lamp(front[0] - 0.05, front[1] + 0.02, (front[2] + 0.12) * k, 0.07, this.amber); lamp(back[0], back[1] + 0.16, back[2] * k, 0.07, this.amber); } }
      if (s < 90) this.shades.setMatrixAt(s++, N.compose(P.set(0, 0.02 + (v.id % 9) * 0.0012, 0), Q.identity(), S.set(z.l * 1.22, 1, z.w * 1.5)).premultiply(M));
    }
    for (const list of this.kinds.values()) for (const m of list) { m.count = n.get(m) ?? 0; m.instanceMatrix.needsUpdate = true; } this.wheels.count = w; this.lamps.count = l; this.shades.count = s; for (const m of [this.wheels, this.lamps, this.shades]) m.instanceMatrix.needsUpdate = true; if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }
}
