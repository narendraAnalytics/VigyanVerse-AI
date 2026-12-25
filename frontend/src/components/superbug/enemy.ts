// Superbug Survival, job 4 "Right medicine, right enemy": a plate with three samples from three people and one dose. A cold (viruses:
// nothing changes), a healthy person with leftover tablets (the ordinary ones die, the strong ones take over) and an infection
// the doctor has tested (most die, the white blood cells clear the rest). The samples change places in every game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bugHud, type SampleState } from '@/lib/superbug-store';
import { nameTag } from '../cell-rescue/world';
import type { Bug, Home } from './colony';
import type { MedicineJob } from './medicine';
import type { JobTools } from './odd';
import { GROUND, glass, jelly, makeRing } from './world';

type Kind = 'cold' | 'healthy' | 'infection';
const TEXT: Record<Kind, string> = {
  cold: 'Somebody with a cold: sneezing and a runny nose. In the lamp you see viruses, tiny balls with spikes (drawn much bigger than they are).',
  healthy: 'Somebody healthy: no fever, no pain, but some tablets left over from last time. In the lamp: ordinary bacteria, like in every body.',
  infection: 'Somebody with an infected cut. The doctor had it tested in the lab: too many bacteria, and almost none of them have pumps.',
};
const LINE = {
  start: 'A new plate: three samples from three people. But we have only ONE dose of the medicine. Look at all three first.',
  choose: 'You have seen all three. Which of them can this medicine really help? Fly there and press Space to give the dose.',
  again: 'That dose was wasted. The doctor gives us one more. Which of them can this medicine really help?',
};
const R = 9.4;
const COLOR: Record<SampleState, [number, number, number]> = { new: [0.55, 0.75, 0.72], seen: [0.25, 0.85, 0.75], out: [0.75, 0.16, 0.06], right: [0.35, 1.0, 0.3] };

interface Sample extends Home { name: string; kind: Kind; state: SampleState; ring: ReturnType<typeof makeRing> }
interface White { group: THREE.Group; prey: Bug | null; eaten: Bug[] }

export class EnemyJob {
  state: 'off' | 'rest' | 'swap' | 'look' | 'dose' | 'wrong' | 'clean' | 'done' = 'off';
  wrong = 0;
  private samples: Sample[] = [];
  private here: Sample | null = null;
  private dosed: Sample | null = null;
  private readonly plate = new THREE.Group();
  private viruses: THREE.InstancedMesh | null = null;
  private readonly ball: { x: number; y: number; z: number; way: number; s: number }[] = [];
  private readonly whites: White[] = [];
  private t0 = 0;
  private built = false;
  private readonly spot = new THREE.Vector3();
  private readonly mat = new THREE.Matrix4();
  private readonly turn = new THREE.Euler();
  private readonly quat = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();

  constructor(private readonly t: JobTools, private readonly med: MedicineJob, private readonly low: boolean, private readonly changed: () => void, private readonly finish: () => void) { this.plate.visible = false; t.scene.add(this.plate); }

  start(): void { this.state = 'rest'; this.t0 = 0; }
  get on(): boolean { return this.state !== 'off'; }
  get wide(): number { return this.state === 'rest' || this.state === 'swap' ? 1 : this.state === 'done' ? 0.2 : 0.36; }
  get locked(): boolean { return this.state !== 'look' && this.state !== 'dose' && this.state !== 'done'; }

  /** The arrow leads to a sample one has not seen, never to the right one. */
  goal(p: THREE.Vector3): THREE.Vector3 | null {
    if (this.state !== 'look' || this.here) return null;
    let best: Sample | null = null, d = 1e9; for (const s of this.samples) { const k = Math.hypot(s.x - p.x, s.z - p.z); if (s.state === 'new' && k < d) { d = k; best = s; } }
    return best ? this.spot.set(best.x, 0, best.z) : null;
  }
  private get allSeen(): boolean { return this.samples.every((s) => s.state !== 'new'); }

