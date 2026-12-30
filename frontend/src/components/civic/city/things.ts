// Clean City Mission: the things one can hold or use: the twelve pieces of litter, the tools, the four bins, the garbage truck and
// the five things for the corner.
import * as THREE from 'three';
import { BINS, type FixId, type LitterId } from '@/lib/city-store';
import { Build, Paints, signTexture } from './paint';

const o = { foot: 0 } as const, V2 = (x: number, y: number) => new THREE.Vector2(x, y);
export function litter(id: LitterId, p: Paints): THREE.Mesh {
  const b = new Build(id.length * 7);
  if (id === 'banana') { for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.3; b.add(new THREE.TorusGeometry(0.17, 0.045, 5, 10, 1.9), i % 2 ? '#f7cf3c' : '#f2bd22', Math.cos(a) * 0.12, 0.02, -Math.sin(a) * 0.12, { ...o, ry: a, s: [1, 0.85, 1.5] }); } b.cyl(0, 0.15, 0, 0.04, 0.13, '#7a5a1e', { ...o, r2: 0.025 }); }
  if (id === 'peels') for (let i = 0; i < 9; i++) b.add(new THREE.TorusGeometry(0.09 + (i % 3) * 0.025, 0.028, 4, 9, 2.6), ['#f28a2e', '#6fae3c', '#c9482f'][i % 3], Math.cos(i * 2.4) * 0.15, 0.03 + (i % 3) * 0.04, Math.sin(i * 2.4) * 0.12, { ...o, ry: i * 1.3, rx: 0.5, s: [1, 1, 1.8] });
  if (id === 'tea') { b.ball(0, 0.02, 0, 0.24, '#4b2d1c', { ...o, s: [1, 0.5, 0.85] }); for (let i = 0; i < 16; i++) b.box(Math.cos(i * 2.4) * 0.17, 0.05 + (i % 4) * 0.025, Math.sin(i * 2.4) * 0.14, 0.06, 0.02, 0.03, i % 3 ? '#6b4327' : '#3f7a35', { ...o, ry: i, rz: 0.5 }); }
  if (id === 'bottle') b.add(new THREE.LatheGeometry([V2(0, -0.24), V2(0.1, -0.24), V2(0.11, -0.1), V2(0.095, 0), V2(0.11, 0.1), V2(0.04, 0.21), V2(0.04, 0.26), V2(0, 0.26)], 14), '#9fdbe8', 0, 0.11, 0, { ...o, rz: 1.5, ry: 0.5 }).add(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 12), '#2f7fd0', -0.25, 0.13, 0.13, { ...o, rz: 1.5, ry: 0.5 }).add(new THREE.CylinderGeometry(0.114, 0.114, 0.12, 14), '#e4572e', 0, 0.11, 0, { ...o, rz: 1.5, ry: 0.5 });
  if (id === 'paper') { b.box(0, 0.02, 0, 0.5, 0.05, 0.36, '#f3ecd9', { ...o, rz: 0.08 }).box(0.02, 0.07, 0.01, 0.48, 0.03, 0.34, '#fbf6e6', { ...o, ry: 0.18 }); for (let i = 0; i < 6; i++) b.box(-0.02 + (i % 2) * 0.2 - 0.08, 0.1, -0.1 + Math.floor(i / 2) * 0.09, 0.17, 0.006, i < 2 ? 0.045 : 0.02, '#6a6470', { ...o, ry: 0.18 }); }
  if (id === 'packet') { const g = new THREE.SphereGeometry(0.2, 14, 10); g.scale(1, 1.25, 0.5); b.add(g, '#e23b2e', 0, 0.1, 0, { ...o, rx: -1.35, ry: 0.4 }).ball(0.01, 0.17, 0.02, 0.11, '#ffd23e', { ...o, s: [1, 0.35, 1] }); for (const s of [-1, 1]) b.box(s * 0.09, 0.07, s * 0.21, 0.34, 0.03, 0.05, '#b9251b', { ...o, ry: 0.4 }); }
  if (id === 'glass') for (let i = 0; i < 6; i++) b.add(new THREE.CylinderGeometry(0.1 + (i % 3) * 0.03, 0.12, 0.025, 3), i % 2 ? '#a9e6dc' : '#d6fbf4', Math.cos(i * 1.9) * 0.16, 0.03 + (i % 3) * 0.05, Math.sin(i * 1.9) * 0.14, { ...o, ry: i, rx: 0.4 * (i % 3), rz: 0.5 * ((i % 2) - 0.5) });
  if (id === 'diaper') b.add(new THREE.CapsuleGeometry(0.13, 0.2, 6, 14), '#f6f4ef', 0, 0.13, 0, { ...o, rz: 1.5 }).add(new THREE.TorusGeometry(0.133, 0.02, 6, 18), '#7fb7e6', 0.08, 0.13, 0, { ...o, ry: 1.57 }).add(new THREE.TorusGeometry(0.133, 0.02, 6, 18), '#7fb7e6', -0.08, 0.13, 0, { ...o, ry: 1.57 });
  if (id === 'pad') b.box(0, 0.02, 0, 0.36, 0.12, 0.22, '#efe4c9', { ...o, ry: 0.2 }).box(0, 0.075, 0, 0.375, 0.03, 0.235, '#d8c9a4', { ...o, ry: 0.2 }).box(0, 0.015, 0, 0.05, 0.13, 0.24, '#e87fa2', { ...o, ry: 0.2 });
  if (id === 'battery') for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.26, 14), '#2d2b35', 0, 0.08, s * 0.09, { ...o, rz: 1.57, ry: s * 0.2 }).add(new THREE.CylinderGeometry(0.077, 0.077, 0.09, 14), '#d98a2e', 0.1, 0.08, s * 0.09 - 0.02 * s, { ...o, rz: 1.57, ry: s * 0.2 }).add(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 8), '#d9d9de', 0.16, 0.08, s * 0.09 - 0.032 * s, { ...o, rz: 1.57 });
  if (id === 'bulb') { b.add(new THREE.CylinderGeometry(0.075, 0.06, 0.12, 12), '#f1ede2', -0.13, 0.1, 0, { ...o, rz: 1.57 }).add(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 10), '#b9b6ae', -0.23, 0.1, 0, { ...o, rz: 1.57 }); for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.08, 0.026, 6, 16), '#fffdf2', -0.04 + i * 0.062, 0.1, 0, { ...o, ry: 1.4 }); }
  if (id === 'tablets') { b.box(0, 0.02, 0, 0.42, 0.025, 0.24, '#c9ced6', { ...o, ry: -0.3 }); for (let i = 0; i < 8; i++) { const x = -0.14 + (i % 4) * 0.095, z = i < 4 ? -0.055 : 0.055; b.ball(x * 0.95 - z * 0.3, 0.055, z * 0.95 + x * 0.3, 0.038, i % 3 ? '#e4572e' : '#f7d25a', { ...o, seg: 8 }); } }
  return b.mesh(p.toy);
}

