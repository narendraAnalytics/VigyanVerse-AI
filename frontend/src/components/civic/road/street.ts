// Road Safety Hero: the world he walks through, from his lane to the school gate (the map is traffic.ts). Houses are built in code, front
// by front, and joined into a few meshes per block; asphalt and plaster are CC0 photos (public/games/road, polyhaven.com). The sun's
// shadow is drawn once for the place where he is, and again when he has walked on (engine.ts).
import * as THREE from 'three';
import { Build, Paints, canvasTexture, noise, rng, signTexture, spot, u } from '../city/paint';
import { bicycle, pot } from '../city/lane';
import { ROADS, SIDE, TRUCK, type Box, type RoadId, type Signal } from './traffic';
import { still } from './vehicles';

export const PAVE = 0.15;
const IDS: RoadId[] = ['A', 'B', 'C', 'D'], LONG = 92, F0 = { foot: 0 };
/** The footpath is a step higher than the road; the zebra cuts through the refuge. */
export function floorAt(x: number, z: number): number {
  for (const id of IDS) { const r = ROADS[id]; if (z < r.kerb && z > r.end) return r.median && z < r.median[0] && z > r.median[1] && Math.abs(x) > 2.1 ? PAVE + 0.05 : 0; }
  return x > SIDE.x0 && x < SIDE.x1 && z < -61.4 && z > -91 ? 0 : PAVE;
}
/** Free air for the camera: the roads with their footpaths, the lanes, the side road. */
const AIR: [number, number, number, number][] = [[30, -11, -4.2, 4.2], [-11, -25, -90, 90], [-25, -43, -4.2, 4.2], [-43, -64.4, -90, 90], [-64.4, -88, -4.2, 13.2], [-88, -109.4, -90, 90], [-109.4, -124, -4.2, 4.2], [-124, -138, -90, 90], [-138, -147, -1.7, 1.7]];
export const airAt = (x: number, z: number, r: number): boolean => AIR.some(([a, b, x0, x1], i) => z <= a - (i && Math.abs(x) > 4.2 - r ? r : 0) && z >= b + (Math.abs(x) > 4.2 - r ? r : 0) && x >= x0 + r && x <= x1 - r);

/** Things on the footpaths that nobody walks through. */
const post = (x: number, z: number): Box => ({ x, z, w: 0.3, d: 0.3, h: 4 });
const MEDIANS: Box[] = (['B', 'C'] as const).flatMap((id) => { const [a, b] = ROADS[id].median!; return [-1, 1].map((s) => ({ x: s * 47.15, z: (a + b) / 2, w: 90, d: a - b, h: 0.6 })); });
const TREES: [number, number, number][] = [ // x, z, size
  [-17, -23.4, 1], [18.5, -23.6, 1.1], [-33, -12.2, 0.9], [36, -23.4, 1], [-46, -23.4, 1.1], [-19, -44, 1], [20, -44, 0.95], [-18.5, -63, 1.1], [-33, -63.2, 1], [30, -63.2, 1.1], [44, -63, 1], [-47, -63, 0.9], [-19, -89.4, 0.9], [22, -89.6, 1], [-18, -108.2, 1.1], [18.5, -108.2, 1], [-32, -108.2, 1], [34, -108, 1.1], [-48, -108, 1], [-25, -136.6, 1.1], [25, -136.8, 1], [-38, -136.6, 1], [40, -136.6, 1.1], [27, -125.2, 0.9], [-27, -125.2, 1],
];
const LAMPS: [number, number, number][] = [[-9, -22.4, 1], [13, -22.4, 1], [-28, -22.4, 1], [33, -22.4, 1], [-11, -45.6, -1], [12, -45.6, -1], [-9, -61.8, 1], [-28, -61.8, 1], [26, -61.8, 1], [-11, -90.6, -1], [-9.5, -106.8, 1], [11, -106.8, 1], [-29, -106.8, 1], [30, -106.8, 1], [-14.5, -134.6, 1], [12, -134.6, 1], [-31, -134.6, 1], [32, -134.6, 1]];
const SHELTER: Box = { x: 14.4, z: -125, w: 4.4, d: 1.1, h: 2.5 };
/** Pots, cycles and a bench along the lanes. */
const LANE: Box[] = [{ x: -3.75, z: -1.5, w: 0.6, d: 1.9, h: 1.2 }, { x: 3.75, z: -31, w: 0.6, d: 1.9, h: 1.2 }, { x: -3.8, z: -36, w: 0.7, d: 0.7, h: 1 }, { x: 3.8, z: -4.5, w: 0.7, d: 0.7, h: 1 }, { x: -3.8, z: -70, w: 0.7, d: 0.7, h: 1 }, { x: -3.8, z: -80, w: 0.7, d: 0.7, h: 1 }, { x: 3.8, z: -115, w: 0.7, d: 0.7, h: 1 }, { x: -3.75, z: -118, w: 0.6, d: 1.9, h: 1.2 }];
export const BLOCKS: Box[] = [TRUCK, ...MEDIANS, SHELTER, ...LANE, ...LAMPS.map(([x, z]) => post(x, z)), ...TREES.map(([x, z]) => ({ x, z, w: 1.1, d: 1.1, h: 5 })), post(-2.75, -90.5), post(2.75, -107), post(-2.6, -98.7), post(-3, -45.6), post(-10.6, -126.6), post(-5.4, -134.7)];

const WALL = ['#e9b45a', '#dd8f78', '#79b3a6', '#cf7f56', '#94aed0', '#e6cd8c', '#d9a0a0', '#a9bf8d', '#efe2c6', '#c9b3d0'], TRIM = ['#fff1d6', '#8c4030', '#33665f', '#5b4636', '#f6e3b4'], GOODS = ['#e4572e', '#2f7fd0', '#f4d35e', '#7a3b8f', '#3fa34a', '#f28fb1', '#f0c987', '#d8433a'];
const NAMES = ['Sweet House', 'Book Depot', 'Medical Store', 'Tailors', 'Fruit Juice', 'Cycle Works', 'Stationery', 'Tiffin Centre', 'Hair Salon', 'Cloth House', 'Electricals', 'Bakery', 'Photo Studio', 'Kirana Store', 'Tea and Snacks', 'Mobile Repair'];
const BOARD: [string, string, string][] = [['#8e1d3f', '#ffd968', '#f4a620'], ['#0e6a62', '#ffe9a8', '#f4a620'], ['#f4c542', '#8e1d3f', '#8e1d3f'], ['#2b5a1c', '#ffe9a8', '#ffd968'], ['#b8431f', '#fff0c9', '#ffd257'], ['#24476b', '#ffe08a', '#ffe08a']];
interface Set3 { b: Build; pane: Build; w: Build; boards: { m: THREE.Matrix4; i: number; w: number; h: number }[] }
const set3 = (seed = 3): Set3 => ({ b: new Build(seed), pane: new Build(), w: new Build(seed), boards: [] });