  prompt(p: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (this.state === 'rest' && this.t0 > 1) return { text: 'Go on', at: this.spot.copy(p) };
    const s = this.here; if (this.state !== 'look' || !s) return null;
    return s.state === 'new' ? { text: `Look at sample ${s.name}`, at: this.spot.copy(p) } : s.state === 'seen' && this.allSeen ? { text: `Give the dose to sample ${s.name}`, at: this.spot.copy(p) } : null;
  }

  act(): void {
    const { t, here: s } = this;
    if (this.state === 'rest') { if (this.t0 > 1) this.t0 = 99; return; }
    if (this.state !== 'look') return;
    if (!s) { t.sound.bump(); t.say('info', 'Fly over one of the three samples, then press Space.'); return; }
    if (s.state === 'new') {
      s.state = 'seen'; t.sound.grab(this.samples.filter((x) => x.state !== 'new').length - 1); this.show();
      if (this.allSeen) bugHud.set({ line: LINE.choose });
      return;
    }
    if (s.state === 'out') { t.sound.bump(); t.say('info', `Sample ${s.name} had a dose already, and it did not help. Choose another one.`); return; }
    if (!this.allSeen) { t.sound.bump(); t.say('info', 'Look at the other samples first. Then choose who gets the dose.'); return; }
    this.state = 'dose'; this.dosed = s; t.sound.dash(); bugHud.set({ line: `One dose for sample ${s.name}. Watch what the medicine does there!`, prompt: null });
    this.med.again(`One dose for sample ${s.name}. Watch what the medicine does there!`, () => this.result(s), s, R);
  }

  private result(s: Sample): void {
    const { t } = this, c = t.colony; this.t0 = 0;
    if (s.kind === 'infection') {
      this.state = 'clean'; s.state = 'right'; t.sound.step(); this.show();
      t.say('good', 'Right! The doctor had tested it: bacteria, and a medicine that works on them. The white blood cells of the body clear away the last few.');
      bugHud.set({ line: 'Most of them are dead. Now the body can do the rest by itself: here come the white blood cells!' });
      for (const b of c.bugs) if (b.home === s) b.mark = 1;
      for (let i = 0; i < 3; i++) this.whites.push(this.white(s, i));
      return;
    }
    this.state = 'wrong'; s.state = 'out'; this.wrong += 1; t.sound.wrong(); this.show(); this.changed();
    if (s.kind === 'cold') { t.say('wrong', 'Nothing has changed! A cold comes from viruses, and this medicine works only on bacteria.', 'noVirus'); return; }
    for (const b of c.bugs) if (b.home === s && !b.dead) { b.mark = 1; b.still = false; }
    c.growth = 1; c.strongGrow = true; c.haste = 2.8; c.room = 500;
    t.say('wrong', 'There was no infection to treat. The ordinary bacteria died, and now the few with pumps take over the free space. Never use leftover tablets.', 'neverShare');
  }

  private show(): void {
    for (const s of this.samples) s.ring.material.color.setRGB(...COLOR[s.state]);
    const h = this.here;
    bugHud.set({ samples: this.samples.map(({ name, state }) => ({ name, state })), sample: h && h.state !== 'new' ? { name: h.name, text: TEXT[h.kind] } : null });
  }

  update(dt: number, time: number, playing: boolean, probe: THREE.Vector3): void {
    if (this.state === 'off') return;
    const { t } = this, c = t.colony;
    if (playing) this.t0 += dt;
    if (this.state === 'rest' && this.t0 > 6.5) { this.state = 'swap'; this.t0 = 0; bugHud.set({ dark: true, prompt: null }); }
    if (this.state === 'swap') {
      if (!this.built && this.t0 > 0.55) { this.build(); probe.set(0, 0, 0); bugHud.set({ line: LINE.start, note: null, race: null }); this.show(); }
      if (this.t0 > 0.95) { this.state = 'look'; bugHud.set({ dark: false }); }
    }
    if (!this.built) return;
    if (this.state === 'look') {
      let h: Sample | null = null; for (const s of this.samples) if (Math.hypot(s.x - probe.x, s.z - probe.z) < R) h = s;
      if (h !== this.here) { this.here = h; this.show(); }
    }
    if (this.state === 'wrong' && this.t0 > 5.5) { this.state = 'look'; bugHud.set({ line: LINE.again }); }
    if (c.growth && c.strong > 34) c.growth = 0;
    if (c.fresh.length) t.sound.pop(c.strong);
    if (this.state === 'clean') this.hunt(dt, time);
    this.swarm(dt, time);
  }

