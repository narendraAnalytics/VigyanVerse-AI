// Oxygen Zero, job 2 "Switch on the splitter" (NCERT Ch 1 Activity 1.7 + Ch 2 Activity 2.8): join the 6 V battery to the two carbon
// rods, switch on, see that pure water hardly conducts, and choose what makes ions in it. engine.ts flies the pod and draws the prompt
// and the arrow; this file knows what can be done where.
import * as THREE from 'three';
import type { FactId } from '@/lib/cell-rescue-store';
import { oxygenHud } from '@/lib/oxygen-store';
import type { Sound } from '../cell-rescue/sound';
import { Bubbles, Cable, MINUS, PLUS, makeBattery, makeBottle, makePlug, type Battery } from './circuit';
import { DRUM, SOCKETS, type Station } from './world';

const BATTERY = new THREE.Vector3(-8.6, 0, 2.1);
/** Where the pod stands to pour. */
export const FILL = new THREE.Vector3(DRUM.x, 0, DRUM.z + 1.5);
/** The bottles hang in one row; which bottle hangs where is new in every game. */
const RACK = new THREE.Vector3(2.6, 0, 3.4);
/** How far a cable reaches. */
const REACH = 12;

const LINES = {
  cables: 'The ice melted, and the water is in the splitter. Take the two cables from the battery and join one to each carbon rod.',
  switch: 'Both rods are joined to the battery. Fly to the battery and switch it on.',
  test: 'The switch is on. Watch the lamp: it glows when current flows.',
  mix: 'The lamp is dark, so no current flows. Choose something to mix into the water, and pour it into the splitter.',
  on: 'The lamp glows! Current flows through the water, and gas bubbles grow on both rods.',
};
const BOTTLES: { id: Mix; name: string; liquid: string }[] = [
  { id: 'acid', name: 'Dilute acid', liquid: '#f3e27a' },
  { id: 'glucose', name: 'Glucose', liquid: '#f4c9a0' },
  { id: 'alcohol', name: 'Alcohol', liquid: '#cfe3f7' },
];

type Mix = 'acid' | 'glucose' | 'alcohol';
type Stage = 'arrive' | 'cables' | 'switch' | 'test' | 'mix' | 'pour' | 'on';
interface Item { kind: 'plug' | 'bottle'; id: '+' | '-' | Mix; g: THREE.Group; home: THREE.Vector3; goal: THREE.Vector3 | null; state: 'home' | 'held' | 'set' | 'gone'; cable: Cable | null; seated: boolean }
/** What Space would do here. */
export interface Deed { text: string; at: THREE.Vector3; run: () => void; /** needs a fresh press: a held Space does not do it */ tap?: boolean }

export interface PowerTools {
  scene: THREE.Scene; station: Station; sound: Sound; glowMap: THREE.Texture; low: boolean;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId, seconds?: number) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed: number) => void;
  done: () => void;
}

const { clamp, damp } = THREE.MathUtils;
const smooth = (t: number) => t * t * (3 - 2 * t);
const BACK = new THREE.Vector3(0, 0, 1);

export class PowerJob {
  /** The job is done: the clock stops. */
  finished = false;
  get still(): boolean { return this.finished; }
  /** Left and right socket: which cable is in it. The rod joined to + will give the oxygen. */
  readonly joined: ('+' | '-' | null)[] = [null, null];
  private readonly o: PowerTools;
  private readonly battery: Battery;
  private readonly items: Item[] = [];
  private readonly wall: [number, number, number] = [BATTERY.x, BATTERY.z, 0];
  private stage: Stage = 'arrive';
  private t = 0;
  private hand: Item | null = null;
  private poured: Item | null = null;
  private bubbles: Bubbles | null = null;
  private glow = 0;
  private told = false;
  private leftHome = false;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly da = new THREE.Vector3();
  private readonly db = new THREE.Vector3();

