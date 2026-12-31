// Clean City Mission: life at the general store. Neighbours from the lane (crowd.ts) come to the counter with a cloth bag and show
// what they need; the shopkeeper fetches it from the shelf, packs it, takes the money and says namaste. Nothing hovers: a bag, a
// packet or a note is always in a hand, on the counter or on the shelf.
import * as THREE from 'three';
import type { Crowd, Walker } from './crowd';
import { SHOP } from './lane';
import { Build, clamp, damp, smooth, type Paints } from './paint';
import type { Person } from './person';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), o = { foot: 0 } as const;
/** From the counter to the top of the handles. */
const HIGH = 0.35;
const bagSpot = (slot: number) => V(SHOP.slots[slot] + SHOP.bag.dx, SHOP.bag.y + HIGH, SHOP.bag.z);
/** Things on the shelf that people ask for: where they stand. */
const GOODS: [number, number][] = [[0.9, 1.6], [-0.3, 1.22], [1.75, 1.22], [0.35, 1.62], [-0.8, 1.6], [1.4, 1.62]];

/** A cloth bag, wide along x; its origin is where a hand holds it. */
export function clothBag(p: Paints, colour: string, stripe: string): { root: THREE.Group; full: THREE.Mesh } {
  const root = new THREE.Group(), b = new Build().box(0, -HIGH, 0, 0.27, 0.25, 0.11, colour, o).box(0, -HIGH + 0.05, 0, 0.274, 0.03, 0.114, stripe, o).box(0, -HIGH + 0.17, 0, 0.274, 0.03, 0.114, stripe, o);
  for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.07, 0.009, 5, 14, Math.PI), stripe, 0, -HIGH + 0.245, s * 0.025, { ...o, s: [1, 1.5, 1] });
  const full = new Build().ball(-0.06, -0.09, 0, 0.055, '#4f8f3a', o).ball(-0.09, -0.07, 0.01, 0.04, '#74ac45', o).ball(-0.03, -0.06, -0.01, 0.04, '#5f9a3c', o).box(0.06, -0.13, 0, 0.1, 0.09, 0.07, '#f4d35e', o).mesh(p.toy);
  root.add(b.mesh(p.toy), full); return { root, full };
}

/** A hand that goes to a place and comes back to the body. */
class Reach {
  private k = 0; private readonly at = V();
  aim(p: Person, i: 0 | 1, to: THREE.Vector3 | null, dt: number): void { if (to) { if (this.k < 0.03) this.at.copy(to); else this.at.lerp(to, 1 - Math.exp(-11 * dt)); } this.k = clamp(this.k + (to ? 2.2 : -1.8) * dt, 0, 1); p.grip = 1; p.use[i] = smooth(this.k); p.reach[i].copy(this.at); }
}
interface Buyer { stage: 'way' | 'put' | 'wait' | 'take'; t: number; /** 0 = the bag is in the hand, 1 = it lies on the counter */ k: number; hand: Reach; bag: THREE.Group; full: THREE.Mesh }
type Step = 'come' | 'ask' | 'shelf' | 'grab' | 'bring' | 'pack' | 'pay' | 'bye';

export class Shop {
  private readonly buyers: Buyer[]; private readonly packets: THREE.Mesh[] = []; private readonly note: THREE.Mesh; private readonly cloth: THREE.Mesh;
  private job: { w: Walker; step: Step; t: number; left: number; good: number } | null = null; private next = 0; private readonly hands = [new Reach(), new Reach()] as const;
  private spare = 0; private spareT = 0; private time = 0; private v = 0; private holds = false; private noteAt: 'none' | 'buyer' | 'keeper' = 'none'; private wipes = false; private readonly tmp = V();
  /** how many customers went home with a full bag */ sold = 0;

  constructor(p: Paints, scene: THREE.Scene, private readonly keeper: Person, private readonly crowd: Crowd, private readonly people: readonly Person[]) {
    const C = [['#f3e3b8', '#8e1d3f'], ['#e9b765', '#2b5a1c'], ['#dfe6c8', '#c2543a'], ['#f0c987', '#0e6a62'], ['#f7dfa3', '#7a3b8f'], ['#efd9b0', '#c23b2f']];
    this.buyers = crowd.all.map((_, i) => { const { root, full } = clothBag(p, C[i % 6][0], C[i % 6][1]); scene.add(root); return { stage: 'way', t: 0, k: 0, hand: new Reach(), bag: root, full }; });
    for (const [c, d] of [['#e4572e', '#ffe9a8'], ['#3fa34a', '#fff1d2'], ['#f4a620', '#8e1d3f']]) { const m = new Build().box(0, -0.1, 0, 0.14, 0.2, 0.08, c, o).box(0, -0.04, 0, 0.143, 0.07, 0.083, d, o).mesh(p.toy); m.visible = false; this.packets.push(m); scene.add(m); }
    this.note = new Build().box(0, -0.004, 0, 0.15, 0.008, 0.07, '#b98bd0', o).box(0, -0.0045, 0, 0.05, 0.009, 0.05, '#e6d3f0', o).mesh(p.toy); this.cloth = new Build().box(0, -0.012, 0, 0.17, 0.024, 0.13, '#e4572e', o).box(0, -0.0125, 0, 0.172, 0.025, 0.03, '#fff1d2', o).mesh(p.toy); scene.add(this.note, this.cloth);
    keeper.root.position.set(0.5, 0.2, SHOP.desk);
  }

