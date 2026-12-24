// The race, job 3 "Feed the mitochondrion": carry the pyruvates and the oxygen (kept since job 1) to the big mitochondrion and start
// it. Without oxygen nothing comes out (NCERT Ch 5: pyruvate is broken down using oxygen, in the mitochondria, into carbon
// dioxide and water). With oxygen the three carbon atoms leave one by one as CO2, water drifts away, and energy lights the folds.
// It works on one pyruvate at a time, so the student does it twice. The game never says beforehand that oxygen is missing.
import * as THREE from 'three';
import { O2_EACH, type Cargo, type MitoHud } from '@/lib/race-store';
import type { FactId } from '@/lib/cell-rescue-store';
import { makeMolecule, makePyruvate, makeWater, nameTag } from '../cell-rescue/world';
import { HOLD, bake, shine, smooth } from './blood';

type Kind = 'pyruvate' | 'o2' | 'co2' | 'water';
type State = 'off' | 'free' | 'held' | 'fly' | 'in' | 'out' | 'drift';
interface Item {
  kind: Kind; state: State; g: THREE.Group; body: THREE.Mesh; glow: THREE.Sprite; tag: THREE.Sprite;
  seed: number; t: number; slot: number;
  /** where it waits when nobody holds it */
  home: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3;
}
const LOOK: Record<Kind, { name: string; say: string; paper: string; ink: string; glow: string; size: number; inside: number }> = {
  pyruvate: { name: 'Pyruvate', say: 'pyruvate', paper: '#ffe0b0', ink: '#5a2f0c', glow: '#ffb45e', size: 0.95, inside: 0.62 },
  o2: { name: 'O₂', say: 'O₂', paper: '#ffd9d2', ink: '#6b1710', glow: '#ff8a70', size: 1, inside: 0.8 },
  co2: { name: 'CO₂', say: 'CO₂', paper: '#e4e1ee', ink: '#2f2b45', glow: '#a9a4c8', size: 0.95, inside: 0.6 },
  water: { name: 'Water', say: 'water', paper: '#cfeeff', ink: '#0f4260', glow: '#6fd0ff', size: 1.15, inside: 0.6 },
};
/** Places inside the mitochondrion, along its own length. */
const FUEL_IN = new THREE.Vector3(0, 0.8, 0);
const O2_IN = [new THREE.Vector3(-2.15, 0.8, 0), new THREE.Vector3(2.15, 0.8, 0), new THREE.Vector3(0, 0.8, 1.3)];
/** The carbon dioxide waits here, in front of the mitochondrion: job 5 brings it to the blood. */
const CO2_SPOTS = [[2.4, 3.9], [4.5, 5.2], [6.9, 6.1], [2.7, 6.5], [5.0, 7.6], [0.6, 5.2]].map(([x, z]) => new THREE.Vector3(x, 0.45, z));
const POPS = [1.0, 1.95, 2.9], LAST = 4.3, C_GAP = 0.98;
const Y = new THREE.Vector3(0, 1, 0);

export interface MitoHost {
  scene: THREE.Scene; glowMap: THREE.Texture;
  /** the stored oxygen from job 1, one at a time, and the two pyruvates from job 2 */
  takeO2: () => THREE.Vector3 | null;
  takePyruvates: () => THREE.Vector3[];
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  sound: { grab: (n: number) => void; give: (n: number) => void; wrong: () => void; dash: () => void };
  changed: () => void;
  done: () => void;
}

export class MitoJob {
  wrong = 0;
  /** pyruvates broken down */
  broken = 0;
  /** extra light of the big mitochondrion, for the engine; below 0 = it goes dim */
  heat = 0;
  /** how far it shakes to the side */
  shake = 0;
  private readonly h: MitoHost;
  private readonly items: Item[] = [];
  private readonly held: Item[] = [];
  private readonly carbons = new THREE.Group();
  private readonly balls: THREE.Mesh[] = [];
  private readonly sticks: THREE.Mesh[] = [];
  private readonly light: THREE.Sprite;
  private readonly tag: THREE.Sprite;
  private readonly tmp = new THREE.Vector3();
  private readonly heroAt = new THREE.Vector3(8.6, 0, 0.6);
  private turn = -0.32;
  private on = false;
  private gasSeen = false;
  /** job 4: how much of the energy has moved into ATP, 0-1 */
  private spent = 0;
  /** the names of the waiting carbon dioxide: off in job 4, they would only be in the way */
  names = true;
  /** seconds since the start of this breakdown, or -1 */
  private t = -1;
  private pops = 0;
  private surge = 0;
  private cough = 0;

