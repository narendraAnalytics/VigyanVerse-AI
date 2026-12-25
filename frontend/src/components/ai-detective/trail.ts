// The AI Detective, job 4 of the night when the leopard was real: follow its paw prints behind the school. Three times the prints stop,
// and two tracks go on. The student looks closely at a print beside the one from the corridor, and then follows a track: whose is it,
// which way did it walk, from when is it? The right track lights up and the leopard of light walks along it; a wrong one turns red to
// its end and shows what it is. At the forest two signs: what do prints show, and what can they never show? The land: trail-world.ts.
import * as THREE from 'three';
import type { AnyFact, DetectiveHud, PrintKind } from '@/lib/detective-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { Leopard, type Cloud } from './leopard';
import { lightSign, signBoard, type FarJob } from './machine';
import { sizeTag } from './sources';
import { Land, PRINT_CM, type Solid, type Step } from './trail-world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { clamp, damp, lerp } = THREE.MathUtils;
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** The three questions. `bad` = the other track; what is said at the right and at the wrong one; what the case card keeps. */
const ASKS: { ask: string; line: string; bad: { kind: PrintKind; back: boolean }; yes: string; no: string; clue: string }[] = [
  { ask: 'Whose print is it?', bad: { kind: 'dog', back: false }, clue: 'our leopard’s',
    line: 'The prints stop at the stones, and two tracks go on. Whose are they? Compare each one with the print from the corridor.',
    yes: 'Yes: 10.5 cm and no claw marks, like the print in the corridor. This is our leopard.', no: 'This print is only 7 cm, and its claws show: a dog. The track leads to the hut of the school dog.' },
  { ask: 'Which way did it walk?', bad: { kind: 'cat', back: true }, clue: 'to the forest',
    line: 'Two tracks at the stream, and both are from a leopard. Which way did it walk on each one? Look at the toes.',
    yes: 'Yes: these toes point to the forest. Here the leopard walked away from the school.', no: 'These toes point to the school. Here the leopard came in. We want to know where it went.' },
  { ask: 'From when is it?', bad: { kind: 'old', back: false }, clue: 'fresh',
    line: 'Two leopard tracks, and both lead to the forest. But is each one from tonight? Look into the prints, and at their edges.',
    yes: 'Yes: sharp edges, and nothing has fallen into the print. This track is fresh.', no: 'Dry leaves lie in this print, and its edges are soft. The track is old, not from tonight.' },
];
const SIGNS = [{ right: true, text: ['It walked into', 'the forest'] }, { right: false, text: ['It will never', 'come back'] }];
const LINES = { on: 'There it walks. Follow the prints that shine.', say: 'The prints lead into the forest. What do they really show us? Fly to the sign that says it.' };
/** From one split to the next; how far to the side the tracks begin; from print to print; the leopard's size and pace. */
const GAP = 18, SIDE = 3.3, STRIDE = 0.92, CAT = 1.23, PACE = 3.5, REACH = 3;

interface Track { kind: PrintKind; back: boolean; ok: boolean; way: THREE.Curve<THREE.Vector3>; long: number; from: number; count: number; /** the print that is looked at */ at: THREE.Vector3; out: boolean }
interface Fork { mid: THREE.Vector3; tracks: Track[] }
/** An animal of light on its way along a track. */
interface Walk { who: Cloud; track: Track; t: number; time: number; size: number; stay: number }

interface TrailContext {
  leopard: Leopard; glow: THREE.Texture; low: boolean; sound: Sound;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  show: (patch: Partial<DetectiveHud>) => void;
  done: () => void;
}

