// Superbug Survival, job 5 "Break the chain": the superbugs in the middle, three ways out (dirty hands, dirty water, a body that does
// not know them) and three people at the ends. Five things float round them; the probe's light carries one at a time to a way. Three of
// them close a way each, two only make it worse. Ways and things change places in every game. The arrow leads to things, never to the right one.
import * as THREE from 'three';
import { bugHud, type AnyFact } from '@/lib/superbug-store';
import { nameTag } from '../cell-rescue/world';
import type { Bug, Home } from './colony';
import type { MedicineJob } from './medicine';
import type { JobTools } from './odd';
import { Foam, door, makeFloor, makeTool, wall, type ToolId, type WayId } from './links';
import { GROUND, jelly, makeRing, makeWhite, u } from './world';

const NAMES: Record<WayId, string> = { hands: 'Dirty hands', water: 'Dirty water', body: 'Unprepared body' };
/** what the label says once the way is closed */
const CLOSED: Record<WayId, string> = { hands: 'Clean hands', water: 'Clean water', body: 'Prepared body' };
const TOOLS: Record<ToolId, { name: string; short: string; the: string }> = {
  soap: { name: 'Soap', short: 'Soap', the: 'the soap' },
  clean: { name: 'Clean drinking water', short: 'Clean water', the: 'the clean water' },
  vaccine: { name: 'Vaccine', short: 'Vaccine', the: 'the vaccine' },
  more: { name: 'More medicine, just in case', short: 'More medicine', the: 'more medicine' },
  share: { name: 'Tablets to share', short: 'Tablets', the: 'the tablets' },
};
const RIGHT: Record<WayId, { tool: ToolId; text: string; fact: AnyFact }> = {
  hands: { tool: 'soap', text: 'Closed! Soap takes them off the hands, so they cannot get from hand to hand.', fact: 'cleanWater' },
  water: { tool: 'clean', text: 'Closed! Nobody drinks them any more. Clean water and clean toilets stop many infections.', fact: 'cleanWater' },
  body: { tool: 'vaccine', text: 'Closed! There are vaccines against some bacteria. They show the white blood cells the enemy early: now they know it.', fact: 'vaccines' },
};
/** A good thing at another way: it comes back, and it is not a wrong move. */
const OTHER: Partial<Record<ToolId, Partial<Record<WayId, string>>>> = {
  soap: { water: 'Soap is good, but nobody can drink soapy water. It comes back to you.', body: 'Soap is good, but it only works on the outside of the body. It comes back to you.' },
  clean: { hands: 'Good water to drink, but water alone leaves many of them on the skin. It comes back to you.', body: 'Good water to drink, but the white blood cells are still asleep. It comes back to you.' },
  vaccine: { hands: 'A vaccine works inside the body, not on the skin. It comes back to you.', water: 'A vaccine works inside the body, not in water. It comes back to you.' },
};
const LINE = {
  show: 'These are superbugs. They have three ways to reach other people: dirty hands, dirty water, and a body that does not know them yet.',
  play: 'Close all three ways! Take one of the five things and use it at a way. Be careful: not all five help.',
  two: 'One way is closed. Now they all push into the other two.',
  one: 'Two ways are closed. Only one is still open!',
  end: 'All three ways are closed! The superbugs are still there, but now they cannot reach anybody.',
};
const HUB = 6.2, LINK = 3.6, PLACE = 5.4, AT = HUB + LINK - 0.1, END = AT + LINK + PLACE - 0.1, GAP = 1.35;
/** how near the probe must be, how many superbugs fit into a place, how many live in the middle */
const TAKE = 4.2, USE = 4.6, CROWD = 8;
const { damp, clamp } = THREE.MathUtils;

interface White { group: THREE.Group; wake: (k: number) => void; way: Way; prey: Bug | null; eaten: Bug[]; awake: number; phase: number }
interface Way {
  id: WayId; a: number; c: number; s: number; x: number; z: number; place: Home; closed: boolean; clean: number; wait: number; crowd: number;
  floor: ReturnType<typeof makeFloor>; ring: ReturnType<typeof makeRing>; end: ReturnType<typeof makeRing>; doors: THREE.Group[]; flash: number;
  tags: THREE.Sprite[]; /** superbugs that still hurry into the space a wrong medicine made */ rush: number;
}
interface Thing { id: ToolId; group: THREE.Group; spin: THREE.Group; tag: THREE.Sprite; home: THREE.Vector3; state: 'home' | 'beam' | 'use' | 'gone'; size: number; seed: number }
interface Trip { way: Way; lane: number; back: boolean }

