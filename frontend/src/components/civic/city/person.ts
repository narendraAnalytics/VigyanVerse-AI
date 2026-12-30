// Clean City Mission: the people. One body of natural proportions, built in code, with bones (elbows, knees, feet) and clothes: each
// person is ONE skinned mesh, so a busy lane stays cheap. No faces (owner). The feet follow the speed, so nobody slides.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Build, Paints, canvasTexture, clamp, damp, noise, smooth } from './paint';

export interface Look { shirt: string; legs: string; skin?: string; hair?: string; cap?: string; /** metres */ tall?: number; sari?: string; vest?: boolean; /** a long shirt */ kurta?: boolean; shorts?: boolean; bald?: boolean; /** a school bag on the back */ pack?: string }
export type Pose = 'free' | 'pick' | 'carry' | 'show' | 'scrub' | 'pull' | 'wave';

const HIPS = 0, SPINE = 1, HEAD = 2, ARM = [3, 5], FORE = [4, 6], THIGH = [7, 10], CALF = [8, 11], FOOT = [9, 12];
type Weights = (x: number, y: number) => [number, number][];
const only = (b: number): Weights => () => [[b, 1]];
/** `hi` above the joint, `lo` below it, soft in between. */
const bend = (hi: number, lo: number, y0: number, half: number): Weights => (_, y) => { const k = smooth((y - y0 + half) / (half * 2)); return [[hi, k], [lo, 1 - k]]; };

