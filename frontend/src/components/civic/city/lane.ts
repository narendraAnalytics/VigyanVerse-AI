// Clean City Mission: the lane. x runs along it (-27 to 27), the houses stand at z = FRONT and look at the camera (z +).
// Footpath, open drain, painted kerb, road. All still things are joined into a few meshes (paint.ts), their shadow is drawn once.
import * as THREE from 'three';
import { Build, Paints, canvasTexture, noise, rng, signTexture, spot, u, type SignLook } from './paint';

export const FRONT = -5, KERB = -1.95, NEAR = 4.3, END = 25.6;
/** the school wall, the four bins, the open part of the drain, the corner where people dump */
export const WALL = { x0: -20.4, x1: -8, z: FRONT + 0.08, y0: 0.2, h: 2.75 };
export const BIN_AT = [9.4, 11, 12.6, 14.2], BIN_Z = -3.75;
export const DRAIN = { x0: 16.6, x1: 21, z: -2.45, w: 0.84 };
export const CORNER = { x: -23.6, z: -4.1 };
export const CART = { x: 15.2, z: 0.3 };
/** The general store: the middle and the width of the opening, how deep the room behind it is; where a customer stands, where the bag lies on the counter, where the shopkeeper stands at the counter and at the shelves. */
export const SHOP = { x: 0.6, w: 4.6, deep: 0.85, slots: [1.35, -0.15], z: -3.89, bag: { dx: -0.29, y: 1.08, z: -4.32 }, desk: -4.94, shelf: -5.2, goods: -5.56 };
/** The footpath is a step higher than the road. */
export const floorAt = (z: number) => (z < KERB || z > NEAR ? 0.2 : 0);

export interface Block { x: number; z: number; w: number; d: number }
/** Round things nobody can walk through: flower pots, poles, the pail, the dog. */
export const STANDS = [
  { x: -2.6, z: FRONT + 0.4, r: 0.36 }, { x: 3.7, z: FRONT + 0.4, r: 0.34 }, { x: 15.3, z: FRONT + 0.4, r: 0.38 }, { x: 20.4, z: FRONT + 0.4, r: 0.34 },
  { x: 8.05, z: FRONT + 0.55, r: 0.13 }, { x: 21.6, z: FRONT + 0.55, r: 0.13 }, { x: -21, z: FRONT + 0.55, r: 0.13 }, { x: -7.1, z: -3.7, r: 0.26 }, { x: 3.4, z: -3.4, r: 0.32 }, { x: 3.85, z: -3.35, r: 0.24 },
];

export const HOUSE = ['#f2b63c', '#e58a72', '#4fb0a5', '#d9764a', '#7f9fd6', '#e9c46b'];
const CLOTH = ['#e4572e', '#2f7fd0', '#f4d35e', '#7a3b8f', '#3fa34a', '#f28fb1', '#fff1d2'];

export interface House { x0: number; x1: number; floors: number; c: string; trim: string; shop?: boolean; balcony?: boolean; plain?: boolean; seed: number }
const HOUSES: House[] = [
  { x0: -7.4, x1: -2.2, floors: 2, c: HOUSE[0], trim: '#2f6f6a', balcony: true, seed: 3 },
  { x0: -2.1, x1: 3.3, floors: 3, c: HOUSE[1], trim: '#fff0d0', shop: true, seed: 8 },
  { x0: 3.4, x1: 8, floors: 2, c: HOUSE[2], trim: '#8c3b2a', balcony: true, seed: 5 },
  { x0: 8.1, x1: 15.4, floors: 2, c: HOUSE[4], trim: '#fff0d0', plain: true, seed: 12 },
  { x0: 15.5, x1: 20.6, floors: 3, c: HOUSE[5], trim: '#9a3f2b', balcony: true, seed: 21 },
];

function windowAt(b: Build, pane: Build, x: number, y: number, z: number, h: House, open: boolean): void {
  b.box(x, y - 0.07, z + 0.03, 1.12, 1.42, 0.14, h.trim); pane.box(x, y, z + 0.06, 0.92, 1.28, 0.12, '#39505c', { foot: 0 });
  b.box(x, y, z + 0.1, 0.06, 1.28, 0.08, h.trim, { foot: 0 }).box(x, y + 0.8, z + 0.1, 0.92, 0.06, 0.08, h.trim, { foot: 0 });
  for (const s of [-1, 1]) if (open) b.box(x + s * 0.72, y, z + 0.2, 0.46, 1.28, 0.05, '#2f7a72', { ry: s * -0.9, foot: 0 }); else for (let i = 0; i < 2; i++) b.box(x + s * (0.14 + i * 0.18), y, z + 0.14, 0.025, 1.28, 0.025, '#574a44', { foot: 0 });
  b.box(x, y + 1.5, z + 0.26, 1.42, 0.09, 0.58, h.trim, { foot: 0, rx: 0.08 });
}
export function pot(b: Build, w: Build, x: number, y: number, z: number, s: number, flower: string): void {
  b.cyl(x, y, z, 0.13 * s, 0.26 * s, '#b4552f', { r2: 0.18 * s, seg: 10, foot: 0 }).cyl(x, y + 0.24 * s, z, 0.2 * s, 0.05 * s, '#c8683d', { seg: 10, foot: 0 });
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.07 + (i % 3) * 0.06; w.add(new THREE.ConeGeometry(0.06 * s, 0.42 * s, 4), i % 2 ? '#4f8f3a' : '#74ac45', x + Math.cos(a) * r * s, y + 0.44 * s, z + Math.sin(a) * r * s, { rx: Math.sin(a) * 0.7, rz: -Math.cos(a) * 0.7, sway: 0.03, foot: 0 }); }
  for (let i = 0; i < 4; i++) w.ball(x + Math.cos(i * 1.9) * 0.14 * s, y + (0.56 + (i % 2) * 0.1) * s, z + Math.sin(i * 1.9) * 0.14 * s, 0.055 * s, flower, { seg: 6, sway: 0.035, foot: 0 });
}
/** Washing on a line: saris, shirts, towels. */
function washing(w: Build, x0: number, x1: number, y: number, z: number, r: () => number): void {
  w.rope([x0, y, z], [x1, y, z], 0.1, 0.012, '#574a44');
  for (let x = x0 + 0.35; x < x1 - 0.3;) { const long = r() > 0.6, wide = long ? 0.62 : 0.4 + r() * 0.15, tall = long ? 1.15 : 0.55 + r() * 0.2; w.add(new THREE.PlaneGeometry(wide, tall, 2, 3), CLOTH[Math.floor(r() * CLOTH.length)], x, y - 0.08 - tall / 2, z, { sway: 0.07, foot: 0 }); x += wide + 0.12; }
}

