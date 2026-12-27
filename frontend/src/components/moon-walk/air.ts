// Job 2 "Clean air" inside the base: read the air meter, blow cabin air through three jars with the hose, fit the right
// filter into the air cleaner, see why it is used up, then find the new one with litmus paper.
// The words and the numbers come from lib/moon-air.ts; the room and everything in it is base.ts.
import * as THREE from 'three';
import { after, AIR_HINTS, AIR_NEXT, AIR_NOTES, AIR_SAY, airTip, all, BLOW, blown, COMPARE, dipped, FAN, FILTERS, FIRST, JARS, LETTERS, litmus, NO_HELP, noHelp, pct, RACK, RESULT, rise, shuffled, sure, unsure, USUAL, WATCH, type AirStep, type Blow, type Dips, type Hose, type JarId, type Near, type Paper, type Tests } from '@/lib/moon-air';
import type { Note } from '@/lib/moon-power';
import { moonHud, type AirHud } from '@/lib/moon-store';
import { beakerAt, HOOK, jarAt, METER, portOf, SHELF, SLOT, SWITCH, type BaseRoom } from './base';
import { clamp, damp, smooth } from './kit';
import type { SuitSound } from './sound';

/** The pump blows for RUN seconds; after WAY seconds the air has come through the liquid. */
const RUN = 5.5, WAY = 0.9, GRIP = 0.1, LONG = 4.2, NEAR = 0.85;
/** r = a place in the rack of filters, b = a beaker */
type Spot = 'meter' | 'hook' | JarId | 'slot' | 'switch' | `r${number}` | `b${number}`;
interface Work { at: THREE.Vector3; t: number; stand: THREE.Vector3; roll: number; /** the eye comes nearer */ plug: true; time: number; reach: number; spot: Spot; did: boolean; to: Hose; /** the litmus paper that is dipped now */ dip?: Paper }