class Body {
  private readonly parts: THREE.BufferGeometry[] = [];
  add(w: Weights, f: (b: Build) => void): this {
    const b = new Build(); f(b); const g = b.geo(), p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) w(p.getX(i), p.getY(i)).slice(0, 4).forEach(([bone, k], q) => { si[i * 4 + q] = bone; sw[i * 4 + q] = k; });
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); this.parts.push(g); return this;
  }
  geo(): THREE.BufferGeometry { const g = mergeGeometries(this.parts)!; this.parts.forEach((p) => p.dispose()); return g; }
}
/** A round shape from [height, radius] pairs, lowest first. */
const turned = (rows: [number, number][], seg = 14, steps = rows.length * 2): THREE.BufferGeometry => new THREE.LatheGeometry(new THREE.SplineCurve(rows.map(([y, r]) => new THREE.Vector2(r, y))).getPoints(steps).map((v) => v.setX(Math.max(0, v.x))), seg);
const reshape = (g: THREE.BufferGeometry, f: (v: THREE.Vector3) => void): THREE.BufferGeometry => { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { f(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
/** A cloth band along a curve; seen from both sides. */
function band(points: THREE.Vector3Tuple[], w0: number, w1: number, side: THREE.Vector3Tuple): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), n = 18, pos: number[] = [], s = new THREE.Vector3(...side).normalize();
  const at = (i: number, k: number) => { const p = c.getPoint(i / n), w = w0 + ((w1 - w0) * i) / n; return [p.x + s.x * w * k, p.y + s.y * w * k, p.z + s.z * w * k]; };
  for (let i = 0; i < n; i++) { const a = at(i, -0.5), b = at(i, 0.5), d = at(i + 1, -0.5), e = at(i + 1, 0.5); pos.push(...a, ...b, ...d, ...b, ...e, ...d, ...a, ...d, ...b, ...b, ...d, ...e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.computeVertexNormals(); return g;
}

/** The body stands 1.55 m tall in these numbers; `tall` scales it. */
const TALL = 1.55, HIP = 0.8, THIGH_L = 0.35, CALF_L = 0.35, SHOULDER = 1.185, ARM_X = 0.152, LEG_X = 0.068;
function dress(k: Look): THREE.BufferGeometry {
  const o = { foot: 0.45 }, q = { foot: 0 }, skin = k.skin ?? '#a8683f', deep = new THREE.Color(skin).multiplyScalar(0.82), hair = k.hair ?? '#231815', shoe = k.shorts ? '#7a3423' : '#4a2f22', body = new Body();
  const flat = 0.68, waist = bend(SPINE, HIPS, 0.92, 0.08), shade = (c: string, m: number) => new THREE.Color(c).multiplyScalar(m);
  // a long cloth goes with both legs
  const skirt: Weights = (x, y) => { const t = clamp((0.8 - y) / 0.62, 0, 1) * 0.72, r = smooth(x / 0.2 + 0.5); return [[HIPS, 1 - t], [THIGH[0], t * (1 - r)], [THIGH[1], t * r]]; };

  // shirt, collar, buttons
  body.add(waist, (b) => { b.add(turned([[0.755, 0.13], [0.765, 0.14], [0.86, 0.133], [0.95, 0.122], [1.05, 0.13], [1.13, 0.139], [1.19, 0.13], [1.225, 0.098], [1.25, 0.06], [1.262, 0.045]], 22), k.shirt, 0, 0, 0, { ...o, s: [1.04, 1, flat] }); }).add(only(SPINE), (b) => { b.ball(0, 1.172, -0.004, 0.176, k.vest ? '#f28a1e' : k.shirt, { ...q, s: [1, 0.36, 0.42], seg: 20 }); });
  body.add(only(SPINE), (b) => {
    const c = shade(k.shirt, 0.8); b.add(new THREE.TorusGeometry(0.05, 0.013, 7, 18), c, 0, 1.25, 0.002, { ...q, rx: 1.42 });
    for (const s of [-1, 1]) b.box(s * 0.03, 1.2, 0.071, 0.05, 0.034, 0.01, c, { ...q, rz: s * 0.55, rx: -0.55 });
    if (!k.sari && !k.vest) { b.box(0, 0.96, 0.0835, 0.021, 0.23, 0.012, shade(k.shirt, 0.9), q); for (let i = 0; i < 4; i++) b.ball(0, 0.98 + i * 0.058, 0.0915, 0.0065, '#fff3da', { ...q, seg: 7 }); b.box(0.06, 1.07, 0.081, 0.056, 0.062, 0.012, shade(k.shirt, 0.88), { ...q, ry: 0.32 }); }
    if (k.vest) { b.add(turned([[0.85, 0.137], [0.95, 0.133], [1.05, 0.139], [1.13, 0.147], [1.19, 0.138], [1.225, 0.105]], 20), '#f28a1e', 0, 0, 0, { ...q, s: [1.06, 1, flat + 0.04] }); for (const y of [0.93, 1.06]) b.add(turned([[y, 0.142], [y + 0.012, 0.146], [y + 0.034, 0.146], [y + 0.045, 0.142]], 20), '#f7f1b0', 0, 0, 0, { ...q, s: [1.06, 1, flat + 0.05] }); }
  });
  if (k.pack) body.add(only(SPINE), (b) => { const c = k.pack!, d = shade(c, 0.75); b.ball(0, 1.04, -0.155, 0.13, c, { ...q, s: [1, 1.28, 0.62] }).ball(0, 0.985, -0.215, 0.085, d, { ...q, s: [1, 0.9, 0.5] }).box(0, 1.19, -0.15, 0.06, 0.02, 0.02, d, q); for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.105, 0.013, 5, 16), d, s * 0.082, 1.11, -0.008, { ...q, ry: Math.PI / 2 }); });
  if (k.kurta) body.add(skirt, (b) => { b.add(turned([[0.44, 0.158], [0.5, 0.155], [0.65, 0.146], [0.8, 0.137], [0.88, 0.128]], 22), k.shirt, 0, 0, 0, { ...o, s: [1.05, 1, 0.76] }); });

  // legs
  if (k.sari) {
    const folds = reshape(turned([[0.05, 0.176], [0.1, 0.172], [0.3, 0.16], [0.55, 0.153], [0.78, 0.144], [0.9, 0.13], [0.97, 0.12]], 44, 16), (v) => { const a = Math.atan2(v.z, v.x), front = smooth(Math.sin(a) * 1.4), d = clamp((0.9 - v.y) / 0.5, 0, 1), m = 1 + Math.sin(a * 13) * 0.045 * d * (0.35 + front * 0.65); v.x *= m; v.z *= m; });
    body.add((x, y) => (y > 0.86 ? waist(x, y) : skirt(x, y)), (b) => { b.add(folds, k.sari!, 0, 0, 0, { ...o, s: [1.04, 1, 0.82] }); }).add(skirt, (b) => { b.add(turned([[0.052, 0.181], [0.075, 0.18], [0.1, 0.176]], 44, 4), '#f6c12c', 0, 0, 0, { ...q, s: [1.04, 1, 0.83] }); });
    body.add(waist, (b) => { b.add(band([[-0.14, 0.93, 0.06], [-0.06, 1.02, 0.108], [0.03, 1.13, 0.116], [0.09, 1.225, 0.075], [0.105, 1.262, 0], [0.1, 1.2, -0.088], [0.085, 1.0, -0.112], [0.075, 0.72, -0.142]], 0.12, 0.2, [0.86, 0.5, 0]), shade(k.sari!, 1.1), 0, 0, 0, q).add(band([[-0.1, 0.96, 0.088], [-0.02, 1.06, 0.118], [0.06, 1.16, 0.112], [0.12, 1.235, 0.07], [0.14, 1.25, 0], [0.14, 1.19, -0.088]], 0.022, 0.026, [0.86, 0.5, 0]), '#f6c12c', 0, 0, 0, q); });
  } else body.add(only(HIPS), (b) => { b.add(turned([[0.685, 0.001], [0.7, 0.085], [0.74, 0.122], [0.8, 0.124], [0.88, 0.108]], 20), k.legs, 0, 0, 0, { ...o, s: [1.02, 1, 0.7] }); });
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, x = s * LEG_X, y = HIP - 0.02, knee = bend(THIGH[i], CALF[i], y - THIGH_L, 0.05), hip: Weights = (a, h) => (h > 0.7 ? bend(HIPS, THIGH[i], y - 0.01, 0.06)(a, h) : knee(a, h));
    body.add(knee, (b) => { b.add(turned([[0.075, 0.027], [0.16, 0.03], [0.26, 0.042], [0.33, 0.047], [0.39, 0.044], [0.43, 0.043], [0.5, 0.047], [0.62, 0.056], [0.72, 0.06]], 14), skin, x, 0, 0, o); });
    if (!k.sari) body.add(hip, (b) => { b.add(k.shorts ? turned([[0.478, 0.06], [0.482, 0.071], [0.5, 0.074], [0.6, 0.074], [0.7, 0.073], [0.78, 0.062]], 16) : turned([[0.085, 0.046], [0.09, 0.056], [0.2, 0.055], [0.4, 0.058], [0.55, 0.066], [0.7, 0.072], [0.78, 0.062]], 16), k.legs, x, 0, 0, o); });
    if (k.shorts) body.add(only(CALF[i]), (b) => { b.add(turned([[0.07, 0.034], [0.12, 0.034], [0.19, 0.037], [0.2, 0.042], [0.225, 0.042], [0.23, 0.034]], 12), '#f3e8d2', x, 0, 0, { foot: 0.2 }); });
    body.add(only(FOOT[i]), (b) => { b.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 18), '#e9d9ba', x, 0.012, 0.04, { ...q, s: [0.086, 0.024, 0.212] }).ball(x, 0.047, -0.008, 0.041, shoe, { ...q, s: [0.93, 1.1, 1.2] }).ball(x, 0.036, 0.07, 0.042, shoe, { ...q, s: [1, 0.78, 1.7] }); if (k.shorts) for (let h = 0; h < 3; h++) b.box(x, 0.062 - h * 0.005, 0.034 + h * 0.021, 0.04, 0.006, 0.007, '#f3e8d2', { ...q, rx: 0.25 }); });
    // arms: sleeve, skin, a hand with fingers
    const a = s * ARM_X, S = SHOULDER, elbow = bend(ARM[i], FORE[i], S - 0.25, 0.045);
    const long = k.kurta || k.vest || (!k.shorts && !k.sari); body.add(elbow, (b) => {
      b.add(turned([[S - 0.475, 0.021], [S - 0.43, 0.025], [S - 0.32, 0.036], [S - 0.25, 0.034], [S - 0.18, 0.038], [S - 0.07, 0.043], [S, 0.042], [S + 0.035, 0.02]], 12), skin, a, 0, 0, o);
      b.add(long ? turned([[S - 0.43, 0.031], [S - 0.425, 0.038], [S - 0.3, 0.044], [S - 0.2, 0.047], [S - 0.05, 0.051], [S, 0.046], [S + 0.024, 0.031], [S + 0.036, 0.001]], 14) : turned([[S - 0.15, 0.047], [S - 0.146, 0.057], [S - 0.12, 0.058], [S - 0.04, 0.053], [S, 0.047], [S + 0.024, 0.031], [S + 0.036, 0.001]], 14), k.shirt, a, 0, 0, o);
    });
    body.add(only(FORE[i]), (b) => {
      b.ball(a, S - 0.51, 0.002, 0.04, skin, { ...q, s: [0.5, 1.05, 0.85], seg: 12 }); for (let f = 0; f < 4; f++) b.add(new THREE.CapsuleGeometry(0.0082, 0.036 - Math.abs(f - 1.6) * 0.004, 2, 6), f === 3 ? deep : skin, a - s * 0.006, S - 0.565, 0.024 - f * 0.0155, { ...q, rz: -s * 0.28 }); b.add(new THREE.CapsuleGeometry(0.0095, 0.03, 2, 6), skin, a - s * 0.004, S - 0.515, 0.038, { ...q, rx: -0.55 });
      if (k.sari) for (const h of [0, 0.014, 0.028]) b.add(new THREE.TorusGeometry(0.027, 0.0048, 5, 14), h === 0.014 ? '#c2263b' : '#f6c12c', a, S - 0.445 + h, 0, { ...q, rx: Math.PI / 2 });
    });
  }

  // neck and head (no face: only the shape of brow, nose, chin and ears)
  const hs = k.shorts ? 1.17 : 1.03, Y = 1.402 + (hs - 1) * 0.1, R: THREE.Vector3Tuple = [0.087 * hs, 0.113 * hs, 0.1 * hs];
  const head = (f: (v: THREE.Vector3) => void, seg = 24) => reshape(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), (v) => { f(v); const low = clamp(-v.y, 0, 1); v.x *= 1 - low * 0.26; if (v.z < 0) v.z *= 1 - low * 0.32; else v.z *= 0.95; v.set(v.x * R[0], v.y * R[1], v.z * R[2] + low * 0.012); });
  body.add(bend(HEAD, SPINE, 1.27, 0.03), (b) => { b.add(turned([[1.2, 0.06], [1.24, 0.05], [1.29, 0.046], [1.36, 0.05]], 14), deep, 0, 0, -0.004, q); });
  body.add(only(HEAD), (b) => {
    b.add(head(() => {}), skin, 0, Y, 0, q).ball(0, Y - 0.016, R[2] * 0.95, 0.0145, skin, { ...q, s: [0.85, 1.25, 1], seg: 10 }); for (const s of [-1, 1]) b.ball(s * R[0] * 0.99, Y - 0.012, -0.004, 0.022, deep, { ...q, s: [0.42, 1.2, 0.8], seg: 10 });
    if (!k.bald) b.add(head((v) => { const on = smooth((v.y - v.z * 0.78 + 0.26) * 5), curl = noise(v.x * 9 + 20, v.y * 7 + v.z * 9 + 20) - 0.5; v.multiplyScalar(0.88 + on * (0.2 + curl * 0.05)); }, 32), hair, 0, Y, 0, q);
    if (k.sari) b.ball(0, Y - 0.02, -R[2] * 1.18, 0.046, hair, { ...q, s: [1.1, 1, 0.85] }).add(new THREE.TorusGeometry(0.042, 0.011, 6, 16), '#fff3da', 0, Y - 0.02, -R[2] * 1.12, q);
    if (k.cap) {
      const c = k.cap, d = shade(c, 0.72), crown = head((v) => { if (v.y < 0.2) v.y = 0.2 - (0.2 - v.y) * 0.02; v.x *= 1.15; v.z *= 1.17; v.y = v.y * 1.13 + 0.02; }, 30);
      b.add(crown, c, 0, Y, 0, q).add(reshape(new THREE.CylinderGeometry(1, 1, 0.09, 26, 3), (v) => { v.set(v.x * 0.088 * hs, v.y * 0.09, v.z * (v.z > 0 ? 0.105 : 0.04) * hs); v.y -= v.x * v.x * 3.2 + Math.max(0, v.z) * 0.2; }), d, 0, Y + 0.036 * hs, 0.074 * hs, q).ball(0, Y + 0.13 * hs, 0, 0.01, d, { ...q, s: [1, 0.6, 1], seg: 8 });
      for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(1, 0.016, 4, 26, Math.PI), d, 0, Y + 0.022, 0, { ...q, ry: (i * Math.PI) / 3 + 0.52, s: [0.1 * hs, 0.11 * hs, 0.113 * hs] });
    }
  });
  return body.geo();
}

