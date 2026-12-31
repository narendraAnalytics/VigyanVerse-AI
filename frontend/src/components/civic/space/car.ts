// Respect Their Space: the family's car. It is seen from outside AND from the back seat, so it is a real shell: two sides cut out of sheet
// metal with holes for the windows, a roof, a bonnet, glass, seats and a wheel (India: on the right). Front = +x, the middle is on the ground.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Build } from '../city/paint';

const F0 = { foot: 0 }, HALF = 0.92, SILL = 1.06;
/** How far the side stands from the middle at a height: the windows lean in. */
export const halfAt = (y: number): number => HALF - Math.max(0, y - SILL) * 0.2;
/** The windows of one side: [x, y] corners. */
const WINDOWS: [number, number][][] = [
  [[-1.98, 1.14], [-1.3, 1.12], [-1.3, 1.62], [-1.74, 1.6]],
  [[-1.2, 1.12], [-0.2, 1.11], [-0.2, 1.65], [-1.2, 1.63]],
  [[-0.1, 1.11], [1.06, 1.11], [0.56, 1.6], [0.4, 1.65], [-0.1, 1.65]],
];
const WHEELS = [1.42, -1.4], R = 0.35;
/** A sheet across the car between two places of the outline. */
function sheet(a: [number, number], b: [number, number], crown = 0, inset = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 12, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = p.getY(i) + 0.5, z = p.getX(i) * 2, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k; p.setXYZ(i, x, y + crown * (1 - z * z) , z * (halfAt(y) - inset)); } g.computeVertexNormals(); return g;
}
export class FamilyCar {
  readonly root = new THREE.Group(); private readonly body = new THREE.Group(); private readonly wheels: THREE.Mesh[] = []; private readonly glass: THREE.MeshStandardMaterial; private readonly mats: THREE.Material[] = []; private rock = 0; private rockV = 0;
  constructor(shadow: THREE.Texture) {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.15, side: THREE.DoubleSide, envMapIntensity: 1.5 }), soft = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }); this.glass = new THREE.MeshStandardMaterial({ color: '#5f7f86', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.2 }); this.mats.push(paint, soft, this.glass);
    const C = '#ece7da', D = '#22212a', CH = '#c9ccd2', b = new Build(), inn = new Build(), panes = new Build();
    // the sides
    const s = new THREE.Shape(); s.moveTo(-2.2, 0.36); s.quadraticCurveTo(-2.26, 0.7, -2.23, 1.0); s.quadraticCurveTo(-2.16, 1.2, -1.98, 1.62); s.quadraticCurveTo(-1.9, 1.74, -1.6, 1.755); s.lineTo(0.2, 1.76); s.quadraticCurveTo(0.5, 1.75, 0.66, 1.64); s.lineTo(1.24, 1.1); s.quadraticCurveTo(1.9, 1.04, 2.16, 0.88); s.quadraticCurveTo(2.27, 0.7, 2.24, 0.36); s.lineTo(WHEELS[0] + 0.42, 0.34); s.absarc(WHEELS[0], 0.35, 0.42, 0, Math.PI, false); s.lineTo(WHEELS[1] + 0.42, 0.34); s.absarc(WHEELS[1], 0.35, 0.42, 0, Math.PI, false); s.lineTo(-2.2, 0.36);
    for (const w of WINDOWS) { const h = new THREE.Path(); w.forEach(([x, y], i) => (i ? h.lineTo(x, y) : h.moveTo(x, y))); h.closePath(); s.holes.push(h); }
    const lean = (g: THREE.BufferGeometry, q: number, out: number) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), belly = Math.sin(Math.min(1, Math.max(0, (y - 0.36) / 0.72)) * Math.PI) * 0.035; p.setZ(i, q * (halfAt(y) + belly + out - 0.05 + p.getZ(i))); } g.computeVertexNormals(); return g; };
    for (const q of [-1, 1]) {
      b.add(lean(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 14 }), q, 0), C, 0, 0, 0, { foot: 0.35 });
      for (const w of WINDOWS) { const g = new THREE.ShapeGeometry(new THREE.Shape(w.map(([x, y]) => new THREE.Vector2(x, y)))); panes.add(lean(g, q, 0.018), '#fff', 0, 0, 0, F0); const line = new THREE.CatmullRomCurve3(w.map(([x, y]) => new THREE.Vector3(x, y, q * (halfAt(y) + 0.004))), true, 'catmullrom', 0.02); b.add(new THREE.TubeGeometry(line, 44, 0.016, 5, true), D, 0, 0, 0, F0); }
      for (const x of [-1.25, -0.15]) b.box(x, 0.46, q * (HALF + 0.03), 0.012, 0.62, 0.012, '#8d887c', F0); for (const x of [-1.02, 0.1]) b.box(x, 0.93, q * (HALF + 0.03), 0.17, 0.03, 0.035, CH, F0); b.box(-0.05, 0.42, q * (HALF + 0.035), 2.0, 0.07, 0.03, D, F0);
      b.box(1.0, 1.08, q * (HALF + 0.1), 0.12, 0.15, 0.2, C, F0).box(0.94, 1.1, q * (HALF + 0.1), 0.012, 0.11, 0.16, '#7d97a0', F0); b.box(2.08, 0.72, q * 0.68, 0.26, 0.15, 0.36, '#fff3cf', { ...F0, ry: q * -0.35 }).box(-2.2, 0.86, q * 0.74, 0.08, 0.34, 0.2, '#b3231c', F0);
      for (const x of WHEELS) b.add(new THREE.TorusGeometry(0.42, 0.03, 6, 24, Math.PI), D, x, 0.35, q * HALF, F0).add(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 20, 1, true, 0, Math.PI), '#15141a', x, 0.35, q * (HALF - 0.17), { ...F0, rx: Math.PI / 2, rz: Math.PI / 2 });
    }
    // across: bonnet, nose, roof, tail; the windscreen and the back window are glass
    b.add(sheet([1.22, 1.1], [2.14, 0.9], 0.05), C, 0, 0, 0, F0).add(sheet([2.14, 0.9], [2.25, 0.4], 0.0), C, 0, 0, 0, { foot: 0.3 }).add(sheet([-1.96, 1.66], [0.6, 1.68], 0.085), C, 0, 0, 0, F0).add(sheet([-2.21, 0.38], [-2.2, 1.1], 0), C, 0, 0, 0, { foot: 0.3 }); panes.add(sheet([0.6, 1.68], [1.22, 1.1], 0.03, 0.05), '#fff', 0, 0, 0, F0).add(sheet([-2.2, 1.1], [-1.96, 1.66], 0.02, 0.06), '#fff', 0, 0, 0, F0);
    b.box(2.25, 0.54, 0, 0.04, 0.22, 0.96, D, F0).box(2.27, 0.38, 0, 0.05, 0.1, 1.76, '#9b968a', F0).box(-2.24, 0.4, 0, 0.06, 0.14, 1.76, '#9b968a', F0).box(2.29, 0.4, 0, 0.012, 0.11, 0.46, '#f6f1e2', F0).box(-2.28, 0.56, 0, 0.012, 0.11, 0.46, '#f6f1e2', F0); for (let i = 0; i < 4; i++) b.box(2.275, 0.56 + i * 0.05, 0, 0.012, 0.012, 0.9, CH, F0); b.ball(2.28, 0.65, 0, 0.05, CH, { ...F0, s: [0.3, 1, 1] }); for (const q of [-1, 1]) b.box(-0.7, 1.77, q * 0.66, 1.9, 0.03, 0.035, '#4a4850', F0);
    // inside
    const S = '#7a5442', SOFT = '#d9b98c', SEAM = '#9a6e4e', T = '#8d6a49'; inn.box(0, 0.36, 0, 4.1, 0.04, 1.7, '#3a3036', F0).add(sheet([-1.94, 1.63], [0.58, 1.65], 0.06, 0.03), '#e2d8c4', 0, 0, 0, F0).box(1.02, 0.62, 0, 0.42, 0.42, 1.7, '#4b3f3c', F0).box(0.86, 0.98, 0, 0.36, 0.07, 1.66, '#6b5646', F0).box(0.74, 0.72, 0, 0.03, 0.24, 0.4, '#2a2730', F0);
    for (const q of [-1, 1]) inn.box(-0.1, 0.4, q * (HALF - 0.09), 3.2, 0.62, 0.05, T, F0).box(-0.72, 0.9, q * (HALF - 0.14), 0.62, 0.05, 0.1, '#5a4334', F0);
    // cushions with round edges, two raised bolsters and seams, as in a real car
    const pad = (x: number, y: number, z: number, w: number, h: number, d: number, r: number, colour: string, rz = 0) => inn.add(new RoundedBoxGeometry(w, h, d, 3, r), colour, x, y, z, { ...F0, rz });
    const seat = (x: number, z: number, w: number, places = 1) => { const one = w / places; pad(x, 0.5, z, 0.54, 0.2, w, 0.07, S); pad(x - 0.24, 0.93, z, 0.15, 0.66, w, 0.07, S, 0.16); for (let i = 0; i < places; i++) { const m = z - w / 2 + one * (i + 0.5), wide = one - 0.17; pad(x + 0.02, 0.6, m, 0.46, 0.12, wide, 0.05, SOFT); pad(x - 0.185, 0.93, m, 0.08, 0.5, wide, 0.038, SOFT, 0.16); for (const h of [0.8, 0.95, 1.08]) inn.box(x - 0.146 - (h - 0.93) * 0.16, h, m, 0.006, 0.006, wide - 0.05, SEAM, { ...F0, rz: 0.16 }); for (const q of [-1, 1]) { pad(x, 0.62, m + q * (one / 2 - 0.055), 0.48, 0.12, 0.085, 0.04, S); pad(x - 0.19, 0.9, m + q * (one / 2 - 0.055), 0.12, 0.48, 0.085, 0.04, S, 0.16); } } };
    const rest = (x: number, y: number, z: number) => { pad(x, y, z, 0.1, 0.19, 0.29, 0.045, S, 0.1); for (const q of [-0.06, 0.06]) inn.cyl(x + 0.01, y - 0.17, z + q, 0.007, 0.12, CH, F0); }; for (const q of [-1, 1]) { seat(0.32, q * 0.43, 0.54); rest(-0.02, 1.36, q * 0.43); inn.box(0.03, 0.62, q * 0.43, 0.012, 0.2, 0.36, '#6b4f3c', { ...F0, rz: 0.16 }); } seat(-0.98, 0, 1.5, 2); for (const z of [-0.4, 0.4]) rest(-1.33, 1.35, z);
    inn.add(new THREE.TorusGeometry(0.18, 0.016, 8, 26), D, 0.68, 0.98, 0.43, { ...F0, ry: Math.PI / 2, rz: 0 }).box(0.68, 0.965, 0.43, 0.02, 0.03, 0.34, D, F0); inn.ball(0.84, 1.36, 0, 0.022, '#f59a1c', F0).box(0.84, 1.38, 0, 0.006, 0.16, 0.006, '#8a5a34', F0); // a marigold bead under the mirror
    const shell = b.mesh(paint); const pane = panes.mesh(this.glass); pane.renderOrder = 6; this.body.add(shell, inn.mesh(soft), pane);
    const w = new Build().add(new THREE.CylinderGeometry(R, R, 0.22, 26), '#1b1a20', 0, 0, 0, { ...F0, rx: Math.PI / 2 }).add(new THREE.CylinderGeometry(R * 0.66, R * 0.66, 0.235, 22), '#aeb2b8', 0, 0, 0, { ...F0, rx: Math.PI / 2 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; w.box(Math.cos(a) * 0.12, Math.sin(a) * 0.12 - 0.035, 0, 0.07, 0.07, 0.245, '#3a3942', F0); } const tyre = w.geo();
    for (const x of WHEELS) for (const z of [-0.8, 0.8]) { const m = new THREE.Mesh(tyre, soft); m.position.set(x, R, z); this.wheels.push(m); this.root.add(m); }
    const under = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false })); under.position.y = 0.018; under.renderOrder = 1; this.root.add(this.body, under);
  }
  /** People who sit in it move with the body of the car. */
  seat(o: THREE.Object3D): void { this.body.add(o); }
  get inside(): THREE.Group { return this.body; }
  /** `press`: how hard the people push against it; `rolled` metres driven. */
  update(dt: number, time: number, press: number, rolled: number): void { this.rockV += (-(this.rock - Math.sin(time * 5.3) * Math.sin(time * 1.7) * press * 0.02) * 60 - this.rockV * 7) * dt; this.rock += this.rockV * dt; this.body.rotation.x = this.rock; this.body.position.y = Math.sin(time * 31) * 0.0012; for (const w of this.wheels) w.rotation.z = -rolled / R; }
}
