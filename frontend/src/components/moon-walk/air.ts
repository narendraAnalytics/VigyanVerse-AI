// Job 2 "Clean air" inside the base, part 1: read the air meter, then blow cabin air through three jars with the hose.
// The words and the numbers come from lib/moon-air.ts; the room and everything in it is base.ts.
import * as THREE from 'three';
import { after, AIR_HINTS, AIR_NEXT, AIR_NOTES, AIR_SAY, airTip, all, cabin, COMPARE, JARS, RESULT, type AirStep, type Hose, type JarId, type Tests } from '@/lib/moon-air';
import type { Note } from '@/lib/moon-power';
import { moonHud, type AirHud } from '@/lib/moon-store';
import { HOOK, jarAt, METER, portOf, type BaseRoom } from './base';
import { clamp, damp, smooth } from './kit';
import type { SuitSound } from './sound';

/** The pump blows for RUN seconds; after WAY seconds the air has come through the liquid. */
const RUN = 5.5, WAY = 0.9, GRIP = 0.1, LONG = 4.2, NEAR = 0.85;
type Spot = 'meter' | 'hook' | JarId;
interface Work { at: THREE.Vector3; t: number; stand: THREE.Vector3; roll: number; /** the eye comes nearer */ plug: true; time: number; reach: number; spot: Spot; did: boolean; to: Hose }

const PLACE: Record<Spot, THREE.Vector3> = { meter: METER, hook: HOOK, acid: portOf('acid'), salt: portOf('salt'), base: portOf('base') };
/** where the feet stand, so that the right hand can reach the place */
const STAND = Object.fromEntries((Object.keys(PLACE) as Spot[]).map((k) => [k, new THREE.Vector3(PLACE[k].x - 0.33, 0, k === 'meter' ? -2.22 : -1.62)])) as Record<Spot, THREE.Vector3>;
const NAME: Record<JarId, string> = { acid: 'the acid', salt: 'the salt', base: 'the base' };

export class AirJob {
  step: AirStep = 'meter';
  active = false;
  /** the eye stands beside the jar until the student moves */
  shot = false;
  readonly view = { eye: new THREE.Vector3(), look: new THREE.Vector3() };
  act: Work | null = null;
  /** only the power job has a fuse */
  hit = false;
  private hose: Hose = 'hook';
  private tests: Tests = {};
  private run: { jar: JarId; t: number; into: number; pop: number } | null = null;
  private near: Spot | null = null;
  private hints = 0;
  private time = 0;
  private flash: { jar: JarId; t: number } | null = null;
  private shown = '';
  private seen = '';
  private readonly me = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly rest = new THREE.Vector3();

  constructor(private readonly room: BaseRoom, private readonly sound: SuitSound) {}

  get carry(): boolean { return this.hose === 'hand'; }
  get busy(): boolean { return this.active; }

  begin(): void {
    this.active = true; this.shot = false; this.act = null; this.run = null; this.tests = {}; this.hose = 'hook'; this.time = 0; this.flash = null; this.near = null;
    this.room.reset(); this.room.nozzle.position.copy(HOOK); this.room.nozzle.rotation.set(0, 0, 0); this.room.nozzle.updateMatrixWorld(true); this.room.lay(); this.room.gauge(cabin(0));
    this.go('meter');
  }
  end(): void { this.active = this.shot = false; this.act = null; this.run = null; this.room.blow(null); this.sound.motor(-1); moonHud.set({ air: null }); }

  private go(step: AirStep): void { this.step = step; this.hints = 0; this.tell(AIR_NOTES[step]); }
  private get on(): string | null { return this.step === 'jars' ? (all(this.tests) && !this.run ? COMPARE : null) : AIR_NEXT[this.step] ?? null; }
  private tell(note: Note): void { this.set({ note }); }
  private get live(): AirHud['live'] { const r = this.run; return r ? { into: r.into, out: r.t < WAY ? null : this.out(r) } : null; }
  /** What comes out now: with the base it falls while the liquid turns milky, with the others it stays the same. */
  private out(r: { jar: JarId; t: number; into: number }): number { const end = after(r.jar, r.into); return r.into + (end - r.into) * smooth((r.t - WAY) / 2.6); }
  private set(patch: Partial<AirHud> = {}): void {
    const old = moonHud.get().air, air: AirHud = { note: AIR_NOTES.meter, prompt: null, tip: '', ...old, step: this.step, next: this.on, help: this.step === 'jars' && !this.on && (AIR_HINTS.jars?.length ?? 0) > this.hints, co2: cabin(this.time), hose: this.hose, run: this.run?.jar ?? null, live: this.live, tests: this.tests, ...patch };
    moonHud.set({ air });
  }