export type ToolId = 'tongs' | 'brush' | 'hook';
export function tool(id: ToolId, p: Paints): THREE.Mesh {
  const b = new Build();
  if (id === 'tongs') { for (const s of [-1, 1]) b.box(s * 0.045, -0.52, 0, 0.03, 0.56, 0.05, '#c9ccd2', { ...o, rz: s * 0.09 }).box(s * 0.05, -0.56, 0, 0.05, 0.08, 0.09, '#e4572e', o); b.box(0, 0, 0, 0.1, 0.12, 0.07, '#e4572e', o); }
  if (id === 'brush') { b.cyl(0, -1.05, 0, 0.022, 1.17, '#c98f56', o).box(0, -1.16, 0, 0.54, 0.11, 0.14, '#7a4527', o); for (let i = 0; i < 10; i++) b.box(-0.234 + i * 0.052, -1.28, 0, 0.04, 0.13, 0.12, i % 2 ? '#fff4d8' : '#ffe39a', o); }
  if (id === 'hook') { b.cyl(0, -1.1, 0, 0.024, 1.35, '#8a5a34', o); for (let i = -2; i <= 2; i++) b.box(i * 0.06, -1.22, 0.05, 0.022, 0.16, 0.03, '#6f7680', { ...o, rx: 0.5 }); b.box(0, -1.12, 0, 0.3, 0.035, 0.035, '#6f7680', o); }
  return b.mesh(p.toy);
}
export function bucket(p: Paints): THREE.Mesh { return new Build().cyl(0, 0, 0, 0.19, 0.34, '#2f9fb8', { r2: 0.24 }).cyl(0, 0.31, 0, 0.22, 0.05, '#dff6ff', o).ball(0.08, 0.36, 0.04, 0.08, '#ffffff', o).ball(-0.07, 0.37, 0, 0.1, '#f4fbff', o).add(new THREE.TorusGeometry(0.24, 0.014, 5, 18, Math.PI), '#8e929b', 0, 0.34, 0, o).mesh(p.toy, true); }

