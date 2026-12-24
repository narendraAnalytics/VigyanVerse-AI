// The race, job 5 "Win the race": the charged ATP goes to the fibres. They pull, the last phosphate breaks off and ATP is ADP again
// (NCERT Ch 5); the carbon dioxide goes back into the blood. Both wait where jobs 3 and 4 left them. The wrong place = nothing
// moves + the reason. Two equal rings show the two places while something is on board; the game never says which is right.
import * as THREE from 'three';
import { ATP_LOADS, CO2_LOADS, type Cargo } from '@/lib/race-store';
import type { FactId } from '@/lib/cell-rescue-store';
import { nameTag } from '../cell-rescue/world';
import { FIBRE_SPOT } from './atp';
import { HOLD, smooth } from './blood';
import { BLOOD_Z } from './world';

/** A molecule that one job hands to the next, as it stands in the scene. */
export interface Loose { g: THREE.Group; body: THREE.Mesh; glow: THREE.Sprite; tag: THREE.Sprite; home: THREE.Vector3 }
type Kind = 'atp' | 'co2' | 'part';
interface Item extends Loose { kind: Kind; state: 'free' | 'held' | 'fly' | 'stream' | 'drift' | 'off'; size: number; seed: number; t: number; from: THREE.Vector3; to: THREE.Vector3 }
const NAME = { atp: 'ATP', co2: 'CO₂' };
const VESSEL = new THREE.Vector3(0, 0, BLOOD_Z);

export interface WinHost {
  scene: THREE.Scene;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  sound: { grab: (n: number) => void; give: (n: number) => void; wrong: () => void };
  /** one full pull of the fibres; `pulling` while it lasts */
  pull: () => void;
  pulling: () => boolean;
  changed: () => void;
  done: () => void;
}

export class WinJob {
  wrong = 0;
  /** ATP used by the fibres, CO2 given to the blood */
  used = 0;
  out = 0;
  private readonly h: WinHost;
  private readonly items: Item[] = [];
  private readonly held: Item[] = [];
  private readonly rings: { ring: THREE.Mesh; tag: THREE.Sprite; at: THREE.Vector3 }[];
  private readonly tmp = new THREE.Vector3();
  private on = false;
  private wait = 0;
  private shake = 0;

