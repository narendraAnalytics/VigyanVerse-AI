// Community Helper: who does what, without three.js, so that scripts/check-help.ts can play it. The engine draws the bodies of this story.
// Every person needs something else than it seems: he finds out only when he asks and waits. Nobody walks through anybody (`step`).
import { HELP_FAULT, HELP_GOOD, HELP_LINE, HELP_SAYS, type HelpFact, type HelpStep } from '@/lib/help-store';
import { BUS_AT, CRATES, CRATE_PLACE, PAPERS, PIT, SAND, SCOOTER, SOLID, STAIR, RAMP, STOP, WALK, YARD, outOf } from './places';

export type Who = 'gran' | 'lady' | 'owner' | 'seller' | 'guru' | 'boy' | 't0' | 't1' | 't2' | 'p0' | 'p1' | 'p2' | 'p3' | 'p4' | 'teacher';
type Pt = [number, number];
export interface Body { id: Who; x: number; z: number; r: number; yaw: number; v: number; pace: number; here: boolean; way: Pt[]; look: Pt | 'me' | null; stuck: number; /** steps back from him, 1 to 0 */ flinch: number }
export interface Paper { x: number; z: number; by: string; taken: string | null }
export interface Out { line?: string; says?: readonly [string, string] | null; note?: { tone: 'good' | 'wrong' | 'info'; text: string; fact?: HelpFact }; sound?: 'speak' | 'good' | 'wrong' | 'cloth' | 'wood' | 'engine' | 'step' | 'paper' | 'win' | 'tap' | 'laugh' | 'horn'; step?: HelpStep; film?: string | null }
export interface Act { text: string; at: Pt | null; go: () => void }
export const ME = 0.3, GAP = 0.64, ANSWER = 2.5;
const R = 0.27, SPOT: Record<string, Pt> = { gran: [42.4, -136.4], lady: [30.5, -135.9], owner: [46.6, -135.3], seller: [45.2, -136], guru: [-8, -135], boy: [3.9, -137.35], t0: [3.1, -136.3], t1: [4.3, -136.05], t2: [5.1, -136.7], p0: [-4, -136.8], p1: [8.2, -137], p2: [7.4, -135.2], p3: [-3.2, -135.6], p4: [8.9, -136], teacher: [0, -143.4] };
const JOIN: Pt[] = [[2.35, -136.9], [5.75, -137.4], [6.5, -136.1], [1.9, -136.1], [6.75, -137.1]];
const far = (a: { x: number; z: number }, b: { x: number; z: number } | Pt) => (Array.isArray(b) ? Math.hypot(a.x - b[0], a.z - b[1]) : Math.hypot(a.x - b.x, a.z - b.z));

export class Story {
  readonly me = { x: 47, z: -136.55, yaw: -Math.PI / 2, v: 0, vx: 0, vz: 0 }; readonly all = {} as Record<Who, Body>; readonly papers: Paper[] = [];
  step: HelpStep = 'gran'; /** seconds in this part */ t = 0; talk: 'none' | 'asked' | 'ok' = 'none'; private askT = 0; private askAt: Pt = [0, 0]; touched = 0; hasty = 0; sub = ''; subT = 0; film = 0; done = false;
  /** he carries: her bag, a crate */ carry: 'bag' | 0 | 1 | null = null; readonly crates = CRATES.map(([x, z]) => ({ x, z, free: false })); readonly scooter = { x: SCOOTER.x, z: SCOOTER.z, yaw: 0, k: 0, here: true };
  follow: Who | null = null; private trail: Pt[] = []; private told = [false, false]; readonly bus = { x: -90, v: 0, no: 8, phase: 'away' as 'away' | 'in' | 'stand' | 'out', t: 0 }; private round = 0; joined = 0; standing = false; book: 'theirs' | 'his' = 'theirs'; private slowT = 0; private noted = 0;
  constructor(private readonly out: (e: Out) => void) { for (const id of Object.keys(SPOT) as Who[]) this.all[id] = { id, x: SPOT[id][0], z: SPOT[id][1], r: id === 'lady' ? 0.43 : R, yaw: 0, v: 0, pace: 1.2, here: false, way: [], look: null, stuck: 0, flinch: 0 }; this.begin('gran'); }