/** Sackcloth: threads over and under, a few darker ones. */
let jute: THREE.MeshStandardMaterial | null = null;
const juteOf = (): THREE.MeshStandardMaterial => (jute ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, map: canvasTexture(128, 128, (g, w, h) => { g.fillStyle = '#d8cbb4'; g.fillRect(0, 0, w, h); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const v = 205 + noise(x / 2.1, y / 9, 16) * 60 - ((x + y) % 2 ? 46 : 0) - (y % 11 === 3 ? 26 : 0); g.fillStyle = `rgb(${v},${v * 0.95},${v * 0.86})`; g.fillRect(x * 4, y * 4, 3.4, 3.4); } }) }));

/** The sack hangs from its tied neck (the origin) and grows with what is in it. */
class Sack {
  readonly root = new THREE.Group(); private readonly bag: THREE.Mesh; private fill = 0; private want = 0; private pop = 0; private v = 0; private a = 0;
  constructor() {
    const cloth = reshape(turned([[-0.5, 0.001], [-0.495, 0.08], [-0.45, 0.158], [-0.34, 0.2], [-0.21, 0.178], [-0.1, 0.105], [-0.04, 0.046], [0, 0.025]], 30, 26), (v) => { const a = Math.atan2(v.z, v.x), up = smooth((v.y + 0.3) / 0.3), m = 1 + Math.sin(a * 9) * 0.1 * up + (noise(Math.cos(a) * 2.1 + 9, v.y * 9 + Math.sin(a) * 2.1 + 9) - 0.5) * 0.3 * (1 - up); v.x *= m; v.z *= m; });
    const b = new Build().add(cloth, '#b98d54', 0, 0, 0, { foot: 0 }).add(reshape(new THREE.CylinderGeometry(0.062, 0.024, 0.075, 26, 2, true), (v) => { const m = 1 + Math.sin(Math.atan2(v.z, v.x) * 8) * 0.2; v.x *= m; v.z *= m; }), '#a87c46', 0, 0.036, 0, { foot: 0 });
    for (const y of [-0.004, 0.007]) b.add(new THREE.TorusGeometry(0.028, 0.0065, 6, 16), '#6e4824', 0, y, 0, { foot: 0, rx: Math.PI / 2 });
    this.bag = b.mesh(juteOf()); const t = this.bag.geometry.attributes.uv; for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * 16, t.getY(i) * 16); this.bag.position.set(-0.045, 0.245, -0.125); this.root.add(this.bag);
    // the rope over the shoulder, into the hand
    const rope = new THREE.CatmullRomCurve3([[-0.045, 0.25, -0.125], [-0.085, 0.325, -0.075], [-0.1, 0.35, 0], [-0.115, 0.3, 0.075], [-0.14, 0.235, 0.115], [-0.142, 0.17, 0.122]].map((p) => new THREE.Vector3(...(p as THREE.Vector3Tuple))));
    this.root.add(new Build().add(new THREE.TubeGeometry(rope, 18, 0.0095, 6), '#7d5428', 0, 0, 0, { foot: 0 }).mesh(this.bag.material as THREE.Material));
  }
  set(k: number, pop: boolean): void { this.want = k; if (pop) this.pop = 1; }
  update(dt: number, t: number, go: number, lean: number): void {
    this.fill = damp(this.fill, this.want, 7, dt); this.pop = Math.max(0, this.pop - dt * 3); const p = 1 + Math.sin(this.pop * Math.PI) * 0.14, w = (0.5 + this.fill * 0.5) * p, h = 0.72 + this.fill * 0.26;
    this.bag.scale.set(w, h, w * 0.82); this.bag.position.z = -0.1 - 0.15 * w * 0.82; // never into the back
    this.v += (-(this.a - Math.sin(t) * go * 0.09) * 90 - this.v * 9) * dt; this.a += this.v * dt; this.bag.rotation.set(-0.12 - lean * 0.75 + Math.abs(this.a) * 0.5, 0, this.a);
  }
}