  constructor(o: PowerTools) {
    this.o = o;
    this.battery = makeBattery(o.glowMap);
    o.scene.add(this.battery.group); o.station.solid.push(this.wall);
    for (const id of ['+', '-'] as const) {
      const g = makePlug(id), cable = new Cable(id === '+' ? PLUS : MINUS);
      o.scene.add(g, cable.mesh);
      this.items.push({ kind: 'plug', id, g, cable, home: new THREE.Vector3(BATTERY.x + (id === '+' ? -2.1 : 2.1), 0, BATTERY.z - 1.3), goal: null, state: 'home', seated: false });
    }
    this.place(0);
    oxygenHud.set({ step: 'power', line: LINES.cables, prompt: null, note: null });
    o.sound.step();
  }

  private go(stage: Stage): void { this.stage = stage; this.t = 0; if (stage !== 'arrive' && stage !== 'pour') oxygenHud.set({ line: LINES[stage] }); }

  /** The battery comes from behind the station, over the big room. */
  private place(k: number): void {
    const e = smooth(k), at = this.battery.group.position.set(-3.5, 5, -13).lerp(BATTERY, e);
    at.y += Math.sin(e * Math.PI) * 1.5; this.battery.group.rotation.set((1 - e) * 1.4, (1 - e) * 2.4, 0);
    this.wall[2] = clamp((k - 0.75) * 4, 0, 1) * 1.35; // pushes the pod aside softly
  }

  /* ---------------------------------------------------------------- what can be done here */

  deed(pos: THREE.Vector3): Deed | null {
    const near = (list: { at: THREE.Vector3; run: () => void; text: string }[], reach: number): Deed | null => {
      let best: Deed | null = null, d = reach;
      for (const x of list) { const k = Math.hypot(x.at.x - pos.x, x.at.z - pos.z); if (k < d) { d = k; best = x; } }
      return best;
    };
    const { hand, stage } = this;
    if (stage === 'cables') {
      if (hand) return near(SOCKETS.flatMap((at, i) => (this.joined[i] ? [] : [{ at, text: 'Join it to this rod', run: () => this.join(hand, i) }])), 3.3);
      return near(this.items.filter((i) => i.kind === 'plug' && i.state === 'home').map((i) => ({ at: i.g.position, text: i.id === '+' ? 'Take the + cable' : 'Take the \u2212 cable', run: () => this.take(i) })), 2.9);
    }
    if (stage === 'switch') return near([{ at: BATTERY, text: 'Switch on', run: () => { this.o.sound.bump(); this.o.sound.tick(); this.go('test'); } }], 3.6);
    if (stage === 'mix') {
      if (hand) return near([{ at: FILL, text: 'Pour it in', run: () => this.pour(hand) }], 3.6);
      return near(this.items.filter((i) => i.kind === 'bottle' && i.state === 'home').map((i) => ({ at: i.g.position, text: `Take the ${BOTTLES.find((x) => x.id === i.id)!.name.toLowerCase()}`, run: () => this.take(i) })), 2.9);
    }
    return null;
  }

  private take(i: Item): void {
    i.state = 'held'; this.hand = i; this.o.sound.grab(0); this.o.burst(i.g.position, '#ffe0a0', 10, 2.5);
    oxygenHud.set({ hold: i.id });
  }

  /** X: the cable rolls back to the battery, a bottle goes back to its place. */
  drop(): void { if (!this.hand) return; this.hand.state = 'home'; this.hand = null; oxygenHud.set({ hold: null }); }

  private join(i: Item, side: number): void {
    i.state = 'set'; i.goal = SOCKETS[side].clone().setZ(SOCKETS[side].z + 0.3); this.hand = null; this.joined[side] = i.id as '+' | '-';
    const n = this.joined.filter(Boolean).length;
    oxygenHud.set({ hold: null, cables: n });
    if (n === 1) this.o.say('good', 'One rod is joined. Current needs a full path, so the other rod needs its cable too.', 'rodsBattery');
    else this.go('switch');
  }

