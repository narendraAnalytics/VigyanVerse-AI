// The race, job 1 "Meet the blood": what the stream carries. Glucose, carbon dioxide and urea float in the plasma, oxygen rides
// on the red blood cells (NCERT Ch 5). The probe takes a load, carries up to 3, and gives them to the cell; the cell keeps
// 1 glucose and 6 oxygen (what one glucose needs) and sends a waste back. The later jobs use what is stored here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { O2_LOADS, type Load } from '@/lib/race-store';
import type { FactId } from '@/lib/cell-rescue-store';
import { makeGlucose, makeMolecule, makeUrea, nameTag } from '../cell-rescue/world';
import { BLOOD_Z, CARRIERS, type Blood } from './world';

export const HOLD = 3;
export const LOAD_NAME: Record<Load, string> = { glucose: 'Glucose', o2: 'O₂', co2: 'CO₂', urea: 'Urea' };
const LOOK: Record<Load, { paper: string; ink: string; glow: string; size: number }> = {
  glucose: { paper: '#ffedb0', ink: '#5a3a06', glow: '#ffd35e', size: 0.74 },
  o2: { paper: '#ffd9d2', ink: '#6b1710', glow: '#ff8a70', size: 1 },
  co2: { paper: '#e4e1ee', ink: '#2f2b45', glow: '#a9a4c8', size: 0.95 },
  urea: { paper: '#d3e2ff', ink: '#1a2f6b', glow: '#7ea2ff', size: 0.9 },
};
/** What floats by, in this order, over and over. */
const STREAM: Load[] = ['glucose', 'co2', 'urea', 'glucose', 'co2', 'urea', 'co2'];
const END = 38;

/** Where the loads wait inside the cell, in the clear fluid between the nuclei. */
const GLUCOSE_SPOT = new THREE.Vector3(-2.3, 0.5, -4.5);
const O2_SPOTS = [[-6.3, -4.7], [1.8, -4.7], [-4.9, -6.3], [0.4, -6.3], [-5.5, -2.9], [1.0, -2.9]].map(([x, z]) => new THREE.Vector3(x, 0.4, z));

interface Item {
  kind: Load; g: THREE.Group; body: THREE.Mesh; glow: THREE.Sprite; tag: THREE.Sprite;
  state: 'stream' | 'rider' | 'held' | 'flying' | 'stored';
  /** stream: its lane; rider: its red cell */
  lane: number; carrier: number; seed: number; t: number; size: number;
  from: THREE.Vector3; to: THREE.Vector3; then: (() => void) | null;
}
/** What the job asks of the game around it. */
export interface Host {
  scene: THREE.Scene; glowMap: THREE.Texture; blood: Blood;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  sound: { grab: (n: number) => void; give: (n: number) => void; wrong: () => void };
  changed: () => void;
}

