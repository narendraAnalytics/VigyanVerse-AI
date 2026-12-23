// Oxygen Zero, job 3 "Split the water": the pod dives into the splitter and is as small as a molecule. The current pulls H2O apart;
// the student carries each atom to the rod that attracts it. One O atom alone is not oxygen gas: it waits for a second one, so
// the student finds out that 2 H2O give 2 H2 + O2. The rods are + and - as the student joined them in job 2.
import * as THREE from 'three';
import type { FactId } from '@/lib/cell-rescue-store';
import { O2_NEED, oxygenHud } from '@/lib/oxygen-store';
import type { Sound } from '../cell-rescue/sound';
import { H_AT, makeAtom, makeGas, makeGhost, makeInside, makeWater, ROD_X, type El, type Inside } from './inside';
import { FILL, type Deed } from './power';

const HOLD = 3;
/** Exactly this many H₂O give the O₂ the crew need; no more can be split, so the counts always fit the equation. */
const ENOUGH = O2_NEED * 2;
/** Atoms sit here on the rod's surface. */
const SEAT = ROD_X - 2;
/** From here on Space gives to the rod. */
const NEAR_ROD = 5;
/** Loose atoms stay this near the middle, so that beside a rod Space always means "give". */
const LOOSE = 3.6;
const LINES = {
  door: 'The splitter is running. Fly to it and dive into the water: let us see what happens to the molecules.',
  work: `You are as small as a molecule now! Split water molecules and carry each atom to the rod that attracts it. The crew need ${O2_NEED} O₂.`,
  end: 'The crew can breathe: you made oxygen from water!',
};
const NAMES: Record<El, string> = { H: 'hydrogen', O: 'oxygen' };

interface Atom { el: El; g: THREE.Group; state: 'free' | 'held' | 'rod' | 'gone'; v: THREE.Vector3; age: number }
interface Water { g: THREE.Group; v: THREE.Vector3; spin: number; pull: number }
interface Rod { side: number; el: El; atoms: Atom[]; z: number; ghost: THREE.Mesh; wait: number }
interface Gas { g: THREE.Group; to: THREE.Vector3; t: number }

export interface SplitTools {
  scene: THREE.Scene; sound: Sound; glowMap: THREE.Texture; low: boolean;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId, seconds?: number) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed: number) => void;
  /** The space station goes away; the pod starts in the middle of the water. */
  enter: () => void;
  done: () => void;
}

const { clamp, damp } = THREE.MathUtils;

export class SplitJob {
  /** The clock stands still: on the way in, and when the job is done. */
  still = false;
  private readonly o: SplitTools;
  private readonly inside: Inside;
  private readonly rods: Rod[];
  private stage: 'door' | 'dive' | 'work' | 'end' = 'door';
  private t = 0;
  private readonly waters: Water[] = [];
  private readonly atoms: Atom[] = [];
  private readonly held: Atom[] = [];
  private readonly gases: Gas[] = [];
  private readonly made: Record<El, number> = { H: 0, O: 0 };
  private split = 0;
  private next = 0;
  private told = false;
  private pushed = 0;
  private readonly away = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  /** `joined`: which cable is in the left and the right rod. */
  constructor(o: SplitTools, joined: readonly ('+' | '-' | null)[]) {
    this.o = o;
    const plus = joined[0] === '+' ? 0 : 1;
    this.inside = makeInside(plus, o.glowMap, o.low);
    this.inside.group.visible = false; o.scene.add(this.inside.group);
    this.rods = [0, 1].map((i) => { const el: El = i === plus ? 'O' : 'H', ghost = makeGhost(el); this.inside.group.add(ghost); return { side: i ? 1 : -1, el, atoms: [], z: 0, ghost, wait: 0 }; });
    oxygenHud.set({ step: 'split', line: LINES.door, prompt: null });
  }

  /* ---------------------------------------------------------------- what can be done here */

