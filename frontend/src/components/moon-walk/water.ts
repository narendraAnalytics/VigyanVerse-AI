// Mission 4 "Clean the water": read the used water tank, try a filter alone, sort four things with four gates, find out how much water
// must go back, then use a spare machine that works like an artificial kidney. The words and the rules come from lib/moon-water.ts;
// the room and every coloured dot in it is water-room.ts.
import * as THREE from 'three';
import type { Note } from '@/lib/moon-power';
import { moonHud, type WaterHud } from '@/lib/moon-store';
import { ABC, back, filled, leftIn, lost, mixed, right, SHARES, SHUT, SMALL, STUFF, STUFF_NAMES, tested, WATER_HINTS, WATER_NEXT, WATER_NOTES, WATER_SAY, waterTip, wrongFluid, wrongGates, wrongShare, type Fluid, type Gates, type WaterNear, type WaterStep } from '@/lib/moon-water';
import { clamp } from './kit';
import type { SuitSound } from './sound';
import { BUTTON, fluidAt, gateAt, RUN, type WaterRoom } from './water-room';

/** g = a gate, f = a fluid */
type Spot = 'tank' | 'wheel' | `g${number}` | `f${number}`;
interface Work { at: THREE.Vector3; t: number; stand: THREE.Vector3; roll: number; /** the eye comes nearer */ plug: true; time: number; reach: number; spot: Spot; did: boolean; deed: 'read' | 'gate' | 'more' | 'less' | 'test' | 'fill' }
const GRIP = 0.1, NEAR = 0.62;
/** While the pump runs he steps back and watches: beside the ball and the spare machine, and for the long tube under the line from the
 * eye to the dots. So he stays in the picture and never hides a dot; scripts/check-moon-water-job.ts measures it.
 * x, z = where he may stand; focus = where he looks himself. */
export const FILMS = {
  filter: { eye: [-2.35, 2.0, 0.15], look: [-1.95, 1.62, -2.5], focus: [-2.25, 1.75, -2.5], x: [-1.35, -1.25], z: -1.25 },
  tube: { eye: [0.35, 2.9, 1.85], look: [0.35, 0.62, -2.0], focus: [0.4, 1.4, -2.5], x: [-0.4, 1.1], z: 0.42 },
  spare: { eye: [0.95, 2.0, 0.3], look: [0.3, 1.45, -2.55], focus: [1.2, 1.4, -2.55], x: [0.02, 0.12], z: -1.2 },
} as const;
/** seconds: he steps back first, then the pump runs */
export const STEP_BACK = 1.4;
const PLACE: Record<Spot, THREE.Vector3> = { tank: BUTTON, wheel: gateAt(0) };
[0, 1, 2, 3].forEach((i) => { PLACE[`g${i}`] = gateAt(i); }); [0, 1, 2].forEach((i) => { PLACE[`f${i}`] = fluidAt(i); });
/** where the feet stand, so that the right hand can reach the place */
export const STAND = Object.fromEntries((Object.keys(PLACE) as Spot[]).map((k) => [k, new THREE.Vector3(PLACE[k].x - 0.33, 0, k === 'tank' ? -1.52 : -1.62)])) as Record<Spot, THREE.Vector3>;
const kindOf = (k: Spot | null): WaterNear => (!k ? null : k === 'tank' || k === 'wheel' ? k : k[0] === 'g' ? 'gate' : 'fluid');
const LETTER = (i: number): string => ABC[i];

export class WaterJob {
  step: WaterStep = 'tank';
  active = false;
  /** the eye stands where the whole machine is seen, until the student moves */
  shot = false;
  readonly view = { eye: new THREE.Vector3(), look: new THREE.Vector3(), focus: new THREE.Vector3() };
  private readonly feet = new THREE.Vector3();
  /** where he stands to watch the pump, until the student moves */
  get watch(): THREE.Vector3 | null { return this.active && this.shot ? this.feet : null; }
  act: Work | null = null;
  readonly hit = false;
  readonly carry = false;
  private near: Spot | null = null;
  private hints = 0;
  private time = 0;
  private gates: Gates = { ...SHUT };
  /** the place of the water wheel */
  private wheel = 0;
  /** the pump runs: for how long already, and how long in all */
  private run: { t: number; end: number; pop: number } | null = null;
  /** the setting that was tried last: the same thing again would show nothing new */
  private last = '';
  private result: WaterHud['result'] = null;
  private rack: Fluid[] = [];
  private looks = [false, false, false];
  private on: number | null = null;
  private left: WaterHud['left'] = null;
  private tries = 0;
  /** dark for a moment: the spare machine comes */
  private swap = 0;
  private shown = '';
  private readonly me = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  constructor(private readonly room: WaterRoom, private readonly sound: SuitSound) {}