/** One house. Its front is at z = 0 and looks to +z; x from -W / 2 to W / 2. `near`: he walks past it. */
function house(W: number, floors: number, seed: number, near: boolean, shop: boolean, D = 7): Set3 {
  const s = set3(seed), { b, pane, w } = s, r = rng(seed * 31 + 7), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)], wall = pick(WALL), trim = pick(TRIM), FH = 3.1, H = floors * FH + 0.25, n = Math.max(2, Math.round(W / 2.2)), step = W / n;
  b.box(0, 0, -D / 2, W, H, D, wall).box(0, H, -0.08, W, 0.75, 0.16, wall, F0).box(0, H + 0.75, -0.08, W + 0.08, 0.07, 0.26, trim, F0); for (const q of [-1, 1]) b.box(q * (W / 2 - 0.08), H, -D / 2, 0.16, 0.75, D, wall, F0);
  for (let f = 1; f <= floors; f++) b.box(0, f * FH + 0.1, -D / 2 + 0.06, W + 0.1, 0.14, D + 0.12, trim, F0);
  const tx = (r() - 0.5) * (W - 2.2); b.cyl(tx, H + 0.4, -2.2, 0.58, 1.05, '#26252d', { ...F0, seg: 14 }).cyl(tx, H + 1.45, -2.2, 0.56, 0.16, '#26252d', { ...F0, r2: 0.25, seg: 14 });
  if (near) { b.cyl(W / 2 - 0.14, 0, 0.08, 0.05, H, '#8b8378', { seg: 7 }).cyl(-W / 2 + 0.9, H, -1.4, 0.025, 2.2, '#77726c', { ...F0, seg: 5 }).box(-W / 2 + 0.9, H + 2, -1.4, 0.9, 0.02, 0.02, '#77726c', F0).box(-W / 2 + 0.9, H + 1.75, -1.4, 0.6, 0.02, 0.02, '#77726c', F0); for (let i = 0; i < 4; i++) if (r() > 0.4) w.add(new THREE.PlaneGeometry(0.5 + r() * 0.3, 0.8 + r() * 0.3, 2, 3), pick(GOODS), -W / 2 + 1.4 + i * 0.85, H + 1.35, -0.9, { ...F0, sway: 0.06 }); w.rope([-W / 2 + 0.9, H + 1.86, -0.9], [W / 2 - 0.4, H + 1.8, -0.9], 0.05, 0.01, '#574a44'); }
  // the sides are seen from the crossings: small windows and a drain pipe
  for (const q of [-1, 1]) { for (let f = 1; f < floors; f++) for (const z of [-2, -4.8]) if (z > -D + 1) { b.box(q * W / 2, f * FH + 1.05, z, 0.12, 1.3, 1.05, trim, F0); pane.box(q * (W / 2 + 0.03), f * FH + 1.13, z, 0.1, 1.14, 0.88, '#40535c', F0); b.box(q * (W / 2 + 0.22), f * FH + 2.42, z, 0.5, 0.07, 1.3, trim, F0); } b.cyl(q * (W / 2 + 0.06), 0, -0.9, 0.05, H, '#8b8378', { seg: 6 }); }

  const awn = pick(['#2f7a72', '#b8431f', '#24476b', '#8e1d3f', '#4c7a2c']);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + step * (i + 0.5), wide = step - 0.36;
    if (shop) { // open: goods on shelves in the shade; closed: a rolled shutter
      const open = r() > 0.25; b.box(x, 0, 0.05, 0.16 + wide, 2.55, 0.1, trim); if (open) {
        b.box(x, 0.02, 0.1, wide, 2.42, 0.06, '#3b2a26', F0); for (let k = 0; k < (near ? 4 : 2); k++) { b.box(x, 0.95 + k * 0.38, 0.16, wide - 0.1, 0.03, 0.12, '#8a5a34', F0); if (near) for (let q = x - wide / 2 + 0.12; q < x + wide / 2 - 0.12;) { const g = 0.09 + r() * 0.13; b.box(q + g / 2, 0.98 + k * 0.38, 0.17, g, 0.14 + r() * 0.16, 0.09, pick(GOODS), F0); q += g + 0.03; } }
        b.box(x, 0, 0.36, wide - 0.1, 0.82, 0.32, pick(['#b5543a', '#3f7d78', '#8a5a34', '#c9a04a'])).box(x, 0.82, 0.36, wide, 0.05, 0.4, '#e2c794', F0); if (near) for (let k = 0; k < 4; k++) b.cyl(x - wide / 2 + 0.25 + k * (wide - 0.4) / 3.4, 0.87, 0.36, 0.085, 0.2, pick(GOODS), { ...F0, seg: 9 });
      } else { b.box(x, 0.02, 0.1, wide, 2.42, 0.05, '#8d979b', F0); for (let k = 0; k < (near ? 15 : 6); k++) b.box(x, 0.08 + k * (near ? 0.16 : 0.4), 0.135, wide, 0.05, 0.03, '#747f84', F0); }
      const m = Math.max(3, Math.round(step / 0.34)); for (let k = 0; k < m; k++) b.box(x - step / 2 + (k + 0.5) * (step / m), 2.62, 0.55, step / m, 0.04, 1.1, k % 2 ? '#f6e8c8' : awn, { ...F0, rx: 0.24 });
      if (near) { for (let k = 0; k < m; k++) w.add(new THREE.CircleGeometry(step / m / 2, 6, Math.PI, Math.PI), k % 2 ? '#f6e8c8' : awn, x - step / 2 + (k + 0.5) * (step / m), 2.49, 1.08, { ...F0, sway: 0.02 }); }
    } else if (i === seed % n) { b.box(x, 0, 0.05, 1.4, 2.45, 0.14, trim).box(x, 0.04, 0.09, 1.1, 2.26, 0.12, '#74432a').box(x, 0, 0.42, 1.6, 0.14, 0.7, '#c2b298').box(x, 2.6, 0.42, 1.8, 0.09, 0.95, trim, F0); if (near) { for (const q of [-1, 1]) for (let k = 0; k < 3; k++) b.box(x + q * 0.27, 0.22 + k * 0.68, 0.16, 0.38, 0.54, 0.03, '#8d5433', F0); for (let k = 0; k <= 12; k++) w.ball(x + (k / 12 - 0.5) * 1.24, 2.36 - Math.sin((k / 12) * Math.PI * 3) ** 2 * 0.15, 0.2, 0.058, k % 2 ? '#f59a1c' : '#ffc832', { ...F0, seg: 6, sway: 0.012 }); } }
    else glass(b, pane, x, 0.85, trim, r() > 0.5, near);
  }
  if (shop) { const k = Math.max(1, Math.floor(W / 4)); for (let i = 0; i < k; i++) { const bw = Math.min(3.6, W / k - 0.5); s.boards.push({ m: new THREE.Matrix4().makeTranslation(-W / 2 + (W / k) * (i + 0.5), 3.02, 0.2), i: Math.floor(r() * NAMES.length), w: bw, h: bw * 0.19 }); b.box(-W / 2 + (W / k) * (i + 0.5), 3.02 - bw * 0.1, 0.1, bw + 0.08, bw * 0.2, 0.16, '#4a3a34', F0); } }
  const balcony = r() > 0.35;
  for (let f = 1; f < floors; f++) {
    const y = f * FH + 0.25, bal = balcony && f === 1; if (bal) { b.box(0, y - 0.06, 0.55, W - 0.4, 0.13, 1.15, trim, F0).box(0, y + 0.92, 1.08, W - 0.4, 0.06, 0.07, '#6f4a33', F0); for (let q = 0; q <= (W - 0.4) / (near ? 0.2 : 0.6); q++) b.box(-W / 2 + 0.22 + q * (near ? 0.2 : 0.6), y + 0.07, 1.08, 0.03, 0.86, 0.03, '#3f4a50', F0); if (near) for (let q = 0; q < 3; q++) pot(b, w, -W / 2 + 0.7 + (q * (W - 1.4)) / 2, y + 0.07, 0.84, 0.95, pick(['#e8476a', '#ffc832', '#f07fb0', '#ff8a3d'])); }
    for (let i = 0; i < n; i++) { const x = -W / 2 + step * (i + 0.5); if (bal && i % 2 === 0) { b.box(x, y, 0.03, 1.12, 2.2, 0.14, trim, F0); pane.box(x, y + 0.04, 0.06, 0.92, 2.06, 0.14, '#40535c', F0); if (near) b.box(x, y + 0.04, 0.13, 0.05, 2.06, 0.04, trim, F0); } else glass(b, pane, x, y + 0.85, trim, r() > 0.5, near); if (near && r() > 0.72) b.box(x, y + 0.12, 0.26, 0.8, 0.54, 0.4, '#dcd8cd', F0).add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14), '#8f8b84', x - 0.12, y + 0.39, 0.47, { ...F0, rx: Math.PI / 2 }); }
  }
  return s;
}
function glass(b: Build, pane: Build, x: number, y: number, trim: string, bars: boolean, near: boolean): void {
  b.box(x, y - 0.08, 0.03, 1.2, 1.42, 0.12, trim, F0).box(x, y + 1.42, 0.27, 1.45, 0.08, 0.6, trim, { ...F0, rx: 0.07 }); pane.box(x, y, 0.05, 1.02, 1.26, 0.12, '#40535c', F0); if (!near) return;
  b.box(x, y, 0.11, 0.05, 1.26, 0.05, trim, F0); if (bars) for (const q of [-0.38, -0.25, -0.13, 0.13, 0.25, 0.38]) b.box(x + q, y, 0.14, 0.02, 1.26, 0.02, '#4f4844', F0); else for (const q of [-1, 1]) b.box(x + q * 0.74, y, 0.2, 0.42, 1.26, 0.04, '#3f7d78', { ...F0, ry: q * -0.8 });
}