export class ChainJob {
  state: 'off' | 'rest' | 'swap' | 'show' | 'play' | 'use' | 'watch' | 'end' | 'won' = 'off';
  wrong = 0;
  readonly ways: Way[] = [];
  readonly things: Thing[] = [];
  private readonly world = new THREE.Group();
  private readonly hub: Home = { x: 0, z: 0, r: HUB - 0.3 };
  private readonly trips = new Map<Bug, Trip>();
  private readonly leaving: { b: Bug; up: boolean }[] = [];
  private readonly whites: White[] = [];
  private foam: Foam | null = null;
  private carried: Thing | null = null;
  private goal1: Way | null = null;
  private wave: { x: number; z: number; reach: number; way: Way } | null = null;
  private readonly pulses: { ring: ReturnType<typeof makeRing>; wait: number }[] = [];
  private through = 0;
  private spread: number[] = [];
  private every = 0;
  private flight = 0;
  private t0 = 0;
  private hold = 0;
  private built = false;
  private popAt = 0;
  private readonly from = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();

  constructor(private readonly t: JobTools, private readonly med: MedicineJob, private readonly low: boolean, private readonly changed: () => void, private readonly clear: () => void, private readonly stop: () => void, private readonly finish: () => void) { this.world.visible = false; t.scene.add(this.world); }

  start(): void { this.state = 'rest'; this.t0 = 0; }
  get on(): boolean { return this.state !== 'off'; }
  /** 1 = the whole chain is in sight; while the student works, most of it */
  get wide(): number { return this.state === 'rest' ? 0.2 : this.state === 'swap' || this.state === 'show' || this.state === 'end' || this.state === 'won' ? 1 : 0.5; }
  get locked(): boolean { return this.state !== 'play' && this.state !== 'rest'; }
  private get open(): Way[] { return this.ways.filter((w) => !w.closed); }

  /* ---------------------------------------------------------------- what the student can do */

  private thingNear(p: THREE.Vector3): Thing | null {
    let best: Thing | null = null, d = TAKE; for (const x of this.things) { if (x.state !== 'home') continue; const k = Math.hypot(x.home.x - p.x, x.home.z - p.z); if (k < d) { d = k; best = x; } }
    return best;
  }
  private wayNear(p: THREE.Vector3): Way | null { return this.ways.find((w) => Math.hypot(w.x - p.x, w.z - p.z) < USE) ?? null; }

  /** With empty hands the arrow leads to the nearest thing. With a thing on board the student chooses the way. */
  goal(p: THREE.Vector3): THREE.Vector3 | null {
    if (this.state !== 'play' || this.carried || this.thingNear(p)) return null;
    let best: Thing | null = null, d = 1e9; for (const x of this.things) if (x.state === 'home') { const k = Math.hypot(x.home.x - p.x, x.home.z - p.z); if (k < d) { d = k; best = x; } }
    return best ? this.spot.set(best.home.x, 0, best.home.z) : null;
  }
  prompt(p: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if ((this.state === 'rest' && this.t0 > 1) || (this.state === 'show' && this.t0 > 1.2) || (this.state === 'end' && this.t0 > 2.5)) return { text: 'Go on', at: this.spot.copy(p) };
    if (this.state !== 'play') return null;
    const x = this.thingNear(p), w = this.wayNear(p);
    if (x) return { text: `Take ${TOOLS[x.id].the}`, at: this.spot.set(x.home.x, 0, x.home.z + 1.5) };
    return w && !w.closed && this.carried ? { text: `Use ${TOOLS[this.carried.id].the} here`, at: this.spot.set(w.x, 0, w.z + 1.4) } : null;
  }