  place(): { at: THREE.Vector3; name: string } | null {
    if (this.step === 'meter') return { at: this.v.copy(METER).setY(2.62), name: 'Air meter' };
    if (this.step === 'jars' && !this.on && this.hose === 'hook' && !this.act) return { at: this.v.copy(HOOK).setY(1.82), name: 'Air hose' };
    return null;
  }

  /** Enter: the student has read the note. */
  next(): void {
    if (!this.on || this.run) return;
    this.shot = false;
    if (this.step === 'alarm') this.go('jars');
    else if (this.step === 'jars') { this.sound.chime(); this.go('found'); }
    else if (this.step === 'found') { this.go('done'); moonHud.set({ phase: 'done' }); }
  }
  hint(): void { const h = AIR_HINTS[this.step]; if (!h || this.hints >= h.length) return; this.hints += 1; this.tell({ text: h[this.hints - 1], tone: 'ask' }); }

  /** Q: the pump. */
  toggle(): void {
    if (this.step !== 'jars' || this.run || this.act) return;
    const h = this.hose;
    if (h === 'hook' || h === 'hand') { this.tell({ text: h === 'hook' ? AIR_SAY.noHose : AIR_SAY.inHand, tone: 'no' }); return; }
    if (this.tests[h]) { if (!this.on) this.tell({ text: AIR_SAY.tested, tone: 'no' }); return; }
    this.run = { jar: h, t: 0, into: Math.round(cabin(this.time) * 10) / 10, pop: 0 };
    const at = jarAt(h); this.view.eye.set(at.x + 0.85, at.y + 0.42, -1.05); this.view.look.set(at.x - 0.02, at.y - 0.03, at.z); this.shot = true;
    this.room.blow(h); this.sound.thud(0.3); this.sound.motor(0.35); this.set({ note: AIR_NOTES.jars });
  }

  /** E: the meter, the hose, a jar. */
  press(): boolean {
    const s = this.near;
    if (this.act || this.run || !s) return true;
    if (this.step === 'meter') { if (s === 'meter') this.start(s, this.hose); return true; }
    if (this.step !== 'jars' || s === 'meter') return true;
    this.shot = false;
    this.start(s, s !== 'hook' && this.hose === 'hand' ? s : 'hand');
    return true;
  }
  /** X: the hose goes back to its hook. */
  take(): void { if (this.act || this.run || this.hose !== 'hand') return; this.hose = 'hook'; this.sound.grip(); this.set(); }

  private start(spot: Spot, to: Hose): void {
    const stand = STAND[spot], reach = clamp(this.v.copy(this.me).setY(0).distanceTo(stand) / 1.5 + 0.14, 0.36, 0.95), p = PLACE[spot], at = p.clone();
    if (spot === 'meter') at.set(p.x + 0.02, p.y - 0.34, p.z + 0.06); else at.z += GRIP;
    this.act = { at, t: reach + 0.62, stand, roll: 0, plug: true, time: 0, reach, spot, did: false, to }; this.set({ prompt: null });
  }

  look(pos: THREE.Vector3, walking: boolean): void {
    this.me.copy(pos);
    let best: Spot | null = null, far = NEAR;
    const h = this.hose, spots: Spot[] = this.step === 'meter' ? ['meter'] : h === 'hook' ? ['hook'] : h === 'hand' ? JARS.map((j) => j.id) : [h];
    if (walking) for (const s of spots) { const d = Math.hypot(pos.x - STAND[s].x, pos.z - STAND[s].z); if (d < far) { far = d; best = s; } }
    this.near = best;
    let prompt: AirHud['prompt'] = null;
    if (!this.act && !this.run) {
      if (this.step === 'meter') prompt = best ? { e: 'Read the air meter' } : null;
      else if (this.step === 'jars') {
        const jar = best && best !== 'hook' && best !== 'meter' ? best : null;
        if (h === 'hand') prompt = { ...(jar ? { e: `Push the hose into ${NAME[jar]}` } : {}), x: 'Put the hose back' };
        else if (h === 'hook') prompt = best === 'hook' ? { e: 'Take the air hose' } : null;
        else if (jar === h) prompt = { e: 'Take the hose out' };
      }
    }
    const was = moonHud.get().air, tip = this.act ? was?.tip ?? '' : airTip({ step: this.step, next: !!this.on, hose: this.hose, run: !!this.run, near: best, tests: this.tests });
    if (was?.prompt?.e !== prompt?.e || was?.prompt?.x !== prompt?.x || was?.tip !== tip) this.set({ prompt, tip });
    if (this.hose === 'hand' && !this.act && Math.hypot(pos.x - HOOK.x, pos.z - HOOK.z) > LONG) { this.hose = 'hook'; this.tell({ text: AIR_SAY.short, tone: 'no' }); }
  }

