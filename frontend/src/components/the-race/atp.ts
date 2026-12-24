// The race, job 4 "Charge the ATP": ADP and phosphate float in the cell. Both must be on board at the mitochondrion: its energy joins
// them into ATP (NCERT Ch 5: respiration's energy makes ATP from ADP and inorganic phosphate). One part alone cannot hold the
// energy, and the fibres do not move for an uncharged ADP. The charged ATP waits beside the mitochondrion for job 5. Three are
// made here; the game never says how many a real cell gets from one glucose.
import * as THREE from 'three';
import { ATP_LOADS, type Cargo } from '@/lib/race-store';
import type { FactId } from '@/lib/cell-rescue-store';
import { ATP_END, makeAdenosine, makePhosphate, nameTag } from '../cell-rescue/world';
import { HOLD, bake, shine, smooth } from './blood';
import type { MitoJob } from './mito';

type Kind = 'adp' | 'phosphate' | 'atp';
interface Item {
  kind: Kind; state: 'off' | 'free' | 'held' | 'fly' | 'charge' | 'out';
  g: THREE.Group; body: THREE.Mesh; glow: THREE.Sprite; tag: THREE.Sprite; seed: number; t: number; home: THREE.Vector3; from: THREE.Vector3;
}
const LOOK: Record<Kind, { name: string; say: string; paper: string; ink: string; glow: string; size: number; spots: [number, number][] }> = {
  adp: { name: 'ADP', say: 'ADP', paper: '#d9e4ff', ink: '#1d2f66', glow: '#86a4ff', size: 0.8, spots: [[-3.4, -4.4], [-7.6, -0.8], [2, -5.2]] },
  phosphate: { name: 'Phosphate', say: 'phosphate', paper: '#ffe0b0', ink: '#5a2f0c', glow: '#ffab4a', size: 0.9, spots: [[-0.6, -1.7], [-7, -5.3], [-10.6, 2]] },
  atp: { name: 'ATP', say: 'ATP', paper: '#ffe98a', ink: '#4d3200', glow: '#ffd23e', size: 0.8, spots: [[11.6, 5.4], [15, 4.4], [11.2, 7.8]] },
};
export const FIBRE_SPOT = new THREE.Vector3(-4.4, 0, 5);
const SNAP = 1.45, LAST = 2.35, SPARKS = 14;

export interface AtpHost {
  scene: THREE.Scene; glowMap: THREE.Texture; mito: MitoJob;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  sound: { grab: (n: number) => void; give: (n: number) => void; wrong: () => void; dash: () => void };
  /** take the old note away: the new bond must be free to see */
  quiet: () => void;
  changed: () => void;
  done: () => void;
}

export class AtpJob {
  wrong = 0;
  charged = 0;
  private readonly h: AtpHost;
  private readonly items: Item[] = [];
  private readonly held: Item[] = [];
  private readonly sparks: THREE.Sprite[] = [];
  private readonly rings: { ring: THREE.Mesh; tag: THREE.Sprite; size: number }[];
  private readonly tmp = new THREE.Vector3();
  private readonly dock = new THREE.Vector3();
  private on = false;
  /** seconds since the start of this charging, or -1 */
  private t = -1;
  private pair: Item[] = [];
  private wait = 0;
  private shake = 0;