  act(p: THREE.Vector3): void {
    const { t } = this;
    if (this.state === 'rest' || this.state === 'show' || this.state === 'end') { if (this.t0 > (this.state === 'end' ? 2.5 : 1)) this.t0 = 99; return; }
    if (this.state !== 'play') return;
    const x = this.thingNear(p), w = this.wayNear(p), c = this.carried;
    if (x) {
      if (c) { c.state = 'home'; this.carried = null; }
      x.state = 'beam'; this.carried = x; t.sound.grab(0); t.burst(this.spot.copy(x.home), '#8ff5e4', 14, 4); this.show(); return;
    }
    if (!w) { t.sound.bump(); t.say('info', c ? 'Fly to one of the three ways, then press Space to use it there.' : 'Fly to one of the five things, then press Space to take it.'); return; }
    if (w.closed) { t.sound.bump(); t.say('info', 'This way is closed already. Go to one that is still open.'); return; }
    if (!c) { t.sound.bump(); t.say('info', 'You carry nothing. Fly to one of the five things and take it, then come back.'); return; }
    this.state = 'use'; this.flight = 0; c.state = 'use'; this.goal1 = w; this.from.copy(c.group.position); t.sound.dash(); bugHud.set({ prompt: null });
  }

  /** The thing has arrived in the middle of the way. */
  private arrive(w: Way, x: Thing): void {
    const { t } = this, { tool, text, fact } = RIGHT[w.id]; this.spot.set(w.x, 0.6, w.z);
    if (x.id === tool) {
      x.state = 'gone'; this.carried = null; this.shut(w); this.state = 'watch'; this.hold = 2.6; this.t0 = 0;
      const n = this.open.length; t.sound.step(); if (w.id === 'water') t.sound.wash();
      t.burst(this.spot, w.id === 'hands' ? '#d8ffff' : w.id === 'water' ? '#7cc8ff' : '#a8ffb0', 70, 8);
      t.say('good', text, fact); this.show(); bugHud.set({ line: n === 2 ? LINE.two : n === 1 ? LINE.one : LINE.end });
      return;
    }
    const other = OTHER[x.id]?.[w.id];
    if (other) { x.state = 'beam'; this.state = 'play'; t.sound.bump(); t.burst(this.spot, '#9fb8c0', 16, 4); t.say('info', other); this.show(); return; }
    // medicine where nobody needs it: the ordinary bacteria die, the superbugs get their space
    x.state = 'gone'; this.carried = null; this.wrong += 1; this.state = 'watch'; this.hold = 5.4; this.t0 = 0; w.flash = 1;
    const far = x.id === 'more', had = t.colony.bugs.some((b) => b.home === w.place && !b.strong && !b.dead);
    this.wave = far ? { x: w.x, z: w.z, reach: AT + 5, way: w } : { x: w.place.x, z: w.place.z, reach: PLACE, way: w };
    u.uWaveAt.value.set(this.wave.x, this.wave.z); u.uReach.value = this.wave.reach; u.uWave.value = 0.05; u.uMist.value = 1; this.med.grains.visible = true; w.crowd = CROWD + 7; w.rush = 9; w.wait = 0;
    t.sound.wrong(); t.sound.wash(); t.burst(this.spot, '#b9a4ff', 60, 9);
    const died = had ? 'The ordinary bacteria died, and the superbugs took their space.' : 'The superbugs do not even feel it.';
    if (far) t.say('wrong', `Medicine “just in case” closes no way. ${died}`, 'notNeeded'); else t.say('wrong', `Shared tablets close no way. ${died} Tablets are only for the one the doctor gave them to.`, 'neverShare');
    this.changed(); this.show();
  }

  private shut(w: Way): void {
    w.closed = true; w.tags[0].visible = false; w.tags[1].visible = true; for (const d of w.doors) { d.visible = true; d.scale.y = 0.01; }
    if (w.id === 'hands') this.foam!.start();
    for (const [b, trip] of this.trips) {
      if (trip.way !== w) continue; const s = b.x * w.c + b.z * w.s;
      if (w.id === 'body' && s > AT - LINK) { trip.back = false; continue; } // the white blood cells take care of these
      if (w.id !== 'body' && Math.abs(s - AT) < LINK) { this.trips.delete(b); this.leaving.push({ b, up: w.id === 'hands' }); b.lift = 0.001; continue; }
      trip.back = s < AT;
    }
  }

  private show(): void {
    const c = this.carried;
    bugHud.set({ ways: this.ways.map(({ id, closed }) => ({ id, name: NAMES[id], closed })), carry: c ? TOOLS[c.id].short : null, through: this.through });
  }