  /* ---------------------------------------------------------------- the five parts */
  private put(id: Who, at: Pt, look: Body['look'], yaw = 0): Body { const b = this.all[id]; Object.assign(b, { x: at[0], z: at[1], here: true, way: [], look, yaw, v: 0, stuck: 0, flinch: 0 }); return b; }
  private hero(x: number, z: number, yaw: number): void { Object.assign(this.me, { x, z, yaw, v: 0, vx: 0, vz: 0 }); }
  begin(step: HelpStep): void {
    this.step = step; this.t = this.subT = this.film = this.noted = 0; this.sub = 'meet'; this.talk = 'none'; this.carry = null; this.follow = null; for (const b of Object.values(this.all)) b.here = false; const L = this.all;
    if (step === 'gran' || step === 'ramp') { this.put('owner', SPOT.owner, [45.3, -135.7]); this.put('seller', SPOT.seller, [45.2, -135]); this.put('lady', SPOT.lady, [34, -137.2], 1.9); if (step === 'gran') { this.hero(47, -136.55, -Math.PI / 2); this.put('gran', SPOT.gran, [20, -136], -Math.PI / 2); } else this.put('gran', [29.45, -136.75], 'me', 0.6); }
    if (step === 'bus') { this.scooter.here = false; this.hero(-1.5, -136, -Math.PI / 2); this.put('guru', SPOT.guru, [-8, -120]); }
    if (step === 'gate') { this.hero(11.4, -136, -Math.PI / 2); for (const id of ['boy', 't0', 't1', 't2', 'p0', 'p1', 'p2', 'p3', 'p4'] as Who[]) this.put(id, SPOT[id], [3.9, -137.2]); L.boy.look = [4.2, -130]; this.put('teacher', SPOT.teacher, [0.6, -130]); this.out({ sound: 'laugh' }); }
    if (step === 'papers') { this.hero(10.5, -136, Math.PI / 2); this.put('gran', [22.6, -136.9], 'me').pace = 0.95; this.put('lady', [24, -135.3], 'me').pace = 1.35; this.put('boy', [2.4, -136.9], 'me').pace = 1.6; this.put('guru', [-0.6, -135.9], 'me').pace = 1.1; this.papers.push(...PAPERS.map(([x, z, by]) => ({ x, z, by, taken: null }))); this.out({ sound: 'paper' }); }
    this.out({ step, line: HELP_LINE[step], says: null });
  }
  private to(sub: string, line?: string): void { this.sub = sub; this.subT = 0; if (line) this.out({ line }); }
  /** The person this part is about. */
  get who(): Body { return this.all[({ gran: 'gran', ramp: 'lady', bus: 'guru', gate: 'boy', papers: 'gran' } as const)[this.step]]; }