  private pour(i: Item): void {
    i.g.getObjectByName('tag')!.visible = false;
    i.state = 'set'; i.goal = new THREE.Vector3(DRUM.x, 2.5, DRUM.z + 0.9); this.hand = null; this.poured = i;
    oxygenHud.set({ hold: null, note: null }); this.go('pour');
  }

  private test(): void {
    this.o.say('info', 'Nothing! Pure water hardly lets current through: it has almost no ions to carry it.', 'pureWater', 9);
    [...BOTTLES].sort(() => Math.random() - 0.5).forEach((b, n) => {
      const g = makeBottle(b.name, b.liquid, this.o.glowMap), home = new THREE.Vector3(RACK.x + (n - 1) * 3.3, 0, RACK.z);
      g.position.set(home.x, 1.5, -7.5); g.scale.setScalar(0.3); this.o.scene.add(g);
      this.items.push({ kind: 'bottle', id: b.id, g, cable: null, home, goal: null, state: 'home', seated: true });
    });
    this.go('mix');
  }

  private result(i: Item): void {
    i.state = 'gone'; i.g.visible = false; this.poured = null;
    if (i.id !== 'acid') {
      this.o.sound.wrong();
      oxygenHud.set({ wrong: oxygenHud.get().wrong + 1 });
      this.o.say('wrong', `${i.id === 'glucose' ? 'Glucose' : 'Alcohol'} mixes with water but makes no ions. No ions, no current: the lamp stays dark.`, 'noIons', 9);
      this.go('mix');
      return;
    }
    this.go('on'); this.finished = true;
    this.o.sound.win(); this.o.burst(this.a.copy(BATTERY).setY(1.2), '#ffd27a', 40, 6);
    this.o.say('good', 'The acid makes ions in the water, and the ions carry the current. The splitter is on!', 'acidIons', 12);
    oxygenHud.set({ current: true, prompt: null });
    for (const x of this.items) if (x.kind === 'bottle') x.state = 'gone';
    this.bubbles = new Bubbles(this.joined[0] === '-' ? -1 : 1, this.o.low);
    this.o.station.drum.add(this.bubbles.mesh);
  }

  /** Job 3 plays inside the water: the circuit is out of sight. */
  show(on: boolean): void { this.battery.group.visible = on; for (const i of this.items) if (i.cable) i.g.visible = i.cable.mesh.visible = on; else i.g.visible = false; }

  /* ---------------------------------------------------------------- where the arrow points */

  /** `ring` = the size of the ring of light; 0 at the bottles: the arrow must not choose for the student. */
  goal(pos: THREE.Vector3): { at: THREE.Vector3; ring: number } | null {
    const nearest = (list: THREE.Vector3[]) => [...list].sort((p, q) => p.distanceTo(pos) - q.distanceTo(pos))[0];
    if (this.stage === 'cables') {
      const at = nearest(this.hand ? SOCKETS.filter((_, i) => !this.joined[i]) : this.items.filter((i) => i.state === 'home').map((i) => i.home));
      return at ? { at, ring: 0.5 } : null;
    }
    if (this.stage === 'switch') return { at: BATTERY, ring: 1.25 };
    if (this.stage === 'mix') return this.hand ? { at: FILL, ring: 1.1 } : { at: RACK, ring: 0 };
    return null;
  }

  /* ---------------------------------------------------------------- one frame */