  deed(pos: THREE.Vector3): Deed | null {
    if (this.stage === 'door') return Math.hypot(pos.x - FILL.x, pos.z - FILL.z) < 3.6 ? { text: 'Dive into the water', at: FILL, run: () => this.dive() } : null;
    if (this.stage !== 'work') return null;
    const { held } = this, side = pos.x < 0 ? 0 : 1, rod = this.rods[side];
    if (held.length && Math.abs(pos.x) > NEAR_ROD) return { text: `Give to the ${rod.el === 'O' ? '+' : '\u2212'} rod`, at: this.tmp.set(rod.side * (SEAT - 1), 0, pos.z), run: () => this.give(side, pos) };
    const atom = this.nearest(this.free(), pos, 2.9);
    if (atom) {
      if (held.length >= HOLD) return { text: 'Full: carry these to the rods', at: atom.g.position, run: () => this.o.say('info', 'The pod is full: 3 atoms at a time. Carry them to the rods first.') };
      return { text: `Take the ${NAMES[atom.el]} atom`, at: atom.g.position, run: () => this.take(atom) };
    }
    // one molecule at a time: only so does the student see that one O atom has to wait
    if (held.length || this.split >= ENOUGH || this.waters.some((w) => w.pull)) return null;
    const water = this.nearest(this.waters.filter((w) => !w.pull && w.g.scale.x > 0.8), pos, 3.4);
    if (!water) return null;
    if (this.free().length) return { text: 'First carry the loose atoms', at: water.g.position, run: () => this.o.say('info', 'Some atoms are still loose. Carry them to the rods first.') };
    return { text: 'Split the water molecule', at: water.g.position, run: () => { water.pull = 0.001; this.o.sound.dash(); } };
  }

  private free(): Atom[] { return this.atoms.filter((a) => a.state === 'free'); }
  private nearest<T extends { g: THREE.Group }>(list: T[], pos: THREE.Vector3, reach: number): T | null {
    let best: T | null = null, d = reach;
    for (const x of list) { const k = Math.hypot(x.g.position.x - pos.x, x.g.position.z - pos.z); if (k < d) { d = k; best = x; } }
    return best;
  }

  private dive(): void { this.stage = 'dive'; this.t = 0; this.still = true; this.o.sound.dive(); oxygenHud.set({ fade: true, prompt: null, note: null }); }

  private hold(): void { oxygenHud.set({ atoms: this.held.map((a) => a.el) }); }

  private take(a: Atom): void {
    a.state = 'held'; this.held.push(a); this.hold();
    this.o.sound.grab(this.held.length - 1); this.o.burst(a.g.position, a.el === 'O' ? '#ff9a80' : '#d8f1ff', 10, 2.5);
  }
  /** X: lets go of the last atom. */
  drop(): void { const a = this.held.pop(); if (!a) return; a.state = 'free'; a.age = 0; a.v.set(0, 0, 0); this.hold(); }

  private give(side: number, pos: THREE.Vector3): void {
    const rod = this.rods[side], fit = this.held.filter((a) => a.el === rod.el);
    if (!fit.length) {
      // the wrong rod pushes the atom and the pod away
      this.pushed = -rod.side; this.inside.flash(side); this.o.sound.wrong();
      oxygenHud.set({ wrong: oxygenHud.get().wrong + 1 });
      this.o.say('wrong', rod.el === 'O' ? 'Pushed away! Hydrogen is pulled out of water as H⁺. It is plus, and plus pushes plus away.' : 'Pushed away! The oxygen part of water carries a minus charge, and minus pushes minus away.', 'oppositeRods', 9);
      return;
    }
    if (!rod.atoms.length) rod.z = clamp(pos.z, -2.6, 5.5);
    for (const a of fit) { a.state = 'rod'; a.age = 0; rod.atoms.push(a); this.held.splice(this.held.indexOf(a), 1); }
    rod.wait = 0; this.inside.flash(side); this.o.sound.give(this.made.H + this.made.O); this.hold();
  }

  private breakUp(w: Water): void {
    const at = w.g.position, body = w.g.getObjectByName('body')!, turn = body.rotation.y;
    this.o.burst(at, '#ffe9a0', 34, 6); this.o.sound.bump(); this.o.sound.grab(2);
    const add = (el: El, from: THREE.Vector3, speed: number) => {
      const g = makeAtom(el), dir = from.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      g.position.copy(at).add(dir); this.o.scene.add(g);
      this.atoms.push({ el, g, state: 'free', v: dir.setY(0).normalize().multiplyScalar(speed), age: 0 });
    };
    for (const h of H_AT) add('H', h, 3.4);
    add('O', new THREE.Vector3(0, 0, -0.2), 2.2);
    w.g.visible = false; this.waters.splice(this.waters.indexOf(w), 1);
    oxygenHud.set({ split: ++this.split });
    if (this.split === 1) this.o.say('good', 'The current pulled H₂O apart: 2 hydrogen atoms and 1 oxygen atom.', 'electrolysis', 7);
  }

