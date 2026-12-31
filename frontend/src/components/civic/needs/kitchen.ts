// Needs vs Wants, the stove of the family: the pot of dal with its fire and steam, the box of spices, and what the mother does with her hands.
// The ladle is no part of her arm: it goes from her hand into the pot, so it always points where it should.
import * as THREE from 'three';
import { Build, clamp, lerp, smooth, spot } from '../city/paint';
import type { Person } from '../city/person';
import { STOVE } from './places';

const F = { foot: 0 }, S = STOVE, FOOT = 0.945, /** the pot of dal, the covered pot, the round box of spices */ DAL = { x: S.x + 0.25, z: S.z, r: 0.128 }, RICE = { x: S.x - 0.05, z: S.z, r: 0.11 }, SPICE = { x: S.x - 0.29, y: 0.83, z: S.z + 0.215 }, SOUP = FOOT + 0.088;
/** One round: she stirs, then a pinch of spice goes into the pot. */
const ROUND = 9.5, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0), part = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const lathe = (rows: [number, number][]) => new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), 28);

export class Kitchen {
  readonly root = new THREE.Group(); private readonly fire = new THREE.Group(); private readonly soup = new THREE.Group(); private readonly lid: THREE.Mesh; private readonly cover: THREE.Mesh; private readonly ladle: THREE.Mesh; private readonly puffs: THREE.Sprite[] = []; private readonly bubbles: THREE.Mesh[] = []; private readonly pinch: THREE.Mesh[] = []; private readonly mist = spot('rgba(255,250,238,0.5)', 'rgba(255,250,238,0)');
  private readonly tip = V(); private readonly a = V(); private readonly b = V(); private readonly q = new THREE.Quaternion(); private on = true;
  constructor(steel: THREE.Material, shiny: THREE.Material) {
    const pot = new Build(41), dark = new Build(42), lid = (r: number) => new Build().add(lathe([[0.001, 0.026], [r * 0.5, 0.022], [r * 0.92, 0.008], [r + 0.006, 0.002], [r + 0.006, -0.004], [0.001, -0.004]]), '#dfe2e6', 0, 0, 0, F).cyl(0, 0.024, 0, 0.007, 0.016, '#3a3640', F).ball(0, 0.048, 0, 0.015, '#3a3640', { ...F, s: [1, 0.75, 1] }).mesh(steel);
    // open pots with a rolled rim and two ears; they stand on a trivet, so the fire has room
    for (const [p, h] of [[DAL, 0.125], [RICE, 0.1]] as const) { const r = p.r; pot.add(lathe([[0.001, 0], [r * 0.82, 0], [r * 0.97, 0.018], [r, 0.05], [r, h - 0.006], [r + 0.009, h], [r + 0.006, h + 0.005], [r - 0.006, h], [r - 0.008, 0.03], [0.001, 0.02]]), '#cfd2d8', p.x, FOOT, p.z, F); for (const s of [-1, 1]) pot.add(new THREE.TorusGeometry(0.026, 0.006, 7, 16, Math.PI), '#b9bdc6', p.x + s * (r - 0.002), FOOT + h - 0.032, p.z, { ...F, rx: Math.PI / 2, rz: 0, ry: 0, s: [1, 1, 1] }); for (let i = 0; i < 4; i++) dark.box(p.x + Math.cos(i * 1.571 + 0.785) * 0.085, 0.905, p.z + Math.sin(i * 1.571 + 0.785) * 0.085, 0.075, FOOT - 0.905, 0.012, '#4a444c', { ...F, ry: -(i * 1.571 + 0.785) }); }
    for (const x of [-0.05, 0.25]) dark.add(new THREE.CylinderGeometry(0.022, 0.024, 0.022, 16), '#d9a05a', S.x + x, 0.866, S.z + 0.18, { ...F, rx: Math.PI / 2 });
    // the box of spices: a steel tray with small bowls
    pot.add(lathe([[0.001, 0], [0.076, 0], [0.079, 0.006], [0.079, 0.034], [0.074, 0.034], [0.073, 0.008], [0.001, 0.006]]), '#cfd2d8', SPICE.x, SPICE.y, SPICE.z, F); ['#e9a81f', '#c2321f', '#7d4a22', '#e8d6a8', '#5b7f2a', '#a8552f', '#3a2a22'].forEach((c, i) => { const r = i ? 0.047 : 0, a = i * 1.047; dark.cyl(SPICE.x + Math.cos(a) * r, SPICE.y + 0.006, SPICE.z + Math.sin(a) * r, 0.02, 0.018, '#dfe2e6', { ...F, seg: 12 }).ball(SPICE.x + Math.cos(a) * r, SPICE.y + 0.024, SPICE.z + Math.sin(a) * r, 0.018, c, { ...F, s: [1, 0.45, 1], seg: 10 }); });
    this.root.add(pot.mesh(steel, true), dark.mesh(shiny, true)); this.lid = lid(RICE.r); this.lid.position.set(RICE.x, FOOT + 0.105, RICE.z); this.cover = lid(DAL.r); this.cover.position.set(DAL.x, FOOT + 0.13, DAL.z);
    // dal with coriander and red chilli
    const s = new Build(43).add(new THREE.CylinderGeometry(DAL.r - 0.008, DAL.r - 0.008, 0.008, 28), '#e3a32a', 0, 0, 0, F); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.108 * Math.sqrt((i + 0.5) / 26); s.ball(Math.cos(a) * r, 0.004, Math.sin(a) * r, 0.0075, i % 4 === 1 ? '#b5281c' : i % 4 === 3 ? '#f3c65a' : '#4c8a2c', { ...F, s: [1.5, 0.35, 0.8], ry: a * 3, seg: 7 }); } this.soup.add(s.mesh(shiny)); this.soup.position.set(DAL.x, SOUP, DAL.z);
    const bub = new THREE.MeshStandardMaterial({ color: '#efb845', roughness: 0.35 }), ball = new THREE.SphereGeometry(0.012, 10, 6); for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(ball, bub); this.bubbles.push(m); this.root.add(m); }
    const blue = new THREE.MeshBasicMaterial({ color: '#3f9bff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }), core = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
    // every second flame moves in another way: two halves, each one mesh for both pots
    for (const half of [0, 1]) for (const [mat, r, h] of [[blue, 0.011, 0.042], [core, 0.005, 0.02]] as const) { const f = new Build(); for (const p of [DAL, RICE]) for (let i = half; i < 12; i += 2) { const a = i * 0.5236; f.add(new THREE.ConeGeometry(r, h, 7).translate(0, h / 2, 0), '#ffffff', p.x + Math.cos(a) * 0.092, 0, p.z + Math.sin(a) * 0.092, { ...F, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5 }); } const m = f.mesh(mat); m.position.y = 0.912; m.castShadow = m.receiveShadow = false; this.fire.add(m); }
    for (let i = 0; i < 9; i++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mist, transparent: true, depthWrite: false, opacity: 0 })); this.puffs.push(p); this.root.add(p); }
    const grain = new THREE.SphereGeometry(0.0035, 5, 4), red = new THREE.MeshBasicMaterial({ color: '#c2541f' }); for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(grain, red); m.visible = false; this.pinch.push(m); this.root.add(m); }
    this.ladle = new Build().cyl(0, -0.27, 0, 0.0062, 0.36, '#c9ccd2', F).add(new THREE.SphereGeometry(0.034, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.8, 1), '#c9ccd2', 0, -0.262, 0, F).ball(0, 0.092, 0, 0.009, '#7a4527', F).mesh(shiny, true); this.root.add(this.fire, this.soup, this.lid, this.cover, this.ladle);
  }
  /** At night and later nobody cooks: the fire is out and the pot is covered. */
  set(on: boolean): void { this.on = on; this.fire.visible = this.soup.visible = this.ladle.visible = on; this.cover.visible = !on; for (const x of [...this.puffs, ...this.bubbles, ...this.pinch]) x.visible = false; if (!on) this.lid.position.y = FOOT + 0.105; }
  update(time: number): void {
    if (!this.on) return; this.fire.children.forEach((m, i) => { const n = i >> 1; m.scale.y = 0.88 + Math.sin(time * 17 + n * 2.1) * 0.13 + Math.sin(time * 29 + n) * 0.08; }); this.soup.rotation.y = -time * 0.55;
    this.lid.position.y = FOOT + 0.105 + Math.max(0, Math.sin(time * 13) * Math.sin(time * 1.7)) * 0.006; this.lid.rotation.z = Math.sin(time * 13) * 0.012;
    this.puffs.forEach((p, i) => { const k = (time * 0.36 + i / 9) % 1, r = i % 3 === 2, at = r ? RICE : DAL, w = Math.sin(time * 0.9 + i * 1.9 + k * 3); p.visible = true; p.position.set(at.x + Math.cos(i * 2.4) * 0.05 + w * 0.05 * k, (r ? 1.09 : 1.06) + k * 0.52, at.z + Math.sin(i * 2.4) * 0.04 + 0.03 * k); p.scale.setScalar((r ? 0.09 : 0.13) + k * 0.24); p.material.opacity = Math.sin(Math.min(1, k * 1.15) * Math.PI) * (r ? 0.32 : 0.55); });
    this.bubbles.forEach((m, i) => { const t = time * 0.9 + i * 0.37, n = Math.floor(t), k = t - n, a = n * 2.4 + i * 1.3, r = 0.045 + ((n * 7 + i * 3) % 5) * 0.012; m.visible = true; m.position.set(DAL.x + Math.cos(a) * r, SOUP + 0.003, DAL.z + Math.sin(a) * r); m.scale.setScalar(k < 0.85 ? 0.2 + k : 0.001); });
  }
  /** The mother stirs, takes a pinch of spice and lets it fall into the pot. `near` = somebody stands beside her, she looks round, 0 to 1. */
  cook(M: Person, time: number, near: number): void {
    const t = time % ROUND, spice = part(t, 5.4, 6.1) * (1 - part(t, 8.5, 9.3)), over = part(t, 6.5, 7.2) * (1 - part(t, 8.3, 9.1)), still = part(t, 5.6, 6.4) * (1 - part(t, 8.6, 9.3)), w = time * 2.5, r = 0.062 * (1 - still);
    M.root.position.set(S.x + 0.03, 0, S.z + 0.56); M.root.rotation.y = Math.PI - 0.24; M.sit = 0; M.grip = 1; M.flat = 0; M.use[0] = M.use[1] = 1; M.bend = 0.05; M.nod = lerp(0.34, 0, near); M.turn = lerp(-0.1 + 0.3 * spice * (1 - over), -0.75, near);
    // the ladle: its bowl goes round in the dal, the hand above it goes a smaller round
    this.tip.set(DAL.x + 0.03 * still + Math.cos(w) * r, SOUP - 0.004, DAL.z + 0.01 + Math.sin(w) * r); this.a.set(DAL.x + 0.1 + Math.cos(w) * r * 0.55, SOUP + 0.225, DAL.z + 0.125 + Math.sin(w) * r * 0.55); M.reach[0].copy(this.a); this.ladle.position.copy(this.a); this.ladle.quaternion.copy(this.q.setFromUnitVectors(DOWN, this.b.copy(this.tip).sub(this.a).normalize()));
    // the other hand rests on the edge of the stone, goes to the spices, then over the pot
    const rest = this.a.set(S.x - 0.13, 0.9, S.z + 0.285), box = this.b.set(SPICE.x + 0.03, SPICE.y + 0.1, SPICE.z + 0.03), rub = over > 0.98 ? Math.sin(time * 16) * 0.006 : 0; M.reach[1].lerpVectors(rest, box, spice); M.reach[1].lerp(rest.set(DAL.x - 0.06 + rub, SOUP + 0.2, DAL.z + 0.08), over); M.reach[1].y += Math.sin(clamp(spice, 0, 1) * Math.PI) * 0.05;
    this.pinch.forEach((m, i) => { const k = (t - 7.25 - i * 0.09) / 0.32; m.visible = k > 0 && k < 1; if (m.visible) m.position.set(DAL.x - 0.03 + Math.sin(i * 5) * 0.022, lerp(SOUP + 0.1, SOUP, k * k), DAL.z + 0.02 + Math.cos(i * 7) * 0.02); });
  }
  dispose(): void { this.mist.dispose(); }
}
