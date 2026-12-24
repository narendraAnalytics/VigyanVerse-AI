// The race, job 2 "Break the glucose": carry the glucose to one of three rings (nucleus, mitochondrion, cytoplasm). Only in the
// cytoplasm does it open (NCERT Ch 5: the first step takes place in the cytoplasm). Then its six carbon atoms lie in a row, and
// the student cuts the chain into two pyruvates of three carbons each. All three rings look the same: nothing gives it away.
import * as THREE from 'three';
import type { FactId } from '@/lib/cell-rescue-store';
import { makeGlucose, makePyruvate, nameTag } from '../cell-rescue/world';
import { bake, shine, smooth } from './blood';
import { HERO, NUCLEI } from './world';

type State = 'wait' | 'carry' | 'open' | 'cut' | 'apart' | 'done';
type Place = 'nucleus' | 'mitochondrion' | 'cytoplasm';
/** The clear fluid between the fibres: the cytoplasm's ring, and later the chain. */
const FLUID = new THREE.Vector3(-7, 0, 0);
const PLACES: { id: Place; name: string; at: THREE.Vector3; size: number; reach: number }[] = [
  { id: 'nucleus', name: 'Nucleus', at: new THREE.Vector3(NUCLEI[0][0], 0, NUCLEI[0][2]), size: 1.4, reach: 4.2 },
  { id: 'mitochondrion', name: 'Mitochondrion', at: new THREE.Vector3(HERO.x, 0, HERO.z), size: 1.4, reach: 5 },
  { id: 'cytoplasm', name: 'Cytoplasm', at: FLUID, size: 1.4, reach: 2.8 },
];
const GAP = 1.72, SIZE = 0.66;

export interface GlucoseHost {
  scene: THREE.Scene;
  /** the glucose from job 1, once it lies in the cell */
  handOver: () => THREE.Vector3 | null;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  sound: { grab: (n: number) => void; give: (n: number) => void; wrong: () => void };
  changed: () => void;
  /** take the old note away: the three rings must be free to see */
  quiet: () => void;
  done: () => void;
}

export class GlucoseJob {
  state: State = 'wait';
  wrong = 0;
  private readonly h: GlucoseHost;
  private on = false;
  private readonly skin = shine();
  private readonly glucose: THREE.Mesh;
  private readonly tag: THREE.Sprite;
  private readonly rings: { ring: THREE.Mesh; tag: THREE.Sprite }[];
  private readonly chain = new THREE.Group();
  private readonly atoms: THREE.Mesh[] = [];
  private readonly bonds: THREE.Mesh[] = [];
  private readonly knife: THREE.Mesh;
  private readonly pyruvates: { g: THREE.Group; tag: THREE.Sprite }[] = [];
  private readonly home = new THREE.Vector3(-2.3, 0.5, -4.5);
  private readonly tmp = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  /** after a wrong place the glucose jumps back towards the probe */
  private kick = 0;
  private shake = 0;
  private t = 0;
  private owned = false;
  private given = false;