export function house(b: Build, pane: Build, w: Build, h: House): void {
  const r = rng(h.seed), W = h.x1 - h.x0, x = (h.x0 + h.x1) / 2, FH = 3, H = h.floors * FH + 0.2, z = FRONT;
  if (!h.shop) b.box(x, 0, z - 3, W, H, 6, h.c).box(x, 0.1, z + 0.03, W, 0.62, 0.12, h.trim);
  else { // a real room behind the counter, so that the shopkeeper can walk to the shelves
    const deep = SHOP.deep, side = (W - SHOP.w) / 2; b.box(x, 0, z - 3 - deep / 2, W, H, 6 - deep, h.c).box(x, 2.52, z - deep / 2, W, H - 2.52, deep, h.c, { foot: 0 });
    for (const s of [-1, 1]) b.box(x + s * (W - side) / 2, 0, z - deep / 2, side, 2.52, deep, h.c).box(x + s * (W - side) / 2, 0.1, z + 0.03, side, 0.62, 0.12, h.trim);
  }
  for (let f = 1; f <= h.floors; f++) b.box(x, 0.2 + f * FH - 0.1, z - 2.94, W + 0.16, 0.16, 6.12, h.trim, { foot: 0 });
  b.box(x, H, z - 0.05, W, 0.62, 0.14, h.c, { foot: 0 }).box(x, H + 0.62, z - 0.05, W + 0.1, 0.08, 0.24, h.trim, { foot: 0 });
  for (let i = 0; i < Math.floor(W / 0.55); i++) b.box(h.x0 + 0.35 + i * 0.55, H + 0.14, z + 0.02, 0.2, 0.34, 0.08, h.trim, { foot: 0 });
  // roof: the black water tank of every Indian house, a dish, pots, washing
  const tx = x + (r() - 0.5) * (W - 2.4); b.cyl(tx, H + 0.35, z - 2, 0.62, 1.1, '#2d2b35', { seg: 18, foot: 0 }).cyl(tx, H + 1.45, z - 2, 0.6, 0.18, '#2d2b35', { r2: 0.28, seg: 18, foot: 0 });
  for (let i = 0; i < 4; i++) b.cyl(tx, H + 0.5 + i * 0.24, z - 2, 0.65, 0.05, '#3c3946', { seg: 18, foot: 0 });
  for (const s of [-1, 1]) b.box(tx + s * 0.4, H, z - 2, 0.12, 0.4, 0.9, '#a99a86', { foot: 0 });
  washing(w, h.x0 + 0.5, x + 0.4, H + 1.75, z - 0.8, r); for (const s of [h.x0 + 0.5, x + 0.4]) b.cyl(s, H, z - 0.8, 0.03, 1.8, '#6b5a4a', { seg: 6, foot: 0 });
  b.add(new THREE.SphereGeometry(0.36, 12, 6, 0, 6.3, 0, 1.1), '#d8d6cf', h.x1 - 0.8, H + 1.05, z - 0.7, { rx: 1.1, ry: 0.5, foot: 0 }).cyl(h.x1 - 0.8, H, z - 0.8, 0.03, 0.95, '#77726c', { seg: 6, foot: 0 });
  pot(b, w, h.x1 - 1.6, H + 0.02, z - 0.35, 1.5, '#e8476a');
  // a rain pipe
  b.cyl(h.x1 - 0.16, 0.2, z + 0.1, 0.055, H - 0.4, '#8b8378', { seg: 8 });

  const n = Math.max(2, Math.floor(W / 2)), step = W / n, door = h.shop || h.plain ? -1 : Math.floor(r() * 2);
  for (let f = 0; f < h.floors; f++) for (let i = 0; i < n; i++) {
    const wx = h.x0 + step * (i + 0.5), y = 0.2 + f * FH;
    if (f === 0 && h.shop) continue;
    if (f === 0 && h.plain) continue;
    if (f === 0 && i === door) {
      b.box(wx, 0.2, z + 0.02, 1.36, 2.4, 0.16, h.trim).box(wx, 0.2, z + 0.05, 1.08, 2.24, 0.16, '#7a4527');
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) b.box(wx + s * 0.27, 0.42 + k * 0.68, z + 0.14, 0.38, 0.54, 0.05, '#93562f', { foot: 0 });
      b.ball(wx + 0.08, 1.25, z + 0.18, 0.045, '#e9b23c', { seg: 8 }).box(wx, 0.2, z + 0.42, 1.5, 0.12, 0.6, '#c9b594');
      b.box(wx, 2.82, z + 0.36, 1.7, 0.1, 0.8, h.trim, { foot: 0 });
      // a garland of marigolds over the door
      for (let k = 0; k <= 12; k++) { const t = k / 12 - 0.5; w.ball(wx + t * 1.24, 2.52 - Math.sin((t + 0.5) * Math.PI * 3) ** 2 * 0.16, z + 0.2, 0.062, k % 2 ? '#f59a1c' : '#ffc832', { seg: 6, sway: 0.012, foot: 0 }); if (k % 4 === 2) for (let q = 1; q < 4; q++) w.ball(wx + t * 1.24, 2.36 - q * 0.1, z + 0.2, 0.05, '#3f8a3a', { seg: 5, sway: 0.02 * q, foot: 0 }); }
      continue;
    }
    if (f === 1 && h.balcony && i < n - 1) {
      if (i === 0) {
        const bw = step * (n - 1), bx = h.x0 + bw / 2 + 0.1; b.box(bx, y - 0.02, z + 0.5, bw, 0.14, 1.1, h.trim, { foot: 0 });
        for (let k = 0; k <= bw / 0.17; k++) b.box(bx - bw / 2 + 0.05 + k * 0.17, y + 0.12, z + 1, 0.035, 0.78, 0.035, '#3a4b57', { foot: 0 });
        b.box(bx, y + 0.88, z + 1, bw, 0.07, 0.08, '#7a4527', { foot: 0 }); for (const s of [-1, 1]) b.box(bx + s * (bw / 2 - 0.02), y + 0.5, z + 0.5, 0.05, 0.42, 1, '#3a4b57', { foot: 0 });
        for (let k = 0; k < 4; k++) pot(b, w, bx - bw / 2 + 0.4 + k * (bw - 0.8) / 3, y + 0.12, z + 0.82, 0.95, ['#e8476a', '#ffc832', '#f07fb0', '#ff8a3d'][k]);
      }
      b.box(wx, y + 0.1, z + 0.02, 1.1, 2.15, 0.14, h.trim, { foot: 0 }); pane.box(wx, y + 0.12, z + 0.05, 0.86, 2, 0.14, '#39505c', { foot: 0 }); continue;
    }
    windowAt(b, pane, wx, y + 0.95, z, h, r() > 0.45);
    if (f && r() > 0.6) b.box(wx + 0.02, y + 0.14, z + 0.24, 0.8, 0.52, 0.42, '#d9d5ca', { foot: 0 }).add(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 16), '#8f8b84', wx - 0.12, y + 0.4, z + 0.46, { rx: Math.PI / 2, foot: 0 });
  }
  if (h.shop) shop(b, w, h);
}

