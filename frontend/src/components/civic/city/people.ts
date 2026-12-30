// Clean City Mission: the animals of the lane, the crows and the sleeping dog. The people are person.ts.
import * as THREE from 'three';
import { Build, Paints } from './paint';

/** Crows that hop near the litter and fly off when somebody comes. */
export class Crow {
  readonly root = new THREE.Group(); private readonly wings: THREE.Mesh[] = []; private air = 0; private t = Math.random() * 9; private hop = 0; private call = 0;
  constructor(p: Paints, private readonly home: THREE.Vector3) {
    const o = { foot: 0 }, c = '#2b2a36'; this.root.add(new Build().ball(0, 0.17, 0, 0.12, c, { ...o, s: [0.85, 0.85, 1.35] }).ball(0, 0.3, 0.13, 0.075, '#55515f', o).add(new THREE.ConeGeometry(0.03, 0.12, 6), '#17161c', 0, 0.29, 0.23, { ...o, rx: 1.6 }).box(0, 0.14, -0.22, 0.09, 0.025, 0.18, c, { ...o, rx: -0.2 }).box(-0.04, 0, 0, 0.014, 0.1, 0.014, '#17161c', o).box(0.04, 0, 0, 0.014, 0.1, 0.014, '#17161c', o).mesh(p.toy));
    for (const s of [-1, 1]) { const w = new Build().add(new THREE.SphereGeometry(0.15, 8, 6), '#22212b', s * 0.15, 0, -0.03, { ...o, s: [1, 0.14, 0.75] }).mesh(p.toy); w.position.set(s * 0.07, 0.22, 0); this.wings.push(w); this.root.add(w); }
    this.root.position.copy(home); this.root.rotation.y = this.t;
  }
  get flying(): boolean { return this.air > 0; }
  /** The body goes with the call. */
  caw(): void { this.call = 1.4; }
  update(dt: number, who: THREE.Vector3): boolean {
    this.t += dt; const near = Math.hypot(who.x - this.home.x, who.z - this.home.z) < 2.6; let off = false; if (near && this.air === 0) { this.air = 0.001; off = true; }
    if (this.air > 0) { this.air += near && this.air > 1.6 ? 0 : dt * (this.air > 4 ? 1.4 : 1); const k = Math.min(1, this.air / 1.6), back = Math.max(0, (this.air - 6) / 1.4), f = Math.min(k, 1 - back); this.root.position.set(this.home.x + f * 3.4 * Math.sin(this.home.x * 7), this.home.y + f * 5.6, this.home.z - f * 2.4); this.root.rotation.y += dt * 2 * f; this.wings.forEach((w, i) => { w.rotation.z = Math.sin(this.t * 26) * (i ? -0.9 : 0.9); }); if (back >= 1) { this.air = 0; } }
    else { this.hop -= dt; if (this.hop < -1.4) { this.hop = 0.26; this.root.rotation.y += Math.random() * 2 - 1; } this.root.position.y = this.home.y + Math.max(0, Math.sin((this.hop / 0.26) * Math.PI)) * (this.hop > 0 ? 0.13 : 0); this.call = Math.max(0, this.call - dt); this.root.rotation.x = this.call > 0 ? -0.12 + Math.max(0, Math.sin(this.call * 9)) * 0.34 : Math.sin(this.t * 2.3) > 0.7 ? 0.5 : 0; this.wings.forEach((w, i) => { w.rotation.z = i ? -1.25 : 1.25; w.scale.x = 0.8; }); }
    return off;
  }
}

/** The dog of the lane, asleep beside the chai stall. */
export function dog(p: Paints): { root: THREE.Group; update: (t: number) => void } {
  const root = new THREE.Group(), o = { foot: 0 }, c = '#c98f56', b = new Build().ball(0, 0.15, 0, 0.2, c, { ...o, s: [1.7, 0.75, 1] }).ball(0.36, 0.13, 0.1, 0.13, '#d6a06a', o).ball(0.47, 0.1, 0.14, 0.07, '#ead0ac', o).ball(0.53, 0.12, 0.16, 0.025, '#2a1d1a', o).add(new THREE.ConeGeometry(0.05, 0.12, 6), '#8a5a34', 0.32, 0.25, 0.03, { ...o, rz: 0.5 }).add(new THREE.ConeGeometry(0.05, 0.12, 6), '#8a5a34', 0.36, 0.25, 0.17, { ...o, rz: 0.5 }).add(new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), c, 0.2, 0.05, 0.2, { ...o, rz: 1.5 }).mesh(p.toy);
  const tail = new Build().add(new THREE.CapsuleGeometry(0.035, 0.26, 4, 8), c, -0.14, 0, 0, { ...o, rz: 1.4 }).mesh(p.toy); tail.position.set(-0.32, 0.13, 0); root.add(b, tail);
  return { root, update: (t) => { b.scale.y = 1 + Math.sin(t * 1.6) * 0.045; tail.rotation.y = Math.sin(t * 7) * (Math.sin(t * 0.5) > 0.6 ? 0.5 : 0.04); } };
}