export class TrailJob implements FarJob {
  readonly scene = new THREE.Scene();
  readonly yaw = Math.PI;
  private readonly c: TrailContext;
  private readonly land: Land;
  private readonly forks: Fork[] = [];
  private readonly last: Track;
  private readonly end: THREE.Vector3;
  private readonly cat: Cloud;
  private readonly dog: Cloud;
  private readonly signs: { s: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; right: boolean; at: THREE.Vector3; out: boolean }[];
  private readonly tags: { s: THREE.Sprite; on: () => boolean }[] = [];
  private readonly flies: THREE.Points[] = [];
  private phase: 'track' | 'say' | 'party' = 'track';
  /** the split where the student is, and the last one whose question was asked */
  private at = 0;
  private asked = -1;
  private near: Track | null = null;
  private post: number | null = null;
  private look: Track | null = null;
  /** the move keys were let go since the look began: the next press ends it */
  private rested = false;
  private going = false;
  private walk: Walk | null = null;
  /** seconds that the eye rests on a wrong track */
  private see = 0;
  private seen: Track | null = null;
  private idle = 0;
  private warned = -99;
  private wrongs = 0;
  private t = 0;
  private time = 0;
  private intro = 3.4;

  constructor(c: TrailContext) {
    this.c = c;
    const steps: Step[] = [], flip = () => (Math.random() < 0.5 ? -1 : 1);
    const make = (way: THREE.Curve<THREE.Vector3>, kind: PrintKind, back: boolean, ok: boolean): Track => {
      const long = way.getLength(), count = Math.floor(long / STRIDE), from = steps.length, side = kind === 'dog' ? 0.12 : 0.19;
      for (let i = 0; i < count; i++) { const k = (i + 0.5) / count, p = way.getPointAt(k), d = way.getTangentAt(k), s = i % 2 ? side : -side; steps.push({ x: p.x - d.z * s, z: p.z + d.x * s, dx: back ? -d.x : d.x, dz: back ? -d.z : d.z, kind }); }
      const look = steps[from + 1]; return { kind, back, ok, way, long, from, count, at: V(look.x, 0, look.z), out: false };
    };
    const bend = (...p: THREE.Vector3[]) => new THREE.QuadraticBezierCurve3(p[0], p[1], p[2]);
    let mid = V(0, 0, -3);
    make(bend(V(0.4, 0, 14), V(-1.2, 0, 6), V(0, 0, mid.z + 2.4)), 'cat', false, true);
    ASKS.forEach((a, i) => {
      const s = flip(), next = V(mid.x * 0.3 + s * (i < 2 ? 4.5 : 3), 0, mid.z - GAP), from = mid;
      const go = (k: number, to: THREE.Vector3) => bend(V(from.x + k * SIDE, 0, from.z - 2.8), V(from.x + k * (SIDE + 2.4), 0, from.z - 8.5), to);
      this.forks.push({ mid, tracks: [-1, 1].map((k) => (k === s ? make(go(k, V(next.x, 0, next.z + 2.7)), 'cat', false, true) : make(go(k, V(from.x + k * 8.6, 0, from.z - 12.5)), a.bad.kind, a.bad.back, false))) });
      mid = next;
    });
    this.end = mid; this.last = make(bend(V(mid.x, 0, mid.z + 1.8), V(mid.x + 0.5, 0, mid.z - 5), V(mid.x - 0.3, 0, mid.z - 15)), 'cat', false, true);

    // the hut of the school dog, at the end of its track
    const dogs = this.forks[0].tracks.find((k) => !k.ok)!, h = dogs.way.getPointAt(1), side = Math.sign(h.x - this.forks[0].mid.x), hut: Solid[] = [], wood = '#9a5a30', add = (x: number, y: number, z: number, w: number, hi: number, d: number, color: string) => hut.push({ x: h.x + side * 1.2 + x, y, z: h.z - 1.9 + z, w, h: hi, d, c: new THREE.Color(color) });
    add(0, 0, 0, 2.4, 1.6, 2.0, wood); add(0, 0, 1.0, 1.0, 1.15, 0.06, '#1a0f0a'); for (const [y, w] of [[1.6, 2.9], [1.8, 2.2], [2.0, 1.4], [2.2, 0.6]]) add(0, y, 0, w, 0.2, 2.5, '#b9513a');
    const free = (x: number, z: number) => Math.min(...steps.map((s) => Math.hypot(s.x - x, s.z - z)), ...this.forks.map((f) => Math.hypot(Math.max(0, Math.abs(f.mid.x - x) - 5), f.mid.z - z)), Math.hypot(h.x + side * 1.2 - x, h.z - 1.9 - z) - 1.2);
    this.land = new Land(this.scene, c.low, steps, this.forks.map((f) => f.mid), this.end, free, hut);

    this.cat = c.leopard.cloud(c.low ? 9000 : 26000); this.dog = new Leopard(c.low ? 9000 : 16000, 'dog', c.leopard.u.uHigh).cloud(16000);
    for (const k of [this.cat, this.dog]) { k.points.visible = false; k.points.renderOrder = 4; this.scene.add(k.points); }
    const swap = flip();
    this.signs = SIGNS.map((k, i) => { const s = signBoard(k.text), at = V(this.end.x + (i ? 4.3 : -4.3) * swap, 2.1, this.end.z + 0.6); s.position.copy(at); this.scene.add(s); return { s, right: k.right, at, out: false }; });
    const tag = (text: string, x: number, y: number, z: number, on: () => boolean) => { const s = nameTag(text, '#fff3dcf2', '#0f4a55', 0.6); s.position.set(x, y, z); s.material.opacity = 0; this.scene.add(s); this.tags.push({ s, on }); };
    tag('Forest', this.end.x, 5.6, this.end.z - 8, () => this.phase === 'track' && !this.look && this.see <= 0); tag('School dog’s hut', h.x + side * 1.2, 3.3, h.z - 1.9, () => this.land.hut.visible && this.see > 0);
    // a few fireflies, in three groups that breathe one after another
    for (let n = 0; n < 3; n++) {
      const g = new THREE.BufferGeometry().setFromPoints(Array.from({ length: c.low ? 10 : 18 }, () => V((Math.random() - 0.5) * 34, 0.5 + Math.random() * 2.6, 1 - Math.random() * 66)));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ map: c.glow, color: new THREE.Color(1.1, 1.5, 0.45), size: 0.34, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); p.frustumCulled = false; this.scene.add(p); this.flies.push(p);
    }
    const key = new THREE.DirectionalLight('#bfe0ff', 1.1); key.position.set(-5, 8, -4); this.scene.add(key, new THREE.HemisphereLight('#8fc4e8', '#3a2a18', 0.95));
  }

  /* ---------------------------------------------------------------- the job */

  begin(pos: THREE.Vector3, aim: THREE.Vector3): void { pos.set(0.2, this.height(), 7.5); aim.set(0, 0, 4); }
  enter(wrong: number, line: string): void {
    this.wrongs = wrong; this.hud(); this.c.show({ line });
    this.c.say('info', 'We look for one track: our leopard, tonight, on its way out of the school. The prints show only under your lamp.');
  }
  private hud(): void {
    const k = this.look;
    this.c.show({ wrong: this.wrongs, trail: { found: ASKS.slice(0, this.at).map((a) => a.clue), end: this.phase !== 'track', look: k && { kind: k.kind, back: k.back, cm: PRINT_CM[k.kind], ask: ASKS[this.at].ask } } });
  }
  get over(): boolean { return this.phase === 'party'; }
  /** While the student looks closely, the drone is the eye. */
  get hides(): boolean { return !!this.look; }
  /** A print lies on the ground: the drone may stand over it. */
  get flat(): boolean { return this.post === null; }
  /** Where the drone may fly: past a split only with the right track. */
  get field(): { x0: number; x1: number; front: number; back: number } { const f = this.forks[this.at]; return { x0: -14, x1: 14, back: 8.6, front: f ? f.mid.z - 11 : this.end.z + 1.6 }; }
  height(): number { return 1.5; }
  get above(): number { return this.look ? 0.95 : this.post === null ? 1.5 : 1.35; }
  get focus(): THREE.Vector3 | null { return this.look?.at ?? this.near?.at ?? (this.post === null ? null : this.signs[this.post].at); }
  /** The lamp lies on the ground, a little ahead. */
  shine(pos: THREE.Vector3, yaw: number, to: THREE.Vector3): void { to.set(pos.x + Math.sin(yaw) * 2.3, 0, pos.z + Math.cos(yaw) * 2.3); }
  light(aim: THREE.Vector3, lens: THREE.Vector3): void { this.land.u.uSpot.value.set(aim.x, Math.min(aim.y, 1.2), aim.z, this.look ? 2.3 : 2.9); this.land.u.uLens.value.copy(lens); }
  /** The arrow comes only after a while, and only to the place where the track splits: never to one of the two. */
  goal(p: THREE.Vector3): THREE.Vector3 | null {
    const f = this.forks[this.at];
    if (this.idle < 8 || this.focus || this.see > 0) return null;
    return f ? (Math.hypot(f.mid.x - p.x, f.mid.z - 2.6 - p.z) > 3.6 ? V(f.mid.x, 0.76, f.mid.z - 2.6) : null) : this.phase === 'track' ? V(this.end.x, 0.76, this.end.z + 3) : null;
  }
  prompt(): { text: string; at: THREE.Vector3 } | null {
    if (this.see > 0) return null;
    if (this.post !== null) { const k = this.signs[this.post]; return k.out ? null : { text: 'Say this', at: k.at }; }
    const k = this.look ?? this.near; return !k || k.out ? null : { text: this.look ? 'Follow this track' : 'Look closely', at: V(k.at.x, 1, k.at.z + (this.look ? 0.42 : 0.5)) };
  }
  /** The student flies: this ends a look (after the keys were let go once) and the view of a wrong track. */
  moved(): void { this.going = true; if (this.intro < 2.4) this.intro = 0; if (this.see > 0 && this.see < 4.4) this.see = 0; }
  /** While the student looks, the drone waits beside the print, so that its light falls across it. */
  lead(pos: THREE.Vector3, vel: THREE.Vector3): boolean { const k = this.look; if (!k) return false; vel.set((k.at.x - 1.25 - pos.x) * 5, 0, (k.at.z + 0.55 - pos.z) * 5); return true; }
  drop(): void { /* nothing is carried here */ }

  act(): void {
    if (this.see > 0 || this.phase === 'party') return;
    this.idle = 0;
    if (this.phase === 'say') { if (this.post === null) this.hint('Fly to one of the two signs, then press Space.'); else this.choose(this.post); return; }
    if (this.look) { this.follow(this.look); return; }
    const k = this.near;
    if (!k) { this.hint(this.forks[this.at] ? 'Fly over the prints beside the stones or the stream. When your lamp lies on them, press Space.' : 'Fly on to the forest. The shining prints show the way.'); return; }
    if (k.out) { this.hint('This track is out. Look at the other one.'); return; }
    this.look = k; this.rested = false; this.c.sound.grab(k === this.forks[this.at].tracks[0] ? 0 : 1); this.hud();
  }
  private hint(text: string): void { this.c.sound.bump(); this.c.say('info', text); }

  private follow(k: Track): void {
    const a = ASKS[this.at]; this.look = null; this.near = null; this.t = 0;
    const who = k.kind === 'dog' ? this.dog : this.cat, time = k.long / (k.back ? PACE * 0.62 : PACE);
    this.land.light(k.from, k.count, k.ok ? 1 : 2, this.time + 0.1, time / k.count, k.back);
    // an old track: nobody walks there any more
    this.walk = k.kind === 'old' ? null : { who, track: k, t: 0, time, size: k.kind === 'dog' ? CAT * 0.84 : CAT, stay: k.kind === 'dog' ? 2 : 0 };
    if (k.ok) {
      this.c.sound.give(this.at); this.c.burst(V(k.at.x, 0.4, k.at.z), '#ffd08a', 26, 4); this.at += 1;
      this.c.show({ line: LINES.on }); this.c.say('good', a.yes);
    } else {
      k.out = true; this.wrongs += 1; this.see = 6; this.seen = k; if (k.kind === 'dog') this.land.hut.visible = true; this.c.sound.wrong(); this.c.burst(V(k.at.x, 0.4, k.at.z), '#ff5a62', 22, 4); this.c.say('wrong', a.no);
    }
    this.hud();
  }
  private choose(i: number): void {
    const k = this.signs[i]; if (k.out) { this.hint('Not this one. Read the other sign.'); return; }
    if (!k.right) { k.out = true; this.wrongs += 1; this.c.sound.wrong(); this.c.burst(k.at, '#ff5a62', 24, 4); this.hud(); this.c.say('wrong', 'Prints show where an animal has walked. They cannot show what it will do tomorrow.'); return; }
    this.phase = 'party'; this.t = 0; this.post = null; this.c.sound.win(); this.c.burst(k.at, '#8ff5e4', 40, 5); this.hud();
    this.land.light(this.last.from, this.last.count, 1, this.time + 0.2, 0.24, false); this.walk = { who: this.cat, track: this.last, t: 0, time: this.last.long / 2.9, size: CAT, stay: 0 };
    this.c.say('good', 'Yes: it walked into the forest. That is all the prints show. When you tell others, say how sure you are, and no more.', 'sayHowSure');
  }

  update(dt: number, time: number, pos: THREE.Vector3, eye: THREE.Vector3, tag: number, playing: boolean): void {
    this.time = time; this.t += dt; this.intro = Math.max(0, this.intro - dt); this.see = Math.max(0, this.see - dt); this.land.u.uTime.value = time;
    if (this.look) { if (!this.going) this.rested = true; else if (this.rested) { this.look = null; this.hud(); } }
    this.going = false;
    // between the walls of the yard
    if (pos.z > 2) pos.x = clamp(pos.x, -7.2, 7.2);
    const f = this.forks[this.at], d = (a: THREE.Vector3) => Math.hypot(a.x - pos.x, a.z - pos.z);
    if (!this.look) this.near = playing && f && this.see <= 0 ? f.tracks.filter((k) => d(k.at) < REACH).sort((a, b) => d(a.at) - d(b.at))[0] ?? null : null;
    this.post = playing && this.phase === 'say' ? [0, 1].filter((i) => d(this.signs[i].at) < 3).sort((a, b) => d(this.signs[a].at) - d(this.signs[b].at))[0] ?? null : null;
    if (playing && !this.focus) this.idle += dt;
    if (playing && f && this.asked < this.at && Math.abs(pos.z - f.mid.z) < 5.5) { this.asked = this.at; this.idle = 0; this.c.show({ line: ASKS[this.at].line }); }
    if (playing && f && pos.z < this.field.front + 0.1 && time - this.warned > 7) { this.warned = time; this.idle = 9; this.hint('Not so fast: which track is the right one? Go back to where they begin, and look closely.'); }
    if (playing && !f && this.phase === 'track' && pos.z < this.end.z + 6.5) { this.phase = 'say'; this.idle = 0; this.c.sound.step(); this.c.show({ line: LINES.say }); this.hud(); }
    if (this.phase === 'party' && this.t > 9) { this.t = -1e9; this.c.done(); }

    this.animals(dt, time, eye);
    this.signs.forEach((k, i) => lightSign(k.s, this.phase === 'say' || (this.phase === 'party' && k.right && this.t < 6), this.post === i, k.out, this.phase === 'party', dt));
    for (const { s, on } of this.tags) { s.material.opacity = damp(s.material.opacity, on() ? 1 : 0, 4, dt); s.visible = s.material.opacity > 0.02; sizeTag(s, eye, tag); }
    this.flies.forEach((p, i) => { (p.material as THREE.PointsMaterial).opacity = 0.75 * Math.max(0, Math.sin(time * 0.9 + i * 2.1)) ** 2; p.position.set(Math.sin(time * 0.31 + i) * 0.8, Math.sin(time * 0.5 + i * 2) * 0.35, Math.cos(time * 0.27 + i) * 0.8); });
  }

  /** The leopard or the dog walks along its track, forms at the start and breaks into dots at the end. */
  private animals(dt: number, time: number, eye: THREE.Vector3): void {
    const w = this.walk;
    for (const k of [this.cat, this.dog]) if (k !== w?.who) { k.u.uAlpha.value = 0; k.points.visible = false; }
    if (!w) return;
    w.t += dt;
    const all = w.time + w.stay, k = clamp(w.t / w.time, 0.001, 0.999), g = w.track.back ? 1 - k : k, p = w.track.way.getPointAt(g), d = w.track.way.getTangentAt(g), { u, points } = w.who, going = w.t < w.time;
    points.position.set(p.x, 0, p.z); points.scale.setScalar(w.size); const turn = w.track.back ? Math.atan2(d.z, -d.x) : Math.atan2(-d.z, d.x); points.rotation.y = turn;
    u.uTime.value = time; if (going) u.uStep.value += (dt * w.track.long) / w.time / (1.94 * w.size);
    u.uGone.value = Math.max(1 - smooth(w.t / 0.9), smooth((w.t - all + 1.3) / 1.3)); u.uAlpha.value = (w.track.kind === 'dog' ? 0.44 : w.track.ok ? 0.40 : 0.95) * clamp(8.5 / eye.distanceTo(points.position), 0.45, 1) * smooth(w.t / 0.5) * (1 - smooth((w.t - all + 0.7) / 0.7)); u.uSize.value = 0.036; u.uDull.value = 0;
    // warm = the leopard that we follow; cold = who walked on a track that is not ours
    u.uWarm.value = w.track.ok || w.track.kind === 'dog' ? 1 : 0; points.visible = u.uAlpha.value > 0.01;
    if (w.t > all) this.walk = null;
  }

  /* ---------------------------------------------------------------- the eye */

  camera(pos: THREE.Vector3, wide: number, eye: THREE.Vector3, look: THREE.Vector3): void {
    this.view(pos, wide, eye, look);
    // on an upright phone the two signs stand closer together, so that both can be read at once
    for (const k of this.signs) { k.at.x = this.end.x + Math.sign(k.at.x - this.end.x) * (wide > 1.8 ? 1.9 : 4.3); k.s.position.x = k.at.x; }
    if (wide > 1.8) look.y -= (this.look ? 0.1 : 0.12) * eye.distanceTo(look); // an upright phone: the words are below, so the picture goes up
  }
  private view(pos: THREE.Vector3, wide: number, eye: THREE.Vector3, look: THREE.Vector3): void {
    if (this.look) { const a = this.look.at, k = Math.min(wide, 1.35), right = wide > 1.8 ? 0 : 0.32; eye.set(a.x + right, 2.15 * k, a.z + 1.45 * k); look.set(a.x + right, 0, a.z - 0.06); return; }
    if (this.see > 0 && this.seen) { const dog = this.seen.kind === 'dog', m = this.seen.way.getPointAt(dog ? 0.7 : 0.5), k = Math.min(wide, 2.1); eye.set(lerp(m.x, this.forks[this.at].mid.x, 0.4), 5.2 * k, m.z + 9.6 * k); look.set(m.x, dog ? 2.5 : 1.7, m.z - 0.5); return; }
    if (this.phase !== 'track') { const x = this.end.x + clamp(pos.x - this.end.x, -5, 5) * (wide > 1.8 ? 0.1 : wide > 1.3 ? 0.8 : 0.2); eye.set(x, 3.5, this.end.z + 11.2 * Math.min(wide, 1.75)); look.set(x, 2.5, this.end.z - 3); return; }
    if (this.intro > 0) { eye.set(1.3, 2.3, 14.2); look.set(-1.2, 4.6, -12); return; }
    // near a split: a little back and up, so that both tracks are in the picture
    const f = this.forks[this.at]?.mid, k = f ? 1 - smooth((Math.abs(pos.z - f.z + 2) - 3) / 4) : 0, x = lerp(pos.x * 0.94, f ? (pos.x + f.x) / 2 : 0, k), far = lerp(6.3, 8.0, k) * Math.min(wide, 2.4);
    eye.set(x, lerp(3.5, 4.7, k) * (0.45 + 0.55 * Math.min(wide, 2.4)), pos.z + far); look.set(x, 0.7, pos.z - lerp(4.6, 3.6, k));
  }
  dispose(): void { this.land.dispose(); }
}