function pavers(): THREE.CanvasTexture {
  const t = canvasTexture(512, 512, (g, w, h) => { const r = rng(6); g.fillStyle = '#8d8377'; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const red = (x + (y >> 1)) % 4 === 0; g.fillStyle = red ? `hsl(${14 + r() * 8} ${30 + r() * 10}% ${52 + r() * 8}%)` : `hsl(${34 + r() * 8} ${12 + r() * 8}% ${62 + r() * 10}%)`; for (const q of [0, -w]) g.fillRect(x * 64 + (y % 2 ? 32 : 0) + 1.5 + q, y * 32 + 1.5, 61, 29); } for (let i = 0; i < 6500; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,245,225,0.12)' : 'rgba(40,28,24,0.15)'; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); } for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(60,46,38,${0.04 + r() * 0.06})`; g.beginPath(); g.ellipse(80 + r() * 350, 80 + r() * 350, 20 + r() * 50, 14 + r() * 40, r() * 3, 0, 7); g.fill(); } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export class Street {
  readonly scene = new THREE.Scene(); readonly paints = new Paints(); readonly sun = new THREE.DirectionalLight('#ffe6bd', 3.3); readonly shadow = spot('rgba(28,20,26,0.62)', 'rgba(28,20,26,0)');
  readonly shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05 });
  /** the red ball of the driver's part */ readonly ball: THREE.Mesh; /** the driver's own car, seen from his seat */ readonly cabin = new THREE.Group(); readonly wheel = new THREE.Group();
  /** 0 = day, 1 = golden evening */ readonly eve = { value: 0 }; private readonly sky = new THREE.Group(); private readonly clouds: THREE.Mesh[] = []; private readonly lamps: { m: THREE.MeshBasicMaterial; on: THREE.Color; id: string }[] = []; private readonly man: THREE.CanvasTexture; private manKey = ''; private readonly extra: THREE.Texture[] = [];

  /** `row`: game 5 keeps a place free between the school wall and the shops, for a house and a bank (help/town.ts) */
  constructor(private readonly low: boolean, renderer: THREE.WebGLRenderer, onLoad: () => void, row = 25) {
    const { scene, paints } = this, load = (name: string, colour: boolean) => { const t = new THREE.TextureLoader().load(`/games/road/${name}.webp`, onLoad, undefined, () => console.warn('[road] a texture did not load', name)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; this.extra.push(t); return t; };
    const plaster = new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(2.05, 2.1, 2.2), map: load('wall', true) }), glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.35 });
    const boards: Set3['boards'] = [], put = (to: Set3, h: Set3, x: number, z: number, ry: number) => { to.b.take(h.b, x, 0, z, ry); to.pane.take(h.pane, x, 0, z, ry); to.w.take(h.w, x, 0, z, ry); const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z); for (const q of h.boards) boards.push({ ...q, m: m.clone().multiply(q.m) }); };
    const show = (s: Set3, cast: boolean) => { if (!s.b.empty) { const m = s.b.mesh(plaster, cast); m.receiveShadow = true; scene.add(m); } if (!s.pane.empty) scene.add(s.pane.mesh(glassMat)); if (!s.w.empty) { const m = s.w.mesh(paints.wind, cast); scene.add(m); } };
    let seed = 1;
    // rows of houses that look at a road: [front, where to, x from, far end, near houses are detailed up to]
    const rows: [number, number, number][] = [[-11, Math.PI, 11.2], [-25, 0, 11.2], [-43, Math.PI, 11.2], [-64.4, 0, 11.2], [-88, Math.PI, 11.2], [-109.4, 0, 11.2], [-124, Math.PI, 11.2], [-138, 0, 25]];
    for (const [z, ry, from] of rows) for (const side of [-1, 1]) {
      const start = side > 0 && (z === -64.4 || z === -88) ? 20.2 : side > 0 && z === -138 ? row : from; let part = set3(), x = start, k = 0; while (x < LONG) { const W = 5.6 + ((seed * 37) % 29) / 10, near = !ry && x < (low ? 22 : 36); put(part, house(W, 2 + ((seed * 7) % 3), seed, near, seed % 4 !== 0), side * (x + W / 2), z, ry); x += W + 0.05; seed++; if (++k % 4 === 0) { show(part, x < 60); part = set3(seed); } } show(part, x < 60);
    }
    if (row > 25) { const part = set3(4); put(part, house(6, 2, 10, true, false), 28.3, -138, 0); show(part, true); }
    // houses along the lanes
    for (const [z0, z1, left, right] of [[16, -11, -4.2, 4.2], [-25, -43, -4.2, 4.2], [-64.4, -88, -4.2, 13.2], [-109.4, -124, -4.2, 4.2]]) for (const side of [-1, 1]) { const part = set3(seed), n = Math.round((z0 - z1) / 6), W = (z0 - z1) / n; for (let i = 0; i < n; i++, seed++) put(part, house(W - 0.05, 2 + ((seed * 5) % 3), seed, true, side > 0 ? seed % 2 === 0 : seed % 3 === 0), side < 0 ? left : right, z0 - W * (i + 0.5), side < 0 ? Math.PI / 2 : -Math.PI / 2); show(part, true); }

    this.ground(load); this.school(plaster, glassMat); this.furniture(plaster); this.trees();
    this.man = canvasTexture(128, 240, () => {}); this.signals();
    // one picture with all the shop signs
    const sheet = canvasTexture(1024, 1024, (g) => NAMES.forEach((name, i) => { const [bg, fg, edge] = BOARD[i % 6], t = signTexture([name], 4, 0.76, { bg, fg, edge }); g.drawImage(t.image as HTMLCanvasElement, (i % 2) * 512, Math.floor(i / 2) * 128, 512, 97); t.dispose(); })), signs: THREE.BufferGeometry[] = [], sb = new Build();
    for (const q of boards) sb.add(new THREE.PlaneGeometry(q.w, q.h).applyMatrix4(q.m), '#fff', 0, 0, 0, F0);
    if (boards.length) { const g = sb.geo(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const q = boards[Math.floor(i / 6)], [a, c] = [[0, 1], [0, 0], [1, 1], [0, 0], [1, 0], [1, 1]][i % 6], col = q.i % 2, row = Math.floor(q.i / 2); uv.setXY(i, (col + a) / 2, 1 - (row * 128 + (1 - c) * 97) / 1024); } const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: sheet })); m.receiveShadow = true; scene.add(m); }

    const truck = still('truck', 0, { toy: this.shiny } as Paints); truck.position.set(TRUCK.x, 0, TRUCK.z); truck.rotation.y = Math.PI; scene.add(truck); this.spotUnder(TRUCK.x, TRUCK.z, 9.6, 3.4);
    this.ball = new Build().ball(0, 0, 0, 0.13, '#e0301e', { ...F0, seg: 20 }).add(new THREE.TorusGeometry(0.128, 0.012, 6, 24), '#ffe9a8', 0, 0, 0, F0).mesh(this.shiny); this.ball.visible = false; scene.add(this.ball); this.seat();

    // light, haze and sky
    this.sun.castShadow = true; const s = this.sun.shadow; s.camera.left = -44; s.camera.right = 44; s.camera.top = 40; s.camera.bottom = -40; s.camera.near = 5; s.camera.far = 150; s.mapSize.set(low ? 2048 : 4096, low ? 2048 : 4096); s.bias = -0.0005; s.normalBias = 0.05; s.radius = 2;
    scene.add(this.sun, this.sun.target, new THREE.HemisphereLight('#cfe2f2', '#a98a68', 1.35)); scene.fog = new THREE.Fog('#ecdcc0', 30, 118); this.light(-8);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(170, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uEve: this.eve }, vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vP; uniform float uEve;\nvoid main() { float k = smoothstep(0.0, 0.5, vP.y); vec3 low = mix(vec3(0.836, 0.716, 0.527), vec3(0.98, 0.55, 0.24), uEve), mid = mix(vec3(0.50, 0.68, 0.78), vec3(0.78, 0.45, 0.42), uEve), top = mix(vec3(0.12, 0.35, 0.62), vec3(0.2, 0.2, 0.42), uEve); vec3 c = mix(mix(low, mid, smoothstep(0.02, 0.26, vP.y)), top, k); float s = max(0.0, dot(vP, normalize(vec3(-0.62, 0.42, -0.66)))); c += vec3(1.0, 0.8, 0.5) * (pow(s, 10.0) * 0.16 + pow(s, 90.0) * 0.4); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}' })); dome.renderOrder = -10; this.sky.add(dome);
    const cloud = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#fff3e0', emissiveIntensity: 0.4, fog: false }); for (let i = 0; i < 7; i++) { const b = new Build(i + 40), r = rng(i + 60); for (let k = 0; k < 7; k++) b.add(new THREE.IcosahedronGeometry(1.6 + r() * 1.8, 2), '#fff8ee', (k - 3) * 2, r() * 1.1, r() * 1.6, { ...F0, s: [1.25, 0.6, 0.8] }); const m = b.mesh(cloud); m.position.set(-80 + i * 27, 34 + (i % 3) * 8, -112 - (i % 2) * 16); m.scale.setScalar(1.5 + (i % 3) * 0.5); this.clouds.push(m); this.sky.add(m); } scene.add(this.sky);
    // what paint and glass reflect: the sky above, the warm street below
    const env = new THREE.Scene(), shell = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vP; void main() { float k = vP.y; vec3 c = k > 0.0 ? mix(vec3(0.95, 0.82, 0.62), vec3(0.32, 0.55, 0.85), smoothstep(0.05, 0.6, k)) : mix(vec3(0.42, 0.34, 0.28), vec3(0.16, 0.14, 0.13), smoothstep(0.0, 0.4, -k)); gl_FragColor = vec4(c, 1.0); }' })); env.add(shell);
    const pm = new THREE.PMREMGenerator(renderer), map = pm.fromScene(env, 0.02); pm.dispose(); shell.geometry.dispose(); shell.material.dispose(); scene.environment = map.texture; scene.environmentIntensity = 0.42; this.extra.push(map.texture);
  }

  /** The sun and its shadow follow him; the picture of the shadow is drawn again by the engine. */
  light(z: number, x = 0): void { this.sun.target.position.set(x, 0, z); this.sun.position.set(x - 38, 62, z + 34); this.sun.target.updateMatrixWorld(); }
  /** The colour of the light: day or a golden evening. */
  evening(on: boolean): void { this.eve.value = on ? 1 : 0; this.sun.color.set(on ? '#ffb469' : '#ffe6bd'); this.sun.intensity = on ? 3.5 : 3.3; (this.scene.fog as THREE.Fog).color.set(on ? '#efb27a' : '#ecdcc0'); for (const l of this.scene.children) if (l instanceof THREE.HemisphereLight) { l.color.set(on ? '#e7bfae' : '#cfe2f2'); l.intensity = on ? 1.15 : 1.35; } }
  private spotUnder(x: number, z: number, w: number, d: number): void { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.shadow, transparent: true, depthWrite: false })); m.position.set(x, 0.02, z); m.renderOrder = 1; this.scene.add(m); }

  private ground(load: (n: string, c: boolean) => THREE.Texture): void {
    const { scene, paints } = this, road = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.5, 1.45, 1.42), map: load('asphalt', true), normalMap: load('asphalt-n', false), roughness: 0.95, envMapIntensity: 0.4 }), path = new THREE.MeshLambertMaterial({ map: pavers() });
    const flat = (x0: number, x1: number, z0: number, z1: number, y: number, mat: THREE.Material, size: number) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const X = p.getX(i) + (x0 + x1) / 2, Z = p.getZ(i) + (z0 + z1) / 2; uv.setXY(i, Z / size, X / size); } const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m); };
    flat(-150, 150, -230, 40, -0.05, new THREE.MeshLambertMaterial({ color: '#a8967c' }), 9);
    for (const id of IDS) { const r = ROADS[id]; flat(-130, 130, r.end, r.kerb, 0, road, 5.5); } flat(SIDE.x0, SIDE.x1, -91, -61.4, 0, road, 5.5);
    for (const [x0, x1, z1, z0] of [[-4.2, 4.2, 30, -11], [-130, 130, -11, -14], [-130, 130, -22, -25], [-4.2, 4.2, -25, -43], [-130, 130, -43, -46], [-130, SIDE.x0, -61.4, -64.4], [SIDE.x1, 130, -61.4, -64.4], [-4.2, SIDE.x0, -64.4, -88], [SIDE.x1, 13.3, -64.4, -88], [-130, SIDE.x0, -88, -91], [SIDE.x1, 130, -88, -91], [-130, 130, -106.4, -109.4], [-4.2, 4.2, -109.4, -124], [-130, 130, -124, -127], [-130, 130, -134.2, -138], [-6, 6, -138, -156]]) flat(x0, x1, z0, z1, PAVE, path, 3.4);

    // kerbs, painted yellow and black
    const b = new Build(5), kerb = (x: number, z: number, along: boolean, i: number, h = PAVE + 0.02) => b.box(x, 0, z, along ? 0.99 : 0.18, h, along ? 0.18 : 0.99, i % 2 ? '#e8b92c' : '#3a363c', { foot: 0.4 });
    for (const id of IDS) { const r = ROADS[id]; for (const z of [r.kerb + 0.02, r.end - 0.02]) { for (let x = -45; x < 45; x++) { const c = x + 0.5; if ((z < -61 && z > -62) || (z < -90 && z > -91.5)) if (c > SIDE.x0 && c < SIDE.x1) continue; if (r.zebra && c > r.zebra[0] - 0.2 && c < r.zebra[1] + 0.2) continue; kerb(c, z, true, x + 100); } for (const s of [-1, 1]) b.box(s * 88, 0, z, 86, PAVE + 0.02, 0.18, '#8a7a4a', F0); }
      if (r.median) for (const s of [-1, 1]) { const [a, c] = r.median, m = (a + c) / 2; b.box(s * 47.2, 0, m, 90, PAVE + 0.05, a - c - 0.2, '#8f7f66', F0); for (let x = 2.2; x < 46; x++) for (const z of [a - 0.05, c + 0.05]) kerb(s * (x + 0.5), z, true, Math.floor(x), PAVE + 0.09); for (let z = c + 0.3; z < a; z += 0.6) b.box(s * 2.18, 0, z + 0.2, 0.16, PAVE + 0.09, 0.58, '#e8b92c', { foot: 0.4 }); } }
    for (let z = -88; z < -64; z++) for (const x of [SIDE.x0, SIDE.x1]) kerb(x, z + 0.5, false, z + 200); scene.add(b.mesh(paints.wall, true));
    const plants = new Build(9), r = rng(15); for (const id of ['B', 'C'] as const) { const m = (ROADS[id].median![0] + ROADS[id].median![1]) / 2; for (const s of [-1, 1]) for (let x = 5; x < 50; x += 1.15) { plants.add(new THREE.IcosahedronGeometry(0.36 + r() * 0.1, 1), ['#4f8a3a', '#6b9c46', '#3f7634'][Math.floor(r() * 3)], s * x, 0.42, m + (r() - 0.5) * 0.3, { foot: 0.6, sway: 0.02, vary: 0.05, s: [1.2, 0.9, 1] }); if (r() > 0.5) plants.ball(s * x + r() * 0.4, 0.74, m + 0.2, 0.06, ['#f07fb0', '#ffc832', '#e8476a'][Math.floor(r() * 3)], { ...F0, seg: 6, sway: 0.03 }); } } const pm = plants.mesh(paints.wind); pm.receiveShadow = true; scene.add(pm);

    // the paint on the road, a little worn
    const p = new Build(), line = (x: number, z: number, w: number, d: number, c = '#f1ead8') => p.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), c, x, 0, z, F0);
    const mid = (a: number, c: number) => (a + c) / 2; for (const id of IDS) { const { lanes, zebra, median, kerb: k, end } = ROADS[id], dash = (z: number, c?: string) => { for (let x = -88; x < 88; x += 5) if (!zebra || x + 2.2 < zebra[0] - 2 || x > zebra[1] + 2) line(x + 1.1, z, 2.2, 0.13, c); }; if (median) { dash(mid(lanes[0].z, lanes[1].z)); dash(mid(lanes[2].z, lanes[3].z)); } else dash(mid(lanes[0].z, lanes[1].z), '#eec24a'); for (const z of [k - 0.28, end + 0.28]) for (const s of [-1, 1]) line(s * 53, z, 70, 0.1);
      if (zebra) for (let z = end + 0.6; z < k - 0.2; z += 1.02) if (!median || z > median[0] + 0.25 || z < median[1] - 0.25) line(mid(zebra[0], zebra[1]), z, zebra[1] - zebra[0], 0.52); }
    line(13.4, -94.4, 0.42, 6.4); line(-4.0, -103, 0.42, 6.4); line(SIDE.up, -87.6, 3, 0.4); line(SIDE.down, -62.4, 3, 0.4); for (let z = -86; z < -64; z += 4) line(6.7, z, 0.13, 2); for (const x of [-12.2, 13.5]) for (let i = 0; i < 7; i++) line(x, -127.5 - i, 0.7, 0.5, i % 2 ? '#3a363c' : '#eec24a');
    const worn = canvasTexture(256, 256, (g, w, h) => { const img = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = noise(x / 5, y / 5, 51) * 0.6 + noise(x / 1.6, y / 1.6, 160) * 0.4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = 255 * Math.min(0.93, Math.max(0.18, (v - 0.2) * 3.4)); } g.putImageData(img, 0, 0); }, true, 3);
    const pg = p.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: worn, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); pg.position.y = 0.012; pg.receiveShadow = true; scene.add(pg);
  }

  /** The school at the end of the way: a wall with a gate, the building and the flag of India. */
  private school(mat: THREE.Material, glassMat: THREE.Material): void {
    const b = new Build(8), pane = new Build(), w = new Build(8), z = -138.2, c = '#e8b45c', t = '#9a3f2b'; for (const s of [-1, 1]) { b.box(s * 13.4, 0, z, 23, 2.3, 0.35, c).box(s * 13.4, 2.3, z, 23.1, 0.14, 0.52, '#f3dfae', F0); for (let x = 2; x < 25; x += 3.8) b.box(s * x, 0, z, 0.5, 2.7, 0.55, t).box(s * x, 2.7, z, 0.66, 0.12, 0.7, '#f3dfae', F0); b.box(s * 2, 0, z, 0.7, 4.1, 0.75, t); for (let i = 0; i < 7; i++) b.box(s * (1.72), 0.2, z - 0.35 - i * 0.24, 0.04, 2.2, 0.04, '#2f5a55', F0); b.box(s * 1.72, 1.3, z - 1.1, 0.05, 0.08, 1.7, '#2f5a55', F0).box(s * 1.72, 2.36, z - 1.1, 0.05, 0.08, 1.7, '#2f5a55', F0); }
    b.box(0, 3.9, z, 4.9, 0.95, 0.5, t, F0).box(0, 4.85, z, 5.2, 0.14, 0.75, '#f3dfae', F0); const at = -160; b.box(0, 0, at, 44, 8.6, 8, '#f0d9a6').box(0, 8.6, at, 44.6, 0.35, 8.8, t, F0).box(0, 4.2, at + 4.3, 44.2, 0.25, 0.9, t, F0).box(0, 0, at + 4.6, 6, 9.8, 1.4, '#e7c98a').box(0, 9.8, at + 4.6, 6.5, 0.35, 1.9, t, F0);
    for (let f = 0; f < 2; f++) for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const x = s * (4.6 + i * 2.05); b.box(x, 1.1 + f * 4.3, at + 4.02, 1.4, 1.9, 0.12, t, F0); pane.box(x, 1.2 + f * 4.3, at + 4.06, 1.2, 1.7, 0.12, '#4c6670', F0); } pane.box(0, 0.2, at + 5.3, 2.2, 2.8, 0.12, '#4a3a34', F0);
    b.cyl(-6.5, 0, -147, 0.06, 8.4, '#d8d6cf', { seg: 8 }); ['#ff9933', '#ffffff', '#138808'].forEach((k, i) => w.add(new THREE.PlaneGeometry(1.9, 0.42, 8, 1), k, -5.52, 8 - i * 0.42, -147, { ...F0, sway: 0.08 })); w.add(new THREE.RingGeometry(0.11, 0.155, 20), '#000080', -5.52, 7.58, -146.98, { ...F0, sway: 0.08 });
    // the yard: flower pots along the way, a rangoli, and a word over the door
    const yard = new Build(); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) pot(yard, w, s * (2.75 + (i % 2) * 0.25), PAVE, -142.6 - i * 1.7, 1.75, ['#ff9f1c', '#e8476a', '#ffd23e'][(i + (s > 0 ? 1 : 0)) % 3]); this.scene.add(yard.mesh(this.paints.toy, true)); this.board(['Welcome'], 3, 0.72, 0, 3.85, -154.55, { bg: '#8e1d3f', fg: '#ffd968', edge: '#f4a620', shade: '#4c0d20' });
    const art = canvasTexture(512, 512, (g) => { g.translate(256, 256); const ring = (n: number, r: number, l: number, wide: number, c: string) => { g.fillStyle = c; for (let i = 0; i < n; i++) { g.save(); g.rotate((i * Math.PI * 2) / n); g.beginPath(); g.ellipse(0, -r, wide, l, 0, 0, Math.PI * 2); g.fill(); g.restore(); } }; ring(16, 196, 50, 34, '#8e1d3f'); ring(16, 192, 36, 21, '#ffc832'); ring(12, 128, 52, 32, '#e4572e'); ring(12, 124, 34, 17, '#ffe9a8'); ring(8, 62, 46, 27, '#2b8a4a'); ring(8, 58, 28, 13, '#ffd23e'); g.fillStyle = '#e8476a'; g.beginPath(); g.arc(0, 0, 25, 0, 7); g.fill(); ring(32, 249, 6, 6, '#f7f1dc'); });
    const rangoli = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: art, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); rangoli.position.set(0, PAVE + 0.012, -145.4); rangoli.receiveShadow = true; this.scene.add(rangoli);
    const m = b.mesh(mat, true); m.receiveShadow = true; this.scene.add(m, pane.mesh(glassMat), w.mesh(this.paints.wind)); this.board(['Town High School'], 4.4, 0.78, 0, 4.36, z + 0.27, { bg: '#8e1d3f', fg: '#ffd968', edge: '#f4a620', shade: '#4c0d20' });
  }
  private board(words: string[], w: number, h: number, x: number, y: number, z: number, k: Parameters<typeof signTexture>[3], ry = 0): void { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: signTexture(words, w, h, k) })); m.position.set(x, y, z); m.rotation.y = ry; this.scene.add(m); }

  private furniture(mat: THREE.Material): void {
    const b = new Build(12), w = new Build(12), steel = '#8a8f93';
    for (const [x, z, d] of LAMPS) { b.cyl(x, 0, z, 0.09, 6.6, steel, { r2: 0.055, seg: 9 }).cyl(x, 0, z, 0.15, 0.5, '#5f6468', { seg: 9 }); w.rope([x, 6.55, z], [x, 7, z + d * 1.9], -0.12, 0.035, steel); b.box(x, 6.9, z + d * 2, 0.26, 0.1, 0.62, '#5f6468', F0); }
    // electric poles, their wires and little flags over the lanes
    const wires = (pts: [number, number][], y: number) => { pts.forEach(([x, z], i) => { b.cyl(x, 0, z, 0.11, y + 0.5, '#8f8579', { r2: 0.08, seg: 9 }).box(x, y, z, 0.1, 0.1, 1.3, '#5f564d', F0); if (i) for (const s of [-0.5, 0, 0.5]) w.rope([pts[i - 1][0], y + 0.12, pts[i - 1][1] + s], [x, y + 0.12, z + s], 0.45, 0.013, '#302c33', { sway: 0.012 }); }); };
    for (const z of [-24.5, -64, -109, -137.6]) wires([-78, -54, -30.6, -14.6, 14.8, 31, 54, 78].map((x) => [x, z] as [number, number]), 7.2);
    for (const [z, seed] of [[-3, 1], [-7.5, 2], [-29, 3], [-38, 4], [-113, 5], [-119.5, 6]]) { w.rope([-4.2, 5.3, z], [4.2, 5.5, z + 0.8], 0.4, 0.012, '#8a6a4a', { sway: 0.02 }); for (let i = 1; i < 20; i++) { const t = i / 20, tri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.14, 0, 0), new THREE.Vector3(0, -0.34, 0), new THREE.Vector3(0.14, 0, 0)]); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2)); tri.computeVertexNormals(); w.add(tri, GOODS[(i + seed) % 7], -4.2 + 8.4 * t, 5.3 + 0.2 * t - 1.6 * t * (1 - t), z + 0.8 * t, { ...F0, sway: 0.05 }); } }
    for (const q of LANE) if (q.d > 1) { const c = new Build(); bicycle(c, 0, 0); b.take(c, q.x, PAVE - 0.2, q.z, Math.PI / 2); } else pot(b, w, q.x, PAVE, q.z, 1.7, GOODS[Math.abs(Math.round(q.z)) % 7]);
    // the bus stop
    const { x, z } = SHELTER; for (const s of [-1, 1]) for (const d of [-0.45, 0.45]) b.cyl(x + s * 2, PAVE, z + d, 0.045, 2.3, '#2f6a63', { seg: 8 }); b.box(x, 2.45, z - 0.1, 4.5, 0.1, 1.6, '#c8452a', F0).box(x, PAVE + 0.42, z + 0.25, 3.4, 0.07, 0.42, '#a8713f', F0).box(x, 0.9, z + 0.5, 4, 1.35, 0.05, '#cfd8d2', F0); for (const s of [-1.4, 1.4]) b.box(x + s, PAVE, z + 0.25, 0.08, 0.42, 0.36, '#5f564d');
    // traffic signs: a triangle for the zebras, a round one near the school
    const sign = (sx: number, sz: number) => b.cyl(sx, 0, sz, 0.04, 2.5, steel, { seg: 7 }); sign(-3, -45.6); sign(-10.6, -126.6); sign(-5.4, -134.7);
    const m = b.mesh(mat, true), g = w.mesh(this.paints.wind); m.receiveShadow = true; this.scene.add(m, g);
    const plate = (sx: number, sz: number, ry: number, draw: (c: CanvasRenderingContext2D) => void) => { const t = canvasTexture(128, 128, (c) => draw(c)), q = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshLambertMaterial({ map: t, transparent: true, side: THREE.DoubleSide, alphaTest: 0.4 })); q.position.set(sx, 2.6, sz + 0.05); q.rotation.y = ry; this.scene.add(q); };
    const walker = (c: CanvasRenderingContext2D) => { c.fillStyle = c.strokeStyle = '#1d1a1c'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.arc(66, 48, 6, 0, 7); c.fill(); for (const [a, d, e, f] of [[65, 58, 62, 78], [62, 78, 74, 98], [62, 78, 50, 98], [65, 62, 78, 72], [65, 62, 52, 74]]) { c.beginPath(); c.moveTo(a, d); c.lineTo(e, f); c.stroke(); } };
    const triangle = (c: CanvasRenderingContext2D) => { c.lineJoin = 'round'; c.beginPath(); c.moveTo(64, 14); c.lineTo(118, 112); c.lineTo(10, 112); c.closePath(); c.fillStyle = '#fff7e4'; c.fill(); c.strokeStyle = '#c8241c'; c.lineWidth = 13; c.stroke(); walker(c); };
    for (const [sx, sz] of [[-3, -45.6], [-10.6, -126.6]]) plate(sx, sz, 0.5, triangle); plate(-5.4, -134.7, 0, (c) => { c.beginPath(); c.arc(64, 64, 54, 0, 7); c.fillStyle = '#fff7e4'; c.fill(); c.strokeStyle = '#c8241c'; c.lineWidth = 14; c.stroke(); c.fillStyle = '#1d1a1c'; c.font = 'bold 58px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('25', 64, 68); });
  }

  /** Neem trees: one tree, drawn many times. */
  private trees(): void {
    const r = rng(91), b = new Build(4), bark = '#6b4a36', limb = (a: THREE.Vector3Tuple, m: THREE.Vector3Tuple, c: THREE.Vector3Tuple, r0: number, r1: number) => { const v = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...m), new THREE.Vector3(...c)), g = new THREE.TubeGeometry(v, 8, 1, 8), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 9) / 8, o = v.getPointAt(t), k = r0 + (r1 - r0) * t; p.setXYZ(i, o.x + (p.getX(i) - o.x) * k, o.y + (p.getY(i) - o.y) * k, o.z + (p.getZ(i) - o.z) * k); } b.add(g, bark, 0, 0, 0, { vary: 0.03 }); };
    limb([0, 0, 0], [0.12, 1.8, 0], [-0.08, 3.4, 0], 0.24, 0.16); limb([-0.05, 2.9, 0], [-0.7, 3.9, 0.2], [-1.5, 4.7, 0.3], 0.13, 0.05); limb([-0.05, 3, 0], [0.6, 4, -0.2], [1.3, 4.9, -0.1], 0.13, 0.05); limb([-0.08, 3.2, 0], [0, 4.4, 0], [0.1, 5.5, 0], 0.14, 0.05); b.cyl(0, 0, 0, 0.27, 1.1, '#f3e6c8', { r2: 0.235 }).cyl(0, 1.1, 0, 0.238, 0.14, '#a23a1f', F0).box(0, 0, 0, 1.1, 0.2, 1.1, '#9a7458', F0);
    for (const [a, c, d, q] of [[-1.5, 5, 0.3, 1.15], [1.3, 5.2, -0.1, 1.2], [0, 6, 0, 1.4], [-0.5, 4.9, 0.8, 0.95], [0.7, 4.8, 0.7, 0.9], [-0.9, 5.9, -0.6, 1]]) { const g = new THREE.IcosahedronGeometry(q * 0.84, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.9 + 0.24 * noise(p.getX(i) * 2.2 + a * 9 + 40, p.getY(i) * 2.2 + p.getZ(i) * 1.7 + 40); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.86, p.getZ(i) * k); } g.computeVertexNormals(); b.add(g, '#3f7030', a, c, d, { ...F0, sway: 0.04 }); for (let i = 0; i < (this.low ? 35 : 95) * q; i++) { const t = r() * 6.283, f = Math.acos(1 - 1.8 * r()), k = q * (0.86 + r() * 0.22), leaf = new THREE.CircleGeometry(0.14 + r() * 0.07, 5); leaf.scale(1.7, 0.75, 1); b.add(leaf, ['#5f963c', '#80ae4a', '#4b8234', '#9cc05a'][Math.floor(r() * 4)], a + Math.sin(f) * Math.cos(t) * k, c + Math.cos(f) * k * 0.86, d + Math.sin(f) * Math.sin(t) * k, { ...F0, rx: r() * 2 - 1.4, ry: r() * 6, rz: r() * 3, sway: 0.08, vary: 0.05 }); } }
    const m = new THREE.InstancedMesh(b.geo(), this.paints.wind, TREES.length), q = new THREE.Quaternion(); TREES.forEach(([x, z, s], i) => m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, PAVE - 0.02, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.1), new THREE.Vector3(s, s, s)))); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m);
  }

  /** The big signal: three lamps for the drivers, the walking man with his seconds for him. */
  private signals(): void {
    const b = new Build(), head = (x: number, z: number, y: number, ry: number, id: 'road' | 'side') => { const s = Math.sin(ry), c = Math.cos(ry); b.box(x, y, z, 0.38, 1.12, 0.38, '#23222a', { ...F0, ry }); (['red', 'amber', 'green'] as const).forEach((k, i) => { const m = new THREE.MeshBasicMaterial({ color: '#2a2422', toneMapped: false }), q = new THREE.Mesh(new THREE.CircleGeometry(0.135, 18), m); q.position.set(x + s * 0.2, y + 0.92 - i * 0.35, z + c * 0.2); q.rotation.y = ry; this.scene.add(q); this.lamps.push({ m, id: `${id} ${k}`, on: new THREE.Color({ red: '#ff2f1c', amber: '#ffab1f', green: '#2be06a' }[k]).multiplyScalar(1.7) }); }); }, pole = (x: number, z: number, h: number) => b.cyl(x, 0, z, 0.075, h, '#d9b13a', { seg: 10 });
    pole(-2.75, -90.5, 3.9); head(-2.75, -90.5, 3.9, Math.PI / 2, 'road'); pole(2.75, -107, 3.9); head(2.75, -107, 3.9, -Math.PI / 2, 'road'); pole(2.6, -90.5, 3.6); head(2.6, -90.5, 3.6, 0, 'side'); pole(-2.6, -98.7, 2.9);
    const face = new THREE.MeshBasicMaterial({ map: this.man, toneMapped: false }); for (const [x, y, z, k] of [[2.75, 2.35, -107, 1], [-2.6, 1.95, -98.7, 0.72]]) { b.box(x, y, z, 0.78 * k, 1.42 * k, 0.24, '#23222a', F0); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7 * k, 1.31 * k), face); m.position.set(x, y + 0.71 * k, z + 0.13); this.scene.add(m); }
    this.scene.add(b.mesh(this.paints.wall, true));
  }
  private showSignal(s: Signal, time: number): void {
    for (const l of this.lamps) { const [who, c] = l.id.split(' '); if ((who === 'road' ? s.road : s.side) === c) l.m.color.copy(l.on); else l.m.color.set('#2a2422'); }
    const left = Math.max(0, Math.ceil(s.left)), leg = s.walk ? Math.floor(time * 4) % 2 : 0, key = `${s.walk} ${left} ${leg}`; if (key === this.manKey) return; this.manKey = key; const c = (this.man.image as HTMLCanvasElement).getContext('2d')!; c.fillStyle = '#15141a'; c.fillRect(0, 0, 128, 240); const col = s.walk ? '#35ec78' : '#ff3a26'; c.fillStyle = c.strokeStyle = col; c.lineWidth = 13; c.lineCap = 'round'; c.beginPath(); c.arc(64, 25, 12, 0, 7); c.fill();
    const limb = (...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); }; if (s.walk) { limb(64, 48, 62, 84); limb(62, 84, leg ? 84 : 72, 106, leg ? 92 : 70, 130); limb(62, 84, leg ? 46 : 54, 108, leg ? 32 : 44, 128); limb(64, 52, leg ? 86 : 78, 72); limb(64, 52, leg ? 42 : 50, 74); } else { limb(64, 48, 64, 84); limb(57, 84, 56, 130); limb(71, 84, 72, 130); limb(60, 52, 46, 82); limb(68, 52, 82, 82); }
    c.font = 'bold 84px "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; if (s.walk) c.fillText(String(left), 64, 194); this.man.needsUpdate = true;
  }

  /** What a driver sees of the own car: the edge of the bonnet, the panel, the frame of the windscreen, the wheel (India: on the right). */
  private seat(): void {
    const c = '#2f5d8c', d = '#26242b', b = new Build(); b.box(1.5, -0.62, -0.36, 1.5, 0.1, 1.5, c, { ...F0, rz: -0.06 }).box(0.72, -0.62, -0.36, 0.7, 0.3, 1.6, d, F0).box(0.6, -0.36, 0, 0.35, 0.09, 0.44, d, F0).box(0.52, 0.42, -0.36, 0.5, 0.07, 1.4, '#cfc6b6', F0).box(0.8, 0.3, -0.2, 0.05, 0.1, 0.3, d, F0); for (const z of [-1.08, 0.36]) b.box(0.86, -0.42, z, 0.08, 1.0, 0.09, '#3a363c', { ...F0, rz: 0.42 });
    this.cabin.add(b.mesh(this.shiny)); this.wheel.add(new Build().add(new THREE.TorusGeometry(0.19, 0.017, 8, 32), '#1c1a20', 0, 0, 0, F0).box(0, -0.012, 0, 0.36, 0.028, 0.02, '#1c1a20', F0).box(0, -0.19, 0, 0.03, 0.19, 0.02, '#1c1a20', F0).ball(0, 0, 0, 0.055, '#1c1a20', { ...F0, s: [1, 1, 0.5] }).mesh(this.shiny)); this.wheel.position.set(0.5, -0.33, 0); this.wheel.rotation.set(0, -Math.PI / 2, 0); const tilt = new THREE.Group(); tilt.add(this.wheel); this.cabin.add(tilt); this.cabin.visible = false; this.scene.add(this.cabin);
  }

  update(dt: number, time: number, x: number, z: number, s: Signal): void { u.uWind.value = 1; this.sky.position.set(x, 0, z); this.clouds.forEach((m, i) => { m.position.x += dt * (0.3 + (i % 3) * 0.14); if (m.position.x > 105) m.position.x = -105; }); this.showSignal(s, time); }
  dispose(): void { this.paints.dispose(); this.shiny.dispose(); this.shadow.dispose(); for (const t of this.extra) t.dispose(); }
}