  constructor(h: WinHost) {
    this.h = h;
    this.rings = ([['Protein fibres', FIBRE_SPOT], ['Blood vessel', VESSEL]] as const).map(([name, at]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.84, 2, 64), new THREE.MeshBasicMaterial({ color: '#ffc95e', transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 6; ring.position.copy(at).setY(0.3);
      const tag = nameTag(name, '#fff3dc', '#45141d', 0.92);
      tag.position.set(at.x, 0.9, at.z + (at === VESSEL ? 3 : -1.9));
      ring.visible = tag.visible = false; h.scene.add(ring, tag);
      return { ring, tag, at };
    });
  }

  /** `parts`: ADP and phosphate, one after the other: what each ATP becomes. */
  start(atp: Loose[], parts: Loose[], co2: Loose[]): void {
    const add = (kind: Kind, list: Loose[], size: number) => list.forEach((l, i) => this.items.push({ ...l, kind, size, state: kind === 'part' ? 'off' : 'free', seed: i * 2.3, t: 0, from: new THREE.Vector3(), to: new THREE.Vector3() }));
    add('atp', atp, 0.8); add('co2', co2, 0.95); add('part', parts, 0.8);
    this.on = true;
  }
  get carrying(): boolean { return this.on && this.held.length > 0; }
  get cargo(): Cargo[] { return this.held.map((m) => m.kind as Cargo); }

  private place(pos: THREE.Vector3): 'fibres' | 'blood' | null { return pos.z < -11.3 ? 'blood' : Math.hypot(pos.x - FIBRE_SPOT.x, pos.z - FIBRE_SPOT.z) < 2.7 ? 'fibres' : null; }
  private fits(pos: THREE.Vector3): Item | null { const p = this.place(pos); return p ? this.held.find((m) => m.kind === (p === 'fibres' ? 'atp' : 'co2')) ?? null : null; }
  /** Holding Space gives one after the other, but never the wrong one. */
  canGive(pos: THREE.Vector3): boolean { return this.on && !!this.fits(pos) && !(this.place(pos) === 'fibres' && this.h.pulling()); }
  private nearest(pos: THREE.Vector3, reach = 2.7): Item | null {
    let best: Item | null = null, d = reach;
    for (const m of this.items) if (m.state === 'free') { const k = Math.hypot(m.g.position.x - pos.x, m.g.position.z - pos.z); if (k < d) { d = k; best = m; } }
    return best;
  }

  /** The arrow: to the nearest load; to a place only once the student has found out both by trying. */
  goal(pos: THREE.Vector3): THREE.Vector3 | null {
    if (!this.on) return null;
    if (this.held.length) return this.used && this.out && !this.fits(pos) ? (this.held[0].kind === 'atp' ? FIBRE_SPOT : VESSEL) : null;
    const m = this.nearest(pos, 99);
    return m && m.home.distanceTo(pos) > 3.4 ? m.home : null;
  }
  prompt(pos: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (!this.on) return null;
    const p = this.place(pos), m = this.held.length < HOLD || !p ? this.nearest(pos) : null;
    if (p && this.held.length) { const k = (this.fits(pos) ?? this.held[0]).kind as 'atp' | 'co2'; return p === 'fibres' && this.h.pulling() ? null : { text: `Give ${NAME[k]} to the ${p}`, at: pos }; }
    return m && { text: this.held.length >= HOLD ? 'Full: use these first' : `Take ${NAME[m.kind as 'atp' | 'co2']}`, at: m.g.position };
  }

  act(pos: THREE.Vector3): void {
    if (!this.on || this.wait > 0) return;
    const p = this.place(pos);
    if (p && this.held.length) {
      const m = this.fits(pos);
      if (!m) this.miss(p); else if (p === 'blood') this.toBlood(m); else if (!this.h.pulling()) this.toFibres(m);
      return;
    }
    const m = this.nearest(pos);
    if (!m) return;
    if (this.held.length >= HOLD) { this.h.say('info', 'The probe is full: 3 loads at a time. Use these first, or press X to drop one.'); return; }
    m.state = 'held'; this.held.push(m);
    this.h.sound.grab(this.held.length - 1); this.h.burst(m.g.position, m.kind === 'atp' ? '#ffd23e' : '#a9a4c8', 12, 3); this.h.changed();
  }
  private miss(p: 'fibres' | 'blood'): void {
    this.wrong += 1; this.wait = 0.9; this.shake = 1;
    this.h.sound.wrong(); this.h.burst(this.held[0].g.position, '#ff8a5c', 22, 4); this.h.changed();
    if (p === 'fibres') this.h.say('wrong', 'The fibres did not move. Carbon dioxide is a waste gas: it brings the muscle no energy. What can carry it out of the body?', 'co2Lungs');
    else this.h.say('wrong', 'Keep it! ATP is used inside the cells. Which part of this muscle cell needs energy to pull?', 'atpMuscle');
  }
  private toBlood(m: Item): void {
    this.held.splice(this.held.indexOf(m), 1); this.out += 1;
    this.fly(m, this.tmp.set(m.g.position.x + 3, 0.2, BLOOD_Z + (this.out % 3 - 1) * 1.1));
    this.h.sound.give(this.out);
    if (this.out === 1) this.h.say('good', 'The blood takes the carbon dioxide to the lungs, and the runner breathes it out.', 'co2Lungs');
    this.after();
  }
  private toFibres(m: Item): void {
    this.held.splice(this.held.indexOf(m), 1);
    // ATP opens at its last phosphate: both parts float away, ready to be charged again
    m.state = 'off'; m.g.visible = false;
    const at = m.g.position;
    this.items.filter((x) => x.kind === 'part').slice(this.used * 2, this.used * 2 + 2).forEach((x, i) => {
      x.state = 'drift'; x.t = 0; x.from.copy(at).setY(0.8); x.to.set(at.x + (i ? 2.8 : -3.2), 1.2, at.z - 2.6);
      x.g.position.copy(x.from); x.g.visible = true; x.g.scale.setScalar(0.4);
    });
    this.used += 1;
    this.h.burst(at, '#ffe08a', 44, 7); this.h.pull();
    if (this.used === 1) this.h.say('good', 'The fibres pull! The last phosphate broke off and set energy free. ATP is ADP again, ready to be charged once more.', 'atpBreak');
    else if (this.used === 2) this.h.say('info', 'Look at the ends of the cell: the fibres get shorter, and the whole cell gets shorter with them.', 'muscleShort');
    this.after();
  }
  private after(): void { this.h.changed(); if (this.used >= ATP_LOADS && this.out >= CO2_LOADS) this.h.done(); }
  private fly(m: Item, to: THREE.Vector3): void { m.state = 'fly'; m.t = 0; m.from.copy(m.g.position); m.to.copy(to); }
  /** X: the last load floats back to where it was. */
  drop(): void { const m = this.held.pop(); if (m) { this.fly(m, m.home); this.h.changed(); } }

  update(dt: number, time: number, stream: number, probe: THREE.Object3D, yaw: number, playing: boolean): void {
    if (!this.on) return;
    this.wait = Math.max(0, this.wait - dt); this.shake = Math.max(0, this.shake - dt * 1.7);
    const pick = playing && !(this.held.length && this.place(probe.position)) ? this.nearest(probe.position) : null;
    for (const m of this.items) if (m.state !== 'off') this.move(m, dt, time, stream, probe, yaw, pick);
    for (const { ring, tag } of this.rings) {
      const m = ring.material as THREE.MeshBasicMaterial;
      m.opacity = THREE.MathUtils.damp(m.opacity, this.held.length && playing ? 0.85 : 0, 6, dt); tag.material.opacity = Math.min(1, m.opacity * 1.2);
      ring.visible = tag.visible = m.opacity > 0.02; ring.scale.setScalar(1.3 * (1 + 0.04 * Math.sin(time * 4)));
    }
  }

  private move(m: Item, dt: number, time: number, stream: number, probe: THREE.Object3D, yaw: number, pick: Item | null): void {
    const p = m.g.position, s = m.seed + time;
    let size = m.size, name = 0;
    m.body.rotation.set(Math.sin(s * 0.7) * 0.25, m.kind === 'co2' ? s * 0.5 : Math.sin(s * 0.4) * 0.5, Math.cos(s * 0.5) * 0.15);
    if (m.state === 'free') {
      p.set(m.home.x, 0.5 + Math.sin(s * 1.3) * 0.15, m.home.z);
      if (m === pick) size *= 1.2;
      name = m === pick ? 1 : Math.hypot(p.x - probe.position.x, p.z - probe.position.z) < (m.kind === 'atp' ? 14 : 6) ? 0.86 : 0;
    } else if (m.state === 'held') {
      const i = this.held.indexOf(m), lead = i ? this.held[i - 1].g.position : probe.position, v = this.tmp.copy(p).sub(lead);
      if (v.length() < 0.01) v.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      p.lerp(v.normalize().multiplyScalar(i ? 1.8 : 2.2).add(lead), 1 - Math.exp(-13 * dt)); size *= 0.84;
      if (i === 0) m.body.rotation.z += Math.sin(time * 40) * this.shake * 0.3;
    } else if (m.state === 'fly') {
      m.t += dt / 0.6;
      const k = smooth(m.t);
      p.lerpVectors(m.from, m.to, k); p.y += Math.sin(k * Math.PI) * 1.4; name = 0.86;
      if (m.t >= 1) m.state = m.to.z < -11 ? 'stream' : 'free';
    } else if (m.state === 'stream') {
      p.x += stream * 0.5 * dt; p.y = 0.2 + Math.sin(s * 1.4) * 0.15; name = 0.86;
      if (p.x > 36) { m.state = 'off'; m.g.visible = false; }
    } else if (m.state === 'drift') {
      m.t += dt / 3.4;
      p.lerpVectors(m.from, m.to, 1 - (1 - Math.min(1, m.t)) ** 2); name = m.t < 0.75 ? 1 : 0;
      size *= 1 - smooth((m.t - 0.75) / 0.25);
      if (m.t >= 1) { m.state = 'off'; m.g.visible = false; }
    }
    m.g.scale.setScalar(Math.max(0.001, THREE.MathUtils.damp(m.g.scale.x, size, 9, dt)));
    const tm = m.tag.material, gm = m.glow.material;
    tm.opacity = THREE.MathUtils.damp(tm.opacity, name, 7, dt); m.tag.visible = tm.opacity > 0.02;
    gm.opacity = THREE.MathUtils.damp(gm.opacity, m.kind === 'atp' ? 0.62 + 0.14 * Math.sin(s * 3) : m === pick ? 0.6 : 0.26, 8, dt);
  }
}