  private pair(rod: Rod): void {
    const [a, b] = rod.atoms.splice(0, 2), { el } = rod, g = makeGas(el), n = this.made[el]++;
    g.position.copy(a.g.position).lerp(b.g.position, 0.5); g.scale.setScalar(0.6); this.o.scene.add(g);
    a.state = b.state = 'gone'; a.g.visible = b.g.visible = false;
    // the gas gathers at the far end of its own rod, in one row: easy to count
    this.gases.push({ g, to: new THREE.Vector3(rod.side * (7.7 - (n % 4) * 2.15), 0.2 + Math.floor(n / 4) * 0.3, -6.4 - Math.floor(n / 4) * 2.4), t: 0 });
    this.o.burst(g.position, el === 'O' ? '#ffb09c' : '#d8f1ff', 30, 5); this.o.sound.step();
    oxygenHud.set({ h2: this.made.H, o2: this.made.O });
    if (el === 'H' && n === 0) this.o.say('good', 'Two H atoms share electrons and join: H₂, hydrogen gas.', 'h2Pair', 7);
    if (el === 'O' && n === 0) this.o.say('good', `O₂, oxygen gas, at last! Look at your counts: how many H₂O did you split for it? Now make one more O₂.`, 'o2Pair', 9);
    if (this.made.O >= O2_NEED && this.made.H >= O2_NEED * 2) this.finish();
    else if (this.made.O === O2_NEED && el === 'O') this.o.say('info', 'The oxygen is ready. Now bring the hydrogen atoms that are left to their rod.');
  }

  private finish(): void {
    this.stage = 'end'; this.t = 0; this.still = true;
    this.o.sound.win(); for (const g of this.gases) this.o.burst(g.g.position, '#ffe08a', 16, 5);
    oxygenHud.set({ line: LINES.end, prompt: null });
    this.o.say('good', '2 H₂O → 2 H₂ + O₂. Every atom is still there: 4 H and 2 O before, 4 H and 2 O after.', 'sameAtoms', 12);
  }

  /** Job 4 is outside again. */
  hide(): void { this.inside.group.visible = false; for (const x of [...this.waters, ...this.atoms, ...this.gases]) x.g.visible = false; }

  /* ---------------------------------------------------------------- where the arrow points */

  /** The arrow never tells which rod is right before the student has found it out. */
  goal(pos: THREE.Vector3): { at: THREE.Vector3; ring: number } | null {
    if (this.stage === 'door') return { at: FILL, ring: 1.1 };
    if (this.stage !== 'work') return null;
    const free = this.free();
    if (this.held.length && (this.held.length >= HOLD || !free.length)) {
      const rod = this.rods.find((r) => this.made[r.el] > 0 && this.held.some((a) => a.el === r.el));
      return rod ? { at: this.away.set(rod.side * (SEAT - 0.6), 0, rod.atoms.length ? rod.z : pos.z), ring: 0.8 } : null;
    }
    const x = this.nearest(free, pos, 99) ?? (this.split < ENOUGH ? this.nearest(this.waters.filter((w) => !w.pull), pos, 99) : null);
    return x ? { at: x.g.position, ring: 0.85 } : null;
  }

  /* ---------------------------------------------------------------- one frame */

  update(dt: number, time: number, pos: THREE.Vector3, vel: THREE.Vector3, yaw: number, camera: THREE.Camera): void {
    this.t += dt;
    if (this.stage === 'door') return;
    if (this.stage === 'dive') {
      vel.set((FILL.x - pos.x) * 2, 0, (FILL.z - pos.z) * 2);
      if (this.t < 0.75) return;
      this.stage = 'work'; this.t = 0; this.still = false; this.inside.group.visible = true; this.o.enter();
      for (const [x, z] of [[-3.4, -0.8], [3.2, 0.6], [0.4, -2.4], [-1.8, 6.6], [3.6, 5.4]]) this.addWater(x, z);
      oxygenHud.set({ fade: false, line: LINES.work });
    }
    this.inside.update(dt, time, camera);
    if (this.pushed) { vel.x = this.pushed * 9; this.pushed = 0; }
    if (this.stage === 'end' && this.t > 8 && !this.told) { this.told = true; this.o.done(); }

    // new molecules drift up from below, so the water never runs out
    this.next -= dt;
    if (this.waters.length < 5 && this.next < 0) { this.next = 1.2; this.addWater((Math.random() - 0.5) * 7.5, -2 + Math.random() * 8, -9); }
    for (const w of [...this.waters]) this.moveWater(w, dt, time);
    for (const a of this.atoms) if (a.state !== 'gone') this.moveAtom(a, dt, time, pos, yaw);
    for (const r of this.rods) this.moveRod(r, dt, time);
    for (const g of this.gases) {
      g.t += dt; if (g.t < 0.5) { g.g.scale.setScalar(damp(g.g.scale.x, 1.1, 9, dt)); continue; }
      g.g.position.lerp(this.tmp.copy(g.to).setY(g.to.y + Math.sin(time * 1.1 + g.to.x) * 0.16), 1 - Math.exp(-2.6 * dt)); g.g.scale.setScalar(damp(g.g.scale.x, 0.9, 4, dt)); g.g.rotation.y = Math.sin(time * 0.5 + g.to.x) * 0.5;
    }
  }

