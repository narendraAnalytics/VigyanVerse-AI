// Oxygen Zero, job 5 "Fly home" (NCERT Ch 1, combination reactions and exothermic reactions): the ship's engine takes three loads of
// gas. The student chooses how many of hydrogen and how many of oxygen; only 2 H2 and 1 O2 leave nothing over. The molecules in the
// glass chamber then become water in front of the student, and the hot steam pushes the ship home.
import * as THREE from 'three';
import type { FactId } from '@/lib/cell-rescue-store';
import { ENGINE_LOADS, oxygenHud } from '@/lib/oxygen-store';
import type { Sound } from '../cell-rescue/sound';
import { H_AT, makeAtom, makeGas, makeWater, type El } from './inside';
import type { Deed } from './power';
import { DOCK, makeShip, NOZZLE, SEATS, SMALL, type Ship } from './ship';
import { DRUM } from './world';

/** Where the ship waits: its nose to the right, its flame away from everything. */
const PARK = new THREE.Vector3(9.6, 0, 1.4);
const HOLD = 3;
const LINES = {
  load: 'The crew are safe. Now fly home! Your ship is on the right. Its engine burns hydrogen with oxygen and takes 3 loads. How many of each, so that nothing is left over?',
  full: 'The engine is full. Light it! Or press X beside the ship to take the last load out again.',
  burn: 'Look into the engine: the molecules break apart, and the atoms join in a new way.',
  water: 'It is water again! The same 4 H and 2 O atoms, in new molecules, and a lot of energy comes out.',
  fly: 'You are going home! The hot steam shoots out at the back and pushes the ship forward.',
};
const FULL: Record<El, string> = { H: 'hydrogen, H₂', O: 'oxygen, O₂' };

interface Load { el: El; g: THREE.Group; state: 'held' | 'in' | 'gone'; age: number }
interface Loose { g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3 }

export interface HomeTools {
  scene: THREE.Scene; solid: [number, number, number][]; sound: Sound; glowMap: THREE.Texture; reduced: boolean;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId, seconds?: number) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed: number) => void;
  /** One puff of steam. */
  puff: (at: THREE.Vector3, v: THREE.Vector3, life: number, color: string) => void;
  /** The choice was right: the clock has stopped, nothing can go wrong any more. */
  lit: () => void;
  done: () => void;
}

const { clamp, damp } = THREE.MathUtils;
const smooth = (t: number) => t * t * (3 - 2 * t);
const UP = new THREE.Vector3(0, 1, 0);

export class HomeJob {
  /** The clock stands still. */
  still = true;
  /** The pod is on the ship: the engine no longer flies it. */
  ride = false;
  /** Where the camera stands and looks, measured from the ship. */
  readonly eye = new THREE.Vector3(0.4, 7.4, 9.4);
  readonly look = new THREE.Vector3(0.3, 1.3, 0);
  readonly dock = new THREE.Vector3();
  readonly ship: Ship;
  private readonly o: HomeTools;
  private readonly outlets: readonly { gas: El; at: THREE.Vector3; mouth: THREE.Vector3 }[];
  private readonly loads: Load[] = [];
  private stage: 'arrive' | 'load' | 'spark' | 'burn' | 'fly' = 'arrive';
  private t = 0;
  /** seconds since the last load went in: Space must be pressed again to light the engine */
  private rest = 0;
  private atoms: Loose[] = [];
  private waters: THREE.Group[] = [];
  private shown = 0;
  private flame = 0;
  private heat = 0;
  private yaw = Math.PI / 2;
  private pitch = 0;
  private speed = 0;
  private puffs = 0;
  private ended = false;
  private readonly from = new THREE.Vector3(20, 9, -30);
  private readonly dir = new THREE.Vector3(1, 0, 0);
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly turn = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(o: HomeTools, outlets: HomeJob['outlets']) {
    this.o = o; this.outlets = outlets;
    this.ship = makeShip(o.glowMap); this.ship.group.position.copy(this.from); o.scene.add(this.ship.group);
    oxygenHud.set({ step: 'home', line: LINES.load, prompt: null, note: null, hold: null, atoms: [], engine: [] });
    o.sound.step();
  }

  private list(state: Load['state']): Load[] { return this.loads.filter((x) => x.state === state); }
  private show(): void { oxygenHud.set({ atoms: this.list('held').map((x) => x.el), engine: this.list('in').map((x) => x.el) }); }
  private near(pos: THREE.Vector3): boolean { return Math.abs(pos.x - PARK.x) < 5 && Math.abs(pos.z - PARK.z) < 4.2; }

  /* ---------------------------------------------------------------- what can be done here */