  constructor(h: GlucoseHost) {
    this.h = h;
    this.glucose = new THREE.Mesh(bake(makeGlucose()), this.skin);
    this.tag = nameTag('Glucose', '#ffedb0', '#5a3a06', 0.76);
    this.rings = PLACES.map((p) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.76, 2, 64), new THREE.MeshBasicMaterial({ color: '#ffc95e', transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(p.at).setY(0.3); ring.renderOrder = 6;
      const tag = nameTag(p.name, '#fff3dc', '#45141d', 0.92);
      tag.position.set(p.at.x, 1.2, p.at.z + (p.id === 'nucleus' ? 3.2 : -2.5)); // the nucleus is high in the picture: its name stands below, clear of the notes
      return { ring, tag };
    });
    // the open chain: only its carbon atoms
    const ball = new THREE.SphereGeometry(SIZE, 28, 20), stick = new THREE.CylinderGeometry(0.17, 0.17, GAP, 12);
    stick.rotateZ(Math.PI / 2);
    const carbon = new THREE.MeshStandardMaterial({ color: '#434c62', roughness: 0.28, emissive: '#434c62', emissiveIntensity: 0.4 });
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(ball, carbon); this.atoms.push(m); this.chain.add(m); }
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(stick, new THREE.MeshStandardMaterial({ color: '#f2e6c8', roughness: 0.4, emissive: '#e8cf96', emissiveIntensity: 0.3 })); this.bonds.push(m); this.chain.add(m); }
    // where Space would cut
    this.knife = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 3.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.45, 0.5), transparent: true, depthTest: false, side: THREE.DoubleSide }));
    this.knife.rotation.x = -Math.PI / 2; this.knife.renderOrder = 9;
    this.chain.add(this.knife);
    const pyruvate = bake(makePyruvate());
    for (const s of [-1, 1]) {
      const g = new THREE.Group(), tag = nameTag('Pyruvate', '#ffe0b0', '#5a2f0c', 0.76);
      tag.position.y = 1.5; g.add(new THREE.Mesh(pyruvate, this.skin), tag); g.userData.side = s; g.visible = false;
      this.pyruvates.push({ g, tag }); h.scene.add(g);
    }
    this.glucose.visible = this.tag.visible = this.chain.visible = false;
    h.scene.add(this.glucose, this.tag, this.chain, ...this.rings.flatMap((r) => [r.ring, r.tag]));
    for (const r of this.rings) r.ring.visible = r.tag.visible = false;
  }

  start(): void { this.on = true; }
  /** Job 3 takes the two pyruvates: they leave this job. */
  giveAway(): THREE.Vector3[] {
    this.given = true;
    return this.pyruvates.map(({ g }) => { g.visible = false; return g.position.clone(); });
  }
  get carrying(): boolean { return this.on && this.state === 'carry'; }
  /** The chain lies here: the camera and the arrow need it. */
  get goal(): THREE.Vector3 | null { return this.state === 'wait' ? this.home : this.state === 'cut' ? FLUID : null; }

  private place(pos: THREE.Vector3): (typeof PLACES)[number] | null { return PLACES.find((p) => Math.hypot(p.at.x - pos.x, p.at.z - pos.z) < p.reach) ?? null; }
  /** Between which two carbon atoms the probe is: 0-4. */
  private gap(pos: THREE.Vector3): number { return Math.abs(pos.z - FLUID.z) > 3.6 || Math.abs(pos.x - FLUID.x) > 5.4 ? -1 : THREE.MathUtils.clamp(Math.round((pos.x - FLUID.x) / GAP + 2), 0, 4); }

  /** What Space would do now, and where to write it. */
  prompt(pos: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (!this.on || !this.owned) return null;
    if (this.state === 'wait') return pos.distanceTo(this.home) < 3.4 ? { text: 'Pick up the glucose', at: this.home } : null;
    if (this.state === 'carry') { const p = this.place(pos); return p && { text: `Break it here: ${p.name.toLowerCase()}`, at: pos }; }
    if (this.state === 'cut') { const i = this.gap(pos); return i < 0 ? null : { text: 'Cut here', at: this.tmp.set(FLUID.x + (i - 2) * GAP, 0, FLUID.z + 0.9) }; }
    return null;
  }

  act(pos: THREE.Vector3): void {
    if (!this.on || !this.owned) return;
    if (this.state === 'wait' && pos.distanceTo(this.home) < 3.4) {
      this.state = 'carry'; this.h.sound.grab(1); this.h.burst(this.home, '#ffd35e', 14, 3); this.h.quiet(); this.h.changed();
    } else if (this.state === 'carry') {
      const p = this.place(pos);
      if (!p || this.kick > 0) return;
      if (p.id !== 'cytoplasm') {
        this.wrong += 1; this.kick = 1; this.h.sound.wrong(); this.h.burst(this.glucose.position, '#ff8a5c', 22); this.h.changed();
        if (p.id === 'mitochondrion') this.h.say('wrong', 'It bounced off! Glucose does not go into the mitochondrion. Its smaller pieces do, so it must be broken somewhere else first.', 'pyruvateMito');
        else this.h.say('wrong', 'Nothing happens here. The nucleus keeps the cell’s information, the DNA. It does not break glucose.', 'nucleusDna');
        return;
      }
      this.state = 'open'; this.t = 0; this.from.copy(this.glucose.position); this.h.sound.give(2); this.h.changed();
      this.h.say('good', 'Yes! The first step happens in the cytoplasm, the fluid of the cell. Look, the ring opens.', 'glucoseBreak');
    } else if (this.state === 'cut') {
      const i = this.gap(pos);
      if (i < 0 || this.shake > 0) return;
      const at = new THREE.Vector3(FLUID.x + (i - 2) * GAP, 0.6, FLUID.z);
      if (i !== 2) {
        this.wrong += 1; this.shake = 1; this.h.sound.wrong(); this.h.burst(at, '#ff8a5c', 18); this.h.changed();
        this.h.say('wrong', `That would give pieces with ${i + 1} and ${5 - i} carbon atoms. A pyruvate has three carbon atoms, and you need two of them.`, 'glucoseBreak');
        return;
      }
      this.state = 'apart'; this.t = 0; this.h.sound.give(5); this.h.burst(at, '#ffe08a', 40, 7);
    }
  }
  /** X: the glucose floats back to where it was. */
  drop(): void { if (this.state === 'carry') { this.state = 'wait'; this.h.changed(); } }

  update(dt: number, time: number, probe: THREE.Object3D, yaw: number, playing: boolean): void {
    if (this.on && !this.owned) { const p = this.h.handOver(); if (p) { this.owned = true; this.glucose.position.copy(p); this.glucose.visible = this.tag.visible = true; } }
    const g = this.glucose.position, choose = this.carrying && playing;
    this.kick = Math.max(0, this.kick - dt * 1.6); this.shake = Math.max(0, this.shake - dt * 1.8);
    if (this.state === 'wait') g.lerp(this.tmp.copy(this.home).setY(0.5 + Math.sin(time * 1.4) * 0.15), 1 - Math.exp(-3 * dt));
    if (this.state === 'carry') {
      const v = this.tmp.copy(g).sub(probe.position);
      if (v.length() < 0.01) v.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      v.normalize().multiplyScalar(2.3 + Math.sin(this.kick * Math.PI) * 2.6).add(probe.position);
      g.lerp(v, 1 - Math.exp(-12 * dt));
    }
    this.glucose.rotation.set(Math.sin(time * 0.7) * 0.4, time * 0.6, this.kick * 5);
    this.tag.position.set(g.x, g.y + 1.55, g.z);

    this.rings.forEach(({ ring, tag }, i) => {
      const m = ring.material as THREE.MeshBasicMaterial;
      m.opacity = THREE.MathUtils.damp(m.opacity, choose ? 0.9 : 0, 6, dt); tag.material.opacity = Math.min(1, m.opacity * 1.12);
      ring.visible = tag.visible = m.opacity > 0.02;
      ring.scale.setScalar(PLACES[i].size * (1 + 0.05 * Math.sin(time * 4)));
    });

    if (this.state === 'open') {
      // the ring glides to the middle, then its carbon atoms unroll into a row
      this.t += dt / 1.9;
      const k = smooth(this.t * 2.2), r = smooth((this.t - 0.4) / 0.6);
      g.lerpVectors(this.from, this.tmp.copy(FLUID).setY(0.6), k);
      this.glucose.scale.setScalar(Math.max(0.001, 0.74 * (1 - smooth((this.t - 0.38) / 0.16))));
      this.chain.visible = this.t > 0.36; this.tag.visible = !this.chain.visible;
      this.pose(r, 0, time);
      if (this.t >= 1) { this.state = 'cut'; this.glucose.visible = this.tag.visible = false; this.h.changed(); }
    } else if (this.state === 'cut') this.pose(1, 0, time);
    else if (this.state === 'apart') {
      this.t += dt / 1.8;
      this.pose(1, smooth(this.t * 1.7), time);
      const k = smooth((this.t - 0.55) / 0.35);
      this.chain.children.forEach((c) => c.scale.setScalar(Math.max(0.001, 1 - k)));
      this.show(k, time);
      if (this.t >= 1) { this.state = 'done'; this.chain.visible = false; this.h.done(); }
    } else if (this.state === 'done') { if (!this.given) this.show(1, time); }
    else this.glucose.scale.setScalar(0.74);

    const i = this.state === 'cut' && playing ? this.gap(probe.position) : -1;
    this.knife.visible = i >= 0;
    if (i >= 0) this.knife.position.set((i - 2) * GAP, 0.7, 0);
  }

  /** `row` 0 = a ring of six, 1 = a straight row; `apart` moves the two halves away from each other. */
  private pose(row: number, apart: number, time: number): void {
    this.chain.position.set(FLUID.x + Math.sin(this.shake * 26) * this.shake * 0.3, 0.6, FLUID.z);
    this.atoms.forEach((m, i) => {
      const a = ((i + 0.5) / 6) * Math.PI * 2 + Math.PI / 2;
      m.position.set(THREE.MathUtils.lerp(Math.cos(-a) * 1.3, (i - 2.5) * GAP, row) + (i < 3 ? -1 : 1) * apart * 1.7, Math.sin(time * 1.6 + i * 0.7) * 0.09, Math.sin(-a) * 1.3 * (1 - row) + (i % 2 ? 0.16 : -0.16) * row);
    });
    this.bonds.forEach((m, i) => {
      const a = this.atoms[i].position, b = this.atoms[i + 1].position;
      m.visible = i !== 2 || apart < 0.05;
      m.position.lerpVectors(a, b, 0.5); m.scale.set(a.distanceTo(b) / GAP, 1, 1);
      m.quaternion.setFromUnitVectors(X, this.tmp.copy(b).sub(a).normalize());
    });
  }
  private show(k: number, time: number): void {
    for (const { g, tag } of this.pyruvates) {
      const s = g.userData.side as number;
      g.visible = k > 0.01; g.scale.setScalar(Math.max(0.001, k * 0.95)); tag.material.opacity = k;
      g.position.set(FLUID.x + s * 4.2, 0.55 + Math.sin(time * 1.3 + s) * 0.14, FLUID.z);
      g.children[0].rotation.set(Math.sin(time * 0.6 + s) * 0.35, Math.sin(time * 0.4 + s) * 0.6, 0);
    }
  }
}
const X = new THREE.Vector3(1, 0, 0);