  update(dt: number, time: number, pos: THREE.Vector3, vel: THREE.Vector3, yaw: number): void {
    this.t += dt;
    if (this.stage === 'arrive') { this.place(Math.min(1, this.t / 2.4)); if (this.t >= 2.4) this.go('cables'); }
    if (this.stage === 'test' && this.t > 1.7) this.test();
    if (this.stage === 'on' && this.t > 6 && !this.told) { this.told = true; this.o.done(); }

    const bat = this.battery.group;
    if (this.stage !== 'arrive') bat.position.y = Math.sin(time * 0.8) * 0.08;
    const switched = this.stage !== 'arrive' && this.stage !== 'cables' && this.stage !== 'switch';
    this.battery.lever.rotation.z = damp(this.battery.lever.rotation.z, switched ? -0.7 : 0.7, 14, dt);
    this.glow = damp(this.glow, this.stage === 'on' ? 1 : 0, 2.2, dt);
    this.battery.light(this.glow * (0.94 + 0.06 * Math.sin(time * 9)));
    this.o.station.rods.forEach((r) => { r.emissive.set('#58c8ff'); r.emissiveIntensity = this.glow * 0.7; });
    this.bubbles?.update(dt, this.glow);

    // a cable is only so long
    if (this.hand?.cable) {
      const far = Math.hypot(pos.x - BATTERY.x, pos.z - BATTERY.z);
      if (far > REACH) {
        this.a.set(BATTERY.x - pos.x, 0, BATTERY.z - pos.z).divideScalar(far);
        vel.addScaledVector(this.a, (far - REACH) * 14 * dt);
        if (!this.leftHome) { this.leftHome = true; this.o.say('info', 'The cable ends here. The carbon rods are in the splitter, near the battery.'); }
      }
    }
    for (const i of this.items) this.move(i, dt, time, pos, yaw);
  }

  private move(i: Item, dt: number, time: number, pos: THREE.Vector3, yaw: number): void {
    const { g } = i, plug = i.kind === 'plug', to = this.a;
    let face = plug ? Math.PI : 0, tilt = 0, size = 1, speed = 5;
    if (i.state === 'held') { to.set(pos.x + Math.sin(yaw) * 1.95, plug ? -0.3 : 0, pos.z + Math.cos(yaw) * 1.95); speed = 16; if (plug) face = yaw; else size = 0.85; }
    else if (i.state === 'set') { to.copy(i.goal!); speed = plug ? 9 : 6; if (!plug) { tilt = this.t > 0.45 ? 2.1 : 0; size = 0.85; } }
    else if (plug && this.stage === 'arrive') to.set(i.id === '+' ? -2.1 : 2.1, 0, -1.3).applyEuler(this.battery.group.rotation).add(this.battery.group.position);
    else to.copy(i.home).setY(Math.sin(time * 0.9 + i.home.x) * 0.14);
    if (i.state === 'gone') { size = 0; if (g.scale.x < 0.03) g.visible = false; }
    if (plug && this.stage === 'arrive') g.position.copy(to); else g.position.lerp(to, 1 - Math.exp(-speed * dt));
    g.scale.setScalar(damp(g.scale.x, size, 6, dt));
    g.rotation.y += Math.atan2(Math.sin(face - g.rotation.y), Math.cos(face - g.rotation.y)) * Math.min(1, dt * 10);
    g.rotation.x = damp(g.rotation.x, tilt, 5, dt);

    if (plug && i.state === 'set' && !i.seated && g.position.distanceTo(i.goal!) < 0.12) { i.seated = true; this.o.sound.give(this.joined.filter(Boolean).length * 2); this.o.burst(g.position, i.id === '+' ? '#ff9a80' : '#8cc0ff', 22, 4); }
    if (i === this.poured) {
      // a few drops fall into the drum
      if (this.t > 0.8 && this.t < 1.7 && Math.floor(this.t * 9) !== Math.floor((this.t - dt) * 9)) { this.o.burst(this.b.set(DRUM.x, 1.5, DRUM.z + 1), BOTTLES.find((x) => x.id === i.id)!.liquid, 6, 1.6); this.o.sound.tick(); }
      if (this.t > 2.3) this.result(i);
    }
    if (i.cable) {
      const s = i.id === '+' ? -1 : 1, bat = this.battery.group;
      this.a.set(s * 1.5, 0, 0).applyEuler(bat.rotation).add(bat.position); this.da.set(s, 0, 0).applyEuler(bat.rotation);
      this.db.copy(BACK).negate().applyEuler(g.rotation); this.b.copy(g.position).addScaledVector(this.db, 0.4);
      i.cable.update(this.a, this.da, this.b, this.db, time);
    }
  }
}