  /** What everybody does now. Call it before the bodies move. */
  act(dt: number): void {
    this.time += dt; this.crowd.all.forEach((w, i) => this.buy(w, i, dt)); this.serve(dt);
  }

  private buy(w: Walker, i: number, dt: number): void {
    const b = this.buyers[i], p = this.people[i], there = w.here && w.way === 'counter' && w.shop >= 0, job = this.job?.w === w ? this.job : null; let to: THREE.Vector3 | null = null;
    if (!there) { b.stage = 'way'; b.t = 0; b.k = w.here ? damp(b.k, 0, 14, dt) : 0; } else {
      if (b.stage === 'way') { b.stage = 'put'; b.t = 0; } b.t += dt; const spot = bagSpot(w.shop), over = V(spot.x, spot.y + 0.14, SHOP.z - 0.3); p.face(0, -1, dt, 7);
      if (b.stage === 'put') { to = b.t < 0.65 ? over : spot; if (b.t > 1.25) { b.k = 1; b.stage = 'wait'; b.t = 0; } }
      else if (b.stage === 'wait') {
        if (job?.step === 'ask') { const g = GOODS[job.good]; to = V(SHOP.slots[w.shop] - 0.15 + (g[0] - SHOP.slots[w.shop]) * 0.2, g[1] + 0.05 + Math.sin(job.t * 7) * 0.02, SHOP.z - 0.48); }
        if (job?.step === 'pay' && job.t < 1.15) to = this.meet(w.shop); if (job?.step === 'bye' && job.t > 0.35) { b.stage = 'take'; b.t = 0; }
      } else if (b.stage === 'take') { to = b.t < 0.5 ? spot : over; if (b.t > 0.5) b.k = 0; if (b.t > 0.95) { this.sold++; this.crowd.leave(w); } }
    }
    b.hand.aim(p, 1, to, dt); p.use[0] = 0; /* a child leans in to reach the counter */ p.bend = p.size < 0.95 ? 0.45 * p.use[1] : 0; p.bag = damp(p.bag, w.bag && b.k < 0.5 ? 1 : 0, 6, dt);
  }
  /** Where the money goes from hand to hand. */
  private meet(slot: number): THREE.Vector3 { return V(SHOP.slots[slot] - 0.1, 1.42, -4.41); }