export const smooth = (t: number) => { const k = THREE.MathUtils.clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const damp = THREE.MathUtils.damp;

export class BloodJob {
  readonly held: Item[] = [];
  glucose = 0;
  o2 = 0;
  wrong = 0;
  private readonly h: Host;
  private readonly items: Item[] = [];
  private readonly shapes = new Map<Load, THREE.BufferGeometry>();
  private readonly tags = new Map<Load, THREE.Sprite>();
  private readonly skin: THREE.MeshStandardMaterial;
  private readonly waits: { kind: Load; wait: number }[] = [];
  private readonly tmp = new THREE.Vector3();
  private told = false;

  constructor(h: Host) {
    this.h = h;
    // every molecule is one mesh in one draw call: the colours sit in the points, and they shine a little by themselves
    this.skin = shine();
    for (const kind of Object.keys(LOOK) as Load[]) {
      this.shapes.set(kind, bake(kind === 'glucose' ? makeGlucose() : kind === 'urea' ? makeUrea() : makeMolecule(kind)));
      this.tags.set(kind, nameTag(LOAD_NAME[kind], LOOK[kind].paper, LOOK[kind].ink, 0.76));
    }
    STREAM.forEach((kind, i) => this.make(kind, 'stream', -END + ((i + 0.5) / STREAM.length) * END * 2));
    for (let i = 0; i < CARRIERS; i++) this.make('o2', 'rider', 0, i);
  }

  private make(kind: Load, state: 'stream' | 'rider', x = -END, carrier = -1): void {
    const look = LOOK[kind], g = new THREE.Group(), body = new THREE.Mesh(this.shapes.get(kind)!, this.skin);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.h.glowMap, color: look.glow, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(kind === 'glucose' ? 4.8 : 3.6);
    const proto = this.tags.get(kind)!, tag = new THREE.Sprite(proto.material.clone());
    tag.scale.copy(proto.scale); tag.renderOrder = proto.renderOrder; tag.position.y = 1.45; tag.material.opacity = 0;
    g.add(body, glow, tag);
    const seed = Math.random() * 50, lane = BLOOD_Z + (Math.random() - 0.5) * 3.6;
    g.position.set(x, 0.05, lane);
    this.h.scene.add(g);
    this.items.push({ kind, g, body, glow, tag, state, lane, carrier, seed, t: 0, size: look.size, from: new THREE.Vector3(), to: new THREE.Vector3(), then: null });
  }
  private remove(m: Item): void {
    this.h.scene.remove(m.g); m.glow.material.dispose(); m.tag.material.dispose();
    this.items.splice(this.items.indexOf(m), 1);
  }
  private fly(m: Item, to: THREE.Vector3, then: () => void): void { m.state = 'flying'; m.t = 0; m.from.copy(m.g.position); m.to.copy(to); m.then = then; }

  get done(): boolean { return this.glucose >= 1 && this.o2 >= O2_LOADS; }
  get left(): number { return 1 - this.glucose + O2_LOADS - this.o2; }

  /** The load that Space would take now. */
  near(pos: THREE.Vector3): { at: THREE.Vector3; kind: Load } | null { const m = this.nearest(pos); return m && { at: m.g.position, kind: m.kind }; }
  private nearest(pos: THREE.Vector3): Item | null {
    let best: Item | null = null, d = 2.7;
    for (const m of this.items) {
      if (m.state !== 'stream' && m.state !== 'rider') continue;
      const k = Math.hypot(m.g.position.x - pos.x, m.g.position.z - pos.z);
      if (k < d) { d = k; best = m; }
    }
    return best;
  }

  take(pos: THREE.Vector3): void {
    const m = this.nearest(pos);
    if (!m) return;
    if (this.held.length >= HOLD) { this.h.say('info', 'The probe is full: 3 loads at a time. Bring these into the cell first.'); return; }
    if (m.state === 'rider') {
      this.h.blood.empty(m.carrier);
      if (!this.told) { this.told = true; this.h.say('info', 'Look at that red blood cell: it turned darker when its oxygen left.'); }
    } else this.waits.push({ kind: m.kind, wait: 0.8 });
    m.state = 'held';
    this.held.push(m);
    this.h.sound.grab(this.held.length - 1);
    this.h.burst(m.g.position, LOOK[m.kind].glow, 12, 3);
    this.h.changed();
  }

  /** X: let the last one go; the stream takes it away. */
  drop(): void {
    const m = this.held.pop();
    if (!m) return;
    this.h.changed();
    this.fly(m, m.g.position.clone().add(new THREE.Vector3(5, 2, -1.5)), () => this.remove(m));
  }

  /** One load goes from the probe into the cell. */
  give(pos: THREE.Vector3): void {
    const m = this.held.shift();
    if (!m) return;
    this.h.changed();
    const waste = m.kind === 'co2' || m.kind === 'urea', full = m.kind === 'glucose' ? this.glucose >= 1 : m.kind === 'o2' && this.o2 >= O2_LOADS;
    if (waste || full) {
      // it is pushed out again, over the skin, back into the blood
      this.fly(m, new THREE.Vector3(m.g.position.x + 3.5, 0.6, BLOOD_Z), () => { this.h.burst(m.g.position, LOOK[m.kind].glow, 14); this.remove(m); });
      if (full) { this.h.say('info', m.kind === 'glucose' ? 'One glucose is enough for now, so the cell sent this one back. What is still missing?' : 'There is enough oxygen now, so the cell sent this one back. What is still missing?'); return; }
      this.wrong += 1;
      this.h.sound.wrong();
      this.h.burst(pos, '#ff8a5c', 20);
      if (m.kind === 'co2') this.h.say('wrong', 'The muscle sent it back. Carbon dioxide is a waste gas: the blood takes it to the lungs, and you breathe it out.', 'co2Lungs');
      else this.h.say('wrong', 'The muscle sent it back. Urea is a waste: the blood takes it to the kidneys, and they remove it.', 'ureaKidneys');
      this.h.changed();
      return;
    }
    const first = m.kind === 'glucose' || this.o2 === 0;
    const to = m.kind === 'glucose' ? GLUCOSE_SPOT : O2_SPOTS[this.o2];
    if (m.kind === 'glucose') this.glucose += 1; else this.o2 += 1;
    const n = this.glucose + this.o2, done = this.done;
    this.fly(m, to, () => {
      m.state = 'stored'; m.t = 0;
      this.h.burst(to, LOOK[m.kind].glow, 18);
      this.h.sound.give(n);
    });
    if (first && !done) {
      if (m.kind === 'glucose') this.h.say('good', 'Glucose! It comes from the food you ate. The plasma, the liquid part of the blood, carried it here.', 'plasmaCarries');
      else this.h.say('good', 'Oxygen! It came from the air you breathe in, on the red blood cells.', 'redOxygen');
    }
    this.h.changed();
  }

  /** The next job takes a stored load: it leaves this list. Null while it is still on its way. */
  handOver(kind: Load): THREE.Vector3 | null {
    const m = this.items.find((x) => x.kind === kind && x.state === 'stored');
    if (!m) return null;
    const at = m.g.position.clone(); this.remove(m); return at;
  }

  /** `speed` is the speed of the stream; `on` = job 1 is running, so the names can be read. */
  update(dt: number, time: number, speed: number, probe: THREE.Object3D, yaw: number, on: boolean): void {
    for (let i = this.waits.length - 1; i >= 0; i--) if ((this.waits[i].wait -= dt) <= 0) this.make(this.waits.splice(i, 1)[0].kind, 'stream');
    for (let i = 0; i < CARRIERS; i++) if (this.h.blood.isFull(i) && !this.items.some((m) => m.state === 'rider' && m.carrier === i)) this.make('o2', 'rider', 0, i);
    const pick = on ? this.nearest(probe.position) : null;
    for (const m of [...this.items]) {
      const p = m.g.position, s = m.seed + time, held = m.state === 'held';
      if (m.state === 'rider') { this.h.blood.seat(m.carrier, p); m.body.rotation.set(0, s * 0.5, 0); }
      else m.body.rotation.set(Math.sin(s * 0.7) * 0.5, s * 0.6, Math.cos(s * 0.5) * 0.4);
      if (m.state === 'stream') {
        p.x += speed * 0.5 * dt;
        if (p.x > END) { p.x -= END * 2; m.lane = BLOOD_Z + (Math.random() - 0.5) * 3.6; }
        p.z = m.lane + Math.sin(s * 0.6) * 0.5; p.y = 0.1 + Math.sin(s * 1.4) * 0.2;
      } else if (held) {
        const i = this.held.indexOf(m), lead = i ? this.held[i - 1].g.position : probe.position, gap = i ? 1.6 : 2;
        const v = this.tmp.copy(p).sub(lead);
        if (v.length() < 0.01) v.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        p.lerp(v.normalize().multiplyScalar(gap).add(lead), 1 - Math.exp(-13 * dt));
      } else if (m.state === 'flying') {
        m.t += dt / 0.6;
        const k = smooth(m.t);
        p.lerpVectors(m.from, m.to, k); p.y += Math.sin(k * Math.PI) * 1.6;
        if (m.t >= 1) { const then = m.then; m.then = null; then?.(); }
      } else if (m.state === 'stored') { p.y = 0.45 + Math.sin(s * 1.2) * 0.16; }
      // soft at both ends of the stream, a little bigger when Space would take it
      const end = m.state === 'stream' || m.state === 'rider' ? smooth((END - Math.abs(p.x)) / 4) : 1;
      m.g.scale.setScalar(damp(m.g.scale.x, Math.max(0.001, m.size * end * (m === pick ? 1.22 : held ? 0.84 : 1)), 9, dt));
      const d = Math.hypot(p.x - probe.position.x, p.z - probe.position.z), read = m.state === 'stored' ? d < 5 : on && (held ? false : d < 13);
      m.tag.material.opacity = damp(m.tag.material.opacity, read ? (m === pick ? 1 : 0.86) : 0, 6, dt);
      m.tag.visible = m.tag.material.opacity > 0.02;
      m.glow.material.opacity = damp(m.glow.material.opacity, m === pick ? 0.62 : m.state === 'rider' ? 0.16 : 0.28, 8, dt);
    }
  }

  dispose(): void {
    for (const g of this.shapes.values()) g.dispose();
    for (const t of this.tags.values()) { t.material.map?.dispose(); t.material.dispose(); }
    this.skin.dispose();
  }
}

/** The molecules' surface: colours from the points, and a little light of their own. */
export function shine(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * 0.42;'); };
  return m;
}
/** A ball-and-stick molecule as one shape, its colours in the points. */
export function bake(g: THREE.Group): THREE.BufferGeometry {
  const parts = g.children.map((c) => {
    const mesh = c as THREE.Mesh, geo = mesh.geometry.clone(), color = (mesh.material as THREE.MeshStandardMaterial).color, n = geo.attributes.position.count, rgb = new Float32Array(n * 3);
    mesh.updateMatrix(); geo.applyMatrix4(mesh.matrix);
    for (let i = 0; i < n; i++) color.toArray(rgb, i * 3);
    return geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  });
  const one = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return one;
}
