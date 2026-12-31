// Faces and hands for the people of game 3 (owner): a head formed like a real one, eyes with lids that blink, brows, lips and a mouth that
// opens, beards; hands with a palm, fingers in two joints and a thumb. Everything is made in code: nobody here is a real person.
import * as THREE from 'three';
import { clamp, noise, smooth } from './paint';

export interface Face { mood?: 'smile' | 'calm' | 'worry'; woman?: boolean; old?: boolean; hair?: 'stubble' | 'beard' | 'moustache'; bindi?: boolean; /** 0 to 1: this person's own proportions */ own?: number }
/** The bones of face and hands, after the 13 of the body. */
export const LID = 13, JAW = 14, MOUTH = 15, HAND = [16, 17], KNUCKLE = [18, 19], JOINT = [20, 21], /** the first finger has its own joints: it can point */ INDEX = [22, 23], INDEX2 = [24, 25];
type Weights = (x: number, y: number, z?: number) => [number, number][];
export type Tint = (x: number, y: number, z: number, c: THREE.Color) => void;
export interface Part { geo: THREE.BufferGeometry; colour: THREE.ColorRepresentation; w: Weights; tint?: Tint }
const only = (b: number): Weights => () => [[b, 1]], bell = (x: number, w: number) => Math.exp(-(x * x) / (w * w));