  private addWater(x: number, z: number, y = 0): void {
    const g = makeWater(); g.position.set(x, y, z); g.scale.setScalar(0.2); this.o.scene.add(g);
    g.getObjectByName('body')!.rotation.y = Math.random() * 7;
    this.waters.push({ g, v: new THREE.Vector3((Math.random() - 0.5) * 0.7, 0, (Math.random() - 0.5) * 0.6), spin: (Math.random() - 0.5) * 0.9, pull: 0 });
  }

  private moveWater(w: Water, dt: number, time: number): void {
    const p = w.g.position, body = w.g.getObjectByName('body')!;
    if (w.pull) {
      // the bonds stretch and shake, then they break
      w.pull += dt; const k = w.pull / 0.55; body.scale.set(1 + k * 0.35, 1, 1 + k * 0.35); body.position.set(Math.sin(time * 70) * 0.07 * k, 0, Math.cos(time * 61) * 0.07 * k);
      if (k >= 1) this.breakUp(w);
      return;
    }
    p.addScaledVector(w.v, dt); p.y = damp(p.y, Math.sin(time * 0.8 + w.spin * 9) * 0.18, 1.6, dt); body.rotation.y += w.spin * dt;
    if (Math.abs(p.x) > 4) w.v.x = -Math.sign(p.x) * Math.abs(w.v.x); if (p.z < -2.6) w.v.z = Math.abs(w.v.z); if (p.z > 7) w.v.z = -Math.abs(w.v.z);
    // molecules keep a little room between them
    for (const q of this.waters) { const d = this.tmp.copy(p).sub(q.g.position).setY(0), l = d.length(); if (q !== w && l < 3 && l > 0.01) p.addScaledVector(d, ((3 - l) / l) * dt * 0.8); }
    w.g.scale.setScalar(damp(w.g.scale.x, 1, 3, dt));
  }

  private moveAtom(a: Atom, dt: number, time: number, pos: THREE.Vector3, yaw: number): void {
    const p = a.g.position; a.age += dt;
    if (a.state === 'free') {
      p.addScaledVector(a.v, dt); a.v.multiplyScalar(Math.exp(-2 * dt)); p.y = damp(p.y, Math.sin(time * 1.4 + p.x) * 0.15, 3, dt);
      p.x = damp(p.x, clamp(p.x, -LOOSE, LOOSE), 5, dt); p.z = clamp(p.z, -3, 7.2);
    } else if (a.state === 'held') {
      const i = this.held.indexOf(a), lead = i ? this.held[i - 1].g.position : pos, away = this.away.copy(p).sub(lead).setY(0);
      if (away.length() < 0.01) away.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      p.lerp(away.normalize().multiplyScalar(i ? 1.25 : 2).add(lead), 1 - Math.exp(-9 * dt));
    } else {
      const r = this.rods.find((x) => x.atoms.includes(a))!;
      p.lerp(this.seat(r, r.atoms.indexOf(a)), 1 - Math.exp(-7 * dt));
    }
  }

  private seat(r: Rod, i: number): THREE.Vector3 { return this.tmp.set(r.side * SEAT, 0, r.z + (i - 0.5) * (r.el === 'O' ? 1.3 : 0.95)); }

  private moveRod(r: Rod, dt: number, time: number): void {
    const there = r.atoms.length && r.atoms.every((a) => a.age > 0.55);
    r.ghost.visible = !!there && r.atoms.length === 1;
    if (r.ghost.visible) { r.ghost.position.copy(this.seat(r, 1)); r.ghost.rotation.y = time; r.ghost.scale.setScalar(1 + 0.08 * Math.sin(time * 5)); }
    r.wait = there ? r.wait + dt : 0;
    if (there && r.atoms.length >= 2 && r.wait > 0.15) { this.pair(r); r.wait = 0; return; }
    if (r.ghost.visible && r.el === 'O' && this.made.O === 0 && r.wait > 0.5 && !this.lonely) {
      this.lonely = true;
      this.o.say('info', 'This O atom is alone. Oxygen gas is O₂, two atoms joined by a double bond. One H₂O is not enough!', 'o2Pair', 9);
    }
  }
  private lonely = false;
}