  /* ---------------------------------------------------------------- one frame */

  update(dt: number, time: number, playing: boolean, probe: THREE.Vector3): void {
    if (this.state === 'off') return;
    if (playing) this.t0 += dt;
    if (this.state === 'rest' && this.t0 > 6.5) { this.state = 'swap'; this.t0 = 0; bugHud.set({ dark: true, prompt: null }); }
    if (this.state === 'swap') {
      if (!this.built && this.t0 > 0.55) { this.clear(); this.build(); probe.set(0, 0, 8); bugHud.set({ line: LINE.show, note: null, race: null, samples: null, sample: null }); this.show(); }
      if (this.t0 > 1) { this.state = 'show'; this.t0 = 0; bugHud.set({ dark: false }); }
    }
    if (!this.built) return;
    if (this.state === 'show' && this.t0 > 8) { this.state = 'play'; bugHud.set({ line: LINE.play }); }
    if (this.state === 'use') {
      const x = this.carried!, w = this.goal1!; this.flight = Math.min(1, this.flight + dt / 0.6); const k = this.flight * this.flight * (3 - 2 * this.flight);
      x.group.position.lerpVectors(this.from, this.spot.set(w.x, 0.5, w.z), k); x.group.position.y += Math.sin(this.flight * Math.PI) * 1.6;
      if (this.flight >= 1) this.arrive(w, x);
    }
    if (this.state === 'watch' && this.t0 > this.hold) {
      this.t0 = 0; if (this.open.length) this.state = 'play'; else this.ending();
    }
    if (this.state === 'end' && this.t0 > 9) { this.state = 'won'; this.finish(); }
    this.moveThings(dt, time, probe); this.traffic(dt, time); this.medicine(dt); this.hunt(dt, time); this.scenery(dt, time);
    this.every -= dt; if (playing && this.every < 0 && this.state !== 'won') { this.every = 0.5; this.spread = [...this.spread, this.through].slice(-120); bugHud.set({ spread: this.spread, through: this.through }); }
  }

  private ending(): void {
    const c = this.t.colony; this.state = 'end'; this.stop(); this.t.sound.go();
    c.growth = 0; c.strongGrow = false;
    this.t.say('good', 'Fewer infections, so less medicine is needed. Then the medicine still works on the day somebody really needs it.');
    for (const w of this.ways) for (let i = 0; i < 2; i++) { const ring = makeRing(new THREE.Color(0.35, 1.0, 0.5), 0.97, 1, 0); ring.position.set(w.place.x, GROUND + 0.5, w.place.z); this.world.add(ring); this.pulses.push({ ring, wait: i * 1.3 }); }
  }

  private moveThings(dt: number, time: number, probe: THREE.Vector3): void {
    for (const x of this.things) {
      const g = x.group, to = x.state === 'beam' ? this.spot.set(probe.x, 0.35, probe.z) : this.spot.copy(x.home); // it hangs in the light of the lamp
      if (x.state === 'home' || x.state === 'beam') { to.y += Math.sin(time * 1.5 + x.seed) * 0.14; const k = x.state === 'beam' ? 9 : 3; g.position.set(damp(g.position.x, to.x, k, dt), damp(g.position.y, to.y, k, dt), damp(g.position.z, to.z, k, dt)); }
      x.size = damp(x.size, x.state === 'gone' || this.state === 'end' || this.state === 'won' ? 0 : x.state === 'home' ? 1 : 0.78, 6, dt); g.scale.setScalar(Math.max(0.001, x.size)); g.visible = x.size > 0.02;
      x.spin.rotation.y = Math.sin(time * 0.9 + x.seed) * 0.5;
      x.tag.visible = x.state === 'home' && this.state !== 'end' && this.state !== 'won'; x.tag.position.set(g.position.x, 0.6, g.position.z + 2.5);
    }
  }