const V0 = new THREE.Vector3(), V1 = new THREE.Vector3(), Q0 = new THREE.Quaternion();
export class Person {
  readonly root = new THREE.Group(); /** the right hand: tools and bags hang here */ readonly hand = new THREE.Group(); /** over the raised hand */ readonly over = new THREE.Group();
  pose: Pose = 'free'; /** true for one frame when a foot comes down */ step = false;
  /** how deep he bends his knees, 0 to 1 */ bend = 0;
  /** the places in the world where the left and the right hand hold on; `grip` = how much, 0 to 1 */ readonly reach = [new THREE.Vector3(), new THREE.Vector3()]; grip = 0; /** how much of `grip` each hand gets */ readonly use = [1, 1]; /** the right arm hangs a little away from the body: a bag is in the hand */ bag = 0;
  private readonly bones: THREE.Bone[] = []; private readonly now = new Float32Array(16); private phase = Math.random() * 6; private time = Math.random() * 9; private sack: Sack | null = null; /** 1 = 1.55 m tall */ readonly size: number;
  constructor(p: Paints, k: Look, shadow: THREE.Texture) {
    this.size = (k.tall ?? TALL) / TALL; const at: [number, number, number, number][] = [[-1, 0, HIP, 0], [HIPS, 0, 0.12, 0], [SPINE, 0, 0.34, 0]];
    for (const s of [-1, 1]) at.push([SPINE, s * ARM_X, SHOULDER - 0.92, 0], [ARM[(s + 1) / 2], 0, -0.25, 0]); for (const s of [-1, 1]) { const t = THIGH[(s + 1) / 2]; at.push([HIPS, s * LEG_X, -0.02, 0], [t, 0, -THIGH_L, 0], [t + 1, 0, -CALF_L, 0]); }
    for (const [up, x, y, z] of at) { const b = new THREE.Bone(); b.position.set(x, y, z); if (up >= 0) this.bones[up].add(b); this.bones.push(b); }
    const mesh = new THREE.SkinnedMesh(dress(k), p.toy); mesh.add(this.bones[HIPS]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(this.bones)); mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 1.4); mesh.geometry.boundingSphere = mesh.boundingSphere.clone();
    this.hand.position.set(0, -0.28, 0.012); this.bones[FORE[1]].add(this.hand); this.over.position.set(0.17, 1.9, 0.06);
    const shade = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false })); shade.position.y = 0.015; shade.renderOrder = 1;
    this.root.add(mesh, this.over, shade); this.root.scale.setScalar(this.size);
  }
  /** How full the sack on the back is, 0 to 1; null = no sack. */
  load(k: number | null, pop = false): void { if (k === null) { if (this.sack) this.sack.root.visible = false; return; } if (!this.sack) { this.sack = new Sack(); this.bones[SPINE].add(this.sack.root); } this.sack.root.visible = true; this.sack.set(k, pop); }
  /** The arms, legs and back; `speed` in metres a second. */
  update(dt: number, speed: number): void {
    const v = speed / this.size, go = smooth(v / 0.9), run = smooth((v - 2.4) / 3), T = 0.4 + 0.75 / (1 + 0.42 * v), D = clamp(0.64 - 0.085 * v, 0.2, 0.56), S = v * T * D, was = Math.floor(this.phase / Math.PI);
    this.time += dt; this.phase += (dt * Math.PI * 2) / T * (v > 0.02 ? 1 : 0); this.step = v > 0.3 && Math.floor(this.phase / Math.PI) !== was;
    const t = this.time, q = this.pose, held = !!this.sack?.root.visible, breath = Math.sin(t * 1.7), low = Math.max(q === 'pick' ? 1 : 0, this.bend), pull = q === 'pull' ? 1 : 0, A = Math.min(0.8, S * 0.85 + run * 0.15), B = this.bones, n = this.now;
    const ease = (i: number, to: number, k: number) => (n[i] = damp(n[i], to, k, dt));
    // legs: a foot that stands stays where it is while the body passes over it (S = how far), then it swings to the front.
    const foot = [0, 1].map((i) => { const c = (((this.phase / (Math.PI * 2) + i / 2) % 1) + 1) % 1; if (c < D) return { on: true, z: S / 2 - (S * c) / D, y: 0, tip: Math.max(0, c / D - 0.72) * 0.5 }; const k = (c - D) / (1 - D), e = smooth(k); return { on: false, z: S * (e - 0.5) - Math.sin(k * Math.PI) * run * 0.12, y: Math.sin(Math.min(1, k * 1.12) * Math.PI) * (0.06 + run * 0.2) * (1 - k * 0.35), tip: Math.sin((1 - k) * Math.PI * 0.9) * (0.45 + run * 0.5) - k * 0.12 }; });
    const LEG = (THIGH_L + CALF_L) * 0.992, stand = foot.filter((x) => x.on).map((x) => Math.sqrt(LEG * LEG - x.z * x.z)), high = stand.length ? Math.min(...stand) : Math.sqrt(LEG * LEG - (S * S) / 4) + run * 0.05; ease(13, high, 20);
    const still = [0, 1].map((i) => [ease(6 + i * 2, -low * 1.3 - pull * (i ? 0.12 : 0.62), 14), ease(7 + i * 2, 0.05 + low * 1.95 + pull * (i ? 0.5 : 0.62), 14)]), set = foot.map((x, i) => { const down = n[13] - x.y, far = Math.min(LEG, Math.hypot(x.z, down)), k = 2 * Math.acos(far / (THIGH_L + CALF_L)), h = -Math.atan2(x.z, down) - k / 2; return { h: still[i][0] + (h - still[i][0]) * go, k: still[i][1] + (k - still[i][1]) * go, tip: x.tip * go }; });
    // arms: [upper x, upper z, elbow]
    const swing = Math.cos(this.phase) * A * go, rest = -0.16 - go * 0.22 - run * 0.95, arms: [number, number, number][] = [[swing, -0.09, rest], [-swing * (held ? 0.55 : 1), 0.09, rest]];
    if (this.bag) { const a = arms[1], k = this.bag; a[0] += (a[0] * 0.35 - a[0]) * k; a[1] += (0.3 - a[1]) * k; a[2] += (-0.1 - a[2]) * k; }
    if (q === 'pick') { arms[1] = [-1.0, 0.02, -0.12]; arms[0] = [-0.7, -0.1, -0.7]; } if (q === 'carry') { arms[0] = [-0.95, 0.06, -0.62]; arms[1] = [-0.95, -0.06, -0.62]; } if (q === 'pull') { const j = Math.sin(t * 9) * 0.06; arms[0] = [-0.95 + j, 0.24, -0.3]; arms[1] = [-0.72 + j, -0.02, -0.12]; }
    if (q === 'show') arms[1] = [-2.92, 0.02, -0.16]; if (q === 'scrub') { arms[1] = [-1.95 + Math.sin(t * 8.6) * 0.5, 0.06, -0.42]; arms[0] = [-0.45, -0.12, -0.7]; } if (q === 'wave') arms[1] = [-2.75, 0.28 + Math.sin(t * 7) * 0.12, -0.35 + Math.sin(t * 7) * 0.3];
    if (held && q !== 'pick') arms[0] = [-0.12, -0.04, -2.72]; // the left hand holds the rope of the sack
    const lean = go * (0.04 + run * 0.17) + low * 0.62 + this.bend * 0.3 - pull * 0.22 + (held ? 0.07 : 0);
    arms.forEach(([x, z, e], i) => { B[ARM[i]].rotation.set(ease(i * 3, x, 15), 0, ease(i * 3 + 1, z, 12)); B[FORE[i]].rotation.x = ease(i * 3 + 2, e, 15); });
    set.forEach((l, i) => { B[THIGH[i]].rotation.x = l.h; B[CALF[i]].rotation.x = l.k; B[FOOT[i]].rotation.x = -(l.h + l.k) + l.tip; });
    // standing or bending, the hips ride on the straighter leg and stay over the feet
    const reach = Math.max(...still.map(([h, k]) => THIGH_L * Math.cos(h) + CALF_L * Math.cos(h + k))), out = still.reduce((a, [h, k]) => a - (THIGH_L * Math.sin(h) + CALF_L * Math.sin(h + k)) / 2, 0), wave = Math.cos(this.phase) * go;
    B[HIPS].position.set(-Math.sin(this.phase) * go * 0.012, HIP - (THIGH_L + CALF_L) + reach + (n[13] - reach) * go, -out * (1 - go)); B[HIPS].rotation.set(0, 0, 0);
    const turn = -wave; B[SPINE].rotation.set(ease(12, lean, 10), turn * -0.12, Math.sin(this.phase) * go * 0.02); B[SPINE].scale.set(1, 1 + breath * 0.004, 1 + breath * 0.012);
    B[HEAD].rotation.set(-n[12] * 0.6 + low * 0.25 + (1 - go) * Math.sin(t * 0.6) * 0.05, turn * 0.1 + (1 - go) * Math.sin(t * 0.37) * 0.22, 0); this.sack?.update(dt, this.phase, go, n[12]);
    if (this.grip > 0.001) this.hold();
  }
  /** Bends shoulder and elbow so that the hands really are where they hold on. */
  private hold(): void {
    const B = this.bones, a = 0.25, b = 0.28; this.root.updateWorldMatrix(true, true);
    for (const i of [0, 1]) {
      const k = this.grip * this.use[i]; if (k < 0.001) continue; const arm = B[ARM[i]], fore = B[FORE[i]], to = B[SPINE].worldToLocal(V0.copy(this.reach[i])).sub(arm.position), d = clamp(to.length(), 0.14, a + b - 0.004), e = Math.PI - Math.acos((a * a + b * b - d * d) / (2 * a * b));
      Q0.setFromUnitVectors(V1.set(0, -a - b * Math.cos(e), b * Math.sin(e)).normalize(), to.normalize()); arm.quaternion.slerp(Q0, k); fore.rotation.x += (-e - fore.rotation.x) * k;
    }
  }
  face(x: number, z: number, dt: number, k = 11): void { const want = Math.atan2(x, z), d = want - this.root.rotation.y; this.root.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-k * dt)); }
  /** The sackcloth is made once and shared: a new round paints it again. */
  static forget(): void { jute = null; }
}