  get busy(): boolean { return this.active; }

  begin(): void {
    this.active = true; this.shot = false; this.act = this.run = this.result = this.on = this.left = this.near = null; this.gates = { ...SHUT }; this.wheel = this.tries = this.swap = this.time = 0; this.last = this.shown = ''; this.rack = []; this.looks = [false, false, false];
    this.room.reset(); this.go('tank');
  }
  end(): void { this.active = this.shot = false; this.act = this.run = null; this.swap = 0; this.room.pumping(false); this.sound.motor(-1); moonHud.set({ water: null }); }

  private go(step: WaterStep): void { this.step = step; this.hints = 0; this.last = ''; this.tell(WATER_NOTES[step]); }
  private get next_(): string | null { return this.run || this.swap ? null : WATER_NEXT[this.step] ?? null; }
  private tell(note: Note): void { this.set({ note }); }
  private no(text: string): void { this.tell({ text, tone: 'no' }); }
  /** the setting now, in one word */
  private get setting(): string { return this.step === 'share' ? `w${this.wheel}` : this.step === 'proof' ? `f${this.on}` : STUFF.map((s) => +this.gates[s]).join(''); }
  private get stale(): boolean { return this.last !== '' && this.last === this.setting; }
  private set(patch: Partial<WaterHud> = {}): void {
    const old = moonHud.get().water, water: WaterHud = { note: WATER_NOTES.tank, prompt: null, tip: '', ...old, step: this.step, next: this.next_, help: !this.next_ && !this.run && !this.swap && (WATER_HINTS[this.step]?.length ?? 0) > this.hints, run: !!this.run, gates: this.gates, share: SHARES[this.wheel], result: this.result, rack: this.rack, looks: this.looks, on: this.on, left: this.left, tries: this.tries, ...patch };
    moonHud.set({ water });
  }

  place(): { at: THREE.Vector3; name: string } | null {
    if (this.act || this.run || this.swap || this.next_) return null;
    const near = kindOf(this.near);
    if (this.step === 'tank') return near ? null : { at: this.v.set(-3.2, 2.42, -2.3), name: 'Used water' };
    if (this.step === 'tube') return near ? null : { at: this.v.set(0, 1.95, -2.4), name: 'Four gates' };
    if (this.step === 'share') return near ? null : { at: this.v.copy(PLACE.wheel).setY(1.95), name: 'Water wheel' };
    if (this.step === 'proof') return near || (this.on !== null && !this.stale) ? null : { at: this.v.copy(PLACE.f1).setY(1.98), name: 'Fluids A, B, C' };
    return null;
  }

  /** Enter: the student has read the note. */
  next(): void {
    if (!this.next_ || this.act) return;
    this.shot = false;
    if (this.step === 'known') this.go('filter');
    else if (this.step === 'through') this.go('tube');
    else if (this.step === 'chosen') { this.result = null; this.wheel = 0; this.room.turn(0); this.go('share'); }
    else if (this.step === 'enough') { this.swap = 0.001; moonHud.set({ fade: 'To the spare machine…' }); this.set({ prompt: null }); }
    else if (this.step === 'done') moonHud.set({ phase: 'done' });
  }
  hint(): void { const h = WATER_HINTS[this.step]; if (!h || this.run || this.hints >= h.length) return; this.hints += 1; this.tell(h[this.hints - 1]); }

  /** Q: the pump. */
  toggle(): void {
    if (this.run || this.act || this.swap || this.next_) return;
    if (this.step === 'filter') { this.room.start('filter'); this.film('filter'); this.pump(RUN.filter); return; }
    if (this.step !== 'tube' && this.step !== 'share' && this.step !== 'proof') return;
    if (this.step === 'proof' && this.on === null) { this.no(WATER_SAY.noFluid); return; }
    if (this.stale) { this.no(WATER_SAY.again); return; }
    this.last = this.setting; this.result = null;
    if (this.step === 'proof') { this.tries += 1; this.left = null; this.room.fill(this.on!); this.film('spare'); this.pump(RUN.spare); return; }
    this.room.start('tube', this.gates, this.step === 'share' ? SHARES[this.wheel] : 100 - 1); // while the gates are chosen, a little water always carries the rest away
    this.film('tube'); this.pump(RUN.tube);
  }
  private film(what: keyof typeof FILMS): void { const f = FILMS[what]; this.view.eye.fromArray(f.eye); this.view.look.fromArray(f.look); this.view.focus.fromArray(f.focus); this.feet.set(clamp(this.me.x, f.x[0], f.x[1]), 0, f.z); this.shot = true; }
  private pump(end: number): void { this.run = { t: -STEP_BACK, end, pop: 0 }; this.sound.thud(0.3); this.sound.motor(0.35); this.set({ prompt: null, note: { text: WATER_SAY.running, tone: 'see' } }); }