  /** The superbugs leave the middle one after the other, through every way that is open. */
  private traffic(dt: number, time: number): void {
    const { t } = this, c = t.colony, open = this.open, most = this.low ? 24 : 36; let inside = 0; for (const b of c.bugs) if (b.home === this.hub && !b.dead && !b.lift) inside++;
    if (this.state !== 'end' && this.state !== 'won') c.growth = open.length && inside < most ? 1 : 0;
    for (const w of open) {
      w.wait -= dt; if (w.wait > 0 || inside < 8) continue;
      const hurry = w.rush > 0; if (hurry) w.rush--;
      w.wait = hurry ? 0.16 : (0.62 + Math.random() * 0.5) * open.length * (this.state === 'show' ? 0.5 : 1);
      let best: Bug | null = null, d = 1e9; for (const b of c.bugs) { if (b.home !== this.hub || b.dead || b.lift || b.pinch) continue; const k = Math.hypot(b.x - w.c * HUB, b.z - w.s * HUB); if (k < d) { d = k; best = b; } }
      if (best) { best.home = undefined; best.still = true; best.pace = (hurry ? 5.4 : 2.5) + Math.random() * 0.9; this.trips.set(best, { way: w, lane: Math.random() * 2 - 1, back: false }); inside--; }
    }
    for (const [b, trip] of this.trips) {
      if (b.dead || b.lift) { this.trips.delete(b); continue; }
      const w = trip.way, s = b.x * w.c + b.z * w.s, l = b.z * w.c - b.x * w.s;
      if (trip.back && s < HUB - 1.2) { b.home = this.hub; b.still = false; b.pace = 0.7 + Math.random() * 0.7; this.trips.delete(b); continue; }
      if (!trip.back && s > END - PLACE + 1.4) {
        b.home = w.place; b.pace = 0.7 + Math.random() * 0.7; this.trips.delete(b); w.flash = 1; this.through += 1;
        if (time > this.popAt) { this.popAt = time + 0.35; t.sound.pop(this.through); }
        continue;
      }
      const to = trip.back ? -1 : 1, next = (s + to * 1.5 - AT) / LINK, room = Math.abs(next) < 1 ? Math.sqrt(1 - next * next) * 2.3 : 0, side = clamp((trip.lane * Math.max(0.35, room) - l) * 0.75, -1.4, 1.4);
      const want = Math.atan2(-(to * w.s + side * w.c), to * w.c - side * w.s), turn = Math.atan2(Math.sin(want - b.way), Math.cos(want - b.way));
      b.way += turn * Math.min(1, dt * 5); b.run = 1; b.turn = 0;
    }
    // more than a place can hold: the oldest fade out
    for (const w of this.ways) { w.crowd = damp(w.crowd, CROWD, 0.12, dt); const here = c.bugs.filter((b) => b.home === w.place && b.strong && !b.dead && !b.lift); if (here.length > w.crowd + 1) { here[0].lift = 0.001; this.leaving.push({ b: here[0], up: false }); } }
    for (let i = this.leaving.length - 1; i >= 0; i--) { const { b, up } = this.leaving[i]; b.lift = Math.min(1, b.lift + dt / (up ? 1.5 : 0.8)); if (up) b.y += dt * 1.5; if (b.lift >= 1) this.leaving.splice(i, 1); }
  }

  /** The violet wave of a wrong move. */
  private medicine(dt: number): void {
    const v = this.wave; if (!v) return;
    const { t } = this, r = (u.uWave.value += dt * 7), c = t.colony;
    for (const b of c.bugs) {
      const d = Math.hypot(b.x - v.x, b.z - v.z); if (d > r || d > v.reach || b.dead || b.fuse >= 0) continue;
      if (b.strong) { b.busy = Math.max(b.busy, 0.35); continue; }
      b.fuse = 0.05 + Math.random() * 0.4; if (Math.random() < 0.5) t.burst(this.spot.set(b.x, 0.4, b.z), '#b9a4ff', 3, 3.4);
    }
    if (r < v.reach + 3) return;
    this.wave = null; c.haste = 2.6; // free space: the superbugs of this place split at once
    const here = c.bugs.filter((b) => b.home === v.way.place && b.strong && !b.dead && !b.lift);
    for (const b of here.slice(0, 7)) { b.half = Math.max(b.half, 1.02); b.pinch = 0.001; }
  }

