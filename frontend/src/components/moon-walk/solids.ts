// What cannot be passed through: simple shapes laid over the drawn station. The astronaut, the rope, the hands and the eye
// all ask the same question: how far is the nearest surface, and which way is out?
import * as THREE from 'three';
import { clamp } from './kit';

export interface Solid { kind: 'bar' | 'drum' | 'box'; at: THREE.Vector3; /** bar: from a to b */ to: THREE.Vector3; r: number; half: THREE.Vector3; turn: THREE.Quaternion; back: THREE.Quaternion; rail: boolean }
export class Hit { readonly n = new THREE.Vector3(); readonly at = new THREE.Vector3(); readonly along = new THREE.Vector3(1, 0, 0); rail = false }

const q = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3(), one = new Hit();

export class Solids {
  private readonly list: Solid[] = [];
  private put(s: Partial<Solid> & Pick<Solid, 'kind' | 'at'>): void {
    const turn = s.turn ?? new THREE.Quaternion();
    this.list.push({ to: s.at, r: 0, half: new THREE.Vector3(), rail: false, ...s, turn, back: turn.clone().invert() });
  }
  /** a round bar with round ends; `rail` = a hand can hold it */
  bar(a: THREE.Vector3, b: THREE.Vector3, r: number, rail = false): void { this.put({ kind: 'bar', at: a, to: b, r, rail }); }
  /** a round tube along x with flat ends */
  drum(x: number, len: number, r: number): void { this.put({ kind: 'drum', at: new THREE.Vector3(x, 0, 0), r, half: new THREE.Vector3(len / 2, 0, 0) }); }
  box(x: number, y: number, z: number, wide: number, high: number, deep: number, rz = 0): void {
    this.put({ kind: 'box', at: new THREE.Vector3(x, y, z), half: new THREE.Vector3(wide / 2, high / 2, deep / 2), turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz) });
  }

  /** How far `p` is from one shape (less than 0 = inside); the way out is left in `n`. */
  private one(s: Solid, p: THREE.Vector3): number {
    if (s.kind === 'bar') {
      w.copy(s.to).sub(s.at);
      const k = clamp(q.copy(p).sub(s.at).dot(w) / (w.lengthSq() || 1), 0, 1);
      n.copy(p).sub(s.at).addScaledVector(w, -k);
      const d = n.length();
      if (d > 1e-5) n.divideScalar(d); else n.set(0, 1, 0);
      return d - s.r;
    }
    if (s.kind === 'drum') {
      const dx = p.x - s.at.x, end = Math.abs(dx) - s.half.x, round = Math.hypot(p.y, p.z), side = round - s.r;
      if (end > 0 && side > 0) { const d = Math.hypot(end, side); n.set((Math.sign(dx) * end) / d, (p.y / round) * (side / d), (p.z / round) * (side / d)); return d; }
      if (end > side || round < 1e-5) { n.set(Math.sign(dx) || 1, 0, 0); return end; }
      n.set(0, p.y / round, p.z / round); return side;
    }
    q.copy(p).sub(s.at).applyQuaternion(s.back);
    const h = s.half, dx = Math.abs(q.x) - h.x, dy = Math.abs(q.y) - h.y, dz = Math.abs(q.z) - h.z;
    let d: number;
    if (dx > 0 || dy > 0 || dz > 0) {
      n.set(Math.max(dx, 0) * Math.sign(q.x), Math.max(dy, 0) * Math.sign(q.y), Math.max(dz, 0) * Math.sign(q.z)); d = n.length(); n.divideScalar(d);
    } else if (dx > dy && dx > dz) { d = dx; n.set(Math.sign(q.x) || 1, 0, 0); }
    else if (dy > dz) { d = dy; n.set(0, Math.sign(q.y) || 1, 0); }
    else { d = dz; n.set(0, 0, Math.sign(q.z) || 1); }
    n.applyQuaternion(s.turn);
    return d;
  }

  /** The nearest surface to `p`: its distance, the place on it, and the way out. `rails` = only things a hand can hold. */
  near(p: THREE.Vector3, out: Hit, rails = false): number {
    let best = Infinity;
    for (const s of this.list) {
      if (rails && !s.rail) continue;
      const d = this.one(s, p);
      if (d >= best) continue;
      best = d; out.n.copy(n); out.rail = s.rail;
      if (s.rail) out.along.copy(s.to).sub(s.at).normalize();
    }
    out.at.copy(p).addScaledVector(out.n, -best);
    return best;
  }

  /** The shapes nearer to `p` than `r`: a thing that asks many times in one picture asks only these. */
  beside(p: THREE.Vector3, r: number, out: Solid[]): void {
    out.length = 0;
    for (const s of this.list) if (this.one(s, p) < r) out.push(s);
  }
  /** As `push`, but only for these shapes. */
  pushOut(list: readonly Solid[], p: THREE.Vector3, r: number): void {
    for (let i = 0; i < 2; i++) for (const s of list) { const d = this.one(s, p); if (d < r - 1e-4) p.addScaledVector(n, r - d); }
  }

  /** Moves `p` out until it is `r` away from every surface. */
  push(p: THREE.Vector3, r: number): boolean {
    let moved = false;
    for (let i = 0; i < 3; i++) {
      const d = this.near(p, one);
      if (d >= r - 1e-4) break;
      p.addScaledVector(one.n, r - d); moved = true;
    }
    return moved;
  }
}