  /** E: the tank, a gate, the wheel, a fluid. */
  press(): boolean {
    const s = this.near;
    if (!s || this.act || this.run || this.swap || this.next_) return true;
    this.shot = false;
    if (s === 'tank') this.start(s, 'read');
    else if (s === 'wheel') { if (this.wheel === SHARES.length - 1) this.no(WATER_SAY.most); else this.start(s, 'more'); }
    else if (s[0] === 'g') this.start(s, 'gate');
    else { const i = Number(s[1]); if (!this.looks[i]) this.start(s, 'test'); else if (this.on !== i) this.start(s, 'fill'); }
    return true;
  }
  /** X: the water wheel the other way. */
  take(): void {
    if (this.near !== 'wheel' || this.act || this.run || this.swap || this.next_) return;
    this.shot = false; if (this.wheel === 0) this.no(WATER_SAY.least); else this.start('wheel', 'less');
  }

  private start(spot: Spot, deed: Work['deed']): void {
    const stand = STAND[spot], reach = clamp(this.v.copy(this.me).setY(0).distanceTo(stand) / 1.5 + 0.14, 0.36, 0.95), at = PLACE[spot].clone(); at.z += GRIP;
    this.act = { at, t: reach + 0.62, stand, roll: 0, plug: true, time: 0, reach, spot, did: false, deed }; this.set({ prompt: null });
  }

  look(pos: THREE.Vector3, walking: boolean): void {
    this.me.copy(pos);
    const spots: Spot[] = this.run || this.swap || this.next_ ? [] : this.step === 'tank' ? ['tank'] : this.step === 'tube' ? ['g0', 'g1', 'g2', 'g3'] : this.step === 'share' ? ['wheel'] : this.step === 'proof' ? ['f0', 'f1', 'f2'] : [];
    let best: Spot | null = null, far = NEAR;
    if (walking) for (const s of spots) { const d = Math.hypot(pos.x - STAND[s].x, pos.z - STAND[s].z); if (d < far) { far = d; best = s; } }
    this.near = best;
    const i = Number(best?.[1]), kind = kindOf(best); let prompt: WaterHud['prompt'] = null;
    if (!this.act) {
      if (kind === 'tank') prompt = { e: 'Read the screen' };
      else if (kind === 'gate') prompt = { e: `${this.gates[STUFF[i]] ? 'Close' : 'Open'} the gate: ${STUFF_NAMES[STUFF[i]]}` };
      else if (kind === 'wheel') prompt = { ...(this.wheel < SHARES.length - 1 ? { e: 'More water back' } : {}), ...(this.wheel ? { x: 'Less water back' } : {}) };
      else if (kind === 'fluid') prompt = !this.looks[i] ? { e: `Test fluid ${LETTER(i)}` } : this.on !== i ? { e: `Use fluid ${LETTER(i)}` } : null;
    }
    const was = moonHud.get().water, tip = this.act || this.swap ? was?.tip ?? '' : waterTip({ step: this.step, next: !!this.next_, near: kind === 'fluid' && this.on === i ? null : kind, run: !!this.run, stale: this.stale, opened: STUFF.filter((s) => this.gates[s]).length, seen: kind === 'fluid' && this.looks[i], looks: this.looks.filter(Boolean).length, on: this.on !== null });
    if (was?.prompt?.e !== prompt?.e || was?.prompt?.x !== prompt?.x || was?.tip !== tip) this.set({ prompt, tip });
  }

  update(dt: number, playing: boolean): void {
    if (playing) this.time += dt;
    if (this.act) this.works(dt);
    this.room.pumping(!!this.run && this.run.t >= 0 && playing);
    if (this.run && playing) this.runs(dt);
    if (this.swap && playing) this.swaps(dt);
    const beat = 1.3 + Math.sin(this.time * 6) * 0.5, here = (s: Spot) => (this.near === s && !this.act ? beat : 0);
    this.room.mark('tank', 0, here('tank'));
    STUFF.forEach((s, i) => this.room.mark('gate', i, i === 0 && this.step === 'share' ? here('wheel') : here(`g${i}`) || (this.gates[s] ? 0.9 : 0), this.gates[s] && this.near !== `g${i}`));
    if (this.rack.length) ABC.forEach((_, i) => this.room.mark('fluid', i, here(`f${i}`) || (this.on === i ? 0.9 : 0), this.on === i && this.near !== `f${i}`));
    this.sign();
  }