/** The general store: an open front full of small coloured things. */
function shop(b: Build, w: Build, h: House): void {
  const x = SHOP.x, W = SHOP.w, z = FRONT, back = z - SHOP.deep, r = rng(44), lit = (c: string) => new THREE.Color(c).multiplyScalar(1.9); // the room lies in the shade: its paint is brighter
  b.box(x, 0.2, back + 0.04, W, 2.32, 0.08, lit('#c98a5a'), { foot: 0.4 });
  for (let row = 0; row < 3; row++) {
    b.box(x, 1.04 + row * 0.42, back + 0.17, W - 0.04, 0.04, 0.24, lit('#c48a52'), { foot: 0 });
    for (let q = x - W / 2 + 0.12; q < x + W / 2 - 0.1;) { const wide = 0.09 + r() * 0.12; b.box(q, 1.08 + row * 0.42, back + 0.19, wide, 0.16 + r() * 0.17, 0.12, lit(CLOTH[Math.floor(r() * 7)]), { foot: 0 }); q += wide + 0.035; }
  }
  b.box(x, 0.2, z + 0.5, W, 0.82, 0.38, '#c2543a').box(x, 1.02, z + 0.5, W + 0.1, 0.06, 0.5, '#e6c794', { foot: 0 });
  // jars at both ends and a small scale: the places in between are for the bags of the customers
  [-1.5, -1.25, -1, -0.75, 2.3, 2.55].forEach((q, i) => b.cyl(q, 1.08, z + 0.5, 0.1, 0.24, ['#f0c987', '#e58a4a', '#f7e2a8'][i % 3], { seg: 10, foot: 0 }).cyl(q, 1.32, z + 0.5, 0.105, 0.05, '#c23b2f', { seg: 10, foot: 0 }));
  b.box(0.32, 1.08, z + 0.5, 0.26, 0.1, 0.24, '#2f7a72', { foot: 0 }).cyl(0.32, 1.18, z + 0.5, 0.02, 0.05, '#8e929b', { foot: 0 }).cyl(0.32, 1.23, z + 0.5, 0.1, 0.025, '#d9d9de', { r2: 0.14, foot: 0 });
  for (let i = 0; i < 9; i++) { const q = x + W / 2 - 0.25 - (i % 3) * 0.3; w.add(new THREE.BoxGeometry(0.2, 0.24, 0.05), CLOTH[(i * 3) % 7], q, 2.12 - Math.floor(i / 3) * 0.27, z + 0.62, { sway: 0.02, foot: 0 }); }
  for (const s of [-1, 1]) b.box(x + s * (W / 2 + 0.06), 0.2, z + 0.06, 0.16, 2.3, 0.16, h.trim);
  const n = 12; for (let i = 0; i < n; i++) { const q = x - W / 2 + (i + 0.5) * (W / n); b.box(q, 2.44, z + 0.62, W / n, 0.05, 1.2, i % 2 ? '#fff0d0' : '#2f7a72', { rx: 0.3, foot: 0 }); w.add(new THREE.CircleGeometry(W / n / 2, 8, Math.PI, Math.PI), i % 2 ? '#fff0d0' : '#2f7a72', q, 2.27, z + 1.2, { sway: 0.02, foot: 0 }); }
}

function chaiStall(b: Build, w: Build): void {
  const x = 5.7, z = -3.55;
  b.box(x, 0.2, z, 2.5, 0.16, 0.95, '#6b4a30').box(x, 0.36, z, 2.4, 0.62, 0.86, '#b3391f').box(x, 0.98, z, 2.7, 0.08, 1.05, '#a8713f', { foot: 0 });
  for (let i = 0; i < 5; i++) b.box(x - 0.96 + i * 0.48, 0.52, z + 0.44, 0.3, 0.3, 0.03, '#f4a620', { rz: Math.PI / 4, foot: 0 });
  for (const s of [-1, 1]) { b.add(new THREE.TorusGeometry(0.3, 0.05, 6, 20), '#2d2b35', x + s * 0.9, 0.5, z + 0.52, { foot: 0 }); for (let i = 0; i < 4; i++) b.box(x + s * 0.9, 0.23, z + 0.52, 0.03, 0.54, 0.03, '#d9b98a', { rz: (i * Math.PI) / 4, foot: 0 }); }
  for (const [a, c] of [[-1.2, -0.4], [1.2, -0.4], [-1.2, 0.4], [1.2, 0.4]]) b.cyl(x + a, 1, z + c, 0.035, 1.55, '#7a5333', { seg: 6, foot: 0 });
  // stove, kettle, glasses of tea, jars
  b.cyl(x - 0.75, 1.06, z, 0.26, 0.14, '#33303a', { foot: 0 }).add(new THREE.SphereGeometry(0.25, 16, 10), '#c9ccd2', x - 0.75, 1.4, z, { s: [1, 0.82, 1], foot: 0 }).cyl(x - 0.75, 1.58, z, 0.1, 0.07, '#8e929b', { foot: 0 }).add(new THREE.CylinderGeometry(0.03, 0.045, 0.3, 8), '#c9ccd2', x - 0.48, 1.45, z, { rz: -0.9, foot: 0 }).add(new THREE.TorusGeometry(0.2, 0.02, 6, 16, Math.PI), '#6a5a4a', x - 0.75, 1.55, z, { foot: 0 });
  for (let i = 0; i < 6; i++) b.cyl(x - 0.2 + (i % 3) * 0.17, 1.06, z + 0.12 + Math.floor(i / 3) * 0.18, 0.045, 0.14, '#b86a2c', { r2: 0.06, seg: 10, foot: 0 });
  for (let i = 0; i < 3; i++) b.cyl(x + 0.5 + i * 0.27, 1.06, z - 0.1, 0.11, 0.28, ['#e9b765', '#d98246', '#f0d08c'][i], { foot: 0 }).cyl(x + 0.5 + i * 0.27, 1.34, z - 0.1, 0.12, 0.05, '#b9382a', { foot: 0 });
  const n = 9; for (let i = 0; i < n; i++) { const q = x - 1.44 + (i + 0.5) * 0.32, c = i % 2 ? '#ffe9b8' : '#d2542c'; b.box(q, 2.5, z, 0.32, 0.05, 1.5, c, { rx: 0.13, foot: 0 }); w.add(new THREE.CircleGeometry(0.16, 8, Math.PI, Math.PI), c, q, 2.44, z + 0.745, { sway: 0.025, foot: 0 }); }
  // a bench for the customers
  b.box(x + 2.05, 0.2, z + 0.35, 0.1, 0.42, 0.34, '#6b4a30').box(x + 1.55, 0.2, z + 0.35, 0.1, 0.42, 0.34, '#6b4a30').box(x + 1.8, 0.62, z + 0.35, 0.72, 0.06, 0.38, '#a8713f', { foot: 0 });
}