export class Bin {
  readonly root = new THREE.Group(); private readonly lid = new THREE.Group(); open = false; private swing = 0; private bounce = 0; private shake = 0;
  constructor(i: number, p: Paints, sign: boolean) {
    const k = BINS[i], b = new Build().add(new THREE.CylinderGeometry(0.52, 0.42, 1.15, 4, 1), k.colour, 0, 0.66, 0, { ry: Math.PI / 4, s: [1.05, 1, 0.95], foot: 0.7 });
    for (let q = -1; q <= 1; q++) b.box(q * 0.17, 0.2, 0.345, 0.05, 0.76, 0.04, k.deep, { ...o, rx: 0.075 }); for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12), '#25222b', s * 0.33, 0.1, -0.2, { ...o, rz: 1.57 });
    this.root.add(b.mesh(p.toy)); this.lid.add(new Build().box(0, 0, 0.37, 0.88, 0.09, 0.82, k.deep, o).box(0, 0.08, 0.37, 0.68, 0.05, 0.6, k.colour, o).box(0, 0.02, 0.81, 0.24, 0.05, 0.08, k.colour, o).mesh(p.toy)); this.lid.position.set(0, 1.23, -0.37); this.root.add(this.lid);
    if (sign) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.465), new THREE.MeshLambertMaterial({ map: signTexture([k.name], 0.8, 0.3, { bg: '#f7e2b0', fg: '#7a1734', edge: k.colour }) })); m.position.set(0, 0.74, 0.42); m.rotation.x = -0.08; m.scale.setScalar(0.76); this.root.add(m); }
  }
  thump(): void { this.bounce = 1; } no(): void { this.shake = 1; }
  update(dt: number, t: number): void {
    this.swing += ((this.open ? 1 : 0) - this.swing) * (1 - Math.exp(-13 * dt)); this.lid.rotation.x = -this.swing * 1.75; this.bounce = Math.max(0, this.bounce - dt * 2.6); this.shake = Math.max(0, this.shake - dt * 2);
    const k = Math.sin(this.bounce * 14) * this.bounce * 0.1; this.root.scale.set(1 - k, 1 + k, 1 - k); this.root.rotation.z = Math.sin(t * 38) * this.shake * 0.07;
  }
}

/** The garbage truck with four boxes, one for each kind of waste, and an open tray at the back for muck and mixed bags. */
export class Truck {
  readonly root = new THREE.Group(); readonly doors: THREE.Vector3[] = []; /** the middle of the tray's floor */ readonly tray = new THREE.Vector3(-3.2, 0.6, 0); private readonly wheels: THREE.Mesh[] = []; private readonly body: THREE.Mesh;
  constructor(p: Paints, shadow: THREE.Texture) {
    const b = new Build().box(0, 0.42, 0, 5.4, 0.18, 1.7, '#33303a', o).box(1.95, 0.55, 0, 1.45, 1.5, 1.65, '#f6b91f', o).box(2.2, 2.05, 0, 0.95, 0.16, 1.6, '#ffd257', o).box(2.66, 1.28, 0, 0.06, 0.62, 1.36, '#bfe3ea', o).box(2.72, 0.5, 0, 0.12, 0.26, 1.7, '#8e1d3f', o);
    for (const s of [-1, 1]) b.box(2.0, 1.25, s * 0.83, 0.8, 0.6, 0.03, '#bfe3ea', o).ball(2.7, 0.92, s * 0.58, 0.13, '#fff4c8', o).box(1.95, 0.8, s * 0.84, 1.3, 0.1, 0.02, '#8e1d3f', o);
    BINS.forEach((k, i) => { const x = -2.18 + i * 0.96; b.box(x, 0.6, 0, 0.92, 1.25, 1.6, k.colour, o).box(x, 1.85, 0, 0.94, 0.08, 1.66, k.deep, o).box(x, 0.8, 0.81, 0.6, 0.75, 0.04, k.deep, o); this.doors.push(new THREE.Vector3(x, 2, 0)); });
    b.box(-3.2, 0.5, 0, 1.06, 0.09, 1.24, '#5d666f', o).box(-3.69, 0.58, 0, 0.07, 0.4, 1.24, '#7d8791', o); for (const s of [-1, 1]) b.box(-3.2, 0.58, s * 0.6, 1.02, 0.4, 0.06, '#7d8791', o);
    // a loudspeaker on the roof: the song comes from here
    b.add(new THREE.ConeGeometry(0.2, 0.34, 14, 1, true), '#8e929b', 2.35, 2.36, 0.2, { ...o, rz: 1.57 }).cyl(2.2, 2.2, 0.2, 0.04, 0.12, '#5f564d', o); for (let i = 0; i < 9; i++) b.ball(1.45 + i * 0.15, 2.1 - Math.sin((i / 8) * 3.14) * 0.14, 0.86, 0.06, i % 2 ? '#f59a1c' : '#ffd23e', { ...o, seg: 7 });
    this.body = b.mesh(p.toy); this.root.add(this.body);
    for (const x of [-1.6, 1.9]) for (const s of [-1, 1]) { const w = new Build().add(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 20), '#25222b', 0, 0, 0, { ...o, rx: 1.57 }).add(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 6), '#d9b98a', 0, 0, 0, { ...o, rx: 1.57 }).mesh(p.toy); w.position.set(x, 0.42, s * 0.72); this.wheels.push(w); this.root.add(w); }
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false })); sh.position.y = 0.02; this.root.add(sh); this.root.visible = false;
  }
  update(dt: number, t: number, speed: number): void { for (const w of this.wheels) w.rotation.z -= (speed * dt) / 0.42; this.body.position.y = Math.sin(t * 17) * 0.012 + Math.sin(t * 6) * 0.01 * Math.min(1, speed); }
}