  /* ---------------------------------------------------------------- what Space and F do */
  acts(): { a: Act | null; b: Act | null } {
    if (this.film > 0 || this.done || this.t < 0.6) return { a: null, b: null }; const w = this.who, near = far(this.me, w) < 1.95, at: Pt = [w.x, w.z], one = (text: string, go: () => void, p: Pt | null = at) => ({ a: { text, at: p, go }, b: null }), none = { a: null, b: null };
    if (this.step !== 'papers' && this.talk !== 'ok') { if (!near) return none; const touch = { gran: 'Take her bags', ramp: 'Push the wheelchair', bus: 'Take his arm', gate: 'Shout at the others' }[this.step]; return { a: this.talk === 'none' ? { text: 'Ask', at, go: () => this.ask() } : null, b: { text: touch, at, go: () => this.touch() } }; }
    if (this.step === 'gran' && this.sub === 'door' && near) return one('Give her the bag', () => { this.carry = null; this.out({ sound: 'cloth', says: HELP_SAYS.granBye, note: { tone: 'good', ...HELP_GOOD.gran } }); this.to('bye'); });
    if (this.step === 'ramp' && this.sub === 'work') {
      if (typeof this.carry === 'number') { const n = this.carry, p = CRATE_PLACE[n]; return far(this.me, p) < 1.05 ? one('Put the crate down', () => { Object.assign(this.crates[n], { x: p[0], z: p[1], free: true }); this.carry = null; this.out({ sound: 'wood' }); }, p) : none; }
      const n = this.crates.findIndex((c) => !c.free && far(this.me, c) < 1.0); if (n >= 0) return one('Lift the crate', () => { this.carry = n as 0 | 1; this.out({ sound: 'wood' }); }, [this.crates[n].x, this.crates[n].z]);
      if (this.scooter.k === 0 && far(this.me, this.all.owner) < 1.7 && !this.all.owner.way.length) return one('“Whose scooter is that?”', () => { this.out({ says: HELP_SAYS.owner, sound: 'speak' }); const o = this.all.owner; o.pace = 1.9; o.way = [[46.5, -136.6], [44.1, -136.75], [42.1, -135.9], [41.3, -135.15], [35.2, -135.15], [33.3, -135.7], [32.5, -136.45]]; this.scooter.k = 0.001; }, [this.all.owner.x, this.all.owner.z]);
      if (this.scooter.k === 0 && far(this.me, this.scooter) < 1.35) return one('Move the scooter', () => this.out({ sound: 'tap', note: { tone: 'info', text: 'It is locked. Somebody has the key.' } }), [this.scooter.x, this.scooter.z]);
    }
    if (this.step === 'bus' && this.sub === 'lead') { const i = this.ahead(); if (i >= 0) return one('Tell him what is ahead', () => { this.told[i] = true; this.out({ sound: 'speak', says: ['You', i ? 'The footpath is dug up on the left. We go to the right.' : 'There is a heap of sand on the right. We go to the left.'] }); }, i ? [PIT.x, PIT.z] : [SAND.x, SAND.z]); }
    if (this.step === 'bus' && this.sub === 'wait' && this.bus.phase === 'stand' && far(this.me, w) < 3.2) return one('“Your bus is here!”', () => { this.out({ sound: 'speak' }); w.look = null; w.way = [[STOP.x, STOP.z]]; w.pace = 1.1; this.to(this.bus.no === 21 ? 'board' : 'wrongBus'); });
    if (this.step === 'gate' && this.sub === 'stand' && far(this.me, w) < 1.35) return { a: { text: 'Hold: stand beside him', at, go: () => {} }, b: { text: 'Shout at the others', at, go: () => this.touch() } };
    if (this.step === 'gate' && this.sub === 'quiet' && near) return one('Go to the teacher together', () => { this.lead('boy'); this.out({ sound: 'speak' }); this.to('go', HELP_LINE.gateGo); });
    if (this.step === 'papers' && this.sub !== 'end') { const p = this.papers.filter((q) => !q.taken && q.by === 'me' && far(this.me, q) < 0.95).sort((a, b) => far(this.me, a) - far(this.me, b))[0]; if (p) return one('Pick it up', () => { p.taken = 'me'; this.out({ sound: 'cloth' }); }, [p.x, p.z]); }
    return none;
  }
  private ahead(): number { return [SAND, PIT].findIndex((h, i) => !this.told[i] && this.me.x - h.x > 0.95 && this.me.x - h.x < 3.6); }
  private ask(): void { this.talk = 'asked'; this.askT = 0; this.askAt = [this.me.x, this.me.z]; this.who.look = 'me'; this.out({ sound: 'speak', says: HELP_SAYS[({ gran: 'granAsk', ramp: 'ladyAsk', bus: 'guruAsk', gate: 'boyAsk', papers: 'granAsk' } as const)[this.step]] }); }
  /** He does not wait for the answer, or he takes hold without asking. */
  private touch(): void {
    const step = this.step as Exclude<HelpStep, 'papers'>, asked = this.talk !== 'none'; if (this.talk === 'asked') { this.hasty++; this.talk = 'none'; } else if (!asked) this.touched++;
    this.who.flinch = 1; this.who.look = 'me'; this.out({ sound: step === 'gate' ? 'laugh' : 'wrong', says: null, note: { tone: 'wrong', ...HELP_FAULT[step] } }); if (step === 'gate' && this.joined > 0) { this.joined--; const p = this.all[`p${this.joined}` as Who]; p.way = [SPOT[p.id]]; }
  }
  private answered(): void {
    this.talk = 'ok'; const says = HELP_SAYS[({ gran: 'gran', ramp: 'lady', bus: 'guru', gate: 'boy', papers: 'gran' } as const)[this.step]]; this.out({ says, sound: 'good' });
    if (this.step === 'gran') { this.carry = 'bag'; const g = this.all.gran; g.pace = 0.85; g.look = null; g.way = [[41.6, -135.35], [39.5, -135.15], [36, -135.15], [31.9, -135.08], [29.3, -135.15], [29.25, -136.75], [29.45, -136.75]]; this.to('walk', HELP_LINE.granWalk); }
    if (this.step === 'ramp') this.to('work', HELP_LINE.rampWork); if (this.step === 'bus') { this.lead('guru'); this.out({ note: { tone: 'good', ...HELP_GOOD.bus } }); this.to('lead', HELP_LINE.busLead); } if (this.step === 'gate') this.to('stand');
  }
  private lead(id: Who): void { this.follow = id; const b = this.all[id]; b.way = []; b.look = null; this.trail = [[b.x, b.z], [this.me.x, this.me.z]]; }