  /* ---------------------------------------------------------------- the plate */

  private build(): void {
    this.built = true;
    const { t, low } = this, kinds: Kind[] = ['cold', 'healthy', 'infection'];
    for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const wall = new THREE.CylinderGeometry(R + 0.35, R + 0.2, 2.1, 72, 1, true), edge = new THREE.TorusGeometry(R + 0.35, 0.09, 8, 96), g1 = glass(1.1), g2 = glass(2.6);
    [150, 270, 30].forEach((deg, i) => {
      const a = (deg * Math.PI) / 180, x = Math.cos(a) * 14, z = Math.sin(a) * 14, name = 'ABC'[i], ring = makeRing('#ffffff', R - 0.05, R + 0.14, 0.55);
      const side = new THREE.Mesh(wall, g1), top = new THREE.Mesh(edge, g2), tag = nameTag(name, '#eafffbf5', '#06383a', 2.1);
      side.position.set(x, GROUND + 1.05, z); top.position.set(x, GROUND + 2.1, z); top.rotation.x = Math.PI / 2; ring.position.set(x, GROUND + 0.3, z); ring.visible = true;
      tag.material.color.setScalar(0.72); tag.position.set(x, 2, z - R + 0.6); side.renderOrder = top.renderOrder = 6;
      this.plate.add(side, top, ring, tag); this.samples.push({ x, z, r: R - 0.5, name, kind: kinds[i], state: 'new', ring });
    });
    const at = (k: Kind) => this.samples.find((s) => s.kind === k)!;
    t.colony.plate([{ home: at('infection'), ordinary: low ? 46 : 66, strong: 5 }, { home: at('healthy'), ordinary: low ? 24 : 32, strong: 3 }]);
    this.fillCold(at('cold')); this.plate.visible = true;
  }