  deed(pos: THREE.Vector3): Deed | null {
    if (this.stage !== 'load') return null;
    const held = this.list('held'), inside = this.list('in');
    if (this.near(pos)) {
      const at = this.b.copy(PARK).setZ(PARK.z + 4);
      if (inside.length >= ENGINE_LOADS) return this.rest > 0.7 ? { text: 'Light the engine', at, tap: true, run: () => this.light() } : null;
      return held.length ? { text: `Load the ${FULL[held[0].el]}`, at, run: () => this.load(held[0]) } : null;
    }
    const tube = this.outlets.find((x) => Math.hypot(x.at.x - pos.x, x.at.z - pos.z) < 3.5);
    if (!tube) return null;
    if (held.length >= HOLD) return { text: 'Full: fly to the ship', at: this.b.copy(tube.at).setY(-1), run: () => this.o.say('info', 'The pod is full: 3 loads at a time. Bring them to the ship first.') };
    return { text: `Take ${FULL[tube.gas]}`, at: this.b.copy(tube.at).setY(-1), run: () => this.take(tube.gas, tube.mouth) };
  }

  private take(el: El, mouth: THREE.Vector3): void {
    const g = makeGas(el); g.position.copy(mouth); g.scale.setScalar(0.2); this.o.scene.add(g);
    this.loads.push({ el, g, state: 'held', age: 0 });
    this.o.sound.grab(this.list('held').length - 1); this.o.burst(mouth, el === 'O' ? '#ffb09c' : '#d8f1ff', 12, 2.5); this.show();
  }

  private load(x: Load): void {
    x.state = 'in'; x.age = 0; this.ship.group.attach(x.g); this.rest = 0;
    // the loads that are inside stay in the order they came in
    this.loads.splice(this.loads.indexOf(x), 1); this.loads.push(x);
    this.o.sound.give(this.list('in').length); this.show();
    if (this.list('in').length === ENGINE_LOADS) oxygenHud.set({ line: LINES.full });
  }

  /** X: beside the ship with empty claws the last load comes out of the engine; else the last load behind the pod is let go. */
  drop(pos: THREE.Vector3): void {
    if (this.stage !== 'load') return;
    const held = this.list('held'), inside = this.list('in');
    if (this.near(pos) && inside.length && (!held.length || inside.length === ENGINE_LOADS)) {
      if (held.length >= HOLD) return;
      const x = inside[inside.length - 1]; x.state = 'held'; this.o.scene.attach(x.g); this.o.sound.grab(0);
      oxygenHud.set({ line: LINES.load });
    } else if (held.length) this.away(held[held.length - 1]);
    this.show();
  }

  /** The gas is let out into space. */
  private away(x: Load): void { x.state = 'gone'; x.g.visible = false; this.o.burst(x.g.getWorldPosition(this.a), x.el === 'O' ? '#ffb09c' : '#d8f1ff', 16, 4); }

  private light(): void { this.stage = 'spark'; this.t = 0; this.shown = 0; oxygenHud.set({ prompt: null, note: null }); }

  /** What the spark does with these three loads. */
  private result(): void {
    const h = this.list('in').filter((x) => x.el === 'H').length;
    if (h === 2) {
      this.stage = 'burn'; this.t = 0; this.shown = 0; this.still = this.ride = true; this.ship.tag.visible = false;
      for (const x of this.list('held')) this.away(x);
      this.o.lit(); this.o.sound.dash(); this.show();
      oxygenHud.set({ line: LINES.burn, riding: true });
      return;
    }
    this.o.sound.wrong();
    if (h === 1) { this.flame = 0.55; this.heat = 0.5; this.o.sound.bump(); }
    oxygenHud.set({ wrong: oxygenHud.get().wrong + 1, line: LINES.load });
    if (h === 3) this.o.say('wrong', 'Nothing burns. Hydrogen joins with oxygen when it burns, and there is no oxygen in this engine. There is none in space either.', 'waterForms', 10);
    else if (h === 0) this.o.say('wrong', 'Nothing burns. Oxygen helps other things burn, but there is no fuel in this engine.', 'candleTest', 10);
    else this.o.say('wrong', 'Only a weak puff! There was too little hydrogen, so most of the oxygen is left over. Count the H and O atoms in H₂O.', 'waterForms', 10);
    for (const x of this.list('in')) this.away(x);
    this.stage = 'load'; this.t = 0; this.show();
  }

  /* ---------------------------------------------------------------- where the arrow points */

  /** To the tubes or to the ship, never which gas. */
  goal(pos: THREE.Vector3): { at: THREE.Vector3; ring: number } | null {
    if (this.stage !== 'load') return null;
    const held = this.list('held').length, inside = this.list('in').length;
    if (held + inside >= ENGINE_LOADS || (held && pos.x > 0)) return this.near(pos) ? null : { at: this.b.set(PARK.x, 0, PARK.z + 3.2), ring: 0.8 };
    return pos.x > 0 ? { at: this.b.set(DRUM.x, 0, -2.4), ring: 0 } : null;
  }

