// Road Safety Hero, the driver's part: the two people who surprise him after the ball (owner 2026-12-30). A man throws dust and rubbish
// onto the road; three friends on one motorbike shoot across from the right to the left. Nobody is ever hit: the bike rides away in front.
import * as THREE from 'three';
import { Person } from '../city/person';
import { Build, type Paints, canvasTexture, clamp, smooth } from '../city/paint';
import { BLOCKS, PAVE } from './street';
import { trio } from './vehicles';

const F0 = { foot: 0 }, TAU = Math.PI * 2;
export const MAN_Z = -22.75, BIKE_Z = -14.85;
/** Where the bike is `t` seconds after it starts, measured from the place of the danger. */
export const bikeAt = (t: number): { x: number; z: number } => ({ x: t <= 0 ? -1.5 : t < 1 ? -1.5 + 2 * t + 5 * t * t : 5.5 + 12 * (t - 1), z: BIKE_Z - 6.1 * smooth(clamp(t / 1.05, 0, 1)) });
/** A free place on the footpath for the man, near `x`. */
export const manAt = (x: number): number => { for (let i = 0; i < 40; i++) { const q = x + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.4; if (!BLOCKS.some((b) => Math.abs(q - b.x) < b.w / 2 + 0.75 && Math.abs(MAN_Z - b.z) < b.d / 2 + 0.6)) return q; } return x; };