  constructor(h: MitoHost) {
    this.h = h;
    // one shape for each kind; everything stands in the scene from the start, so the engine clears it away with the rest
    const skin = shine();
    const add = (kind: Kind, n: number, geo: THREE.BufferGeometry) => {
      const look = LOOK[kind], proto = nameTag(look.name, look.paper, look.ink, 0.76);
      for (let i = 0; i < n; i++) {
        const g = new THREE.Group(), body = new THREE.Mesh(geo, skin), tag = i ? new THREE.Sprite(proto.material.clone()) : proto;
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: h.glowMap, color: look.glow, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.scale.setScalar(kind === 'pyruvate' ? 4.6 : 3.6);
        tag.scale.copy(proto.scale); tag.renderOrder = proto.renderOrder; tag.position.y = 1.45; tag.material.opacity = 0;
        g.add(body, glow, tag); g.visible = false; h.scene.add(g);
        this.items.push({ kind, state: 'off', g, body, glow, tag, seed: i * 2.3 + kind.length, t: 0, slot: 0, home: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3() });
      }
    };
    add('pyruvate', 2, bake(makePyruvate())); add('o2', O2_EACH * 2, bake(makeMolecule('o2'))); add('co2', 6, bake(makeMolecule('co2'))); add('water', O2_EACH * 2, bake(makeWater()));

    // the three carbon atoms of one pyruvate, the same dark balls as in job 2
    const carbon = new THREE.MeshStandardMaterial({ color: '#434c62', roughness: 0.28, emissive: '#434c62', emissiveIntensity: 0.4 }), ball = new THREE.SphereGeometry(0.4, 24, 18);
    const bond = new THREE.MeshStandardMaterial({ color: '#f2e6c8', roughness: 0.4, emissive: '#e8cf96', emissiveIntensity: 0.3 }), stick = new THREE.CylinderGeometry(0.11, 0.11, C_GAP, 10).rotateZ(Math.PI / 2);
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(ball, carbon); m.position.x = (i - 1) * C_GAP; this.balls.push(m); this.carbons.add(m); }
    for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(stick, bond); m.position.x = (i - 0.5) * C_GAP; this.sticks.push(m); this.carbons.add(m); }
    this.carbons.visible = false;
    this.light = new THREE.Sprite(new THREE.SpriteMaterial({ map: h.glowMap, color: '#ffc648', transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    this.light.renderOrder = 7;
    this.tag = nameTag('Energy', '#ffe98a', '#4d3200', 0.92); this.tag.material.opacity = 0; this.tag.visible = this.light.visible = false;
    h.scene.add(this.carbons, this.light, this.tag);
  }

  start(): void {
    this.on = true;
    this.h.takePyruvates().forEach((p, i) => this.lay(this.items[i], p));
  }
  private lay(m: Item, at: THREE.Vector3): void { m.state = 'free'; m.home.copy(at); m.g.position.copy(at); m.g.visible = true; m.g.scale.setScalar(LOOK[m.kind].size); }

  /** Job 4 takes energy out: the folds flash, then they are a little darker than before. */
  spend(part: number): void { this.spent = part; this.surge = 1; }

  /** Job 5 takes the waiting carbon dioxide. */
  giveAway(): Item[] { const all = this.items.filter((m) => m.kind === 'co2' && m.state !== 'off'); for (const m of all) m.state = 'off'; return all; }

  get running(): boolean { return this.t >= 0; }
  /** Inside, or just on its way in. */
  private inside(kind: 'pyruvate' | 'o2'): number { return this.items.reduce((n, m) => n + (m.kind === kind && (m.state === 'in' || (m.state === 'fly' && m.slot >= 0)) ? 1 : 0), 0); }
  get cargo(): Cargo[] { return this.held.map((m) => m.kind as Cargo); }
  get hud(): MitoHud {
    // while it works, the card uses up one oxygen with each carbon atom that leaves
    return { pyruvate: this.running ? 1 : this.inside('pyruvate'), o2: this.running ? O2_EACH - this.pops : this.inside('o2'), broken: this.broken, gas: this.gasSeen ? 2 : this.wrong ? 1 : 0 };
  }

  /** Close enough to the long side of the mitochondrion? */
  atMito(pos: THREE.Vector3): boolean {
    const dx = pos.x - this.heroAt.x, dz = pos.z - this.heroAt.z, c = Math.cos(this.turn), s = -Math.sin(this.turn), k = THREE.MathUtils.clamp(dx * c + dz * s, -2, 2);
    return Math.hypot(dx - k * c, dz - k * s) < 4;
  }
  /** The first load on board that has room inside. */
  private fits(): Item | null { return this.held.find((m) => (m.kind === 'pyruvate' ? this.inside('pyruvate') < 1 : this.inside('o2') < O2_EACH)) ?? null; }
  canPut(pos: THREE.Vector3): boolean { return this.on && !this.running && this.atMito(pos) && !!this.fits(); }
  private nearest(pos: THREE.Vector3): Item | null {
    let best: Item | null = null, d = 2.7;
    for (const m of this.items) if (m.state === 'free') { const k = Math.hypot(m.g.position.x - pos.x, m.g.position.z - pos.z); if (k < d) { d = k; best = m; } }
    return best;
  }

  /** Where the arrow points: to the pyruvates (the task names them) and to the mitochondrion. Never to the oxygen. */
  goal(pos: THREE.Vector3): THREE.Vector3 | null {
    if (!this.on || this.running || this.atMito(pos)) return null;
    if (this.held.length) return this.heroAt;
    if (this.inside('pyruvate')) return null;
    let best: THREE.Vector3 | null = null, d = Infinity;
    for (const m of this.items) if (m.kind === 'pyruvate' && m.state === 'free') { const k = m.home.distanceTo(pos); if (k < d) { d = k; best = m.home; } }
    return best && d > 3.4 ? best : null;
  }
  /** What Space would do now, and where to write it. */
  prompt(pos: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (!this.on || this.running) return null;
    if (this.atMito(pos)) {
      const m = this.fits();
      return m ? { text: `Put in ${LOOK[m.kind].say}`, at: pos } : this.inside('pyruvate') + this.inside('o2') ? { text: 'Start the breakdown', at: pos } : null;
    }
    const m = this.nearest(pos);
    return m && { text: this.held.length >= HOLD ? 'Full: bring these to the mitochondrion' : `Take ${LOOK[m.kind].say}`, at: m.g.position };
  }

  act(pos: THREE.Vector3): void {
    if (!this.on || this.running) return;
    if (this.atMito(pos)) {
      const m = this.fits();
      if (m) this.put(m); else if (this.inside('pyruvate') + this.inside('o2')) this.tryStart();
      return;
    }
    const m = this.nearest(pos);
    if (!m) return;
    if (this.held.length >= HOLD) { this.h.say('info', 'The probe is full: 3 loads at a time. Bring these to the mitochondrion first.'); return; }
    m.state = 'held'; this.held.push(m);
    this.h.sound.grab(this.held.length - 1); this.h.burst(m.g.position, LOOK[m.kind].glow, 12, 3); this.h.changed();
  }
  private put(m: Item): void {
    this.held.splice(this.held.indexOf(m), 1);
    if (m.kind === 'o2') { const used = this.items.filter((x) => x !== m && x.kind === 'o2' && (x.state === 'in' || (x.state === 'fly' && x.slot >= 0))).map((x) => x.slot); m.slot = [0, 1, 2].find((i) => !used.includes(i)) ?? 0; this.gasSeen = true; } else m.slot = 0;
    m.state = 'fly'; m.t = 0; m.from.copy(m.g.position);
    this.h.sound.give(this.inside('pyruvate') + this.inside('o2')); this.h.changed();
  }
  /** X: the last load floats back to where it was. */
  drop(): void {
    const m = this.held.pop();
    if (!m) return;
    m.state = 'fly'; m.slot = -1; m.t = 0; m.from.copy(m.g.position); m.to.copy(m.home); this.h.changed();
  }

  private tryStart(): void {
    const fuel = this.inside('pyruvate'), o2 = this.inside('o2');
    if (this.cough > 0.25 || this.items.some((m) => m.state === 'fly' && m.slot >= 0)) return;
    if (fuel && o2 >= O2_EACH) { this.t = 0; this.pops = 0; this.h.sound.dash(); this.h.changed(); return; }
    this.cough = 1;
    if (fuel && o2) { // right idea, too little: not a wrong move
      this.surge = 0.6; this.h.sound.wrong();
      this.h.say('info', 'It started to glow, but the oxygen ran out. Bring some more oxygen, then start it again.');
      return;
    }
    this.wrong += 1; this.h.sound.wrong(); this.h.burst(this.tmp.copy(this.heroAt).setY(1), '#8a5a6a', 26, 4); this.h.changed();
    if (fuel) this.h.say('wrong', 'No energy came out. The pyruvate is still whole: it is broken down here only with the help of a gas. Which gas did the red blood cells bring?', 'pyruvateMito');
    else this.h.say('wrong', 'No energy came out. Oxygen is here, but there is nothing to break down. What did you make from the glucose?', 'pyruvateMito');
  }

  /** A place in the mitochondrion's own measure -> the world. */
  private world(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.copy(local).applyAxisAngle(Y, this.turn).add(this.heroAt); }

  private pop(i: number): void {
    const n = this.broken * 3 + i, co2 = this.items.filter((m) => m.kind === 'co2')[n], water = this.items.filter((m) => m.kind === 'water')[n];
    this.surge = 1; this.h.sound.give(i + 1 + this.broken * 2);
    // a carbon atom leaves as carbon dioxide
    this.world(new THREE.Vector3((i - 1) * C_GAP, 0.9, 0), co2.g.position);
    this.h.burst(co2.g.position, '#ffd35e', 34, 7);
    co2.state = 'fly'; co2.slot = -1; co2.t = 0; co2.from.copy(co2.g.position); co2.home.copy(CO2_SPOTS[n]); co2.to.copy(co2.home); co2.g.visible = true; co2.g.scale.setScalar(0.3);
    // the oxygen has become water: it joins the fluid of the cell
    this.world(O2_IN[i], water.g.position);
    water.state = 'drift'; water.t = 0; water.from.copy(water.g.position); water.g.visible = true; water.g.scale.setScalar(0.01);
    water.to.copy(water.from).add(this.tmp.set([-3.6, 3.4, 3.2][i], 1.6, [-3.4, -3.2, 2.6][i]));
  }

  update(dt: number, time: number, hero: THREE.Object3D, probe: THREE.Object3D, yaw: number, playing: boolean): void {
    if (!this.on) return;
    this.heroAt.set(hero.position.x, 0, hero.position.z); this.turn = hero.rotation.y;
    // the oxygen of job 1 comes over as soon as it has settled
    for (const m of this.items) if (m.kind === 'o2' && m.state === 'off' && !this.broken && !this.running) { const p = this.h.takeO2(); if (!p) break; this.lay(m, p); }

    this.surge = Math.max(0, this.surge - dt * 1.3); this.cough = Math.max(0, this.cough - dt * 0.5);
    const base = this.broken * 0.14 * (1 - 0.8 * this.spent) + (this.running ? 0.14 : 0);
    this.heat = THREE.MathUtils.damp(this.heat, base + this.surge * 0.55 - (this.surge > 0.05 ? 0 : smooth(this.cough * 1.6) * 0.34), 9, dt);
    this.shake = Math.sin(time * 34) * this.cough ** 3 * 0.2;

    if (this.running) {
      this.t += dt;
      while (this.pops < 3 && this.t >= POPS[this.pops]) { this.pop(this.pops); this.pops += 1; this.h.changed(); }
      if (this.t >= LAST) this.finish();
    }
    // the carbon atoms show once the pyruvate opens
    const open = this.running ? smooth((this.t - 0.25) / 0.4) : 0;
    this.carbons.visible = open > 0.01;
    if (this.carbons.visible) {
      this.carbons.position.copy(this.heroAt).setY(0.9 + Math.sin(time * 5) * 0.04); this.carbons.rotation.y = this.turn;
      this.balls.forEach((b, i) => b.scale.setScalar(this.pops > i ? 0.001 : open * (1 + 0.12 * smooth((this.t - POPS[i] + 0.4) / 0.4))));
      this.sticks.forEach((b, i) => b.scale.setScalar(this.pops > i ? 0.001 : Math.max(0.001, open)));
    }

    const k = (this.broken + (this.running ? this.pops / 3 : 0)) * (1 - 0.7 * this.spent), lm = this.light.material;
    lm.opacity = THREE.MathUtils.damp(lm.opacity, k ? 0.13 + 0.10 * k + this.surge * 0.35 : 0, 6, dt); this.light.visible = lm.opacity > 0.01;
    this.light.position.copy(this.heroAt).setY(0.8); this.light.scale.set(7 + k * 1.6 + this.surge * 2 + Math.sin(time * 2.2) * 0.3, 5 + k * 1.1 + this.surge * 1.6, 1);
    this.tag.material.opacity = THREE.MathUtils.damp(this.tag.material.opacity, k > 0.3 ? 1 : 0, 5, dt); this.tag.visible = this.tag.material.opacity > 0.02;
    this.tag.position.set(this.heroAt.x + 0.6, 1, this.heroAt.z + 2.9 + Math.sin(time * 1.6) * 0.06);

    const pick = playing && !this.running && !this.atMito(probe.position) ? this.nearest(probe.position) : null;
    for (const m of this.items) if (m.state !== 'off') this.move(m, dt, time, probe, yaw, pick);
  }

  private move(m: Item, dt: number, time: number, probe: THREE.Object3D, yaw: number, pick: Item | null): void {
    const p = m.g.position, s = m.seed + time, look = LOOK[m.kind];
    let size = look.size, name = 0;
    m.body.rotation.set(Math.sin(s * 0.7) * 0.4, s * (m.state === 'in' ? 0.25 : 0.5), Math.cos(s * 0.5) * 0.3);
    if (m.state === 'free' || m.state === 'out') {
      p.set(m.home.x, 0.5 + Math.sin(s * 1.3) * 0.15, m.home.z);
      if (m === pick) size *= 1.2;
      const d = Math.hypot(p.x - probe.position.x, p.z - probe.position.z);
      name = m === pick ? 1 : m.state === 'free' ? (d < 13 ? 0.86 : 0) : this.names && (d < 5 || this.running) ? 0.86 : 0;
    } else if (m.state === 'held') {
      const i = this.held.indexOf(m), lead = i ? this.held[i - 1].g.position : probe.position, v = this.tmp.copy(p).sub(lead);
      if (v.length() < 0.01) v.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      p.lerp(v.normalize().multiplyScalar(i ? 1.7 : 2.1).add(lead), 1 - Math.exp(-13 * dt)); size *= 0.84;
    } else if (m.state === 'fly') {
      m.t += dt / (m.kind === 'co2' ? 1.1 : 0.6);
      const k = smooth(m.t), goingIn = m.slot >= 0;
      if (goingIn) this.world(m.kind === 'pyruvate' ? FUEL_IN : O2_IN[m.slot], m.to);
      p.lerpVectors(m.from, m.to, k); p.y += Math.sin(k * Math.PI) * 1.5;
      if (goingIn) size = look.inside; else if (m.kind === 'co2') name = 0.9;
      if (m.t >= 1) {
        m.state = goingIn ? 'in' : m.kind === 'co2' ? 'out' : 'free';
        if (goingIn) { this.surge = Math.max(this.surge, 0.18); this.h.burst(p, look.glow, 14, 3); }
      }
    } else if (m.state === 'in') {
      this.world(m.kind === 'pyruvate' ? FUEL_IN : O2_IN[m.slot], p); p.y += Math.sin(s * 1.5) * 0.06;
      size = look.inside;
      if (this.running) {
        // the pyruvate opens into its carbon atoms; one oxygen after the other sinks into the folds
        const gone = m.kind === 'pyruvate' ? smooth((this.t - 0.2) / 0.35) : smooth((this.t - POPS[m.slot] + 0.55) / 0.55);
        size *= 1 - gone; if (m.kind === 'o2') p.y -= gone * 0.9;
        if (gone >= 1) { m.state = 'off'; m.g.visible = false; }
      }
    } else if (m.state === 'drift') {
      m.t += dt / 2.6;
      p.lerpVectors(m.from, m.to, 1 - (1 - Math.min(1, m.t)) ** 2);
      size *= smooth(m.t / 0.16) * (1 - smooth((m.t - 0.72) / 0.28)); name = m.t < 0.8 ? 0.9 : 0;
      if (m.t >= 1) { m.state = 'off'; m.g.visible = false; }
    }
    m.g.scale.setScalar(Math.max(0.001, THREE.MathUtils.damp(m.g.scale.x, size, 11, dt)));
    const tm = m.tag.material;
    tm.opacity = THREE.MathUtils.damp(tm.opacity, name, 7, dt); m.tag.visible = tm.opacity > 0.02;
    m.glow.material.opacity = THREE.MathUtils.damp(m.glow.material.opacity, m === pick ? 0.6 : m.state === 'in' ? 0.12 : 0.26, 8, dt);
  }

  private finish(): void {
    this.t = -1; this.broken += 1; this.surge = 1;
    for (const m of this.items) if (m.state === 'in') { m.state = 'off'; m.g.visible = false; }
    this.h.changed();
    if (this.broken >= 2) { this.h.done(); return; }
    this.h.say('good', 'Energy! With oxygen, the three carbon atoms of the pyruvate left as three carbon dioxide molecules. The other product is water.', 'pyruvateCo2');
  }
}