  private serve(dt: number): void {
    const p = this.keeper, at = p.root.position; let gx = at.x, gz = at.z, look = 0, right: THREE.Vector3 | null = null, left: THREE.Vector3 | null = null; this.holds = false; this.noteAt = 'none'; this.wipes = false;
    if (this.job && !(this.job.w.here && this.job.w.way === 'counter')) this.job = null;
    if (!this.job) { const i = this.buyers.map((b, q) => q).filter((q) => this.buyers[q].stage === 'wait').sort((a, b) => this.buyers[b].t - this.buyers[a].t)[0]; if (i !== undefined) { this.job = { w: this.crowd.all[i], step: 'come', t: 0, left: 1 + (this.next % 2), good: this.next % GOODS.length }; this.next++; } }
    const j = this.job, near = () => Math.hypot(gx - at.x, gz - at.z) < 0.03;
    if (j) {
      j.t += dt; const go = (s: Step) => { j.step = s; j.t = 0; }, bag = bagSpot(j.w.shop), g = GOODS[j.good], desk = bag.x - 0.17;
      if (j.step === 'shelf' || j.step === 'grab') { gx = g[0] + 0.15; gz = SHOP.shelf; look = Math.PI; } else { gx = desk; gz = SHOP.desk; }
      if (j.step === 'come' && near()) go('ask'); else if (j.step === 'ask' && j.t > 1.3) go('shelf'); else if (j.step === 'shelf' && near()) go('grab');
      else if (j.step === 'grab') { right = V(g[0], g[1], SHOP.goods + (j.t < 0.6 ? 0.02 : 0.16)); this.holds = j.t > 0.6; if (j.t > 0.95) go('bring'); }
      else if (j.step === 'bring') { this.holds = true; const r = p.root.rotation.y, s = Math.sin(r), c = Math.cos(r); right = V(at.x + c * 0.12 + s * 0.3, 1.38, at.z - s * 0.12 + c * 0.3); if (near()) go('pack'); }
      else if (j.step === 'pack') { right = V(bag.x, bag.y + (j.t < 0.45 ? 0.16 : -0.02), bag.z); this.holds = j.t < 0.8; if (!this.holds) j.w.bag = 2; if (j.t > 1) { if (--j.left > 0) { j.good = (j.good + 1) % GOODS.length; go('shelf'); } else go('pay'); } }
      else if (j.step === 'pay') { right = j.t > 0.3 ? this.meet(j.w.shop) : null; if (j.t > 1.15) right = V(at.x + 0.2, 1.25, at.z + 0.2); this.noteAt = j.t < 0.95 ? 'buyer' : 'keeper'; if (j.t > 1.7) go('bye'); }
      else if (j.step === 'bye') { if (j.t < 1.5) { left = V(at.x - 0.012, 1.5, at.z + 0.25); right = V(at.x + 0.012, 1.5, at.z + 0.25); } if (j.t > 1.8) this.job = null; }
    } else { // nobody to serve: he wipes the counter, puts the shelf in order, looks out into the lane
      this.spareT += dt; const [x, z, what] = ([[1.6, SHOP.desk, 'wipe'], [0.75, SHOP.shelf, 'tidy'], [0.5, SHOP.desk, 'look'], [-0.45, SHOP.shelf, 'tidy']] as const)[this.spare]; gx = x; gz = z; look = what === 'tidy' ? Math.PI : 0;
      if (!near()) this.spareT = Math.min(this.spareT, 0); else { const t = this.spareT; if (what === 'wipe' && t < 3.6) { right = V(x + 0.17 + Math.sin(t * 3.4) * 0.16, SHOP.bag.y + 0.045, -4.5 + Math.cos(t * 3.4) * 0.06); this.wipes = t > 0.35; } if (what === 'tidy' && t < 3) right = V(x - 0.15 + (Math.floor(t / 0.8) % 2) * 0.16, 1.2 + (Math.floor(t / 1.6) % 2) * 0.42, SHOP.goods); if (t > 4.2) { this.spare = (this.spare + 1) % 4; this.spareT = 0; } }
    }
    const dx = gx - at.x, dz = gz - at.z, far = Math.hypot(dx, dz), want = far < 0.005 ? 0 : Math.min(1.15, 0.12 + far * 3.5); this.v = damp(this.v, want, 10, dt); const step = Math.min(far, this.v * dt); if (far > 1e-5) { at.x += (dx / far) * step; at.z += (dz / far) * step; }
    if (far > 0.3) p.face(dx, dz, dt, 8); else p.face(Math.sin(look), Math.cos(look), dt, 8);
    this.hands[0].aim(p, 0, left, dt); this.hands[1].aim(p, 1, right, dt); p.bend = damp(p.bend, j?.step === 'pack' ? 0.4 : 0, 8, dt); p.update(dt, far > 0.005 ? this.v : 0);
  }

  /** Puts the bags, the packet and the note into the hands. Call it after the bodies have moved. */
  place(): void {
    const at = this.tmp, hand = (p: Person) => { p.hand.updateWorldMatrix(true, false); return p.hand.getWorldPosition(at); };
    this.crowd.all.forEach((w, i) => { const b = this.buyers[i], p = this.people[i]; b.bag.visible = w.here && w.bag > 0; if (!b.bag.visible) return; hand(p); if (b.k > 0 && w.shop >= 0) at.lerp(bagSpot(w.shop), b.k); b.bag.position.copy(at);
      const lay = b.stage === 'way' ? b.k : b.stage === 'wait' ? 1 : b.stage === 'put' ? smooth(b.t / 0.65) : 1 - smooth((b.t - 0.55) / 0.5), v = Math.hypot(w.v, w.vz); b.bag.rotation.set(0, p.root.rotation.y + (Math.PI / 2) * (1 - lay), Math.sin(this.time * 5.2 + i) * 0.09 * Math.min(1, v)); b.full.visible = w.bag === 2; });
    const r = this.keeper.root.rotation.y; this.packets.forEach((m, i) => { m.visible = this.holds && !!this.job && this.job.good % 3 === i; if (m.visible) { m.position.copy(hand(this.keeper)); m.position.y -= 0.02; m.rotation.y = r; } });
    this.cloth.visible = this.wipes; if (this.wipes) { hand(this.keeper); this.cloth.position.set(at.x, SHOP.bag.y + 0.026, at.z); }
    const j = this.job; this.note.visible = this.noteAt !== 'none' && !!j && !(this.noteAt === 'buyer' && j.t < 0.12); if (this.note.visible && j) { hand(this.noteAt === 'buyer' ? this.people[this.crowd.all.indexOf(j.w)] : this.keeper); this.note.position.set(at.x, at.y - 0.05, at.z + (this.noteAt === 'buyer' ? -0.05 : 0.05)); this.note.rotation.set(0.35, 0.3, 0); }
  }
}