/** The form of one head: `at` gives the skin at a place of the face (a = sideways, b = up; 1 = the edge of the head). */
export class Skull {
  readonly eye: THREE.Vector3; readonly eyeR: number; readonly lipB = -0.6; readonly lipW: number; private readonly own: number;
  constructor(readonly f: Face, readonly hs: number, readonly R: THREE.Vector3Tuple, readonly child: boolean) {
    this.own = (f.own ?? 0.5) - 0.5; this.eyeR = 0.0128 * hs * (child ? 1.12 : 1); this.lipW = (f.woman || child ? 0.27 : 0.3) * (f.mood === 'smile' ? 1.1 : 1) + this.own * 0.03; const a = 0.385 + this.own * 0.03; this.eye = this.at(a, 0.01, 0).add(new THREE.Vector3(0, 0, -this.eyeR * 0.5));
  }
  /** What the face adds to the plain round head, in metres. */
  private relief(a: number, b: number): number {
    const s = Math.abs(a), o = this.own, soft = this.child ? 0.62 : this.f.woman ? 0.82 : 1; let d = -0.0105 * bell(s - 0.39, 0.2) * bell(b - 0.0, 0.14) + 0.0042 * soft * bell(s - 0.34, 0.3) * bell(b - 0.21, 0.09) + 0.0045 * bell(s - 0.52, 0.24) * bell(b + 0.3, 0.2) * (this.f.mood === 'smile' ? 1.5 : 1) - 0.003 * bell(s - 0.6, 0.2) * bell(b + 0.62, 0.16) * soft;
    const t = clamp((0.14 - b) / 0.46, 0, 1), down = b < -0.32 ? smooth(1 - (-0.32 - b) / 0.1) : 1, up = smooth((0.24 - b) / 0.16); d += (0.0035 + (0.0165 + o * 0.006) * t ** 1.35) * (0.72 + soft * 0.28) * down * up * bell(a, 0.1 + 0.055 * t); d += 0.0042 * bell(a, 0.13) * bell(b + 0.31, 0.075) + 0.0066 * bell(s - (0.135 + o * 0.03), 0.07) * bell(b + 0.355, 0.06);
    d += 0.0052 * bell(a, 0.36) * bell(b + 0.6, 0.2) - 0.0022 * bell(a, 0.035) * bell(b + 0.48, 0.05) - 0.0035 * bell(a, 0.24) * bell(b + 0.76, 0.055) + 0.0062 * soft * bell(a, 0.27) * bell(b + 0.93, 0.13); return d * this.hs;
  }
  private ring(b: number, front: number): number { const round = Math.sqrt(Math.max(0, 1 - b * b)); return b > 0 ? round : round + (Math.sqrt(1 - Math.min(1, -b) ** 2.9) - round) * front; }
  at(a: number, b: number, lift = 0): THREE.Vector3 { const low = Math.max(0, -b), wide = 1 - low * 0.3, r = this.ring(b, 1), sin = clamp(a / Math.max(0.05, wide * r), -0.99, 0.99); return new THREE.Vector3(a * this.R[0], b * this.R[1], r * Math.sqrt(1 - sin * sin) * 0.95 * this.R[2] + low * 0.012 + this.relief(a, b) + lift); }
  /** The whole head; many corners in the face, few at the back. */
  head(around: number, rows: number, beard: boolean): THREE.BufferGeometry {
    const lat: number[] = [], sum: number[] = [0]; for (let i = 1; i <= 200; i++) { const q = Math.cos((i / 200) * Math.PI); sum.push(sum[i - 1] + 1 + 2.4 * bell(q + 0.36, 0.42)); } for (let j = 0; j <= rows; j++) { const want = (j / rows) * sum[200]; let i = sum.findIndex((v) => v >= want); if (i < 1) i = 1; const k = (want - sum[i - 1]) / (sum[i] - sum[i - 1]); lat.push(Math.cos(((i - 1 + k) / 200) * Math.PI)); }
    const pos: number[] = [], idx: number[] = []; for (const b of lat) for (let i = 0; i <= around; i++) { const t = (i / around) * 2 - 1, h = Math.sign(t) * Math.abs(t) ** 1.55 * Math.PI, c = Math.cos(h), front = smooth(c * 1.6 + 0.4), low = Math.max(0, -b), r = this.ring(b, front), x = r * Math.sin(h) * (1 - low * 0.3), z = r * c; let zz = z < 0 ? z * (1 - low * 0.32) * this.R[2] : z * 0.95 * this.R[2]; zz += low * 0.012; const f = smooth(c * 3); if (f > 0) zz += (this.relief(x, b) + (beard ? this.beard(x, b) * 0.0045 * this.hs : 0)) * f; pos.push(x * this.R[0], b * this.R[1], zz); }
    const n = around + 1; for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) { const p = j * n + i; idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  /** Where a beard grows: cheeks, chin and round the mouth, not on the lips. */
  beard(a: number, b: number): number { const s = Math.abs(a), line = -0.36 - 0.3 * bell(s - 0.42, 0.2) + s * 0.24 + 0.5 * smooth((s - 0.7) / 0.2), cheek = smooth((line - b) / 0.2 + 0.4), lip = bell(a, this.lipW * 1.02) * bell(b - this.lipB + 0.02, 0.1), nose = bell(a, 0.3) * smooth((b + 0.42) / 0.05 + 0.5); return clamp(cheek * (1 - 1.5 * lip) * (1 - nose), 0, 1); }
  /** A soft strip that lies on the face: brows, lips, a moustache. */
  strip(n: number, mid: (t: number) => [number, number], wide: (t: number) => [number, number], high: number, rows = 4): THREE.BufferGeometry {
    const pos: number[] = [], idx: number[] = []; for (let i = 0; i <= n; i++) { const t = i / n, [a, b] = mid(t), [up, down] = wide(t); for (let j = 0; j <= rows; j++) { const k = (j / rows) * 2 - 1, q = this.at(a, b + (k > 0 ? k * up : k * down), high * this.hs * (1 - k * k) * Math.min(1, (up + down) * 14) + 0.0004); pos.push(q.x, q.y, q.z); } }
    const m = rows + 1; for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { const p = i * m + j; idx.push(p, p + m, p + 1, p + 1, p + m, p + m + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
}

/** Everything of the face at its place on the body; `Y` = the middle of the head, `fine` 1 = a person seen from near. */
export function faceParts(s: Skull, Y: number, head: number, skin: string, hair: string, fine: number): Part[] {
  const out: Part[] = [], { f, R, hs } = s, near = fine >= 1, S = new THREE.Color(skin), mix = (to: string, k: number) => S.clone().lerp(new THREE.Color(to), k), put = (geo: THREE.BufferGeometry, colour: THREE.ColorRepresentation, w: Weights = only(head), tint?: Tint) => { out.push({ geo: geo.translate(0, Y, 0), colour, w, tint }); };
  const brow = f.old ? '#a39c94' : hair, hairC = new THREE.Color(f.old ? '#b9b2a9' : hair), warm = new THREE.Color('#b8402e'), dark = S.clone().multiplyScalar(0.55), jaw: Weights = (_x, y, z = 0) => { const b = (y - Y) / R[1], k = z > 0 ? smooth((s.lipB - b) / 0.12) * smooth(z / (R[2] * 0.6)) : 0; return [[head, 1 - k], [JAW, k]]; };
  put(s.head(near ? 48 : 26, near ? 42 : 25, f.hair === 'beard'), skin, jaw, (x, y, z, c) => {
    if (z < 0) return; const a = x / R[0], b = (y - Y) / R[1], q = Math.abs(a); c.lerp(warm, 0.13 * bell(q - 0.52, 0.22) * bell(b + 0.28, 0.17) + 0.1 * bell(a, 0.16) * bell(b + 0.3, 0.1)); c.lerp(dark, 0.42 * bell(q - 0.39, 0.2) * bell(b - 0.03, 0.12) + 0.4 * bell(q - 0.075, 0.035) * bell(b + 0.405, 0.03) + 0.16 * bell(a, 0.2) * bell(b + 0.75, 0.05)); c.multiplyScalar(1 + 0.09 * bell(a, 0.4) * bell(b - 0.36, 0.2) + 0.07 * bell(a, 0.05) * bell(b + 0.1, 0.2)); if (f.old) c.lerp(dark, 0.3 * bell(q - (0.3 + Math.max(0, -0.35 - b) * 0.5), 0.035) * bell(b + 0.5, 0.14) + 0.12 * bell(((b - 0.42) * 9) % 1, 0.25) * bell(a, 0.4) * bell(b - 0.4, 0.14));
    if (f.hair === 'beard' || f.hair === 'stubble') c.lerp(hairC, s.beard(a, b) * (f.hair === 'beard' ? 0.92 : 0.3));
  });
  // eyes
  const e = s.eye, r = s.eyeR, seg = near ? 18 : 8, almond = 1.24; for (const q of [-1, 1]) {
    const at = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => g.scale(almond, 1, 1).rotateZ(q * 0.07).translate(q * e.x + x, e.y + y, e.z + z); put(at(new THREE.SphereGeometry(r, seg, seg)), '#ede4da');
    const gaze = -q * 0.0006, disc = (rad: number, z: number, x = 0, y = 0) => new THREE.SphereGeometry(rad, near ? 16 : 7, near ? 10 : 4).scale(1, 1, 0.3).translate(q * e.x + gaze + x, e.y + y, e.z + z); put(disc(r * 0.54, r * 0.85), '#4a2a18'); put(disc(r * 0.28, r * 0.935), '#120b0a'); put(disc(r * 0.12, r * 0.96, r * 0.17, r * 0.19), '#fffaf0');
    const lidC = S.clone().multiplyScalar(0.86), half = (top: boolean, rad: number, turn: number) => at(new THREE.SphereGeometry(rad, seg, Math.ceil(seg / 2), 0, Math.PI * 2, top ? 0 : Math.PI / 2, Math.PI / 2).rotateX(turn)).translate(0, 0, r * 0.04); const wide = f.mood === 'worry' ? 0.62 : f.mood === 'smile' ? 0.42 : 0.46; put(half(true, r * 1.09, -wide), lidC, only(LID)); put(half(false, r * 1.07, f.mood === 'smile' ? 0.36 : 0.5), lidC);
    put(at(new THREE.TorusGeometry(r * 1.09, r * (f.woman ? 0.1 : 0.065), 5, seg, Math.PI).rotateX(Math.PI / 2 - wide)), '#1b1110', only(LID)); if (f.woman) put(at(new THREE.TorusGeometry(r * 1.07, r * 0.045, 4, seg, Math.PI).rotateX(Math.PI / 2 + 0.5)), '#2a1a18');
    const lift = f.mood === 'worry' ? 0.075 : 0, thick = f.woman || s.child ? 0.028 : 0.043; put(s.strip(near ? 14 : 8, (t) => [q * (0.14 + t * 0.5), 0.2 + Math.sin(t * Math.PI * 0.85) * 0.062 - t * 0.02 + lift * (1 - 2 * t)], (t) => { const w = thick * Math.min(1, 0.55 + t * 2.4) * (1 - t ** 3 * 0.85); return [w, w]; }, 0.0017, 3), brow);
  }
  // mouth: the dark inside and the teeth grow when it opens, the lower lip goes with the jaw
  const lip = mix(f.woman ? '#9c2f3c' : '#8f4038', f.woman ? 0.55 : 0.36), W = s.lipW, B = s.lipB, smile = f.mood === 'smile' ? 0.075 : f.mood === 'worry' ? -0.045 : 0.015, line = (a: number) => B + smile * (a / W) ** 2 - smile * 0.25, n = near ? 18 : 8, across = (t: number) => (t * 2 - 1) * W;
  put(s.strip(n, (t) => [across(t) * 0.86, line(across(t) * 0.86)], (t) => [0.004, 0.17 * Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2)) + 0.004], 0.0004, 4), '#4a1518', only(MOUTH)); put(s.strip(n, (t) => [across(t) * 0.7, line(across(t) * 0.7)], (t) => [0.004, 0.055 * (1 - (t * 2 - 1) ** 4) + 0.003], 0.0012, 2), '#f7efe2', only(MOUTH));
  put(s.strip(n, (t) => [across(t), line(across(t)) + 0.004], (t) => { const a = across(t) / W; return [0.068 * (1 - Math.abs(a) ** 1.9) * (1 - 0.24 * bell(a, 0.16)) + 0.004, 0.006]; }, 0.0026, near ? 4 : 2), lip); put(s.strip(n, (t) => [across(t) * 0.97, line(across(t) * 0.97) - 0.006], (t) => [0.006, 0.092 * (1 - (t * 2 - 1) ** 2) + 0.004], 0.0034, near ? 4 : 2), lip.clone().multiplyScalar(1.08), only(JAW)); put(s.strip(n, (t) => [across(t) * 1.04, line(across(t) * 1.04)], () => [0.007, 0.007], 0.0034, 2), dark.clone().multiplyScalar(0.7), (x) => [[MOUTH, Math.abs(x) < W * R[0] * 0.8 ? 1 : 0.0], [head, Math.abs(x) < W * R[0] * 0.8 ? 0 : 1]]);
  if (f.hair === 'moustache' || f.hair === 'beard') for (const q of [-1, 1]) put(s.strip(near ? 10 : 6, (t) => [q * (t * W * 1.1), -0.482 - t * t * 0.075], (t) => { const w = 0.042 * (1 - t ** 2.4 * 0.8); return [w, w]; }, 0.0042, 3), f.old ? '#b9b2a9' : hair);
  if (f.bindi) { const p = s.at(0, 0.27, 0.0008); put(new THREE.SphereGeometry(0.0036, 10, 6).scale(1, 1, 0.35).translate(p.x, p.y, p.z), '#a3152c'); }
  // ears with a rim and a lobe
  for (const q of [-1, 1]) { const x = q * R[0] * 0.965, ear = (g: THREE.BufferGeometry, dx: number, dy: number, dz: number) => g.rotateX(-0.12).rotateY(q * 0.32).translate(x + q * dx, R[1] * -0.1 + dy, -0.006 + dz); put(ear(new THREE.SphereGeometry(0.0195 * hs, near ? 14 : 9, near ? 10 : 7).scale(0.34, 1.3, 0.82), 0.001, 0, 0), S.clone().multiplyScalar(0.8)); put(ear(new THREE.TorusGeometry(0.0168 * hs, 0.0038 * hs, near ? 6 : 4, near ? 18 : 8, 4.9).rotateZ(-1.9).rotateY(q * Math.PI * 0.5).scale(1, 1.36, 0.88), 0.005, 0, 0), skin); put(new THREE.SphereGeometry(0.0068 * hs, 8, 6).scale(0.6, 1, 0.9).translate(x + q * 0.003, R[1] * -0.1 - 0.0215 * hs, 0.001), skin); if (f.woman) put(new THREE.SphereGeometry(0.0048, 8, 6).translate(x + q * 0.0065, R[1] * -0.1 - 0.029 * hs, 0.004), '#f0b92a'); }
  return out;
}
/** Hair in strands: lighter and darker lines from the crown down. */
const SHINE = new THREE.Color('#8a6650');
export const strands = (Y: number): Tint => (x, y, z, c) => { const a = Math.atan2(x, z), k = noise(a * 9 + 40, y * 3 + 9) * 0.55 + noise(a * 23 + 70, y * 5 + 3) * 0.45; c.lerp(SHINE, clamp(k * 1.5 - 0.42, 0, 1) * 0.3 * (0.5 + smooth((y - Y) * 9) * 0.8)).multiplyScalar(0.7 + k * 0.6); };

/** A hand that hangs down from the wrist at `y`; the palm looks to the body. `i` 0 = left, 1 = right. */
export function handParts(i: number, x: number, y: number, skin: string, fine: number): Part[] {
  const s = i ? 1 : -1, near = fine >= 1, out: Part[] = [], S = new THREE.Color(skin), pale = S.clone().lerp(new THREE.Color('#e0a88c'), 0.5), nail = S.clone().lerp(new THREE.Color('#f0c4b0'), 0.6), palm: Tint = (px, _y, _z, c) => { c.lerp(pale, smooth((-(px - x) * s - 0.002) / 0.008)); }, caps = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, near ? 4 : 2, near ? 10 : 6);
  const g = new THREE.SphereGeometry(1, near ? 20 : 12, near ? 14 : 9), p = g.attributes.position; for (let q = 0; q < p.count; q++) { const c = (v: number, k: number) => Math.sign(v) * Math.abs(v) ** k, v = p.getY(q); p.setXYZ(q, c(p.getX(q), 0.85) * (0.0125 - v * -0.002), c(v, 0.72) * 0.047, c(p.getZ(q), 0.75) * (0.0345 - v * 0.006)); } g.computeVertexNormals(); out.push({ geo: g.translate(x, y - 0.043, 0), colour: skin, w: only(HAND[i]), tint: palm });
  out.push({ geo: new THREE.SphereGeometry(0.0155, near ? 14 : 8, near ? 10 : 6).scale(0.85, 1.7, 0.95).rotateX(-0.3).translate(x - s * 0.006, y - 0.034, 0.0225), colour: skin, w: only(HAND[i]), tint: palm }); out.push({ geo: new THREE.SphereGeometry(0.0205, near ? 14 : 8, near ? 10 : 6).scale(0.82, 1.6, 1.0).translate(x, y + 0.004, 0), colour: skin, w: only(HAND[i]) });
  const L = [0.068, 0.076, 0.071, 0.056], r = [0.0084, 0.0087, 0.0083, 0.0073], from = [0.086, 0.09, 0.087, 0.08]; for (let f = 0; f < 4; f++) {
    const z = 0.0268 - f * 0.0176, one = L[f] * 0.54, spread = (1.4 - f) * 0.045, y0 = y - from[f] + 0.004, fin = (geo: THREE.BufferGeometry, down: number, dx = 0) => geo.translate(dx, -down, 0).rotateX(-spread).translate(x, y0, z); const len = L[f], q = r[f], rows: [number, number][] = [[-len, 0.0005], [-len + 0.0018, q * 0.5], [-len + 0.006, q * 0.8], [-len + 0.013, q * 0.88], [-len * 0.72, q * 0.86], [-one - 0.004, q * 0.93], [-one, q * 0.97], [-one + 0.005, q * 0.93], [-len * 0.25, q * 0.96], [0, q * 1.04], [0.007, q * 0.8], [0.0095, 0.0005]].filter((_, n) => near || ![0, 3, 5, 7, 8].includes(n)) as [number, number][], geo = new THREE.LatheGeometry(rows.map(([h, w]) => new THREE.Vector2(w, h)), near ? 12 : 6), mid = y0 - one;
    out.push({ geo: fin(geo, 0), colour: skin, w: (_x, h) => { const k = smooth((h - mid + 0.006) / 0.012); return f ? [[KNUCKLE[i], k], [JOINT[i], 1 - k]] : [[INDEX[i], k], [INDEX2[i], 1 - k]]; }, tint: palm });
    if (near) { out.push({ geo: fin(new THREE.SphereGeometry(r[f] * 0.68, 8, 6).scale(0.3, 1.25, 0.95), L[f] * 0.9, s * r[f] * 0.7), colour: nail, w: only(f ? JOINT[i] : INDEX2[i]) }); out.push({ geo: fin(new THREE.SphereGeometry(r[f] * 1.04, 8, 6).scale(0.95, 0.8, 1), 0.001, s * 0.0015), colour: skin, w: only(HAND[i]) }); }
  }
  const th = (geo: THREE.BufferGeometry, down: number, bend: number) => geo.translate(0, -down, 0).rotateX(-0.62 + bend).translate(x - s * 0.007, y - 0.032, 0.0275); out.push({ geo: th(caps(0.0102, 0.032), 0.018, 0), colour: skin, w: only(HAND[i]), tint: palm }); const e = new THREE.Vector3(0, -0.04, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.62), tip = caps(0.0092, 0.022).translate(0, -0.013, 0).rotateX(-0.3).translate(x - s * 0.007, y - 0.032 + e.y, 0.0275 + e.z); out.push({ geo: tip, colour: skin, w: only(HAND[i]), tint: palm }); return out;
}