export class Events {
  readonly root = new THREE.Group(); private readonly man: Person; private readonly bucket: THREE.Mesh; private readonly bike: THREE.Mesh; private readonly puffs: THREE.Sprite[] = []; private readonly bits: THREE.Mesh[] = []; private readonly spot: THREE.Mesh; private yaw = 0.35; private at = 0;
  constructor(paints: Paints, shiny: THREE.Material, shadow: THREE.Texture) {
    this.man = new Person(paints, { shirt: '#7fae6a', legs: '#5a4636', skin: '#9c6239', bald: true, tall: 1.72 }, shadow); this.bike = trio(shiny);
    this.bucket = new Build().add(new THREE.CylinderGeometry(0.17, 0.12, 0.27, 18, 1, true), '#2f6fb0', 0, 0, 0, F0).add(new THREE.CylinderGeometry(0.12, 0.12, 0.012, 18), '#245a92', 0, -0.13, 0, F0).add(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 18), '#a58457', 0, 0.09, 0, F0).add(new THREE.TorusGeometry(0.17, 0.012, 6, 22), '#dfe9f2', 0, 0.135, 0, { ...F0, rx: Math.PI / 2 }).mesh(paints.toy, true);
    const dust = canvasTexture(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(255,255,255,0.85)'); r.addColorStop(0.5, 'rgba(255,255,255,0.4)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
    for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dust, color: i % 3 ? '#cdb083' : '#b59468', transparent: true, depthWrite: false, opacity: 0 })); this.puffs.push(s); this.root.add(s); }
    const COL = ['#e4572e', '#f3e3b8', '#4fb0a5', '#ffc832', '#8a6a44', '#d9d5ca']; for (let i = 0; i < 12; i++) { const m = new Build().box(0, 0, 0, 0.1 + (i % 3) * 0.05, i % 2 ? 0.025 : 0.09, 0.09 + (i % 4) * 0.03, COL[i % 6], F0).mesh(paints.toy, true); this.bits.push(m); this.root.add(m); }
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false })); this.spot.renderOrder = 1; this.root.add(this.man.root, this.bucket, this.bike, this.spot); this.root.visible = false;
  }
  /** Which of the two waits at the road: 1 = the man, 2 = the bike; `x` = the place of the danger. */
  set(n: number, x: number): void { this.at = x; this.yaw = 0.35; this.root.visible = n > 0; const man = n === 1; for (const m of [this.man.root, this.bucket, ...this.bits]) m.visible = man; this.bike.visible = this.spot.visible = n === 2; for (const p of this.puffs) p.visible = false; this.man.root.position.set(x, PAVE, MAN_Z); this.man.root.rotation.y = 0; }
  /** `t` = seconds since he throws or they start; below 0 = they wait. */
  update(n: number, t: number, dt: number, time: number): void {
    if (n === 1) {
      const m = this.man, k = m.size, back = smooth(clamp((t + 0.28) / 0.28, 0, 1)) * (1 - smooth(clamp(t / 0.22, 0, 1))), out = smooth(clamp(t / 0.22, 0, 1)) * (1 - 0.55 * smooth(clamp((t - 0.7) / 0.8, 0, 1))), y = PAVE + (0.92 - back * 0.12 + out * 0.24) * k, z = MAN_Z + 0.27 - back * 0.03 + out * 0.14;
      for (const i of [0, 1]) m.reach[i].set(this.at + (i ? 0.17 : -0.17), y, z); m.grip = 1; m.bend = back * 0.25; m.update(dt, 0); this.bucket.position.set(this.at, y - 0.02, z + 0.04); this.bucket.rotation.x = out * 1.5 - back * 0.3;
      this.puffs.forEach((p, i) => { const q = t - 0.06 - (i % 5) * 0.03; p.visible = q > 0 && q < 5; if (!p.visible) return; const go = 1 - Math.exp(-q * 2.6), a = i * 2.4; p.position.set(this.at + Math.cos(a) * (0.3 + go * (0.5 + (i % 4) * 0.3)) - q * 0.12, PAVE + 0.85 + Math.sin(i * 1.7) * 0.35 * go - go * 0.25 + q * 0.06, MAN_Z + 0.5 + go * (0.7 + (i % 6) * 0.42)); p.scale.setScalar(0.45 + go * 1.5 + q * 0.22); p.material.opacity = 0.62 * Math.min(1, q * 9) * clamp(1 - q / 5, 0, 1); });
      this.bits.forEach((b, i) => { b.visible = t > 0.08; const q = clamp((t - 0.08) / (0.55 + (i % 4) * 0.07), 0, 1), x1 = this.at + ((i * 0.77) % 2.2) - 1.1, z1 = -21.5 + ((i * 1.31) % 2.3); b.position.set(this.at + (x1 - this.at) * q, PAVE + 0.95 * (1 - q) + Math.sin(q * Math.PI) * 0.5 - q * (PAVE - 0.03), MAN_Z + 0.5 + (z1 - MAN_Z - 0.5) * q); b.rotation.set((1 - q) * 7 * (i % 2 ? 1 : -1), i * 1.9 + q * 3, (1 - q) * 5); });
    }
    if (n === 2) { const p = bikeAt(t), q = bikeAt(t + 0.03), go = t > 0; const want = go ? Math.atan2(-(q.z - p.z), q.x - p.x) : 0.35; this.yaw += (want - this.yaw) * (1 - Math.exp(-14 * dt)); this.bike.position.set(this.at + p.x, go ? 0 : Math.sin(time * 40) * 0.003, p.z); this.bike.rotation.set(go ? -clamp(this.yaw, 0, 1) * 0.16 : 0, this.yaw % TAU, 0); this.spot.position.set(this.at + p.x, 0.02, p.z); this.spot.rotation.y = this.yaw; }
  }
}

/** Marigold petals over the schoolyard, when both are safe. */
export class Petals {
  readonly mesh: THREE.InstancedMesh; private t = 0; private readonly o = new THREE.Object3D();
  constructor(private readonly n = 70) { this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.075, 0.05), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n); this.mesh.frustumCulled = false; this.mesh.visible = false; const c = new THREE.Color(); for (let i = 0; i < n; i++) this.mesh.setColorAt(i, c.set(['#ff9f1c', '#ffc832', '#f26a1b', '#e8476a'][i % 4])); }
  update(dt: number): void { this.t += dt; this.mesh.visible = true; const { o } = this; for (let i = 0; i < this.n; i++) { const v = 0.75 + (i % 7) * 0.07, y = 5.2 + (i % 11) * 0.32 - this.t * v, a = i * 2.4 + this.t * 2.2; o.position.set(((i * 0.618) % 1) * 5 - 2.5 + Math.sin(a) * 0.16, Math.max(PAVE + 0.015, y), -140.4 - ((i * 0.377) % 1) * 4.6); if (y > PAVE) o.rotation.set(a, a * 0.7, a * 0.4); else o.rotation.set(-Math.PI / 2, 0, i); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); } this.mesh.instanceMatrix.needsUpdate = true; }
}