  /** White blood cells: they catch what comes in, but too much comes while the way is open. In the unprepared body they sleep. */
  private hunt(dt: number, time: number): void {
    for (const w of this.whites) {
      const way = w.way, up = way.id !== 'body' || way.closed ? 1 : 0, many = !way.closed && way.crowd > CROWD + 2, p = w.group.position; w.awake = damp(w.awake, up, 1.6, dt); w.wake(w.awake);
      const mine = (b: Bug) => b.strong && !b.dead && !b.lift && (b.home === way.place || (way.closed && this.trips.get(b)?.way === way && !this.trips.get(b)!.back));
      if (w.prey && !mine(w.prey)) w.prey = null;
      if (many) w.prey = null;
      if (!w.prey && w.awake > 0.6 && !many) { let d = 1e9; for (const b of this.t.colony.bugs) { if (!mine(b)) continue; const k = Math.hypot(b.x - p.x, b.z - p.z); if (k < d && !this.whites.some((o) => o.prey === b)) { d = k; w.prey = b; } } }
      const b = w.prey, tx = b ? b.x : way.place.x + Math.cos(time * 0.24 + w.phase) * 2.4, tz = b ? b.z : way.place.z + Math.sin(time * 0.31 + w.phase) * 2.4, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1, go = Math.min(d, (b ? (way.closed ? 4.4 : 1.5) : 0.5) * (0.15 + 0.85 * w.awake) * dt);
      p.x += (dx / d) * go; p.z += (dz / d) * go; w.group.rotation.y = Math.sin(time * 0.5 + w.phase) * 0.6;
      if (b && d < 1.5) { b.lift = 0.001; this.trips.delete(b); w.eaten.push(b); w.prey = null; if (way.closed) { this.t.sound.give(w.eaten.length); this.t.burst(this.spot.set(b.x, 0.5, b.z), '#dff6ff', 10, 3); } }
      for (let i = w.eaten.length - 1; i >= 0; i--) { const e = w.eaten[i], k = Math.min(1, dt * 7); e.lift = Math.min(1, e.lift + dt / 0.9); e.x += (p.x - e.x) * k; e.z += (p.z - e.z) * k; if (e.lift >= 1) w.eaten.splice(i, 1); }
    }
  }

  private scenery(dt: number, time: number): void {
    for (const w of this.ways) {
      if (w.closed) { w.clean = Math.min(1, w.clean + dt / 1.7); w.floor.material.uniforms.uClean.value = w.clean; for (const d of w.doors) d.scale.y = damp(d.scale.y, 1, 3.4, dt); }
      w.flash = Math.max(0, w.flash - dt * 1.6);
      const ok = w.clean, beat = 0.5 + 0.5 * Math.sin(time * 3.2 + w.a), f = w.flash * (1 - ok);
      w.ring.material.color.setRGB(1 - 0.65 * ok, 0.3 + 0.7 * ok, 0.12 + 0.3 * ok); w.ring.material.opacity = 0.42 + 0.4 * ok + 0.3 * beat * (1 - ok);
      w.end.material.color.setRGB(0.3 + 0.7 * f, 0.75 - 0.45 * f + 0.25 * ok, 0.7 - 0.55 * f - 0.3 * ok); w.end.material.opacity = 0.4 + 0.45 * f + 0.4 * ok;
    }
    this.foam?.update(dt);
    if (this.state === 'end' || this.state === 'won') for (const { ring, wait } of this.pulses) { const k = ((this.state === 'won' ? 9 : this.t0) - wait) % 2.6; const on = this.t0 > wait || this.state === 'won'; ring.visible = on; if (on) { const q = Math.max(0, k) / 2.6; ring.scale.setScalar(PLACE * (1 + 0.9 * q)); ring.material.opacity = 0.75 * (1 - q) ** 1.6; } }
  }

  /* ---------------------------------------------------------------- the chain */