  /** `hand` = where the right glove is; `way` = where the astronaut looks. */
  update(dt: number, hand: THREE.Vector3, way: number, playing: boolean): void {
    if (playing) this.time += dt;
    if (this.act) this.works(dt);
    if (this.run && playing) this.blows(dt);
    this.room.gauge(cabin(this.time));

    // the end of the hose: in the glove, in a jar, or on its hook
    const n = this.room.nozzle, h = this.hose, k = 1 - Math.exp(-(h === 'hand' ? 22 : 13) * dt), x = n.position.x, y = n.position.y, z = n.position.z;
    if (h === 'hand') { this.rest.set(hand.x + Math.sin(way) * GRIP, hand.y, hand.z + Math.cos(way) * GRIP); n.rotation.y = way + Math.PI; }
    else { this.rest.copy(h === 'hook' ? HOOK : PLACE[h]); if (h !== 'hook') this.rest.z -= 0.005; n.rotation.y = damp(Math.atan2(Math.sin(n.rotation.y), Math.cos(n.rotation.y)), 0, 13, dt); }
    n.rotation.x = damp(n.rotation.x, h === 'hook' ? 0.9 : 0, 10, dt); n.position.lerp(this.rest, k);
    if (Math.abs(n.position.x - x) + Math.abs(n.position.y - y) + Math.abs(n.position.z - z) > 0.0004 || h === 'hand') { n.updateMatrixWorld(true); this.room.lay(); }

    for (const j of JARS) { const lit = this.flash?.jar === j.id ? this.flash.t * 5 : 0, here = this.near === j.id && this.step === 'jars' && !this.run && !this.act && this.hose === 'hand'; this.room.mark(j.id, lit || (here ? 1.4 + Math.sin(this.time * 6) * 0.5 : this.hose === j.id ? 0.7 : 0), !!lit); }
    if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
    const key = `${cabin(this.time).toFixed(1)}`; if (key !== this.shown) { this.shown = key; this.set(); }
  }

  /** The hand is on its way: the feet step close, the glove does its work, then it lets go. */
  private works(dt: number): void {
    const a = this.act!; a.time += dt; a.t -= dt;
    a.roll = a.spot === 'meter' ? 0 : 0.5 * Math.sin(clamp((a.time - a.reach) / 0.45, 0, 1) * Math.PI);
    if (!a.did && a.time > a.reach + 0.12) {
      a.did = true;
      if (a.spot === 'meter') { this.sound.grip(); this.sound.radio(); }
      else { this.hose = a.to; if (a.to === 'hand' || a.to === 'hook') this.sound.plug(2); else { this.sound.plug(0); this.sound.plug(1); this.flash = { jar: a.to, t: 0.5 }; } this.set(); }
    }
    if (a.t > 0) return;
    this.act = null;
    if (a.spot === 'meter' && this.step === 'meter') this.go('alarm');
  }

  /** Air goes through the liquid. */
  private blows(dt: number): void {
    const r = this.run!; r.t += dt;
    if ((r.pop -= dt) < 0) { r.pop = 0.09 + Math.random() * 0.13; this.sound.bubble(); }
    if (r.jar === 'base') this.room.cloud('base', clamp((r.t - WAY * 0.7) / 3.6, 0, 1));
    this.room.show(r.jar, this.live);
    if (r.t < RUN) { const l = this.live!, key = `${l.out?.toFixed(1)}`; if (key !== this.seen) { this.seen = key; this.set(); } return; }
    const out = after(r.jar, r.into); this.run = null; this.tests = { ...this.tests, [r.jar]: { into: r.into, out } };
    this.room.show(r.jar, { into: r.into, out }); this.room.blow(null); this.sound.motor(-1); this.sound.radio(); this.tell(RESULT[r.jar]);
  }
}
