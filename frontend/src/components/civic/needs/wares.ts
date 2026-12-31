// Needs vs Wants: the things themselves, at home and in the bazaar. Every one stands on its foot at (0, 0, 0) and looks to +z. Made in code.
import * as THREE from 'three';
import { Build, type Put } from '../city/paint';
import type { GoodId } from './goods';

const F: Put = { foot: 0 };
/** A garment on a hanger; the hook is at (0, 0, 0) and it hangs down. `sleeve` = how long the sleeves are, in metres. */
export function garment(b: Build, x: number, y: number, z: number, k: { top: string; skirt: string; size: number; sleeve: number; party?: boolean }): void {
  const s = k.size, a = new Build(3), cut = (pts: [number, number][], d: number, c: string, gz = 0) => { const q = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u * s, v * s))); a.add(new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 2 }), c, 0, 0, gz - d / 2, F); };
  a.add(new THREE.TorusGeometry(0.03, 0.005, 5, 14, 4.4), '#8e929b', 0, 0, 0, F).add(new THREE.CylinderGeometry(0.008, 0.008, 0.34 * s, 6), '#a8713f', -0.08 * s, -0.09 * s, 0, { ...F, rz: -1.15 }).add(new THREE.CylinderGeometry(0.008, 0.008, 0.34 * s, 6), '#a8713f', 0.08 * s, -0.09 * s, 0, { ...F, rz: 1.15 });
  cut([[-0.07, -0.07], [0.07, -0.07], [0.2, -0.13], [0.17, -0.3], [0.16, -0.5], [-0.16, -0.5], [-0.17, -0.3], [-0.2, -0.13]], 0.05, k.top);
  for (const q of [-1, 1]) { const l = k.sleeve, w = 0.085; a.add(new THREE.CylinderGeometry(w * 0.55 * s, w * 0.72 * s, l * s, 12), k.top, q * (0.2 + l * 0.2) * s, (-0.14 - l * 0.46) * s, 0, { ...F, rz: q * 0.4, s: [1, 1, 0.55] }); if (!k.party) a.add(new THREE.CylinderGeometry(w * 0.76 * s, w * 0.76 * s, 0.016, 12), k.skirt, q * (0.2 + l * 0.39) * s, (-0.14 - l * 0.9) * s, 0, { ...F, rz: q * 0.4, s: [1, 1, 0.57] }); a.box(q * 0.034 * s, -0.115 * s, 0.032, 0.07 * s, 0.03 * s, 0.01, k.party ? '#ffe27a' : '#f7efe0', { ...F, rz: q * 0.5 }); }
  const n = 13, wide = k.party ? 0.62 : 0.44, long = k.party ? 0.5 : 0.36; for (let i = 0; i < n; i++) { const t = i / (n - 1) - 0.5; a.add(new THREE.CylinderGeometry(0.017 * s, (wide / n) * 0.62 * s, long * s, 8), i % 2 && k.party ? '#f58ab8' : k.skirt, t * (0.3 + wide) * 0.5 * s, (-0.48 - long / 2) * s, 0, { ...F, rz: t * (k.party ? 0.75 : 0.34), s: [1, 1, 1.5] }); }
  a.box(0, -0.505 * s, 0, 0.345 * s, 0.035 * s, 0.08, k.party ? '#ffe27a' : '#5c1a2c', F); if (k.party) for (let i = 0; i < 22; i++) a.ball(Math.sin(i * 2.4) * 0.15 * s, (-0.2 - ((i * 0.618) % 1) * 0.26) * s, 0.044, 0.008, '#ffe9a8', { ...F, seg: 6 }); else for (let i = 0; i < 4; i++) a.ball(0, (-0.17 - i * 0.075) * s, 0.042, 0.007, '#d9c69e', { ...F, seg: 7 });
  b.take(a, x, y, z);
}
/** One pair of shoes; `gape` = the open sole. */
export function shoes(b: Build, x: number, y: number, z: number, k: { c: string; sole: string; s?: number; gape?: number; stripe?: string }): void {
  const s = k.s ?? 1, a = new Build(4); for (const q of [-1, 1]) { const X = q * 0.062 * s, g = q < 0 ? (k.gape ?? 0) : 0;
    a.box(X, 0, -0.03 * s, 0.078 * s, 0.02 * s, 0.16 * s, k.sole, F).add(new THREE.CylinderGeometry(0.039 * s, 0.039 * s, 0.02 * s, 16), k.sole, X, 0.01 * s, -0.11 * s, F).add(new THREE.CylinderGeometry(0.04 * s, 0.04 * s, 0.02 * s, 16), k.sole, X, 0.01 * s, 0.07 * s, { ...F, s: [1, 1, 1.35] });
    a.ball(X, 0.047 * s, -0.085 * s, 0.043 * s, k.c, { ...F, s: [0.9, 1.05, 1.2] }).ball(X, (0.035 + g * 0.45) * s, 0.05 * s, 0.042 * s, k.c, { ...F, s: [0.95, 0.78, 1.8], rx: -g * 5 }).add(new THREE.TorusGeometry(0.031 * s, 0.009 * s, 6, 16), k.c, X, 0.083 * s, -0.082 * s, { ...F, rx: 1.45, s: [1, 1.25, 1] }).add(new THREE.CylinderGeometry(0.028 * s, 0.028 * s, 0.004, 14), '#3a2620', X, 0.081 * s, -0.082 * s, { ...F, s: [1, 1, 1.2] });
    if (g) a.ball(X, 0.03 * s, 0.085 * s, 0.03 * s, '#3a1c18', { ...F, s: [1.1, 0.42, 1] }).ball(X, 0.034 * s, 0.09 * s, 0.017 * s, '#d9a27a', { ...F, s: [1.3, 0.7, 1.1] }); for (let i = 0; i < 3; i++) a.box(X, (0.072 - i * 0.008) * s, (-0.02 + i * 0.024) * s, 0.042 * s, 0.005, 0.007, k.stripe ?? '#f3e8d2', { ...F, rx: 0.35 }); if (k.stripe) for (const e of [-1, 1]) for (let i = 0; i < 3; i++) a.box(X + e * 0.0385 * s, 0.028 * s, (-0.035 + i * 0.022) * s, 0.004, 0.036 * s, 0.009, k.stripe, { ...F, rx: 0.5 }); }
  b.take(a, x, y, z);
}
/** A school bag that stands on its foot; `open` = the zip does not close. */
export function satchel(b: Build, x: number, y: number, z: number, c: string, open = false, hero = false): void {
  const a = new Build(5), dark = new THREE.Color(c).multiplyScalar(0.7); a.add(new THREE.CapsuleGeometry(0.15, 0.13, 6, 18), c, 0, 0.215, 0, { ...F, s: [1, 1, 0.52] }).box(0, 0, 0, 0.27, 0.06, 0.15, dark, F).add(new THREE.CapsuleGeometry(0.095, 0.06, 5, 14), dark, 0, 0.145, 0.062, { ...F, s: [1.05, 0.85, 0.42] }).box(0, 0.205, 0.1, 0.15, 0.01, 0.01, '#e8c257', F).add(new THREE.TorusGeometry(0.035, 0.009, 6, 14, Math.PI), dark, 0, 0.42, 0, F); for (const q of [-1, 1]) a.add(new THREE.TorusGeometry(0.12, 0.014, 5, 16, Math.PI), dark, q * 0.075, 0.2, -0.075, { ...F, ry: -Math.PI / 2, rz: -Math.PI / 2 });
  if (hero) { const st = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.032 : 0.075, t = (i / 10) * 6.283 + Math.PI / 2; if (i) st.lineTo(Math.cos(t) * r, Math.sin(t) * r); else st.moveTo(Math.cos(t) * r, Math.sin(t) * r); } a.add(new THREE.ExtrudeGeometry(st, { depth: 0.012, bevelEnabled: false }), '#ffd23e', 0, 0.3, 0.071, { ...F, rx: -0.16 }).box(0, 0.05, 0.108, 0.15, 0.02, 0.01, '#ffd23e', F); }
  if (open) { a.ball(0, 0.34, 0.058, 0.06, '#3a2620', { ...F, s: [1.5, 0.55, 0.35] }); ['#f0b92a', '#4fb0a5', '#e58a72'].forEach((q, i) => a.box(-0.05 + i * 0.05, 0.29, 0.03 - i * 0.012, 0.09, 0.115, 0.012, q, { ...F, rz: 0.12 - i * 0.12 })); }
  b.take(a, x, y, z);
}
export function notebooks(b: Build, x: number, y: number, z: number, n: number, worn = false): void { const C = worn ? ['#a88a6a', '#8f7f76', '#b39a72'] : ['#e4572e', '#2f8f86', '#f4b73a', '#7a3b8f']; for (let i = 0; i < n; i++) b.box(x + Math.sin(i * 2.1) * 0.008, y + i * 0.022, z + Math.cos(i * 1.7) * 0.008, 0.17, 0.016, 0.23, '#f3e8d2', { ...F, ry: Math.sin(i * 3) * 0.06 }).box(x + Math.sin(i * 2.1) * 0.008, y + 0.016 + i * 0.022, z + Math.cos(i * 1.7) * 0.008, 0.176, 0.005, 0.236, C[i % C.length], { ...F, ry: Math.sin(i * 3) * 0.06 }); b.box(x, y + n * 0.022 - 0.001, z + 0.02, 0.09, 0.002, 0.05, '#fdf0cf', { ...F, ry: Math.sin((n - 1) * 3) * 0.06 }); }
/** A closed umbrella that stands or leans (`rz`): the tip is at the foot. */
export function closedUmbrella(b: Build, x: number, y: number, z: number, c: string, o: { rz?: number; broken?: boolean } = {}): void {
  const t = o.rz ?? 0, put = (geo: THREE.BufferGeometry, k: string, px: number, py: number, pz = 0, r = 0) => { b.add(geo, k, x + px * Math.cos(t) - py * Math.sin(t), y + px * Math.sin(t) + py * Math.cos(t), z + pz, { ...F, rz: r + t }); };
  put(new THREE.CylinderGeometry(0.006, 0.006, 0.88, 6), '#8e929b', 0, 0.44); put(new THREE.CylinderGeometry(0.034, 0.008, 0.56, 9), c, 0, 0.36); put(new THREE.TorusGeometry(0.035, 0.009, 6, 14, Math.PI), '#6b3a26', 0.035, 0.88); put(new THREE.BoxGeometry(0.05, 0.022, 0.07), '#f0b92a', 0, 0.48);
  if (o.broken) { put(new THREE.CylinderGeometry(0.004, 0.004, 0.34, 5), '#c9ccd2', 0.08, 0.5, 0.01, -0.42); put(new THREE.SphereGeometry(0.014, 8, 6), '#3a1c18', 0.012, 0.42, 0.024); }
}
/** Open, over two heads; its handle is at (0, 0, 0). */
export function openUmbrella(mat: THREE.Material, c: string, patch: boolean): THREE.Mesh {
  const b = new Build(7), d = new THREE.Color(c).multiplyScalar(0.82), top = 0.82, R = 0.78, n = 8; b.cyl(0, -0.08, 0, 0.009, top + 0.12, '#8e929b', F).add(new THREE.TorusGeometry(0.035, 0.011, 6, 14, Math.PI), '#6b3a26', 0.035, -0.08, 0, { ...F, rx: Math.PI }).cyl(0, -0.08, 0, 0.014, 0.12, '#6b3a26', F);
  for (let i = 0; i < n; i++) { const pos: number[] = [], a0 = (i / n) * 6.283, a1 = ((i + 1) / n) * 6.283, at = (t: number, u: number) => { const a = a0 + (a1 - a0) * u, sag = Math.sin(u * Math.PI) * 0.05 * t, r = R * t * (1 - sag); return [Math.cos(a) * r, top - t * t * 0.25 + sag * 0.6 * t, Math.sin(a) * r]; }; for (let k = 0; k < 6; k++) for (let m = 0; m < 4; m++) { const p = at(k / 6, m / 4), q = at((k + 1) / 6, m / 4), r = at(k / 6, (m + 1) / 4), s = at((k + 1) / 6, (m + 1) / 4); pos.push(...p, ...r, ...q, ...r, ...s, ...q); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.computeVertexNormals(); b.add(g, i % 2 ? c : d, 0, 0, 0, F); const e = at(1, 0); b.rope([0, top, 0], e as THREE.Vector3Tuple, -0.05, 0.004, '#8e929b').ball(e[0], e[1], e[2], 0.011, '#8e929b', { ...F, seg: 6 }); }
  if (patch) b.box(0.32, top - 0.05, 0.2, 0.12, 0.012, 0.1, '#e8b92c', { ...F, rz: -0.24, rx: 0.12 }); b.cyl(0, top, 0, 0.012, 0.07, '#8e929b', F); return b.mesh(mat);
}
/** A clay money box, as on every Indian shelf. */
export function gullak(b: Build, x: number, y: number, z: number, s = 1): void { b.add(new THREE.LatheGeometry([[0.001, 0], [0.055, 0.002], [0.095, 0.05], [0.1, 0.09], [0.075, 0.14], [0.03, 0.168], [0.02, 0.18], [0.026, 0.195], [0.001, 0.205]].map(([r, h]) => new THREE.Vector2(r * s, h * s)), 26), '#b4552f', x, y, z, F).add(new THREE.TorusGeometry(0.0995 * s, 0.004, 5, 28), '#f6d9a0', x, y + 0.088 * s, z, { ...F, rx: Math.PI / 2 }).box(x, y + 0.143 * s, z + 0.056 * s, 0.045 * s, 0.006, 0.02, '#3a1c18', { ...F, rx: 0.9 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; b.ball(x + Math.cos(a) * 0.095 * s, y + 0.066 * s, z + Math.sin(a) * 0.095 * s, 0.006, '#ffe9a8', { ...F, seg: 5 }); } }

/** Everything the bazaar sells, ready to stand on a counter. */
export function ware(id: GoodId): Build {
  const b = new Build(11); switch (id) {
    case 'uniformNew': b.cyl(0, 0, -0.06, 0.012, 1.0, '#8e929b', F).cyl(0, 0, -0.06, 0.13, 0.02, '#6b4a30', F); garment(b, 0, 1.0, 0, { top: '#cfe0ea', skirt: '#8e1d3f', size: 0.86, sleeve: 0.36 }); break;
    case 'dress': b.cyl(0, 0, -0.06, 0.012, 1.05, '#8e929b', F).cyl(0, 0, -0.06, 0.13, 0.02, '#6b4a30', F); garment(b, 0, 1.05, 0, { top: '#e8476a', skirt: '#e8476a', size: 0.9, sleeve: 0.12, party: true }); break;
    case 'shoesPlain': b.box(0, 0, 0, 0.34, 0.12, 0.34, '#c98a5c', F); shoes(b, 0, 0.12, 0, { c: '#33231f', sole: '#5a4034', s: 1.12 }); break;
    case 'shoesHer': b.box(0, 0, 0, 0.3, 0.12, 0.3, '#d9b48a', F); shoes(b, 0, 0.12, 0, { c: '#3d2622', sole: '#5a4034', s: 0.86 }); break;
    case 'shoesSport': b.box(0, 0, 0, 0.36, 0.16, 0.36, '#8e1d3f', F).box(0, 0.15, 0, 0.38, 0.015, 0.38, '#ffd23e', F); shoes(b, 0, 0.165, 0, { c: '#f0452e', sole: '#ffe9a8', s: 1.18, stripe: '#ffd23e' }); break;
    case 'notebooks': notebooks(b, -0.1, 0, 0, 7); notebooks(b, 0.11, 0, 0.01, 6); break;
    case 'bagPlain': satchel(b, 0, 0, 0, '#3f7d78'); break;
    case 'bagHero': satchel(b, 0, 0, 0, '#d0302c', false, true); break;
    case 'bat': b.box(0, 0, -0.02, 0.24, 0.05, 0.16, '#6b4a30', F).box(0, 0.05, 0, 0.108, 0.52, 0.034, '#e2bd82', F).box(0, 0.05, -0.016, 0.05, 0.5, 0.034, '#d2a868', F).cyl(0, 0.56, 0, 0.017, 0.27, '#2f7a72', F).box(0, 0.36, 0.0185, 0.09, 0.12, 0.002, '#c8452a', F).ball(0.17, 0.037, 0.05, 0.037, '#b3231f', F); break;
    case 'headphones': b.cyl(0, 0, 0, 0.09, 0.02, '#6b4a30', F).cyl(0, 0, 0, 0.013, 0.24, '#8e929b', F).add(new THREE.TorusGeometry(0.092, 0.012, 8, 26, Math.PI), '#7a3b8f', 0, 0.16, 0, F).add(new THREE.TorusGeometry(0.092, 0.017, 8, 14, 1.4), '#5c2a6e', 0, 0.16, 0, { ...F, rz: 0.87 }); for (const q of [-1, 1]) b.add(new THREE.CylinderGeometry(0.044, 0.048, 0.035, 20), '#7a3b8f', q * 0.093, 0.135, 0, { ...F, rz: Math.PI / 2 }).add(new THREE.TorusGeometry(0.034, 0.014, 8, 20), '#3a2a36', q * 0.074, 0.135, 0, { ...F, ry: Math.PI / 2 }).add(new THREE.CylinderGeometry(0.02, 0.02, 0.005, 16), '#ffd23e', q * 0.112, 0.135, 0, { ...F, rz: Math.PI / 2 }); break;
    case 'umbrellaNew': b.cyl(0, 0, 0, 0.11, 0.3, '#a8713f', { ...F, r2: 0.13 }); for (const [i, c] of ['#1f7a8a', '#c23b62', '#5b9a4a'].entries()) closedUmbrella(b, (i - 1) * 0.055, 0.03, 0, c, { rz: (1 - i) * 0.1 }); break;
    case 'snack': b.cyl(0, 0, 0, 0.12, 0.012, '#b9bcc2', { ...F, r2: 0.14, seg: 22 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; b.ball(Math.cos(a) * 0.075, 0.036, Math.sin(a) * 0.075, 0.03, '#d99a45', { ...F, s: [1, 0.92, 1] }).ball(Math.cos(a) * 0.075, 0.058, Math.sin(a) * 0.075, 0.015, '#4f8f3a', { ...F, seg: 8 }); } b.cyl(0, 0.012, 0, 0.032, 0.035, '#5f8f3a', { ...F, r2: 0.038 }); break;
    case 'fixShoes': b.cyl(0, 0, 0, 0.07, 0.03, '#6a6874', F).cyl(0, 0.03, 0, 0.016, 0.13, '#6a6874', F).box(0, 0.15, 0.02, 0.05, 0.02, 0.17, '#8e929b', F).box(0.14, 0, 0, 0.03, 0.03, 0.16, '#7a5333', F).box(0.14, 0.0, 0.09, 0.09, 0.035, 0.035, '#8e929b', F); break;
    case 'fixZip': for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.05 + i * 0.012, 0.007, 5, 24), ['#c23b2f', '#2f7a72', '#f0b92a', '#7a3b8f'][i], 0, 0.01 + i * 0.013, 0, { ...F, rx: Math.PI / 2 }); b.cyl(0.14, 0, 0, 0.025, 0.06, '#e4572e', F).cyl(-0.14, 0, 0.02, 0.025, 0.06, '#2f7a72', F); break;
    case 'fixUmbrella': closedUmbrella(b, 0, 0, 0, '#5a4a66', { rz: 0.2, broken: true }); break;
  } return b;
}