/** The green and yellow auto, waiting for its first ride. */
function auto(b: Build, x: number, z: number): void {
  const g = '#2c8a49', y = '#f6b91f';
  b.box(x - 0.45, 0.28, z, 1.5, 0.62, 1.15, g).box(x + 0.62, 0.3, z, 0.85, 0.42, 0.8, g).box(x - 0.1, 0.24, z, 2.2, 0.08, 1.05, '#25222b');
  b.add(new THREE.CylinderGeometry(0.36, 0.42, 0.72, 14), g, x + 0.98, 0.72, z, {}).ball(x + 1.32, 0.78, z, 0.1, '#fff4c8', { foot: 0 });
  b.box(x - 0.3, 1.62, z, 1.95, 0.14, 1.22, y, { foot: 0 }).box(x - 0.36, 1.74, z, 1.6, 0.08, 1.02, '#ffd257', { foot: 0 }).box(x - 1.14, 0.88, z, 0.1, 0.8, 1.16, y, { foot: 0 });
  for (const s of [-1, 1]) { b.box(x + 0.62, 0.7, z + s * 0.52, 0.06, 0.98, 0.06, '#25222b', { rz: 0.16, foot: 0 }).box(x - 0.3, 0.88, z + s * 0.56, 0.06, 0.78, 0.05, '#25222b', { foot: 0 }).box(x - 0.72, 0.88, z + s * 0.57, 0.78, 0.2, 0.05, g, { foot: 0 }).box(x - 0.45, 0.66, z + s * 0.585, 1.5, 0.05, 0.02, '#f4d35e', { foot: 0 }); b.add(new THREE.CylinderGeometry(0.27, 0.27, 0.14, 18), '#25222b', x - 0.78, 0.27, z + s * 0.52, { rx: Math.PI / 2, foot: 0 }).add(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 12), '#c9ccd2', x - 0.78, 0.27, z + s * 0.52, { rx: Math.PI / 2, foot: 0 }); }
  b.add(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 18), '#25222b', x + 1.12, 0.27, z, { rx: Math.PI / 2, foot: 0 }).box(x - 0.6, 0.9, z, 0.7, 0.28, 0.95, '#8c3b2a', { foot: 0 }).box(x - 0.95, 1.05, z, 0.14, 0.5, 0.95, '#8c3b2a', { foot: 0 });
  b.box(x + 0.72, 1.12, z, 0.03, 0.5, 0.86, '#bfe0e2', { rz: 0.16, foot: 0 });
}

export function bicycle(b: Build, x: number, z: number): void {
  for (const s of [-0.55, 0.55]) { b.add(new THREE.TorusGeometry(0.34, 0.028, 6, 24), '#25222b', x + s, 0.56, z, { foot: 0 }); for (let i = 0; i < 5; i++) b.box(x + s, 0.24, z, 0.012, 0.66, 0.012, '#c9ccd2', { rz: (i * Math.PI) / 5, foot: 0 }); }
  const bar = (a: number, c: number, d: number, e: number, k = '#c23b2f') => { const L = Math.hypot(d - a, e - c); b.add(new THREE.CylinderGeometry(0.024, 0.024, L, 6), k, x + (a + d) / 2, (c + e) / 2, z, { rz: -Math.atan2(d - a, e - c), foot: 0 }); };
  bar(-0.55, 0.56, -0.05, 0.52); bar(-0.05, 0.52, 0.42, 1); bar(-0.22, 1.02, 0.42, 1); bar(-0.05, 0.52, -0.24, 1.1); bar(-0.55, 0.56, -0.22, 1.02); bar(0.55, 0.56, 0.38, 1.18); b.box(x - 0.25, 1.1, z, 0.28, 0.07, 0.16, '#3a2a22', { foot: 0 }).box(x + 0.38, 1.18, z, 0.05, 0.04, 0.5, '#8e929b', { foot: 0 }).box(x + 0.62, 0.98, z, 0.26, 0.22, 0.3, '#a8713f', { foot: 0 });
}

export function tree(b: Build, w: Build, x: number, z: number, low: boolean): void {
  const r = rng(91), bark = '#6b4a36';
  const limb = (a: THREE.Vector3Tuple, m: THREE.Vector3Tuple, c: THREE.Vector3Tuple, r0: number, r1: number) => { const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...m), new THREE.Vector3(...c)), g = new THREE.TubeGeometry(curve, 10, 1, 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 10) / 10, o = curve.getPointAt(t), k = r0 + (r1 - r0) * t; p.setXYZ(i, o.x + (p.getX(i) - o.x) * k, o.y + (p.getY(i) - o.y) * k, o.z + (p.getZ(i) - o.z) * k); } b.add(g, bark, x, 0, z, { vary: 0.03 }); };
  limb([0, 0, 0], [0.15, 1.8, 0], [-0.1, 3.6, 0], 0.42, 0.26); limb([-0.05, 3, 0], [-0.8, 4, 0.2], [-1.7, 4.9, 0.3], 0.2, 0.08); limb([-0.05, 3.2, 0], [0.7, 4.2, -0.2], [1.5, 5.2, -0.1], 0.2, 0.08); limb([-0.1, 3.4, 0], [0, 4.6, 0], [0.1, 5.8, 0], 0.2, 0.06);
  // the lime-washed foot of a street tree and a round seat
  b.cyl(x, 0.2, z, 0.44, 0.9, '#f7e9c8', { r2: 0.4 }).cyl(x, 1.1, z, 0.405, 0.12, '#a23a1f', { foot: 0 }).cyl(x, 0.2, z, 1.25, 0.42, '#c98a5c', { seg: 24 }).cyl(x, 0.62, z, 1.33, 0.08, '#e6c794', { seg: 24, foot: 0 });
  const heads: [number, number, number, number][] = [[-1.7, 5.1, 0.3, 1.35], [1.5, 5.4, -0.1, 1.45], [0, 6.2, 0, 1.6], [-0.6, 5, 0.9, 1.1], [0.8, 4.9, 0.8, 1.05], [-1, 6.1, -0.6, 1.2], [1.1, 6.3, -0.7, 1.1]];
  for (const [a, c, d, q] of heads) {
    const g = new THREE.IcosahedronGeometry(q * 0.86, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.9 + 0.22 * noise(p.getX(i) * 2.2 + a * 9, p.getY(i) * 2.2 + p.getZ(i) * 1.7); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.86, p.getZ(i) * k); } g.computeVertexNormals();
    w.add(g, '#3d7030', x + a, c, z + d, { sway: 0.05, foot: 0 });
    for (let i = 0; i < (low ? 60 : 150) * q; i++) { const t = r() * 6.283, f = Math.acos(1 - 1.75 * r()), k = q * (0.86 + r() * 0.2), leaf = new THREE.CircleGeometry(0.13 + r() * 0.06, 5); leaf.scale(1.7, 0.75, 1); w.add(leaf, ['#5f9a3c', '#83b54a', '#4b8534', '#a5c95a'][Math.floor(r() * 4)], x + a + Math.sin(f) * Math.cos(t) * k, c + Math.cos(f) * k * 0.86, z + d + Math.sin(f) * Math.sin(t) * k, { rx: r() * 2 - 1.4, ry: r() * 6, rz: r() * 3, sway: 0.09, foot: 0, vary: 0.05 }); }
  }
}