  /* ---------------------------------------------------------------- one frame */

  update(dt: number, time: number, pos: THREE.Vector3, yaw: number): void {
    this.t += dt; this.rest += dt;
    const { ship } = this, { group } = ship;
    if (this.stage === 'arrive') {
      const k = smooth(clamp(this.t / 3, 0, 1));
      group.position.lerpVectors(this.from, PARK, k); group.position.y += Math.sin(k * Math.PI) * 2.5; group.rotation.set(0, Math.PI / 2 + (1 - k) * 1.5, (1 - k) * 0.5); this.flame = 0.35 * (1 - k);
      if (this.t >= 3) {
        this.stage = 'load'; this.t = 0; this.still = false; this.flame = 0;
        for (const [x, r] of [[-3, 0.9], [-1.2, 1.1], [0.6, 1.1], [2.4, 1]]) this.o.solid.push([PARK.x + x, PARK.z, r]);
      }
    } else if (this.stage === 'load' || this.stage === 'spark') { group.position.y = Math.sin(time * 0.8) * 0.08; this.flame = damp(this.flame, 0, 2.6, dt); this.heat = damp(this.heat, 0, 2.4, dt); }

    let spark = 0;
    if (this.stage === 'spark') {
      // three clicks of the igniter
      const n = Math.floor(this.t / 0.32); spark = n < 3 ? Math.max(0, 1 - (this.t % 0.32) * 7) : 0;
      if (n >= this.shown && n < 3) { this.shown = n + 1; this.o.sound.tick(); }
      if (this.t > 1.15) this.result();
    }
    if (this.stage === 'burn') this.burn(dt, time);
    if (this.stage === 'fly') this.fly(dt, time);
    ship.spark(spark); ship.heat(this.heat); ship.fire(this.flame, time);
    ship.rings.forEach((m, i) => { m.opacity = this.ride ? 0 : i < this.list('in').length ? 0.15 : 0.45 + 0.3 * Math.sin(time * 3 - i * 0.7); });
    this.moveLoads(dt, time, pos, yaw);
    group.updateMatrixWorld();
    this.dock.copy(DOCK).applyMatrix4(group.matrixWorld);
  }

  private moveLoads(dt: number, time: number, pos: THREE.Vector3, yaw: number): void {
    const held = this.list('held'), inside = this.list('in');
    for (const x of this.loads) {
      x.age += dt; const { g } = x;
      if (x.state === 'held') {
        const i = held.indexOf(x), lead = i ? held[i - 1].g.position : pos, back = this.a.copy(g.position).sub(lead).setY(0);
        if (back.length() < 0.01) back.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        g.position.lerp(back.normalize().multiplyScalar(i ? 1.7 : 2.2).add(lead), 1 - Math.exp(-9 * dt)); g.position.y = damp(g.position.y, 0, 5, dt);
        g.quaternion.slerp(this.q.setFromAxisAngle(UP, Math.sin(time * 0.6 + i) * 0.5), 1 - Math.exp(-5 * dt)); g.scale.setScalar(damp(g.scale.x, 0.8, 6, dt));
      } else if (x.state === 'in' && g.visible) {
        const i = inside.indexOf(x), shake = this.stage === 'burn' ? 0.05 * Math.min(1, this.t * 1.4) : 0;
        this.a.copy(SEATS[i]); this.a.x += Math.sin(time * 71 + i) * shake; this.a.z += Math.cos(time * 63 + i * 2) * shake;
        g.position.lerp(this.a, 1 - Math.exp(-7 * dt)); g.quaternion.slerp(this.q.identity(), 1 - Math.exp(-7 * dt)); g.scale.setScalar(damp(g.scale.x, SMALL, 7, dt));
      }
    }
  }