const PLACE: Record<Spot, THREE.Vector3> = { meter: METER, hook: HOOK, acid: portOf('acid'), salt: portOf('salt'), base: portOf('base'), slot: SLOT, switch: SWITCH };
[0, 1, 2].forEach((i) => { PLACE[`r${i}`] = SHELF[i]; PLACE[`b${i}`] = beakerAt(i).add(new THREE.Vector3(0, 0.48, 0)); });
/** the hand goes down this much with the paper, and the paper hangs this far under the glove */
const DOWN = 0.14, HANG = 0.13;
/** on its hook the end of the hose hangs almost straight down */
const HANGS = 1.35;
const FEET = (k: Spot): number => (k === 'meter' ? -2.22 : k === 'slot' ? -1.66 : k === 'switch' ? -1.64 : k[0] === 'r' ? -2.2 : /^b\d/.test(k) ? -1.76 : -1.62);
/** where the feet stand, so that the right hand can reach the place */
const STAND = Object.fromEntries((Object.keys(PLACE) as Spot[]).map((k) => [k, new THREE.Vector3(PLACE[k].x - 0.33, 0, FEET(k))])) as Record<Spot, THREE.Vector3>;
const kindOf = (k: Spot | null): Near => (!k || k === 'switch' ? null : /^r\d/.test(k) ? 'filter' : /^b\d/.test(k) ? 'beaker' : (k as Near));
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
  /** carbon dioxide in the cabin, percent */
  private co2 = FIRST;
  /** which filter stands at each place of the rack; in the last step the beakers have the same order */
  private rack: JarId[] = RACK;
  private hold: number | null = null;
  private slot: number | null = null;
  /** the fan was tried with the filter that is in the air cleaner */
  private tried = false;
  private tries = 0;
  /** the filters that did not help: they go back to their place */
  private readonly failed = new Set<number>();
  private dips: Partial<Record<JarId, Dips>> = {};
  private fan: AirHud['fan'] = null;
  private wind: { kind: Blow; t: number; from: number } | null = null;
  /** dark for a moment: the old filter goes and the new ones come */
  private swap = 0;
  private shown = '';
  private seen = '';
  private readonly me = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly rest = new THREE.Vector3();

  constructor(private readonly room: BaseRoom, private readonly sound: SuitSound) {}

  get carry(): boolean { return this.hose === 'hand' || this.hold !== null; }
  /** a filter in the glove needs room in front of the body */
  get load(): boolean { return this.hold !== null; }
  /** the lamp over the air meter blinks */
  get alarm(): boolean { return this.step === 'meter' || this.step === 'alarm' || (this.step === 'spent' && this.co2 > USUAL + 0.08); }
  /** the student looks for a filter */
  private get picks(): boolean { return this.step === 'fit' || this.step === 'proof'; }

  get busy(): boolean { return this.active; }

  begin(): void {
    this.active = true; this.shot = false; this.act = null; this.run = null; this.tests = {}; this.hose = 'hook'; this.time = 0; this.flash = null; this.near = null;
    this.co2 = FIRST; this.hold = this.slot = this.fan = this.wind = null; this.tried = false; this.tries = this.swap = 0; this.dips = {};
    this.room.reset(); this.stock(RACK, false); this.room.nozzle.position.copy(HOOK); this.room.nozzle.rotation.set(HANGS, 0, 0); this.room.nozzle.updateMatrixWorld(true); this.room.lay(0, null); this.room.gauge(this.co2);
    this.go('meter');
  }
  end(): void { this.active = this.shot = false; this.act = null; this.run = this.wind = null; this.swap = 0; this.room.blow(null); this.room.blowing(false); this.sound.motor(-1); moonHud.set({ air: null }); }

  /** Three filters stand in the rack, with their names or only with a letter. */
  private stock(rack: JarId[], secret: boolean): void { this.rack = rack; this.failed.clear(); rack.forEach((k, i) => { this.room.tag(i, secret ? LETTERS[i] : FILTERS[k]); this.room.filters[i].g.position.copy(SHELF[i]); this.room.filters[i].g.rotation.set(0, 0, 0); }); }

  private go(step: AirStep): void { this.step = step; this.hints = 0; this.tell(AIR_NOTES[step]); }
  private get on(): string | null { return this.wind || this.swap ? null : this.step === 'jars' ? (all(this.tests) && !this.run ? COMPARE : null) : AIR_NEXT[this.step] ?? null; }
  private tell(note: Note): void { this.set({ note }); }
  private get live(): AirHud['live'] { const r = this.run; return r ? { into: r.into, out: r.t < WAY ? null : this.out(r) } : null; }
  /** What comes out now: with the base it falls while the liquid turns milky, with the others it stays the same. */
  private out(r: { jar: JarId; t: number; into: number }): number { const end = after(r.jar, r.into); return r.into + (end - r.into) * smooth((r.t - WAY) / 2.6); }
  private set(patch: Partial<AirHud> = {}): void {
    const old = moonHud.get().air, air: AirHud = { note: AIR_NOTES.meter, prompt: null, tip: '', ...old, step: this.step, next: this.on, help: !this.on && !this.wind && (AIR_HINTS[this.step]?.length ?? 0) > this.hints, co2: this.co2, rack: this.rack, secret: this.step === 'proof' || this.step === 'done', hold: this.hold === null ? null : this.rack[this.hold], slot: this.slot === null ? null : this.rack[this.slot], fan: this.fan, dips: this.dips, tries: this.tries, hose: this.hose, run: this.run?.jar ?? null, live: this.live, tests: this.tests, ...patch };
    moonHud.set({ air });
  }

  place(): { at: THREE.Vector3; name: string } | null {
    if (this.step === 'meter') return { at: this.v.copy(METER).setY(2.62), name: 'Air meter' };
    if (this.step === 'jars' && !this.on && this.hose === 'hook' && !this.act) return { at: this.v.copy(HOOK).setY(1.82), name: 'Air hose' };
    if (!this.picks || this.act || this.wind || this.swap) return null;
    if (this.hold !== null && this.failed.has(this.hold)) return this.near === `r${this.hold}` ? null : { at: this.v.copy(SHELF[this.hold]).setY(1.24), name: 'Its place' };
    if (this.hold !== null || this.slot !== null) return { at: this.v.copy(SLOT).setY(1.98), name: 'Air cleaner' };
    if ((kindOf(this.near) === 'beaker' && this.papers < 6) || kindOf(this.near) === 'filter') return null;
    if (this.step === 'proof' && this.papers < 6) return { at: this.v.set(beakerAt(1).x, 1.72, -2.4), name: 'Beakers A, B, C' };
    return { at: this.v.copy(SHELF[1]).setY(1.24), name: 'Filters' };
  }

  private get papers(): number { return Object.values(this.dips).reduce((n, d) => n + Object.keys(d).length, 0); }

  /** Enter: the student has read the note. */
  next(): void {
    if (!this.on || this.run) return;
    this.shot = false;
    if (this.step === 'alarm') this.go('jars');
    else if (this.step === 'jars') { this.sound.chime(); this.go('found'); }
    else if (this.step === 'found') { this.hose = 'hook'; this.go('fit'); }
    else if (this.step === 'clean') { this.go('spent'); this.gust('spent', WATCH); }
    else if (this.step === 'spent') { this.swap = 0.001; moonHud.set({ fade: 'A new filter is needed…' }); this.set({ prompt: null }); }
    else if (this.step === 'done') moonHud.set({ phase: 'done' });
  }
  hint(): void { const h = AIR_HINTS[this.step]; if (!h || this.hints >= h.length) return; this.hints += 1; this.tell(h[this.hints - 1]); }

  /** Q: the pump, or the fan of the air cleaner. */
  toggle(): void {
    if (this.picks && !this.act && !this.wind && !this.swap) {
      const no = this.hold !== null ? AIR_SAY.filterInHand : this.slot === null ? AIR_SAY.noFilter : this.tried ? AIR_SAY.noUse : Math.hypot(this.me.x - STAND.switch.x, this.me.z - STAND.switch.z) > 1.7 ? AIR_SAY.fanFar : null;
      if (no) this.tell({ text: no, tone: 'no' }); else this.start('switch', this.hose);
      return;
    }
    if (this.step !== 'jars' || this.run || this.act) return;
    const h = this.hose;
    if (h === 'hook' || h === 'hand') { this.tell({ text: h === 'hook' ? AIR_SAY.noHose : AIR_SAY.inHand, tone: 'no' }); return; }
    if (this.tests[h]) { if (!this.on) this.tell({ text: AIR_SAY.tested, tone: 'no' }); return; }
    this.run = { jar: h, t: 0, into: Math.round(this.co2 * 10) / 10, pop: 0 };
    const at = jarAt(h); this.view.eye.set(at.x + 0.85, at.y + 0.42, -1.05); this.view.look.set(at.x - 0.02, at.y - 0.03, at.z); this.shot = true;
    this.room.blow(h); this.sound.thud(0.3); this.sound.motor(0.35); this.set({ note: AIR_NOTES.jars });
  }

  /** E: the meter, the hose, a jar. */
  press(): boolean {
    const s = this.near;
    if (this.act || this.run || this.wind || this.swap || !s) return true;
    if (this.picks) { this.handles(s); return true; }
    if (this.step === 'meter') { if (s === 'meter') this.start(s, this.hose); return true; }
    if (this.step !== 'jars' || s === 'meter') return true;
    this.shot = false;
    this.start(s, s !== 'hook' && this.hose === 'hand' ? (s as JarId) : 'hand');
    return true;
  }
  /** E at the filters, the air cleaner and the beakers. */
  private handles(s: Spot): void {
    const i = Number(s[1]);
    if (s === 'slot' && this.hold !== null && this.failed.has(this.hold)) { this.tell({ text: AIR_SAY.goBack, tone: 'no' }); return; }
    if (this.hold !== null && s[0] === 'r') { this.shot = false; this.start(s, this.hose); return; }
    if (s === 'slot') { if (this.hold !== null || this.slot !== null) { this.shot = false; this.start(s, this.hose); } return; }
    if (this.hold !== null) return;
    if (s[0] === 'b') { this.dip(s, 'red'); return; }
    if (this.slot !== null) { this.tell({ text: AIR_SAY.full, tone: 'no' }); return; }
    // the proof: first the papers, then the filter
    if (this.step === 'proof' && !sure(this.rack[i], this.dips[this.rack[i]])) { this.tell(unsure(LETTERS[i])); return; }
    this.shot = false; this.start(s, this.hose);
  }
  private dip(s: Spot, paper: Paper): void {
    const i = Number(s[1]), at = beakerAt(i); if (this.dips[this.rack[i]]?.[paper]) return;
    this.start(s, this.hose, paper); this.room.ink(this.room.paper, paper, paper);
    this.view.eye.set(at.x + 0.86, 1.62, -2.02); this.view.look.set(at.x + 0.04, 1.29, at.z + 0.04); this.shot = true; // from the right, so that the arm never hides the paper
  }

  /** X: the hose goes back to its hook, a filter only at its own place in the rack; at a beaker it is the blue paper. */
  take(): void {
    if (this.picks) {
      if (this.act || this.wind || this.swap) return;
      if (this.hold !== null) { if (this.near === `r${this.hold}`) this.handles(this.near); else this.tell({ text: this.failed.has(this.hold) ? AIR_SAY.goBack : AIR_SAY.itsPlace, tone: 'no' }); } else if (this.near && kindOf(this.near) === 'beaker') this.dip(this.near, 'blue');
      return;
    }
    if (this.act || this.run || this.hose !== 'hand') return; this.hose = 'hook'; this.sound.grip(); this.set();
  }

  private start(spot: Spot, to: Hose, dip?: Paper): void {
    const stand = STAND[spot], reach = clamp(this.v.copy(this.me).setY(0).distanceTo(stand) / 1.5 + 0.14, 0.36, 0.95), p = PLACE[spot], at = p.clone();
    if (spot === 'meter') at.set(p.x + 0.02, p.y - 0.34, p.z + 0.06); else at.z += GRIP;
    this.act = { at, dip, t: reach + (dip ? 1.25 : 0.62), stand, roll: 0, plug: true, time: 0, reach, spot, did: false, to }; this.set({ prompt: null });
  }

  look(pos: THREE.Vector3, walking: boolean): void {
    this.me.copy(pos);
    let best: Spot | null = null, far = NEAR;
    const h = this.hose, spots: Spot[] = this.step === 'meter' ? ['meter'] : h === 'hook' ? ['hook'] : h === 'hand' ? JARS.map((j) => j.id) : [h];
    if (this.picks) spots.splice(0, 9, ...(this.hold !== null ? ['slot', `r${this.hold}`] : ['slot', 'r0', 'r1', 'r2', ...(this.step === 'proof' ? ['b0', 'b1', 'b2'] : [])]) as Spot[]);
    if (walking) for (const s of spots) { const d = Math.hypot(pos.x - STAND[s].x, pos.z - STAND[s].z) - (this.hold !== null && s !== 'slot' ? 0.45 : 0); /* with a filter in the glove its own place is easy to reach */ if (d < far) { far = d; best = s; } }
    this.near = best;
    let prompt: AirHud['prompt'] = null;
    if (this.picks && !this.act && !this.wind && !this.swap) {
      const i = Number(best?.[1]), kind = kindOf(best), used = kind === 'beaker' ? this.dips[this.rack[i]] ?? {} : {};
      if (this.hold !== null) prompt = best === `r${this.hold}` ? { e: 'Put the filter back' } : best === 'slot' && !this.failed.has(this.hold) ? { e: 'Push the filter in' } : null;
      else if (best === 'slot') prompt = this.slot === null ? null : { e: 'Take the filter out' };
      else if (kind === 'filter') prompt = { e: `Take ${this.step === 'proof' ? `filter ${LETTERS[i]}` : `the filter: ${FILTERS[this.rack[i]]}`}` };
      else if (kind === 'beaker' && (!used.red || !used.blue)) prompt = { ...(used.red ? {} : { e: 'Dip the red paper' }), ...(used.blue ? {} : { x: 'Dip the blue paper' }) };
    } else if (!this.act && !this.run) {
      if (this.step === 'meter') prompt = best ? { e: 'Read the air meter' } : null;
      else if (this.step === 'jars') {
        const jar = JARS.find((j) => j.id === best)?.id ?? null;
        if (h === 'hand') prompt = { ...(jar ? { e: `Push the hose into ${NAME[jar]}` } : {}), x: 'Put the hose back' };
        else if (h === 'hook') prompt = best === 'hook' ? { e: 'Take the air hose' } : null;
        else if (jar === h) prompt = { e: 'Take the hose out' };
      }
    }
    const was = moonHud.get().air, tip = this.act ? was?.tip ?? '' : airTip({ step: this.step, next: !!this.on, hose: this.hose, run: !!this.run || !!this.wind, near: kindOf(best), back: this.hold !== null && this.failed.has(this.hold), tests: this.tests, hold: this.hold !== null, slot: this.slot !== null, tried: this.tried, tested: this.papers, fresh: !!prompt });
    if (was?.prompt?.e !== prompt?.e || was?.prompt?.x !== prompt?.x || was?.tip !== tip) this.set({ prompt, tip });
    if (this.hose === 'hand' && !this.act && Math.hypot(pos.x - HOOK.x, pos.z - HOOK.z) > LONG) { this.hose = 'hook'; this.tell({ text: AIR_SAY.short, tone: 'no' }); }
  }

  /** `hand` = where the right glove is; `way` = where the astronaut looks. */
  update(dt: number, hand: THREE.Vector3, way: number, playing: boolean): void {
    if (playing) this.time += dt;
    if (this.act) this.works(dt);
    if (this.run && playing) this.blows(dt);
    if (this.wind && playing) this.gusts(dt); else if (playing && !this.fan?.on) this.co2 = rise(this.co2, dt);
    if (this.swap && playing) this.swaps(dt);
    this.room.gauge(this.co2, !this.fan?.on || this.fan.left === null || (this.step === 'spent' && this.fan.out > 0.15) ? 'up' : this.co2 > USUAL + 0.05 ? 'down' : 'usual');
    const f = this.fan; this.room.notice(f?.on ? `IN ${pct(f.into)}   OUT ${pct(f.out)}` : this.slot === null ? 'NO FILTER' : 'FAN IS OFF', f?.on && f.out < f.into / 2 ? '#7ff0c8' : '#ffb13b');
    this.carries(dt, hand, way);

    // the end of the hose: in the glove, in a jar, or on its hook
    const n = this.room.nozzle, h = this.hose, k = 1 - Math.exp(-(h === 'hand' ? 22 : 13) * dt);
    if (h === 'hand') { this.rest.set(hand.x + Math.sin(way) * GRIP, hand.y, hand.z + Math.cos(way) * GRIP); n.rotation.y = way + Math.PI + (this.act ? 0 : 0.5); }
    else { this.rest.copy(h === 'hook' ? HOOK : PLACE[h]); if (h !== 'hook') this.rest.z -= 0.03; n.rotation.y = damp(Math.atan2(Math.sin(n.rotation.y), Math.cos(n.rotation.y)), 0, 13, dt); }
    n.rotation.x = damp(n.rotation.x, h === 'hook' ? HANGS : h === 'hand' && !this.act ? 0.75 : 0, 10, dt); n.position.lerp(this.rest, k); // in the glove its tail points down and away from the hip
    n.updateMatrixWorld(true); this.room.lay(dt, h === 'hand' ? { x: this.me.x, z: this.me.z, way } : null, h === 'hook' || h === 'hand' ? null : h);

    for (const j of JARS) { const lit = this.flash?.jar === j.id ? this.flash.t * 5 : 0, here = this.near === j.id && this.step === 'jars' && !this.run && !this.act && this.hose === 'hand'; this.room.mark(j.id, lit || (here ? 1.4 + Math.sin(this.time * 6) * 0.5 : this.hose === j.id ? 0.7 : 0), !!lit); }
    if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
    const key = `${this.co2.toFixed(1)}${f ? `${f.on}${f.out.toFixed(1)}${f.left?.toFixed(2)}` : ''}`; if (key !== this.shown) { this.shown = key; this.set(); }
  }

  /** The filters: in the rack, in the glove, or in the air cleaner. And the litmus paper that hangs from the glove. */
  private carries(dt: number, hand: THREE.Vector3, way: number): void {
    this.room.filters.forEach((f, i) => {
      const held = this.hold === i, g = f.g;
      if (held) { this.rest.set(hand.x + Math.sin(way) * GRIP, hand.y, hand.z + Math.cos(way) * GRIP); g.rotation.y = way + Math.PI; }
      else { this.rest.copy(this.slot === i ? SLOT : SHELF[i]); g.rotation.y = damp(Math.atan2(Math.sin(g.rotation.y), Math.cos(g.rotation.y)), 0, 13, dt); }
      g.position.lerp(this.rest, 1 - Math.exp(-(held ? 22 : 11) * dt));
      this.room.lit(i, this.picks && !this.act && this.hold === null && this.slot === null && this.near === `r${i}` ? 0.7 + Math.sin(this.time * 6) * 0.3 : 0);
    });
    this.room.gap(this.hold, 0.65 + Math.sin(this.time * 4) * 0.3);
    const p = this.room.paper.g, a = this.act; p.visible = !!a?.dip && a.time > a.reach * 0.35;
    if (p.visible) { p.position.set(hand.x, hand.y - HANG, hand.z - GRIP * 0.62); p.rotation.y = 0.95; }
  }

  /** The hand is on its way: the feet step close, the glove does its work, then it lets go. */
  private works(dt: number): void {
    const a = this.act!; a.time += dt; a.t -= dt;
    if (a.dip) a.at.y = PLACE[a.spot].y - DOWN * smooth((a.time - a.reach) / 0.35);
    a.roll = a.spot === 'meter' || a.dip || this.picks ? 0 : 0.5 * Math.sin(clamp((a.time - a.reach) / 0.45, 0, 1) * Math.PI);
    if (!a.did && a.time > a.reach + (a.dip ? 0.6 : 0.12)) {
      a.did = true;
      if (a.dip) { this.room.ink(this.room.paper, a.dip, litmus(this.rack[Number(a.spot[1])], a.dip)); this.sound.bubble(); }
      else if (a.spot === 'slot') { this.tried = false; if (this.hold !== null) { this.slot = this.hold; this.hold = null; this.sound.plug(0); this.sound.plug(1); } else { this.hold = this.slot; this.slot = null; this.fan = null; this.sound.plug(2); } this.set(); }
      else if (a.spot === 'switch') this.switchOn();
      else if (a.spot[0] === 'r' && this.hold !== null) { const again = this.failed.has(this.hold); this.hold = null; this.sound.plug(0); this.sound.thud(0.25); if (again) this.tell({ text: AIR_SAY.isBack, tone: 'ask' }); else this.set(); }
      else if (a.spot[0] === 'r') { this.hold = Number(a.spot[1]); this.sound.grip(); this.set(); }
      else if (a.spot === 'meter') { this.sound.grip(); this.sound.radio(); }
      else { this.hose = a.to; if (a.to === 'hand' || a.to === 'hook') this.sound.plug(2); else { this.sound.plug(0); this.sound.plug(1); this.flash = { jar: a.to, t: 0.5 }; } this.set(); }
    }
    if (a.t > 0) return;
    this.act = null;
    if (a.spot === 'meter' && this.step === 'meter') this.go('alarm');
    if (a.dip) { const i = Number(a.spot[1]), k = this.rack[i]; this.dips = { ...this.dips, [k]: { ...this.dips[k], [a.dip]: true } }; this.room.used(i, a.dip, litmus(k, a.dip)); this.tell(dipped(k, a.dip, LETTERS[i])); }
  }

  /** The fan starts: what happens depends only on the filter. */
  private switchOn(): void {
    if (this.slot === null) return;
    const good = this.rack[this.slot] === 'base', proof = this.step === 'proof'; this.tried = true; if (proof) this.tries += 1;
    this.sound.thud(0.4); this.gust(good ? (proof ? 'again' : 'works') : 'nothing', FAN);
  }
  private gust(kind: Blow, note: Note): void {
    this.wind = { kind, t: 0, from: this.co2 }; this.view.eye.set(3.2, 1.86, -0.25); this.view.look.set(3.04, 1.24, -2.2); this.shot = true;
    this.room.blowing(true); this.sound.motor(0.4); this.flow(); this.set({ note, prompt: null });
  }
  private flow(): void { const w = this.wind!, b = blown(w.kind, w.t, w.from); this.co2 = b.co2; this.fan = { on: true, into: b.co2, out: b.out, left: b.left }; }
  /** The fan pulls the air of the cabin through the filter. */
  private gusts(dt: number): void {
    const w = this.wind!; w.t = Math.min(BLOW[w.kind], w.t + dt); this.flow();
    if (w.t < BLOW[w.kind]) return;
    this.wind = null; this.sound.radio();
    if (w.kind === 'works') { this.sound.motor(0); this.go('clean'); }
    else if (w.kind === 'spent') { this.sound.motor(0); this.tell(AIR_NOTES.spent); }
    else if (w.kind === 'again') { this.sound.motor(0); this.sound.chime(); this.go('done'); }
    else {
      const i = this.slot!, k = this.rack[i] as 'acid' | 'salt'; this.failed.add(i);
      this.fan = { ...this.fan!, on: false }; this.room.blowing(false); this.sound.motor(-1); this.sound.clunk(); this.tell(this.step === 'proof' ? noHelp(k, LETTERS[i]) : NO_HELP[k]);
    }
  }
  /** In the dark the old filter goes; three new ones and the beakers with the samples come. */
  private swaps(dt: number): void {
    const was = this.swap; this.swap += dt;
    if (was < 1.3 && this.swap >= 1.3) {
      this.shot = false; this.slot = this.hold = this.fan = null; this.tried = false; this.dips = {}; this.sound.motor(-1);
      this.room.blowing(false); this.room.beakers(true); this.stock(shuffled(), true); moonHud.set({ fade: null });
    }
    if (this.swap > 2) { this.swap = 0; this.go('proof'); }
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