  private build(): void {
    this.built = true;
    const { t, low } = this, mix = <T,>(list: T[]): T[] => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
    const at = [150, 270, 30].map((d) => (d * Math.PI) / 180), half = (r: number) => Math.asin(GAP / r);
    this.world.add(wall(0, 0, HUB, at, half(HUB), 1.7, low));
    const cell = new THREE.SphereGeometry(1, 36, 22), skin = jelly([0.16, 0.34, 0.46], [0.014, 0.042, 0.062], 0.12, 0.5), core = jelly([0.55, 0.5, 1.0], [0.06, 0.05, 0.16], 0.05, 0.9);
    mix<WayId>(['hands', 'water', 'body']).forEach((id, i) => {
      const a = at[i], c = Math.cos(a), s = Math.sin(a), x = c * AT, z = s * AT, px = c * END, pz = s * END, floor = makeFloor(id, LINK - 0.05), ring = makeRing('#ffffff', LINK - 0.02, LINK + 0.12, 0.6), end = makeRing('#ffffff', PLACE - 0.04, PLACE + 0.12, 0.5);
      floor.position.x = x; floor.position.z = z; ring.position.set(x, GROUND + 0.3, z); end.position.set(px, GROUND + 0.3, pz); ring.visible = end.visible = true;
      const doors = [door(0, 0, HUB, a, half(HUB), 1.7, low), door(px, pz, PLACE, a + Math.PI, half(PLACE), 1.5, low)], tags = [nameTag(NAMES[id], '#eafffbf5', '#06383a', 1.45), nameTag(CLOSED[id], '#c9f7cff5', '#0c4a22', 1.45)];
      for (const tag of tags) { tag.material.color.setScalar(0.72); if (i === 1) tag.position.set(x - LINK - tag.scale.x / 2 - 0.2, 1, z + 0.4); else tag.position.set(x + (i ? 1 : -1) * 0.8, 1, z - LINK - 0.9); }
      tags[1].visible = false;
      this.world.add(floor, ring, end, wall(x, z, LINK, [a, a + Math.PI], half(LINK), 1.3, low), wall(px, pz, PLACE, [a + Math.PI], half(PLACE), 1.5, low), ...doors, ...tags);
      for (let k = 0; k < 3; k++) {
        const b = a + 0.5 + k * 2.1, body = new THREE.Mesh(cell, skin), nucleus = new THREE.Mesh(cell, core), w = 1.35 + k * 0.16;
        body.scale.set(w, 0.5, w * 0.9); body.position.set(px + Math.cos(b) * 3.2, -0.6, pz + Math.sin(b) * 3.2); nucleus.scale.set(0.44, 0.26, 0.4); nucleus.position.copy(body.position); nucleus.position.x += 0.15; body.renderOrder = 3; nucleus.renderOrder = 2; this.world.add(nucleus, body);
      }
      const way: Way = { id, a, c, s, x, z, place: { x: px, z: pz, r: PLACE - 0.4 }, closed: false, clean: 0, wait: 0.4 + i * 0.5, crowd: CROWD, floor, ring, end, doors, flash: 0, tags, rush: 0 };
      this.ways.push(way);
      for (let k = 0; k < (id === 'body' ? 2 : 1); k++) { const w = makeWhite(); w.group.position.set(px + (k ? 1.6 : -0.6), 0.1, pz + (k ? -1.2 : 0.8)); w.group.scale.setScalar(0.86); this.world.add(w.group); this.whites.push({ ...w, way, prey: null, eaten: [], awake: id === 'body' ? 0 : 1, phase: i * 2 + k * 3 }); }
      if (id === 'hands') { this.foam = new Foam(x, z, LINK, low); this.world.add(this.foam.mesh); }
    });
    const slots = mix([[0, 13.2], [-16.2, -4], [16.2, -4], [-12.2, -14.8], [12.2, -14.8]]);
    (Object.keys(TOOLS) as ToolId[]).forEach((id, i) => {
      const { group, spin } = makeTool(id), tag = nameTag(TOOLS[id].name, '#ffe9b8f5', '#4a2504', 1.3), home = new THREE.Vector3(slots[i][0], 0.6, slots[i][1]);
      tag.material.color.setScalar(0.72); group.position.copy(home); this.world.add(group, tag); this.things.push({ id, group, spin, tag, home, state: 'home', size: 0, seed: i * 1.7 });
    });
    const c = t.colony; c.plate([{ home: this.hub, ordinary: low ? 22 : 32, strong: 1 }, ...this.ways.map((w) => ({ home: w.place, ordinary: low ? 6 : 9, strong: 0 }))]);
    for (const b of c.bugs) if (b.home === this.hub) { b.strong = true; b.grains = false; b.mark = b.tint = 1; b.still = false; }
    c.strongGrow = true; c.haste = 2.6; c.room = 400;
    u.uWave.value = u.uMist.value = 0; this.world.visible = true;
  }
}