/** The five things for the corner. The origin is the foot. */
export function fix(id: FixId, p: Paints): THREE.Group {
  const g = new THREE.Group(), b = new Build(), w = new Build();
  const board = (words: string[], bg: string, fg: string, y: number, W: number, H: number) => { b.box(0, 0, 0, 0.09, y, 0.09, '#7a5333', o).box(0, y - H / 2, -0.03, W + 0.1, H + 0.1, 0.05, '#7a5333', o); const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ map: signTexture(words, W, H, { bg, fg }) })); m.position.set(0, y, 0.05); g.add(m); };
  if (id === 'fine') board(['Fine Rs 500'], '#f3e3b8', '#a02a24', 1.5, 1.25, 0.62);
  if (id === 'times') board(['Truck: 7 am', 'every day, here'], '#2b5a1c', '#ffe08a', 1.5, 1.5, 0.8);
  if (id === 'lamp') { b.cyl(0, 0, 0, 0.13, 0.3, '#3a4b57', o).cyl(0, 0.3, 0, 0.06, 2.6, '#3a4b57', { ...o, r2: 0.045 }).box(0.3, 2.86, 0, 0.7, 0.06, 0.06, '#3a4b57', o).cyl(0.58, 2.68, 0, 0.26, 0.18, '#3a4b57', { ...o, r2: 0.1 }); const m = new Build().ball(0.58, 2.66, 0, 0.15, '#fff0c0', o).mesh(p.pane); g.add(m); }
  if (id === 'bigbin') for (const x of [-0.5, 0.5]) for (const z of [-0.3, 0.3]) b.add(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 12), '#25222b', x, 0.08, z, { ...o, rz: 1.57 }); if (id === 'bigbin') b.box(0, 0.12, 0, 1.35, 0.95, 0.85, '#7d8791', o).box(0, 1.07, 0, 1.45, 0.1, 0.95, '#5d666f', o).box(0, 0.4, 0.43, 0.9, 0.3, 0.02, '#e9e2cf', o);
  if (id === 'garden') { const Y = 0.33; b.box(0, 0.27, 0.02, 1.78, 0.06, 0.54, '#9a6a3c', o); for (const x of [-0.78, 0.78]) for (const z of [-0.18, 0.22]) b.box(x, 0, z, 0.07, 0.28, 0.07, '#7a5333', o); for (let i = -1; i <= 1; i++) { b.cyl(i * 0.62, Y, 0, 0.17, 0.36, i ? '#b4552f' : '#2f7fd0', { ...o, r2: 0.24 }); for (let k = 0; k < 10; k++) { const a = k * 2.4; w.add(new THREE.ConeGeometry(0.06, 0.55, 4), k % 2 ? '#4f8f3a' : '#74ac45', i * 0.62 + Math.cos(a) * 0.12, Y + 0.58, Math.sin(a) * 0.12, { ...o, rx: Math.sin(a) * 0.6, rz: -Math.cos(a) * 0.6, sway: 0.03 }); if (k < 5) w.ball(i * 0.62 + Math.cos(a) * 0.17, Y + 0.78 + (k % 2) * 0.12, Math.sin(a) * 0.17, 0.075, ['#e8476a', '#ffc832', '#f07fb0'][i + 1], { ...o, seg: 7, sway: 0.03 }); } } b.cyl(0.31, Y, 0.13, 0.11, 0.22, '#d8433a', o).cyl(-0.31, Y, 0.13, 0.11, 0.22, '#ffc832', o); }
  if (!b.empty) g.add(b.mesh(p.toy)); if (!w.empty) g.add(w.mesh(p.wind)); return g;
}
/** A tied bag of rubbish. */
export function bag(p: Paints, i: number): THREE.Mesh { const c = ['#2f3440', '#46566b', '#3d3340', '#5a4a3a'][i % 4]; return new Build(i).add(new THREE.IcosahedronGeometry(0.27, 2), c, 0, 0.23, 0, { ...o, s: [1.05, 0.9, 1] }).cyl(0, 0.42, 0, 0.05, 0.12, c, { ...o, r2: 0.1 }).mesh(p.toy); }