  /** The big screen: only what is set and what came out, never what is right. */
  private sign(): void {
    const r = this.run, go = '#8fd8ff', calm = '#ffd574';
    if (this.step === 'proof' || (this.step === 'done' && this.rack.length)) { this.room.notice('SPARE MACHINE', r ? 'Cleaning the model blood' : this.on === null ? 'No fluid yet' : `Fluid ${LETTER(this.on)}${this.left ? ` · urea left: ${this.left.urea} %` : ' is in the box'}`, r ? go : calm); return; }
    const text = r ? 'The pump is running' : this.step === 'share' || this.step === 'enough' ? (this.result ? `${SHARES[this.wheel]} % back · ${lost(SHARES[this.wheel])} litres lost in a day` : `Water back: ${SHARES[this.wheel]} %`) : this.result ? `Back: ${STUFF.filter((s) => this.result![s]).map((s) => STUFF_NAMES[s].toLowerCase()).join(', ') || 'nothing'}` : 'The pump is off';
    this.room.notice('WATER MACHINE', text, r ? go : calm);
  }

  /** The hand is on its way: the feet step close, the glove does its work, then it lets go. */
  private works(dt: number): void {
    const a = this.act!; a.time += dt; a.t -= dt;
    a.roll = a.deed === 'gate' || a.deed === 'more' || a.deed === 'less' ? (a.deed === 'less' ? -0.6 : 0.6) * Math.sin(clamp((a.time - a.reach) / 0.45, 0, 1) * Math.PI) : 0;
    if (!a.did && a.time > a.reach + 0.12) {
      a.did = true; const i = Number(a.spot[1]);
      if (a.deed === 'read') { this.room.gauge(true); this.sound.radio(); }
      else if (a.deed === 'gate') { const s = STUFF[i]; this.gates = { ...this.gates, [s]: !this.gates[s] }; this.room.gate(i, this.gates[s]); this.result = null; this.sound.plug(this.gates[s] ? 1 : 2); }
      else if (a.deed === 'more' || a.deed === 'less') { this.wheel += a.deed === 'more' ? 1 : -1; this.room.turn(this.wheel); this.result = null; this.sound.plug(0); }
      else if (a.deed === 'test') { this.looks = this.looks.map((l, k) => l || k === i); this.room.tested(i); this.sound.radio(); }
      else { this.on = i; this.left = null; this.last = ''; /* new model blood: the pump may always run again */ this.room.fill(i); this.sound.plug(0); this.sound.bubble(); }
      this.set();
    }
    if (a.t > 0) return;
    this.act = null; const i = Number(a.spot[1]);
    if (a.deed === 'read') this.go('known'); else if (a.deed === 'test') this.tell(tested(this.rack[i], LETTER(i))); else if (a.deed === 'fill') this.tell(filled(LETTER(i)));
  }

  /** The pump runs; at the end the student sees what came of it. */
  private runs(dt: number): void {
    const r = this.run!; r.t += dt; if (r.t < 0) return;
    if ((r.pop -= dt) < 0) { r.pop = 0.16 + Math.random() * 0.2; this.sound.bubble(); }
    if (this.step === 'proof') {
      const k = clamp(r.t / r.end, 0, 1), f = this.rack[this.on!]; this.room.clean(k); this.left = Object.fromEntries(SMALL.map((s) => [s, leftIn(f, s, k)])) as WaterHud['left'];
      const key = SMALL.map((s) => this.left![s]).join(); if (key !== this.shown) { this.shown = key; this.set(); }
    }
    if (r.t < r.end) return;
    this.run = null; this.sound.motor(-1);
    if (this.step === 'filter') { this.room.pumping(false); this.sound.radio(); this.go('through'); return; }
    if (this.step === 'proof') { const f = this.rack[this.on!]; if (f === 'good') this.win('done'); else { this.sound.clunk(); this.tell(wrongFluid(f, LETTER(this.on!))); } return; }
    this.room.stop(); const share = SHARES[this.wheel];
    if (this.step === 'tube') { this.result = back(this.gates, 99); if (right(this.gates)) this.win('chosen'); else { this.sound.clunk(); this.tell(wrongGates(this.gates)); } return; }
    this.result = back(this.gates, share); if (share === 99) this.win('enough'); else { this.sound.clunk(); this.tell(wrongShare(share)); }
  }
  private win(step: WaterStep): void { this.sound.chime(); this.go(step); }

  /** In the dark the first machine goes and the spare one comes. */
  private swaps(dt: number): void {
    const was = this.swap; this.swap += dt;
    if (was < 1.3 && this.swap >= 1.3) { this.shot = false; this.rack = mixed(); this.looks = [false, false, false]; this.on = this.left = null; this.tries = 0; this.room.swap(true, this.rack); moonHud.set({ fade: null }); }
    if (this.swap > 2) { this.swap = 0; this.go('proof'); }
  }
}