  /** Cells of the body, and the viruses round them. */
  private fillCold(s: Sample): void {
    const parts: THREE.BufferGeometry[] = [new THREE.IcosahedronGeometry(0.3, 2)], up = new THREE.Vector3(0, 1, 0), golden = Math.PI * (3 - Math.sqrt(5)), n = 16;
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), v = new THREE.Vector3(Math.cos(i * golden) * q, y, Math.sin(i * golden) * q), turn = new THREE.Quaternion().setFromUnitVectors(up, v);
      parts.push(new THREE.CylinderGeometry(0.022, 0.03, 0.17, 5).translate(0, 0.37, 0).applyQuaternion(turn).toNonIndexed(), new THREE.IcosahedronGeometry(0.062, 0).translate(0, 0.47, 0).applyQuaternion(turn));
    }
    const count = this.low ? 38 : 64, m = (this.viruses = new THREE.InstancedMesh(mergeGeometries(parts), jelly([1.0, 0.36, 0.52], [0.24, 0.035, 0.085], 0, 1), count));
    m.frustumCulled = false; m.renderOrder = 4;
    for (let i = 0; i < count; i++) { const a = i * golden, q = Math.sqrt((i + 0.5) / count) * (R - 1.4); this.ball.push({ x: s.x + Math.cos(a) * q, y: Math.random() * 0.9 - 0.1, z: s.z + Math.sin(a) * q, way: Math.random() * 6.28, s: 0.85 + Math.random() * 0.45 }); }
    const cell = new THREE.SphereGeometry(1, 40, 24), skin = jelly([0.16, 0.34, 0.46], [0.014, 0.042, 0.062], 0.12, 0.5), core = jelly([0.55, 0.5, 1.0], [0.06, 0.05, 0.16], 0.05, 0.9);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + 0.4, q = i ? 5.4 : 0.6, body = new THREE.Mesh(cell, skin), nucleus = new THREE.Mesh(cell, core), k = 1.7 + (i % 3) * 0.25;
      body.scale.set(k, 0.55, k * 0.9); body.position.set(s.x + Math.cos(a) * q, -0.55, s.z + Math.sin(a) * q); nucleus.scale.set(0.55, 0.32, 0.5); nucleus.position.copy(body.position); nucleus.position.x += 0.2; body.renderOrder = 3; nucleus.renderOrder = 2;
      this.plate.add(nucleus, body);
    }
    this.plate.add(m);
  }

  private swarm(dt: number, time: number): void {
    const s = this.samples.find((x) => x.kind === 'cold'), m = this.viruses; if (!s || !m) return;
    this.ball.forEach((b, i) => {
      // viruses cannot swim: they only drift and tremble
      b.way += Math.sin(time * 0.7 + i * 2.3) * dt * 1.6; b.x += Math.cos(b.way) * 0.32 * dt; b.z += Math.sin(b.way) * 0.32 * dt;
      const dx = b.x - s.x, dz = b.z - s.z, d = Math.hypot(dx, dz); if (d > s.r - 0.4) { b.x -= dx * dt * 0.4; b.z -= dz * dt * 0.4; b.way = Math.atan2(-dz, -dx); }
      this.quat.setFromEuler(this.turn.set(time * 0.3 + i, time * 0.22 + i * 1.7, 0));
      m.setMatrixAt(i, this.mat.compose(this.spot.set(b.x, b.y + Math.sin(time * 1.4 + i) * 0.09, b.z), this.quat, this.size.setScalar(b.s)));
    });
    m.instanceMatrix.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- the white blood cells */

  private white(s: Sample, i: number): White {
    const group = new THREE.Group(), a = i * 2.094 + 0.5, body = new THREE.Mesh(new THREE.SphereGeometry(1.5, 48, 32), jelly([0.62, 0.72, 0.78], [0.07, 0.10, 0.13], 0.3, 0.6)), core = jelly([0.75, 0.5, 1.1], [0.2, 0.08, 0.34], 0.06, 0.95);
    for (let k = 0; k < 3; k++) { const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), core); lobe.position.set(Math.cos(k * 2.1) * 0.46, 0, Math.sin(k * 2.1) * 0.42); lobe.renderOrder = 4; group.add(lobe); }
    body.scale.y = 0.72; body.renderOrder = 5; group.add(body); group.position.set(s.x + Math.cos(a) * (R - 1.6), 0.1, s.z + Math.sin(a) * (R - 1.6)); group.scale.setScalar(0.01); this.t.scene.add(group);
    return { group, prey: null, eaten: [] };
  }
  private hunt(dt: number, time: number): void {
    const s = this.dosed!, left = this.t.colony.bugs.filter((b) => b.home === s && !b.dead && !b.lift);
    for (const w of this.whites) {
      const p = w.group.position; w.group.scale.setScalar(THREE.MathUtils.damp(w.group.scale.x, 1, 2.4, dt)); w.group.rotation.y = Math.sin(time * 0.6) * 0.5;
      if (!w.prey || w.prey.lift || w.prey.dead) { w.prey = null; let d = 1e9; for (const b of left) { const k = Math.hypot(b.x - p.x, b.z - p.z); if (k < d && !this.whites.some((o) => o.prey === b)) { d = k; w.prey = b; } } }
      const b = w.prey;
      if (b && this.t0 > 1.2) {
        const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz) || 1, go = Math.min(d, 4.2 * dt); p.x += (dx / d) * go; p.z += (dz / d) * go;
        if (d < 1.5) { b.lift = 0.001; w.eaten.push(b); w.prey = null; this.t.sound.give(this.whites.reduce((n, o) => n + o.eaten.length, 0)); this.t.burst(this.spot.set(b.x, 0.5, b.z), '#dff6ff', 10, 3); }
      }
      for (const e of w.eaten) { e.lift = Math.min(1, e.lift + dt / 0.9); const k = Math.min(1, dt * 7); e.x += (p.x - e.x) * k; e.z += (p.z - e.z) * k; }
    }
    if (this.t0 > 3 && !left.length && !this.t.colony.bugs.some((b) => b.home === s && b.lift && b.lift < 1)) { this.state = 'done'; this.here = null; bugHud.set({ sample: null }); this.finish(); }
  }
}