  /* ---------------------------------------------------------------- moving */
  private free(b: Body, x: number, z: number): boolean { const near = (o: { x: number; z: number }, r: number) => { const d = Math.hypot(o.x - x, o.z - z); return d < b.r + r && d < Math.hypot(o.x - b.x, o.z - b.z); }; if (near(this.me, ME)) return false; for (const o of Object.values(this.all)) if (o !== b && o.here && near(o, o.r)) return false; return true; }
  private walkBody(b: Body, dt: number): void {
    b.flinch = Math.max(0, b.flinch - dt * 0.7); let v = 0; const p = b.way[0]; if (p) {
      const dx = p[0] - b.x, dz = p[1] - b.z, d = Math.hypot(dx, dz), go = Math.min(d, b.pace * dt), x = b.x + (d ? (dx / d) * go : 0), z = b.z + (d ? (dz / d) * go : 0);
      if (this.free(b, x, z)) { b.x = x; b.z = z; v = b.pace; b.stuck = 0; this.turn(b, dx, dz, dt); } else { b.stuck += dt; if (b.stuck > 3 && b.way.length === 1 && d < 1.1) { b.way = []; b.stuck = 0; } } if (d < 0.05) b.way.shift();
    } else if (b.id !== this.follow) { const l = b.look === 'me' ? [this.me.x, this.me.z] : b.look; if (l) this.turn(b, l[0] - b.x, l[1] - b.z, dt * 0.6); }
    if (b.id !== this.follow) b.v += (v - b.v) * Math.min(1, dt * 9);
  }
  private turn(b: { yaw: number }, x: number, z: number, dt: number): void { if (Math.hypot(x, z) < 0.02) return; const d = Math.atan2(x, z) - b.yaw; b.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-9 * dt)); }
  /** Whoever goes with him walks exactly where he walked, so never through a thing. */
  private trailing(dt: number): void {
    const b = this.follow && this.all[this.follow], T = this.trail; if (!b) return; const last = T[T.length - 1]; if (far(this.me, last) > 0.04) T.push([this.me.x, this.me.z]); let len = far(this.me, T[T.length - 1]); for (let i = 1; i < T.length; i++) len += Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]);
    let go = Math.min(len - GAP, 2.6 * dt), gone = 0; while (go > 1e-4 && T.length > 1) { const [q, n] = T, d = Math.hypot(n[0] - q[0], n[1] - q[1]); if (d <= go) { T.shift(); go -= d; gone += d; } else { const k = go / d; T[0] = [q[0] + (n[0] - q[0]) * k, q[1] + (n[1] - q[1]) * k]; gone += go; go = 0; } }
    [b.x, b.z] = T[0]; const near = far(this.me, b), need = b.r + ME; if (near < need && near > 1e-5) { b.x += ((b.x - this.me.x) / near) * (need - near); b.z += ((b.z - this.me.z) / near) * (need - near); outOf(SOLID, b, b.r); T[0] = [b.x, b.z]; } // he comes back towards him: the other one makes room
    b.v += (Math.min(2.4, dt ? gone / dt : 0) - b.v) * Math.min(1, dt * 9); this.turn(b, this.me.x - b.x, this.me.z - b.z, dt);
  }
  private circles(): { x: number; z: number; r: number }[] { const l: { x: number; z: number; r: number }[] = Object.values(this.all).filter((b) => b.here); for (const c of this.crates) if (this.step !== 'papers' && this.step !== 'gate' && this.carry !== this.crates.indexOf(c)) l.push({ x: c.x, z: c.z, r: 0.33 }); return l; }
  /** The scooter as three circles, so that it stays solid while it turns. */
  scooterAt(): { x: number; z: number; r: number }[] { const s = this.scooter; return s.here ? [-0.55, 0, 0.55].map((q) => ({ x: s.x + Math.sin(s.yaw) * q, z: s.z + Math.cos(s.yaw) * q, r: 0.36 })) : []; }
  keepOut(p: { x: number; z: number }, r: number): void {
    for (let n = 0; n < 4; n++) {
      for (const c of [...this.circles(), ...this.scooterAt()]) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), need = c.r + r; if (d < need && d > 1e-5) { p.x += (dx / d) * (need - d); p.z += (dz / d) * (need - d); } }
      outOf(SOLID, p, r); if (this.step === 'ramp' && this.sub === 'up') outOf([{ x: (RAMP.x0 + RAMP.top) / 2, z: (RAMP.z0 + STAIR.z) / 2, w: RAMP.top - RAMP.x0, d: STAIR.z - RAMP.z0 }], p, r);
      const yard = Math.abs(p.x) < 1.4 && p.z < -137.4 && this.step === 'gate'; p.x = yard && p.z < -137.9 ? Math.max(-YARD.x, Math.min(YARD.x, p.x)) : Math.max(WALK.x0 + r, Math.min(WALK.x1 - r, p.x)); p.z = Math.max(yard ? YARD.z : WALK.z0 + r, Math.min(WALK.z1 - r, p.z));
    }
  }
  private walk(dt: number, ix: number, iz: number, run: boolean, hold: boolean): void {
    const m = this.me, l = Math.hypot(ix, iz), stop = this.film > 0 || (this.standing && hold), want = l && !stop ? (this.follow ? 1.25 : this.carry !== null ? 1.9 : run ? 4.4 : 2.7) : 0, k = 1 - Math.exp(-13 * dt); m.vx += ((l ? ix / l : 0) * want - m.vx) * k; m.vz += ((l ? iz / l : 0) * want - m.vz) * k; const bx = m.x, bz = m.z; m.x += m.vx * dt; m.z += m.vz * dt; this.keepOut(m, ME); const v = dt ? Math.min(5, Math.hypot(m.x - bx, m.z - bz) / dt) : 0; m.v += (v - m.v) * Math.min(1, dt * 14);
    if (m.v > 0.3 && l) this.turn(m, m.vx, m.vz, dt); else if ((this.talk === 'asked' || this.sub === 'stand' || (this.talk === 'ok' && this.subT < 1.5)) && this.step !== 'papers') { const w = this.who; this.turn(m, w.x - m.x, w.z - m.z, dt); }
  }
  /** One moment. `ix`, `iz` = where he wants to go; `hold` = Space is down. */
  update(dt: number, ix: number, iz: number, run: boolean, hold: boolean): void {
    if (this.done) return; this.t += dt; this.subT += dt; this.film = Math.max(0, this.film - dt); this.standing = this.step === 'gate' && this.sub === 'stand' && hold && far(this.me, this.all.boy) < 1.35;
    this.walk(dt, ix, iz, run, hold); this.trailing(dt); for (const b of Object.values(this.all)) if (b.here) this.walkBody(b, dt);
    if (this.talk === 'asked') { this.askT += dt; if (far(this.me, this.askAt) > 0.9) { this.hasty++; this.talk = 'none'; this.out({ says: null, sound: 'wrong', note: { tone: 'wrong', ...HELP_FAULT.hasty } }); } else if (this.askT > ANSWER) this.answered(); }
    if (this.step === 'gran') this.gran(dt); else if (this.step === 'ramp') this.ramp(dt); else if (this.step === 'bus') this.busStep(dt); else if (this.step === 'gate') this.gate(dt); else this.paperStep(dt);
  }
  private gran(dt: number): void {
    const g = this.all.gran; if (this.sub === 'walk') { const d = far(this.me, g); this.slowT = Math.max(0, this.slowT - dt); g.pace = d < 2.6 ? 0.85 : 0; g.look = d < 2.6 ? null : 'me'; if (d > 3 && this.slowT <= 0) { this.slowT = 9; this.out({ says: HELP_SAYS.granSlow, sound: 'speak' }); } if (!g.way.length) { g.look = 'me'; this.to('door', HELP_LINE.granDoor); this.out({ says: null }); } }
    if (this.sub === 'bye' && this.subT > 4.5) { this.step = 'ramp'; this.t = 0; this.talk = 'none'; this.to('meet', HELP_LINE.ramp); this.out({ step: 'ramp', says: null, sound: 'step' }); }
  }
  private ramp(dt: number): void {
    const s = this.scooter, o = this.all.owner, w = this.all.lady; if (s.k > 0 && s.k < 1 && !o.way.length) {
      if (s.k < 0.01) this.out({ sound: 'engine' }); const P: Pt[] = [[31.9, -137], [32.3, -135.95], [33.3, -135], [34.4, -134.1], [35.8, -133.65]], next = Math.min(1, s.k + dt * 0.17), q = next * 4, i = Math.min(3, Math.floor(q)), f = q - i, x = P[i][0] + (P[i + 1][0] - P[i][0]) * f, z = P[i][1] + (P[i + 1][1] - P[i][1]) * f, yaw = { yaw: s.yaw }; this.turn(yaw, x - s.x, z - s.z, dt * 0.45);
      // the owner walks beside the handlebar; both wait when somebody stands in the way
      const hx = x + Math.sin(yaw.yaw) * 0.3 + Math.cos(yaw.yaw) * 0.68, hz = z + Math.cos(yaw.yaw) * 0.3 - Math.sin(yaw.yaw) * 0.68, block = far(this.me, [hx, hz]) < 0.6 || [-0.55, 0, 0.55].some((e) => Math.hypot(this.me.x - x - Math.sin(yaw.yaw) * e, this.me.z - z - Math.cos(yaw.yaw) * e) < 0.67); if (!block) { s.k = next; s.x = x; s.z = z; s.yaw = yaw.yaw; o.v = Math.min(1.1, dt ? Math.hypot(hx - o.x, hz - o.z) / dt : 0); const step = Math.min(1, dt * 7); o.x += (hx - o.x) * step; o.z += (hz - o.z) * step; o.yaw = s.yaw; }
      if (s.k >= 1) { o.look = [35.8, -133]; o.v = 0; this.out({ sound: 'good' }); }
    }
    if (this.sub === 'work' && s.k >= 1 && this.crates.every((c) => c.free)) { const on = this.me.x > RAMP.x0 - 1.2 && this.me.x < RAMP.top + 0.2 && this.me.z < STAIR.z + 0.35; if (!on) { this.to('up', HELP_LINE.rampUp); w.pace = 0.9; w.look = null; w.way = [[31.5, -136.45], [32.2, -137.25], [33, -137.35], [36, -137.35], [37.7, -137.35]]; this.out({ note: { tone: 'good', ...HELP_GOOD.ramp } }); } }
    if (this.sub === 'up' && !w.way.length) { w.look = [37.9, -130]; this.out({ says: HELP_SAYS.ladyBye, sound: 'good' }); this.to('bye'); } if (this.sub === 'bye' && this.subT > 5) { this.out({ sound: 'step' }); this.begin('bus'); }
  }
  private bus1(dt: number): void {
    const b = this.bus; b.t += dt; if (b.phase === 'away' && b.t > (this.round ? 0.5 : 1.5)) { b.no = this.round++ ? 21 : 8; b.x = -78; b.phase = 'in'; b.v = 14; this.out({ sound: 'horn' }); }
    if (b.phase === 'in') { b.v = Math.min(14, Math.sqrt(2 * 2.6 * Math.max(0, BUS_AT - b.x)) + 0.12); b.x = Math.min(BUS_AT, b.x + b.v * dt); if (BUS_AT - b.x < 0.02) { b.phase = 'stand'; b.t = 0; b.v = 0; } } if (b.phase === 'stand' && b.t > (b.no === 21 ? 14 : 3.5) && this.sub === 'wait') { b.phase = 'out'; } if (b.phase === 'out') { b.v = Math.min(13, b.v + dt * 2.8); b.x += b.v * dt; if (b.x > 2) { b.phase = 'away'; b.t = 0; b.x = -90; } }
  }
  private busStep(dt: number): void {
    const g = this.all.guru; if (this.sub === 'lead') {
      [SAND, PIT].forEach((h, i) => { if (!this.told[i] && this.me.x < h.x + 0.95) { this.told[i] = true; g.flinch = 1; this.out({ sound: 'tap', note: { tone: 'wrong', ...HELP_FAULT.bump } }); } });
      if (far(this.me, [-21.6, -135.5]) < 1.25) { this.follow = null; g.look = [-21.5, -130]; this.out({ says: HELP_SAYS.guruStop, sound: 'good' }); this.to('wait', HELP_LINE.busWait); this.bus.t = 0; }
    } else if (this.sub !== 'meet') this.bus1(dt);
    if (this.sub === 'wrongBus' && !g.way.length && this.subT > 1) { if (this.noted === 0) { this.noted = 1; this.subT = 1.01; this.out({ says: HELP_SAYS.bus8, sound: 'wrong', note: { tone: 'wrong', ...HELP_FAULT.number } }); } else if (this.subT > 4) { this.noted = 0; g.way = [[-21.9, -135.7]]; g.look = [-21.5, -130]; this.bus.phase = 'out'; this.to('wait'); this.out({ says: null }); } }
    if (this.sub === 'board' && !g.way.length) { g.look = 'me'; this.film = 99; this.out({ says: HELP_SAYS.guruBye, sound: 'good', film: 'Number 21' }); this.to('bye'); } if (this.sub === 'bye' && this.subT > 4) { this.film = 0; this.out({ film: null, sound: 'step' }); this.begin('gate'); }
  }
  private gate(dt: number): void {
    const L = this.all, T = ['t1', 't2', 't0'] as Who[]; if (this.sub === 'stand') { if (this.standing) { this.noted += dt; if (this.noted > 1.5 && this.joined < 5) { this.noted = 0; const p = L[`p${this.joined}` as Who]; p.way = [JOIN[this.joined]]; p.pace = 1.4; this.joined++; if (this.joined === 1) this.out({ line: HELP_LINE.gateStand, says: null }); this.out({ sound: 'good' }); } }
      if (this.joined === 5 && [0, 1, 2, 3, 4].every((i) => !L[`p${i}` as Who].way.length)) { this.to('give', HELP_LINE.gateBack); this.film = 2.6; this.out({ note: { tone: 'good', ...HELP_GOOD.gate } }); } }
    if (this.sub === 'give' && this.subT > 1.7 && this.book === 'theirs') { this.book = 'his'; this.out({ sound: 'cloth' }); }
    if (this.sub === 'give' && this.subT > 2.6) { T.forEach((id, i) => { L[id].pace = 1.5 - i * 0.12; }); this.to('leave'); }
    if (this.sub === 'leave') { T.forEach((id, i) => { const b = L[id]; if (this.subT > i * 1.1 && this.subT - dt <= i * 1.1) { b.look = null; b.way = [[b.x + 0.1, -134.95], [9.6, -134.95], [11.4, -135.4], [23, -135.3], [31, -135.5]]; } }); if (this.subT > 3.2) { this.out({ says: HELP_SAYS.boyGo }); this.to('quiet'); } }
    if (this.sub === 'quiet' || this.sub === 'go') for (const id of T) if (L[id].x > 26) L[id].here = false; if (this.sub === 'go' && far(this.me, L.teacher) < 1.95) { this.follow = null; L.boy.look = SPOT.teacher; L.teacher.look = 'me'; this.film = 99; this.out({ says: HELP_SAYS.teacher, note: { tone: 'good', ...HELP_GOOD.teacher }, sound: 'speak', film: 'In the school yard' }); this.to('told'); } if (this.sub === 'told' && this.subT > 6.5) { this.film = 0; this.out({ film: null, sound: 'step' }); this.begin('papers'); }
  }
  private paperT = new Map<string, number>();
  private paperStep(dt: number): void {
    const L = this.all; if (this.sub === 'pick' && !this.noted && L.guru.x > 6) { this.noted = 1; this.out({ says: HELP_SAYS.guruBag, sound: 'speak' }); } if (this.sub === 'end') { if (this.subT > 9) { this.film = 0; this.done = true; } return; } if (this.t > 2.6 && this.sub === 'meet') { this.to('pick'); L.guru.way = [[-0.6, -135.4], [6.1, -135.4]]; }
    if (this.sub === 'pick') for (const id of ['gran', 'lady', 'boy'] as const) { const b = L[id], p = this.papers.find((q) => q.by === id && !q.taken); if (!p) { b.look = 'me'; continue; } const d = far(b, p); if (d > b.r + 0.3) { if (!b.way.length) b.way = [[p.x, p.z]]; } else { b.way = []; b.look = [p.x, p.z]; const t = (this.paperT.get(id) ?? 0) + dt; this.paperT.set(id, t); if (t > 1.3) { p.taken = id; this.paperT.set(id, 0); this.out({ sound: 'cloth' }); } } }
    if (this.sub === 'pick' && this.papers.every((p) => p.taken)) { this.film = 99; this.hero(10, -136.6, 0); this.put('gran', [10.85, -136.9], [10.6, -130]); this.put('boy', [9.2, -136.8], [9.6, -130]); this.put('guru', [8.35, -136.5], [9.2, -130]); this.put('lady', [11.95, -136.5], [11, -130]); this.to('end', HELP_LINE.end); this.out({ film: 'Together', says: HELP_SAYS.end, sound: 'win' }); }
  }
  /** Is this helper bending down for a paper right now? 0 to 1 */
  picks(id: string): number { const t = this.paperT.get(id) ?? 0; return Math.min(1, t * 2); }
}