  /** The reaction, slow enough to follow: shake, break, six atoms move, two H2O. */
  private burn(dt: number, time: number): void {
    const { t, ship } = this, turn = this.a;
    this.heat = damp(this.heat, t < 0.9 ? 0.35 : t < 6.4 ? 0.9 : 0.6, 3, dt);
    if (t > 0.9 && this.shown === 0) {
      this.shown = 1; this.o.sound.bump(); this.o.sound.grab(2);
      this.o.burst(ship.group.getWorldPosition(this.b), '#ffe0a0', 30, 5);
      let h = 0, o = 0;
      for (const x of this.list('in')) {
        x.g.visible = false; const half = (x.el === 'H' ? 0.42 : 0.62) * SMALL;
        for (const s of [-1, 1]) {
          const n = x.el === 'H' ? h++ : o++, water = x.el === 'H' ? Math.floor(n / 2) : n, g = makeAtom(x.el), to = this.place(water);
          if (x.el === 'H') to.addScaledVector(H_AT[n % 2], SMALL * 1.15);
          g.scale.setScalar(SMALL * 1.15); g.position.copy(x.g.position); g.position.x += s * half; ship.group.add(g);
          this.atoms.push({ g, from: g.position.clone(), to });
        }
      }
    }
    if (this.shown === 1) {
      const k = smooth(clamp((t - 1) / 2, 0, 1));
      this.atoms.forEach((x, i) => { x.g.position.lerpVectors(x.from, x.to, k); x.g.position.y += Math.sin(k * Math.PI) * (i % 2 ? 0.42 : -0.2); });
      if (t > 3.05) {
        this.shown = 2; for (const x of this.atoms) x.g.visible = false;
        for (const i of [0, 1]) { const g = makeWater(); g.scale.setScalar(SMALL * 1.15); g.position.copy(this.place(i)); ship.group.add(g); this.waters.push(g); this.o.burst(g.getWorldPosition(turn), '#8fe0ff', 20, 4); }
        this.o.sound.win(); oxygenHud.set({ line: LINES.water });
        this.o.say('good', '2 H₂ + O₂ → 2 H₂O. Two substances join to make one: a combination reaction. Nothing is left over!', 'waterForms', 12);
      }
    }
    // the hot water leaves through the nozzle: that is the flame
    if (t > 7.4) {
      const k = clamp((t - 7.4) / 0.9, 0, 1);
      this.waters.forEach((g, i) => { g.position.lerpVectors(this.place(i), NOZZLE, k * k); g.scale.setScalar(SMALL * 1.15 * (1 - k * 0.7)); g.visible = k < 1; });
      this.flame = damp(this.flame, 1, 3, dt); this.steam(dt);
      if (this.shown === 2) { this.shown = 3; this.o.sound.rocket(); }
    }
    ship.group.position.y = Math.sin(time * 0.8) * 0.08;
    if (t > 8.6) {
      this.stage = 'fly'; this.t = 0; oxygenHud.set({ line: LINES.fly });
      this.o.say('good', 'Burning hydrogen gives out heat, so it is an exothermic reaction. That energy drives the ship.', 'heatOut', 12);
    }
  }
  private place(i: number): THREE.Vector3 { return new THREE.Vector3(0, 0.05, 0.3 + (i ? 0.95 : -0.95) - 0.2); }

  /** Round the end of the solar wings and away over the Earth. With "reduce motion" the ship stays where it is. */
  private fly(dt: number, time: number): void {
    const { t, dir } = this, { group } = this.ship;
    this.flame = damp(this.flame, this.ended ? 0.7 : 1, 3, dt); this.heat = damp(this.heat, 0.4, 2, dt);
    if (this.o.reduced) { group.position.y = Math.sin(time * 0.8) * 0.08; this.steam(dt); if (t > 3.5) this.end(); return; }
    const bend = smooth(clamp((t - 0.7) / 3.6, 0, 1));
    this.yaw = Math.PI / 2 + bend * (Math.PI / 2 + 0.3); this.pitch = 0.26 * Math.sin(clamp(t / 5, 0, 1) * Math.PI) - 0.13 * smooth(clamp((t - 3.5) / 3, 0, 1));
    dir.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    // far from the station nobody sees the speed any more, so the ship may stand still in the numbers
    this.speed = t < 8 ? Math.min(30, 1 + 7 * t) : damp(this.speed, 0, 1.5, dt);
    group.position.addScaledVector(dir, this.speed * dt);
    group.quaternion.setFromEuler(this.turn.set(-this.pitch, this.yaw, -Math.sin(bend * Math.PI) * 0.5 + Math.sin(time * 0.7) * 0.03));
    // the camera swings behind and above the ship: the flame, the ship and the edge of the Earth are in one picture
    this.eye.set(dir.x, 0, dir.z).normalize().multiplyScalar(-19).setY(9.5); this.look.set(dir.x, 0, dir.z).normalize().multiplyScalar(7).setY(1.2);
    this.steam(dt);
    if (t > 8.5) this.end();
  }
  private end(): void { if (this.ended) return; this.ended = true; this.o.done(); }

  private steam(dt: number): void {
    this.puffs -= dt; if (this.puffs > 0) return;
    this.puffs = 0.03;
    const { group } = this.ship, r = () => Math.random() - 0.5;
    this.b.copy(NOZZLE).applyMatrix4(group.matrixWorld);
    const v = new THREE.Vector3(r() * 3.4, r() * 3.4, -15 - Math.random() * 6).applyQuaternion(group.quaternion).addScaledVector(this.dir, this.speed);
    this.o.puff(this.b, v, 0.7 + Math.random() * 0.5, '#7fa8c8');
  }
}