  constructor(h: AtpHost) {
    this.h = h;
    const skin = shine();
    for (const kind of Object.keys(LOOK) as Kind[]) {
      const look = LOOK[kind], geo = bake(kind === 'phosphate' ? makePhosphate() : makeAdenosine(kind === 'atp' ? 3 : 2)), proto = nameTag(look.name, look.paper, look.ink, 0.76);
      look.spots.forEach(([x, z], i) => {
        const g = new THREE.Group(), body = new THREE.Mesh(geo, skin), tag = i ? new THREE.Sprite(proto.material.clone()) : proto;
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: h.glowMap, color: look.glow, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.scale.setScalar(kind === 'phosphate' ? 3.6 : 5.2);
        tag.scale.copy(proto.scale); tag.renderOrder = proto.renderOrder; tag.position.y = 1.4; tag.material.opacity = 0;
        g.add(body, glow, tag); g.visible = false; g.scale.setScalar(0.001); h.scene.add(g);
        this.items.push({ kind, state: 'off', g, body, glow, tag, seed: i * 2.1 + kind.length, t: 0, home: new THREE.Vector3(x, 0.5, z), from: new THREE.Vector3() });
      });
    }
    // the energy on its way from the folds into the new bond
    for (let i = 0; i < SPARKS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: h.glowMap, color: '#ffe27a', transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(1.1); s.renderOrder = 8; s.visible = false; this.sparks.push(s); h.scene.add(s);
    }
    // two places to try, both with the same ring
    this.rings = ([['Mitochondrion', 2.15], ['Protein fibres', 1.3]] as const).map(([name, size]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.84, 2, 64), new THREE.MeshBasicMaterial({ color: '#ffc95e', transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 6;
      const tag = nameTag(name, '#fff3dc', '#45141d', 0.92);
      ring.visible = tag.visible = false; h.scene.add(ring, tag);
      return { ring, tag, size };
    });
  }

  start(): void { this.on = true; this.h.mito.names = false; for (const m of this.items) if (m.kind !== 'atp') { m.state = 'free'; m.g.position.copy(m.home); m.g.visible = true; } }
  /** Job 5 takes the charged ATP, and the parts they fall into again (ADP, phosphate, ADP, ...). */
  giveAway(): { atp: Item[]; parts: Item[] } {
    const of = (k: Kind) => this.items.filter((m) => m.kind === k), atp = of('atp'), p = of('phosphate');
    for (const m of atp) m.state = 'off';
    return { atp, parts: of('adp').flatMap((m, i) => [m, p[i]]) };
  }
  get running(): boolean { return this.t >= 0; }
  get carrying(): boolean { return this.on && this.held.length > 0; }
  get cargo(): Cargo[] { return this.held.map((m) => m.kind as Cargo); }

  private atFibres(pos: THREE.Vector3): boolean { return Math.hypot(pos.x - FIBRE_SPOT.x, pos.z - FIBRE_SPOT.z) < 2.7; }
  private nearest(pos: THREE.Vector3, reach = 2.7): Item | null {
    let best: Item | null = null, d = reach;
    for (const m of this.items) if (m.state === 'free') { const k = Math.hypot(m.g.position.x - pos.x, m.g.position.z - pos.z); if (k < d) { d = k; best = m; } }
    return best;
  }
  /** The arrow: to the nearest part, whichever it is. With a part on board the student decides, until the first ATP is made. */
  goal(pos: THREE.Vector3, hero: THREE.Vector3): THREE.Vector3 | null {
    if (!this.on || this.running) return null;
    if (this.held.length) return this.charged && this.pairOn() && !this.h.mito.atMito(pos) ? hero : null;
    const m = this.nearest(pos, 99);
    return m && m.home.distanceTo(pos) > 3.4 ? m.home : null;
  }
  private pairOn(): [Item, Item] | null { const a = this.held.find((m) => m.kind === 'adp'), p = this.held.find((m) => m.kind === 'phosphate'); return a && p ? [a, p] : null; }

  prompt(pos: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (!this.on || this.running) return null;
    if (this.held.length && this.h.mito.atMito(pos)) return { text: 'Charge what you carry', at: pos };
    const m = this.nearest(pos);
    if (m) return { text: this.held.length >= HOLD ? 'Full: use these first' : `Take ${LOOK[m.kind].say}`, at: m.g.position };
    return this.held.length && this.atFibres(pos) ? { text: `Give ${LOOK[this.held[0].kind].say} to the fibres`, at: pos } : null;
  }

  act(pos: THREE.Vector3): void {
    if (!this.on || this.running || this.wait > 0) return;
    if (this.held.length && this.h.mito.atMito(pos)) { this.charge(); return; }
    const m = this.nearest(pos);
    if (m) {
      if (this.held.length >= HOLD) { this.h.say('info', 'The probe is full: 3 loads at a time. Use these first, or press X to drop one.'); return; }
      m.state = 'held'; this.held.push(m);
      this.h.sound.grab(this.held.length - 1); this.h.burst(m.g.position, LOOK[m.kind].glow, 12, 3); this.h.changed();
    } else if (this.held.length && this.atFibres(pos)) {
      this.miss(FIBRE_SPOT, '#a08a90');
      if (this.held[0].kind === 'adp') this.h.say('wrong', 'The fibres did not move. ADP is like an empty battery. It must be charged first, and then it is called ATP.', 'atpMuscle');
      else this.h.say('wrong', 'The fibres did not move. A phosphate alone brings them no energy. They need ATP.', 'atpMuscle');
    }
  }
  private miss(at: THREE.Vector3, color: string): void { this.wrong += 1; this.wait = 0.9; this.shake = 1; this.h.sound.wrong(); this.h.burst(this.tmp.copy(at).setY(1), color, 26, 4); this.h.changed(); }

  private charge(): void {
    const pair = this.pairOn();
    if (!pair) {
      this.miss(this.held[0].g.position, '#ffd35e'); // the energy sprays past
      if (this.held[0].kind === 'adp') this.h.say('wrong', 'The energy slipped away. ADP alone cannot hold it: one more part must join. What else floats in the cell?', 'atpMake');
      else this.h.say('wrong', 'The energy slipped away. A phosphate alone cannot hold it: it must join something bigger. What else floats in the cell?', 'atpMake');
      return;
    }
    this.pair = pair; this.t = 0;
    for (const m of pair) { this.held.splice(this.held.indexOf(m), 1); m.state = 'charge'; m.from.copy(m.g.position); }
    this.h.sound.dash(); this.h.quiet(); this.h.changed();
  }
  /** X: the last part floats back to where it was. */
  drop(): void {
    const m = this.held.pop();
    if (m) { m.state = 'fly'; m.t = 0; m.from.copy(m.g.position); this.h.changed(); }
  }

  update(dt: number, time: number, hero: THREE.Object3D, probe: THREE.Object3D, yaw: number, playing: boolean): void {
    if (!this.on) return;
    this.wait = Math.max(0, this.wait - dt); this.shake = Math.max(0, this.shake - dt * 1.7);
    this.dock.set(hero.position.x - 0.7, 1.5, hero.position.z);
    if (this.running) this.runCharge(dt, hero);
    const pick = playing && !this.running && !(this.held.length && this.h.mito.atMito(probe.position)) ? this.nearest(probe.position) : null;
    for (const m of this.items) if (m.state !== 'off') this.move(m, dt, time, probe, yaw, pick);

    this.rings.forEach(({ ring, tag, size }, i) => {
      const m = ring.material as THREE.MeshBasicMaterial, at = i ? FIBRE_SPOT : hero.position;
      m.opacity = THREE.MathUtils.damp(m.opacity, this.held.length && playing && !this.running ? 0.85 : 0, 6, dt); tag.material.opacity = Math.min(1, m.opacity * 1.2);
      ring.visible = tag.visible = m.opacity > 0.02;
      ring.position.set(at.x, 0.3, at.z); ring.scale.setScalar(size * (1 + 0.04 * Math.sin(time * 4)));
      tag.position.set(at.x, i ? 0.9 : 3, at.z - (i ? 1.9 : 0));
    });
  }

  private runCharge(dt: number, hero: THREE.Object3D): void {
    const was = this.t, [adp, phosphate] = this.pair, atp = this.items.filter((m) => m.kind === 'atp')[this.charged];
    this.t += dt;
    const come = smooth(this.t / 0.55), shut = smooth((this.t - 1.1) / (SNAP - 1.1)), end = ATP_END * LOOK.adp.size;
    adp.g.position.lerpVectors(adp.from, this.dock, come);
    phosphate.g.position.lerpVectors(phosphate.from, this.tmp.copy(this.dock).setX(this.dock.x + THREE.MathUtils.lerp(end + 1.7, end, shut)), come);
    // out of the folds, one after the other, into the gap between the two
    this.sparks.forEach((s, i) => {
      const k = (this.t - 0.45 - (i / SPARKS) * 0.55) / 0.45, a = ((i * 0.618) % 1) * 2 - 1;
      s.visible = k > 0 && k < 1 && this.t < SNAP;
      if (!s.visible) return;
      this.tmp.set(hero.position.x + a * 2.7, 0.1, hero.position.z + a * 0.9 + (i % 2 ? 0.7 : -0.7));
      s.position.set(this.dock.x + end + 0.6, this.dock.y, this.dock.z).lerp(this.tmp, 1 - smooth(k)); s.position.y += Math.sin(k * Math.PI) * 0.7;
      s.material.opacity = Math.sin(k * Math.PI);
    });
    if (was < SNAP && this.t >= SNAP) {
      for (const m of this.pair) { m.state = 'off'; m.g.visible = false; }
      atp.state = 'charge'; atp.g.visible = true; atp.g.position.copy(this.dock); atp.g.scale.setScalar(LOOK.atp.size * 1.35);
      this.h.burst(this.tmp.copy(this.dock).setX(this.dock.x + end), '#ffe08a', 44, 7);
      this.h.sound.give(2 + this.charged); this.h.mito.spend((this.charged + 1) / ATP_LOADS);
    }
    if (this.t < LAST) return;
    this.t = -1; this.charged += 1; this.pair = [];
    for (const s of this.sparks) s.visible = false;
    atp.state = 'fly'; atp.t = 0; atp.from.copy(atp.g.position);
    this.h.changed();
    if (this.charged >= ATP_LOADS) { this.h.mito.names = true; this.h.done(); }
    else if (this.charged === 1) this.h.say('good', 'Charged! The energy joined the phosphate to the ADP. Now it is ATP, and it carries that energy to where it is needed.', 'atpMake');
  }

  private move(m: Item, dt: number, time: number, probe: THREE.Object3D, yaw: number, pick: Item | null): void {
    const p = m.g.position, s = m.seed + time, look = LOOK[m.kind];
    let size = look.size, name = 0;
    if (m.state === 'charge') { m.body.rotation.set(0, 0, 0); name = 1; } // flat, so that the new bond can be seen
    else m.body.rotation.set(Math.sin(s * 0.7) * 0.25, Math.sin(s * 0.4) * 0.5, Math.cos(s * 0.5) * 0.15);
    if (m.state === 'free' || m.state === 'out') {
      p.set(m.home.x, 0.5 + Math.sin(s * 1.3) * 0.15, m.home.z);
      if (m === pick) size *= 1.2;
      name = m === pick ? 1 : Math.hypot(p.x - probe.position.x, p.z - probe.position.z) < 14 ? 0.86 : 0;
    } else if (m.state === 'held') {
      const i = this.held.indexOf(m), lead = i ? this.held[i - 1].g.position : probe.position, v = this.tmp.copy(p).sub(lead);
      if (v.length() < 0.01) v.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      p.lerp(v.normalize().multiplyScalar(i ? 1.8 : 2.2).add(lead), 1 - Math.exp(-13 * dt)); size *= 0.84;
      if (i === 0) m.body.rotation.z += Math.sin(time * 40) * this.shake * 0.3;
    } else if (m.state === 'fly') {
      m.t += dt / (m.kind === 'atp' ? 0.9 : 0.6);
      const k = smooth(m.t);
      p.lerpVectors(m.from, m.home, k); p.y += Math.sin(k * Math.PI) * 1.4; name = 0.86;
      if (m.t >= 1) m.state = m.kind === 'atp' ? 'out' : 'free';
    }
    m.g.scale.setScalar(Math.max(0.001, THREE.MathUtils.damp(m.g.scale.x, size, m.state === 'charge' ? 5 : 9, dt)));
    const tm = m.tag.material, gm = m.glow.material;
    tm.opacity = THREE.MathUtils.damp(tm.opacity, name, 7, dt); m.tag.visible = tm.opacity > 0.02;
    gm.opacity = THREE.MathUtils.damp(gm.opacity, m.kind === 'atp' ? 0.62 + 0.14 * Math.sin(s * 3) : m === pick ? 0.6 : 0.26, 8, dt);
  }
}