/** Houses farther away: paler with distance, so the lane feels part of a big town. */
export function skyline(b: Build, pane: Build, w: Build, low: boolean): void {
  const r = rng(17), haze = new THREE.Color('#f3d9b6');
  for (const [z, n, k, base] of [[-15, 15, 0.22, 4], [-23, 14, 0.42, 6], [-33, 13, 0.6, 7]] as const) for (let i = 0; i < n; i++) {
    const wide = 3.6 + r() * 2.6, x = -40 + (i + r() * 0.6) * (80 / n), h = base + r() * 5, c = new THREE.Color(HOUSE[Math.floor(r() * 6)]).lerp(haze, k);
    b.box(x, 0, z, wide, h, 4, c, { foot: 0 }).box(x, h, z + 1.9, wide + 0.2, 0.3, 0.3, c.clone().lerp(new THREE.Color('#fff3da'), 0.5), { foot: 0 });
    if (r() > 0.35) b.cyl(x + (r() - 0.5) * wide * 0.6, h + 0.2, z, 0.6, 1.2, new THREE.Color('#3a3844').lerp(haze, k), { seg: 10, foot: 0 });
    if (!low || i % 2) for (let y = h - 1.7; y > 3.4; y -= 1.9) for (let q = -1; q <= 1; q++) if (r() > 0.2) pane.box(x + (q * wide) / 3.3, y, z + 2, 0.62, 0.9, 0.05, new THREE.Color('#5a6a72').lerp(haze, k * 0.7), { foot: 0 });
  }
  for (let i = 0; i < 9; i++) { const x = -36 + i * 9 + r() * 4, y = 3.7 + r(), z = -11.5 - r() * 2; for (let k = 0; k < 11; k++) w.add(new THREE.IcosahedronGeometry(0.6 + r() * 0.5, 1), new THREE.Color(['#4f8a3a', '#6ba646', '#7fb34e'][k % 3]).lerp(haze, 0.14), x + Math.cos(k * 2.4) * 1.25 * Math.sqrt(k / 11), y + 0.9 - (k % 4) * 0.42 + r() * 0.3, z + Math.sin(k * 2.4) * 0.8, { sway: 0.05, foot: 0, vary: 0.07 }); w.cyl(x, 0, z, 0.16, 3.4, '#6b4a36', { foot: 0 }); }
}

function school(b: Build, pane: Build, w: Build): void {
  const { x0, x1, h } = WALL, x = (x0 + x1) / 2;
  b.box(x, 0, FRONT - 0.2, x1 - x0, h + 0.2, 0.42, '#efab35').box(x, h + 0.2, FRONT - 0.2, x1 - x0 + 0.2, 0.16, 0.62, '#d9c69e', { foot: 0 });
  for (const q of [x0 + 0.1, x1 - 0.1]) { b.box(q, 0.1, FRONT - 0.16, 0.42, h + 0.42, 0.56, '#c9793a').box(q, h + 0.5, FRONT - 0.16, 0.56, 0.12, 0.7, '#f3dfae', { foot: 0 }); }
  // the school behind it
  b.box(x, 0, -11, 11, 6.4, 5, '#f0d9a6', { foot: 0 }).box(x, 6.4, -10.9, 11.4, 0.3, 5.4, '#a23a1f', { foot: 0 }).box(x, 3.4, -8.4, 11.2, 0.22, 0.5, '#a23a1f', { foot: 0 });
  for (let i = 0; i < 6; i++) { b.box(x - 4.6 + i * 1.84, 3.6, -8.44, 1.2, 1.9, 0.12, '#a23a1f', { foot: 0 }); pane.box(x - 4.6 + i * 1.84, 3.7, -8.4, 1, 1.7, 0.12, '#4c6670', { foot: 0 }); }
  b.cyl(x + 3.4, 6.7, -9, 0.05, 3, '#d8d6cf', { seg: 8, foot: 0 }); // the flag of India
  ['#ff9933', '#ffffff', '#138808'].forEach((c, i) => w.add(new THREE.PlaneGeometry(1.35, 0.3, 6, 1), c, x + 4.12, 9.45 - i * 0.3, -9, { sway: 0.09, foot: 0 })); w.add(new THREE.RingGeometry(0.075, 0.11, 18), '#000080', x + 4.12, 9.15, -8.985, { sway: 0.09, foot: 0 });
  for (const q of [x0 + 2, x1 - 1.6]) { b.cyl(q, 0, -7, 0.14, 4.6, '#6b4a36', { seg: 8 }); for (let i = 0; i < 7; i++) w.add(new THREE.IcosahedronGeometry(0.75, 1), ['#4f8a3a', '#6ba646'][i % 2], q + Math.cos(i * 2.3) * 0.8, 4.6 + (i % 3) * 0.55, -7 + Math.sin(i * 2.3) * 0.6, { sway: 0.06, foot: 0, vary: 0.06 }); }
}

function groundTexture(kind: 'road' | 'path'): THREE.CanvasTexture {
  const t = canvasTexture(512, 512, (g, w, h) => {
    const r = rng(kind === 'road' ? 5 : 6);
    g.fillStyle = kind === 'road' ? '#83767c' : '#d9bd95'; g.fillRect(0, 0, w, h);
    if (kind === 'path') for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const s = 64, o = y % 2 ? 32 : 0; g.fillStyle = `hsl(${24 + r() * 12} ${38 + r() * 14}% ${64 + r() * 11}%)`; for (const q of [0, -w]) g.fillRect(x * s + o + 2 + q, y * s + 2, s - 4, s - 4); }
    else {
      for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '60,48,56' : '160,145,140'},${0.03 + r() * 0.05})`; g.beginPath(); g.ellipse(90 + r() * 330, 90 + r() * 330, 40 + r() * 50, 22 + r() * 60, r() * 3, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(52,40,50,0.4)'; g.lineWidth = 1.6; for (let i = 0; i < 4; i++) { let x = 60 + r() * 380, y = 60 + r() * 380; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo((x += (r() - 0.5) * 60), (y += (r() - 0.4) * 34)); g.stroke(); }
    }
    for (let i = 0; i < 5200; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,240,215,0.13)' : 'rgba(40,24,32,0.14)'; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export interface Mood { top: string; low: string; sun: string; power: number; sky: string; ground: string; fill: number; fog: string; night: number; wet: number; beams: number }
export type MoodName = 'dawn' | 'storm' | 'clear' | 'night' | 'morning';
export const MOODS: Record<MoodName, Mood> = {
  dawn: { top: '#5fb0cf', low: '#ffe0ab', sun: '#ffdba6', power: 2.9, sky: '#d3e9f3', ground: '#d09a6a', fill: 1.35, fog: '#f8dcb4', night: 0, wet: 0, beams: 1 },
  storm: { top: '#4d5a6b', low: '#98a3a6', sun: '#c4ced8', power: 0.75, sky: '#a9b7c6', ground: '#6b6470', fill: 1.5, fog: '#97a2a7', night: 0.35, wet: 1, beams: 0 },
  clear: { top: '#3f9ed2', low: '#e6f3e4', sun: '#fff0cc', power: 3.1, sky: '#d9efff', ground: '#c79c72', fill: 1.35, fog: '#e2efe2', night: 0, wet: 0.55, beams: 0.5 },
  night: { top: '#0e1538', low: '#3d3f74', sun: '#8fa6f0', power: 1.35, sky: '#7482c8', ground: '#4a3f68', fill: 1.75, fog: '#2f3160', night: 1, wet: 0, beams: 0 },
  morning: { top: '#58b4d8', low: '#ffe9b4', sun: '#ffe2ae', power: 3.2, sky: '#dff1f8', ground: '#d5a273', fill: 1.4, fog: '#fbe4bd', night: 0, wet: 0, beams: 1 },
};
const COLOURS = ['top', 'low', 'sun', 'sky', 'ground', 'fog'] as const, NUMBERS = ['power', 'fill', 'night', 'wet', 'beams'] as const;

export class Lane {
  readonly scene = new THREE.Scene();
  readonly paints = new Paints();
  readonly sun = new THREE.DirectionalLight('#fff', 3);
  readonly blocks: Block[] = [
    { x: 5.7, z: -3.55, w: 3, d: 1.5 }, { x: 22.9, z: -4, w: 2.7, d: 2.7 }, { x: -5.4, z: -1, w: 2.9, d: 1.3 }, { x: CART.x, z: CART.z, w: 1.9, d: 1.1 },
    { x: 11.8, z: BIN_Z - 0.2, w: 6.6, d: 1.3 }, { x: (DRAIN.x0 + DRAIN.x1) / 2, z: DRAIN.z, w: DRAIN.x1 - DRAIN.x0, d: 0.9 }, { x: -7.6, z: -4.5, w: 0.6, d: 0.6 }, { x: 0.6, z: -4.65, w: 5, d: 0.9 }, { x: 7.2, z: -4.75, w: 1.9, d: 0.5 }, { x: 7.5, z: -3.2, w: 0.7, d: 0.4 },
  ];
  private readonly hemi = new THREE.HemisphereLight('#fff', '#a86', 1.3);
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly disc: THREE.Sprite;
  private readonly beams: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly road: THREE.MeshLambertMaterial;
  private readonly clouds: THREE.Mesh[] = [];
  private readonly kites: THREE.Mesh[] = [];
  private readonly leaves: THREE.InstancedMesh;
  private readonly now: Record<string, THREE.Color | number> = {};
  private to: Mood = MOODS.dawn;
  private speed = 1;
  private readonly lampGlow: THREE.Sprite;
  readonly glow = spot('rgba(255,255,255,1)', 'rgba(255,255,255,0)');

  constructor(low: boolean) {
    const { scene, paints } = this;
    const still = new Build(), pane = new Build(), wind = new Build(3), far = new Build(), farPane = new Build();
    HOUSES.forEach((h) => house(still, pane, wind, h)); school(still, pane, wind); chaiStall(still, wind); auto(still, -5.4, -1); bicycle(still, 7.2, -4.75);
    tree(still, wind, 22.9, -4, low); skyline(far, farPane, wind, low);
    // the empty plot at the end of the lane: a broken wall and a pole
    still.box(-24.4, 0, FRONT - 1.4, 7.4, 1.9, 0.3, '#c58e6a', { vary: 0.02 }).box(-27.2, 1.9, FRONT - 1.4, 1.6, 0.5, 0.3, '#b97e5b', { foot: 0 }).box(-22.4, 1.9, FRONT - 1.4, 2.2, 0.35, 0.3, '#c58e6a', { foot: 0 });
    for (let i = 0; i < 26; i++) still.box(-27.6 + (i % 9) * 0.78 + (Math.floor(i / 9) % 2) * 0.36, 0.25 + Math.floor(i / 9) * 0.52, FRONT - 1.24, 0.7, 0.44, 0.04, i % 4 ? '#b5694a' : '#a35a40', { vary: 0.07 });
    // the house at the right end
    still.box(25.8, 0, FRONT - 4, 4.6, 5.2, 5, '#c77d8c').box(25.8, 5.2, FRONT - 4, 4.8, 0.2, 5.2, '#fff0d0', { foot: 0 });
    // kerb, drain, slabs
    for (let x = -30; x < 30; x += 1) still.box(x + 0.5, 0, KERB, 0.99, 0.21, 0.2, Math.round(x) % 2 ? '#f6c12c' : '#37323b', { foot: 0.3 });
    for (let x = -30; x < 30; x += 1.1) { const c = x + 0.55; if (c + 0.5 > DRAIN.x0 && c - 0.5 < DRAIN.x1) continue; still.box(c, 0.1, DRAIN.z, 1.04, 0.115, 0.82, '#b9ac9c', { vary: 0.05, foot: 0 }); for (const s of [-0.25, 0.25]) still.box(c + s, 0.2, DRAIN.z, 0.08, 0.018, 0.4, '#4a4046', { foot: 0 }); }
    for (const [x0, x1] of [[-60, DRAIN.x0 - 0.05], [DRAIN.x1 + 0.05, 60]]) still.box((x0 + x1) / 2, 0, DRAIN.z, x1 - x0, 0.19, 0.84, '#9c9083', { foot: 0 }); // nothing shows between the slabs
    still.box((DRAIN.x0 + DRAIN.x1) / 2, -0.9, DRAIN.z, DRAIN.x1 - DRAIN.x0 + 0.6, 0.1, 0.9, '#5a5048', { foot: 0 });
    for (const s of [-1, 1]) still.box((DRAIN.x0 + DRAIN.x1) / 2, -0.85, DRAIN.z + s * 0.47, DRAIN.x1 - DRAIN.x0 + 0.4, 1.06, 0.1, '#8c8074', { foot: 0 });
    // poles, wires and flags across the lane
    const poles = [-21, -7.7, 8.05, 21.6]; for (const x of poles) { still.cyl(x, 0, FRONT + 0.55, 0.11, 7.4, '#8f8579', { r2: 0.08, seg: 10 }).box(x, 6.6, FRONT + 0.55, 1.5, 0.09, 0.09, '#5f564d', { foot: 0 }).box(x, 2.2, FRONT + 0.68, 0.36, 0.5, 0.2, '#6f7f86', { foot: 0 }); for (const s of [-0.6, 0, 0.6]) still.cyl(x + s, 6.68, FRONT + 0.55, 0.045, 0.16, '#e6e0d2', { seg: 8, foot: 0 }); }
    for (let i = 0; i < 3; i++) for (const s of [-0.6, 0, 0.6]) wind.rope([poles[i] + s, 6.84, FRONT + 0.55], [poles[i + 1] + s, 6.84, FRONT + 0.55], 0.34, 0.012, '#38323a', { sway: 0.012 });
    [[-7.7, 5.5, 8.05, 5.5], [8.05, 5.3, 21.6, 5.5], [-21, 5.4, -7.7, 5.5]].forEach(([x0, y0, x1, y1], q) => {
      const z = FRONT + 1.4, sag = 0.5; wind.rope([x0, y0, z], [x1, y1, z], sag, 0.012, '#8a6a4a', { sway: 0.02 });
      const n = Math.floor((x1 - x0) / 0.42); for (let i = 1; i < n; i++) { const t = i / n, y = y0 + (y1 - y0) * t - 4 * sag * t * (1 - t), tri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.15, 0, 0), new THREE.Vector3(0, -0.36, 0), new THREE.Vector3(0.15, 0, 0)]); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2)); tri.computeVertexNormals(); wind.add(tri, CLOTH[(i + q) % 7], x0 + (x1 - x0) * t, y, z, { sway: 0.05, foot: 0 }); }
    });
    // a lantern on the pole beside the shop
    still.box(8.05, 4.4, FRONT + 1, 0.06, 0.06, 0.9, '#5f564d', { foot: 0 }).cyl(8.05, 4.2, FRONT + 1.4, 0.2, 0.18, '#3a4b57', { r2: 0.08, foot: 0 }); pane.ball(8.05, 4.16, FRONT + 1.4, 0.13, '#ffe9b0', { foot: 0 });
    pot(still, wind, -2.6, 0.2, FRONT + 0.4, 1.6, '#e8476a'); pot(still, wind, 3.7, 0.2, FRONT + 0.4, 1.5, '#ffc832'); pot(still, wind, 15.3, 0.2, FRONT + 0.4, 1.7, '#f07fb0'); pot(still, wind, 20.4, 0.2, FRONT + 0.4, 1.5, '#ff8a3d');

    const lane = still.mesh(paints.wall, true), glass = pane.mesh(paints.pane), blow = wind.mesh(paints.wind); blow.castShadow = true; blow.receiveShadow = true; glass.receiveShadow = true;
    scene.add(lane, glass, blow, far.mesh(paints.wall), farPane.mesh(paints.pane));

    // ground
    const roadMap = groundTexture('road'), pathMap = groundTexture('path');
    this.road = new THREE.MeshLambertMaterial({ map: roadMap });
    const flat = (x0: number, x1: number, z0: number, z1: number, y: number, mat: THREE.Material, size: number) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size); const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m); return m; };
    const path = new THREE.MeshLambertMaterial({ map: pathMap });
    flat(-60, 60, KERB, NEAR, 0, this.road, 6); flat(-60, 60, DRAIN.z + 0.41, KERB, 0.2, path, 3.2); flat(-60, 60, FRONT - 1.5, DRAIN.z - 0.41, 0.2, path, 3.2); flat(-60, 60, NEAR, 12, 0.2, path, 3.2); flat(-90, 90, -60, FRONT - 1.4, 0, new THREE.MeshLambertMaterial({ color: '#b99e78' }), 9);
    const curb = new Build(); for (let x = -30; x < 30; x += 1) curb.box(x + 0.5, 0, NEAR, 0.99, 0.21, 0.2, Math.round(x) % 2 ? '#37323b' : '#f6c12c', { foot: 0.3 }); scene.add(curb.mesh(paints.wall, true));

    // boards painted by hand
    const board = (words: string[], w: number, h: number, x: number, y: number, z: number, k: SignLook) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: signTexture(words, w, h, k) })); m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); };
    board(['General Store'], 4.3, 0.62, 0.6, 3.02, FRONT + 0.16, { bg: '#8e1d3f', fg: '#ffd968', edge: '#f4a620', shade: '#4c0d20' });
    board(['Chai'], 1.7, 0.5, 5.7, 0.67, -3.09, { bg: '#0e6a62', fg: '#ffe9a8', edge: '#f4a620', shade: '#063b36' });
    board(['Keep them apart', 'four bins, one clean lane'], 4.6, 1.15, 11.8, 2.05, FRONT + 0.04, { bg: '#f7dfa3', fg: '#8e1d3f', line: '#2b5a1c', edge: '#8e1d3f' });
    board(['Photo Studio'], 2.3, 0.5, 17.1, 3.02, FRONT + 0.16, { bg: '#2b5a1c', fg: '#ffe9a8', edge: '#ffd968', shade: '#123008' });

    // light
    this.sun.position.set(-13, 24, 21); this.sun.target.position.set(0, 0, -3); const s = this.sun.shadow; this.sun.castShadow = true;
    s.camera.left = -31; s.camera.right = 31; s.camera.top = 17; s.camera.bottom = -17; s.camera.near = 4; s.camera.far = 62; s.mapSize.set(low ? 2048 : 4096, low ? 1024 : 2048); s.bias = -0.0006; s.normalBias = 0.035; s.radius = 2.5;
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.Fog('#f8dcb4', 24, 78);

    // sky
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, night: u.uNight, time: u.uTime },
      vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, low; uniform float night, time; varying vec3 vP;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() { float k = smoothstep(-0.02, 0.42, vP.y); vec3 c = mix(low, top, k);
          vec2 g = vec2(atan(vP.x, vP.z) * 60.0, vP.y * 90.0), i = floor(g), f = fract(g) - 0.5; float r = h(i);
          c += night * step(0.93, r) * smoothstep(0.16, 0.0, length(f)) * (0.6 + 0.4 * sin(time * 2.0 + r * 90.0));
          gl_FragColor = vec4(c, 1.0); #include <colorspace_fragment>
        }`.replace(' #include', '\n#include') }));
    this.dome.renderOrder = -10; scene.add(this.dome);
    this.disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: '#fff3c4', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, toneMapped: false })); this.disc.position.set(-34, 21, -90); this.disc.scale.setScalar(46); scene.add(this.disc);
    const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#fff6e6', emissiveIntensity: 0.34, fog: false });
    for (let i = 0; i < 6; i++) { const b = new Build(i + 40), r = rng(i + 60); for (let k = 0; k < 6; k++) b.add(new THREE.IcosahedronGeometry(1.6 + r() * 1.5, 2), '#fff8ec', (k - 2.5) * 1.9, r() * 0.9, r() * 1.4, { s: [1.2, 0.62, 0.8], foot: 0 }); const m = b.mesh(cloudMat); m.position.set(-46 + i * 18, 15 + (i % 3) * 4, -52 - (i % 2) * 14); m.scale.setScalar(1 + (i % 3) * 0.35); this.clouds.push(m); scene.add(m); }
    // soft beams of morning light between the houses
    const beam = new Build(); for (const [x, w, l] of [[-7, 1.5, 12], [-3.4, 0.9, 11], [3, 1.7, 12], [9.8, 1.1, 11], [16.5, 1.6, 12], [-15, 1.9, 12]]) { const g = new THREE.PlaneGeometry(w, l); beam.add(g, '#fff', x, 4.6, -2.6, { rz: -0.42, rx: -0.2, foot: 0 }); }
    const bg = beam.geo(), buv = bg.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < buv.count; i += 6) [[0, 1], [0, 0], [1, 1], [0, 0], [1, 0], [1, 1]].forEach(([a, c], k) => buv.setXY(i + k, a, c));
    this.beams = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: canvasTexture(64, 128, (g, w, h) => { const img = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, a = Math.sin((x / w) * Math.PI) ** 2 * Math.sin((y / h) * Math.PI) ** 1.2; img.data[i] = 255; img.data[i + 1] = 226; img.data[i + 2] = 160; img.data[i + 3] = a * 255; } g.putImageData(img, 0, 0); }), transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.beams.renderOrder = 6; if (!low) scene.add(this.beams);
    this.lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: '#ffbf66', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); this.lampGlow.position.set(8.05, 4.16, FRONT + 1.5); this.lampGlow.scale.setScalar(3.4); scene.add(this.lampGlow);
    // two kites above the roofs
    for (const [c, d] of [['#e4572e', '#ffd257'], ['#7a3b8f', '#7fd6c4']]) {
      const b = new Build(); const half = (s: number, k: string) => { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1, 0), new THREE.Vector3(s * 0.8, 0.1, 0), new THREE.Vector3(0, -0.9, 0)]); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2)); g.computeVertexNormals(); b.add(g, k, 0, 0, 0, { foot: 0 }); };
      half(1, c); half(-1, d); for (let i = 0; i < 7; i++) b.add(new THREE.PlaneGeometry(0.26, 0.2), i % 2 ? c : d, Math.sin(i * 0.9) * 0.2, -1.15 - i * 0.34, 0, { rz: i, sway: 0.05 * i, foot: 0 });
      const m = b.mesh(paints.wind); this.kites.push(m); scene.add(m);
    }
    // neem leaves that fall now and then
    this.leaves = new THREE.InstancedMesh(new THREE.CircleGeometry(0.08, 5).scale(1.7, 0.7, 1), new THREE.MeshLambertMaterial({ color: '#b9c955', side: THREE.DoubleSide }), low ? 10 : 22); this.leaves.frustumCulled = false; scene.add(this.leaves);
    this.mood('dawn', true);
  }

  /** The light of the day changes over `seconds`. */
  mood(name: MoodName, now = false, seconds = 2.5): void {
    this.to = MOODS[name]; this.speed = 3 / seconds;
    if (now) { for (const k of COLOURS) this.now[k] = new THREE.Color(this.to[k]); for (const k of NUMBERS) this.now[k] = this.to[k]; this.show(); }
  }
  private readonly tmp = new THREE.Color();
  private show(): void {
    const c = (k: string) => this.now[k] as THREE.Color, n = (k: string) => this.now[k] as number;
    this.dome.material.uniforms.top.value.copy(c('top')); this.dome.material.uniforms.low.value.copy(c('low'));
    this.sun.color.copy(c('sun')); this.sun.intensity = n('power'); this.hemi.color.copy(c('sky')); this.hemi.groundColor.copy(c('ground')); this.hemi.intensity = n('fill');
    (this.scene.fog as THREE.Fog).color.copy(c('fog')); u.uNight.value = n('night'); u.uWet.value = n('wet'); u.uWind.value = 1 + n('wet') * 1.4;
    this.paints.pane.emissiveIntensity = n('night') * 1.5; this.lampGlow.material.opacity = n('night') * 0.85; this.beams.material.opacity = n('beams') * 0.2; this.beams.visible = n('beams') > 0.02;
    this.road.color.set('#ffffff').lerp(this.tmp.set('#6f7480'), n('wet') * 0.75); this.disc.material.opacity = Math.max(0, 0.85 - n('night') - n('wet') * 0.5);
    for (const m of this.clouds) (m.material as THREE.MeshLambertMaterial).emissiveIntensity = 0.34 * (1 - n('night') * 0.9);
  }
  private readonly m4 = new THREE.Matrix4(); private readonly q4 = new THREE.Quaternion(); private readonly e4 = new THREE.Euler(); private readonly v4 = new THREE.Vector3(); private readonly one = new THREE.Vector3(1, 1, 1);
  update(dt: number, time: number, at: number): void {
    const k = 1 - Math.exp(-this.speed * dt);
    for (const c of COLOURS) (this.now[c] as THREE.Color).lerp(this.tmp.set(this.to[c]), k); for (const c of NUMBERS) this.now[c] = (this.now[c] as number) + (this.to[c] - (this.now[c] as number)) * k;
    this.show();
    this.clouds.forEach((m, i) => { m.position.x += dt * (0.25 + (i % 3) * 0.12) * (1 + u.uWet.value * 3); if (m.position.x > 62) m.position.x = -62; });
    this.kites.forEach((m, i) => { const t = time * 0.5 + i * 2.6; m.position.set((i ? 13 : -12) + Math.sin(t) * 2.4, (i ? 13.5 : 12) + Math.sin(t * 1.7) * 0.8, -13); m.rotation.set(-0.2, Math.sin(t) * 0.3, Math.cos(t) * 0.35); m.visible = u.uNight.value < 0.2; });
    for (let i = 0; i < this.leaves.count; i++) { const s = i * 1.37, f = (time * (0.05 + (i % 4) * 0.012) + s * 0.31) % 1, x = at - 11 + ((i * 7.3 + time * 0.35) % 22), y = 6.5 - f * 6.3; this.leaves.setMatrixAt(i, this.m4.compose(this.v4.set(x + Math.sin(time + s) * 0.5, y, -3 + (i % 5) * 1.5), this.q4.setFromEuler(this.e4.set(time * 1.3 + s, time + s, s)), this.one)); }
    this.leaves.instanceMatrix.needsUpdate = true;
  }
}
