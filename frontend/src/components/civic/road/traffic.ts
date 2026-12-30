// Road Safety Hero: the map and the traffic, without three.js, so that scripts/check-road-traffic.ts can drive it for hours.
// The boy walks towards -z and crosses four roads that run along x. India drives on the left: on every road the nearer lanes come from
// his right (direction -1), the farther lanes from his left (+1). Drivers only react to what they can really see: a bus or a truck
// between a driver and a person hides both from each other. That is the whole game.
export type RoadId = 'A' | 'B' | 'C' | 'D';
export interface Lane { z: number; dir: 1 | -1 }
export interface Road { id: RoadId; /** the kerb he comes to */ kerb: number; /** the kerb on the other side */ end: number; lanes: Lane[]; median?: [number, number]; zebra?: [number, number]; /** m/s */ speed: number }
export const ROADS: Record<RoadId, Road> = {
  A: { id: 'A', kerb: -14, end: -22, lanes: [{ z: -17.8, dir: -1 }, { z: -20.5, dir: 1 }], speed: 8.3 },
  B: { id: 'B', kerb: -46, end: -61.4, lanes: [{ z: -47.75, dir: -1 }, { z: -51.1, dir: -1 }, { z: -56.3, dir: 1 }, { z: -59.65, dir: 1 }], median: [-52.8, -54.6], zebra: [-2, 2], speed: 11 },
  C: { id: 'C', kerb: -91, end: -106.4, lanes: [{ z: -92.75, dir: -1 }, { z: -96.1, dir: -1 }, { z: -101.3, dir: 1 }, { z: -104.65, dir: 1 }], median: [-97.8, -99.6], zebra: [-2, 2], speed: 11 },
  D: { id: 'D', kerb: -127, end: -134.2, lanes: [{ z: -128.7, dir: -1 }, { z: -132.5, dir: 1 }], zebra: [-10, -6], speed: 6.9 },
};
/** The side road between B and C, on his right. Vehicles going his way keep to its left half. */
export const SIDE = { x0: 3.2, x1: 10.2, up: 4.95, down: 8.45 };
/** Where a street, a footpath or a road is open to walk, from his front door (z = 5) to the school gate. [z from, z to, x from, x to] */
export const OPEN: [number, number, number, number][] = [
  [5, -11, -4.2, 4.2], [-11, -25, -30, 30], [-25, -43, -4.2, 4.2], [-43, -61.4, -14, 14], [-61.4, -64.4, -14, 2.75], [-64.4, -88, -4.2, 2.75], [-88, -91, -14, 2.75], [-91, -109.4, -14, 14], [-109.4, -124, -4.2, 4.2], [-124, -138, -22, 22], [-138, -142, -1.7, 1.7],
];
export const openAt = (x: number, z: number, r = 0): boolean => OPEN.some(([a, b, x0, x1]) => z <= a && z >= b && x >= x0 + r && x <= x1 - r);

export type Kind = 'car' | 'auto' | 'bus' | 'bike' | 'scooter' | 'truck' | 'cycle';
export const SIZE: Record<Kind, { l: number; w: number; h: number; a: number }> = {
  car: { l: 3.9, w: 1.68, h: 1.5, a: 1.9 }, auto: { l: 2.7, w: 1.32, h: 1.75, a: 1.5 }, bus: { l: 10.4, w: 2.5, h: 3.1, a: 1 }, bike: { l: 2.05, w: 0.75, h: 1.7, a: 2.4 },
  scooter: { l: 1.85, w: 0.7, h: 1.65, a: 2.1 }, truck: { l: 8, w: 2.3, h: 3.1, a: 0.9 }, cycle: { l: 1.8, w: 0.6, h: 1.6, a: 0.8 },
};
/** Only these hide a person. */
const TALL = 1.9;
export interface Box { x: number; z: number; w: number; d: number; h: number }
/** The painted truck that stands at the first road, half in the way of everybody's eyes. */
export const TRUCK: Box = { x: 6.2, z: -15.3, w: SIZE.truck.l, d: SIZE.truck.w, h: 3.1 };

/** A way through the town: straight pieces with round corners. */
export class Path {
  private readonly p: { x: number; z: number; s: number }[] = [];
  readonly length: number;
  /** red light on this way, and a place to wait for others */
  constructor(readonly id: string, readonly road: RoadId | 'side', points: [number, number, number?][], readonly speed: number, readonly o: { stop?: number; light?: 'road' | 'side'; giveWay?: number; /** corners: this fast */ slow?: [number, number, number] } = {}) {
    const raw: [number, number][] = [];
    points.forEach(([x, z, r], i) => {
      if (!r) { raw.push([x, z]); return; }
      const a = points[i - 1], b = points[i + 1], u = unit(a[0] - x, a[1] - z), v = unit(b[0] - x, b[1] - z), n = 10;
      for (let k = 0; k <= n; k++) { const t = k / n, q = (1 - t) * (1 - t), w = t * t; raw.push([x + (u[0] * q + v[0] * w) * r, z + (u[1] * q + v[1] * w) * r]); }
    });
    let s = 0; raw.forEach(([x, z], i) => { if (i) s += Math.hypot(x - raw[i - 1][0], z - raw[i - 1][1]); this.p.push({ x, z, s }); }); this.length = s;
  }
  at(s: number): { x: number; z: number; dx: number; dz: number } {
    const p = this.p; let i = 1; while (i < p.length - 1 && p[i].s < s) i++;
    const a = p[i - 1], b = p[i], l = b.s - a.s || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l; return { x: a.x + dx * (s - a.s), z: a.z + dz * (s - a.s), dx, dz };
  }
  /** The nearest place on the way: how far along, and how far beside it. */
  near(x: number, z: number): { s: number; off: number } {
    let best = { s: 0, off: 1e9 };
    for (let i = 1; i < this.p.length; i++) { const a = this.p[i - 1], b = this.p[i], l = b.s - a.s || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, t = Math.max(0, Math.min(l, (x - a.x) * dx + (z - a.z) * dz)), off = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (off < best.off) best = { s: a.s + t, off }; }
    return best;
  }
}
const unit = (x: number, z: number): [number, number] => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

const FAR = 88;
const across = (r: RoadId, i: number, o: ConstructorParameters<typeof Path>[4] = {}) => { const { lanes, speed } = ROADS[r], { z, dir } = lanes[i]; return new Path(`${r}${i}`, r, [[-dir * FAR, z], [dir * FAR, z]], speed, o); };
/** Where the vehicles on road C wait: from the right before the side road, from the left before the zebra. */
const STOP_RIGHT = 13.6, STOP_LEFT = -4.2;
export const PATHS = {
  A0: across('A', 0), A1: across('A', 1),
  B0: across('B', 0), B1: across('B', 1), B2: across('B', 2), B3: across('B', 3),
  C0: across('C', 0, { stop: FAR - STOP_RIGHT, light: 'road' }), C1: across('C', 1, { stop: FAR - STOP_RIGHT, light: 'road' }), C2: across('C', 2, { stop: FAR + STOP_LEFT, light: 'road' }), C3: across('C', 3, { stop: FAR + STOP_LEFT, light: 'road' }),
  D0: across('D', 0), D1: across('D', 1),
  /** two-wheelers that pass the standing bus */ Dover: new Path('Dover', 'D', [[FAR, -128.7], [18, -128.7], [12.5, -130.85], [-6, -130.85], [-13, -128.7], [-FAR, -128.7]], 6.9),
  /** from B into the side road and left into C, across the zebra where the walking man is green */
  up: new Path('up', 'side', [[-FAR, ROADS.B.lanes[3].z], [SIDE.up, ROADS.B.lanes[3].z, 4.2], [SIDE.up, ROADS.C.lanes[0].z, 4], [-FAR, ROADS.C.lanes[0].z]], 8, { stop: FAR + SIDE.up - 2.2 + (88 - 61.4) - 0.4, light: 'side' }),
  /** from C into the side road and out to B */
  down: new Path('down', 'side', [[FAR, ROADS.C.lanes[0].z], [SIDE.down, ROADS.C.lanes[0].z, 4], [SIDE.down, ROADS.B.lanes[3].z, 4], [FAR, ROADS.B.lanes[3].z]], 8, { stop: FAR - STOP_RIGHT, light: 'road', giveWay: FAR - SIDE.down + (92.75 - 62.6) - 1.9 }),
} as const;
export type PathId = keyof typeof PATHS;

/** The signal at C. `walk` = the walking man is green. */
export class Signal {
  phase: 'go' | 'amber' | 'clear' | 'walk' | 'wait' = 'go'; left = 14; /** how often the walking man was green */ round = 0;
  static readonly TIME = { go: 17, amber: 3, clear: 1.6, walk: 18, wait: 2 };
  private static readonly NEXT = { go: 'amber', amber: 'clear', clear: 'walk', walk: 'wait', wait: 'go' } as const;
  get walk(): boolean { return this.phase === 'walk'; }
  get road(): 'red' | 'amber' | 'green' { return this.phase === 'go' ? 'green' : this.phase === 'amber' ? 'amber' : 'red'; }
  get side(): 'red' | 'amber' | 'green' { return this.phase === 'walk' ? (this.left > 3 ? 'green' : 'amber') : 'red'; }
  update(dt: number): void { this.left -= dt; if (this.left <= 0) { this.phase = Signal.NEXT[this.phase]; this.left += Signal.TIME[this.phase]; if (this.phase === 'walk') this.round++; } }
}

export interface Ped { x: number; z: number; vx: number; vz: number; /** the hand is up: he asks the drivers to stop */ hand: boolean }
export interface Vehicle {
  id: number; kind: Kind; look: number; path: Path; s: number; v: number; want: number; a: number; /** a small distance beside the middle of the lane */ off: number;
  x: number; z: number; /** the way it points */ dx: number; dz: number;
  /** stopped or stopping for him at a zebra; seconds since he needed it */ yields: boolean; idle: number; braking: boolean; honk: number; /** the driver looks only at the road he turns into */ careless: boolean; blink: -1 | 0 | 1; still: boolean; parked?: boolean;
}

const MIX: Record<string, [Kind, number][]> = {
  small: [['bike', 4], ['scooter', 3], ['auto', 3], ['car', 3], ['cycle', 0.6]], big: [['bike', 3], ['scooter', 2], ['auto', 3], ['car', 5], ['bus', 1], ['truck', 0.5]],
  heavy: [['bus', 3], ['truck', 1]], two: [['bike', 1], ['scooter', 1]], turn: [['auto', 2], ['car', 2], ['scooter', 1]], school: [['scooter', 3], ['auto', 3], ['car', 2]],
};
export interface Flow { path: PathId; mix: keyof typeof MIX; /** seconds between two vehicles */ gap: [number, number] }

export class Traffic {
  readonly all: Vehicle[] = []; readonly signal = new Signal(); readonly still: Box[] = [TRUCK];
  /** everybody brakes: he has just jumped back */ panic = 0;
  private readonly flows = new Map<PathId, Flow & { t: number }>(); private n = 0; private ambushed = 0;
  onHonk: (v: Vehicle, long: boolean) => void = () => {};
  constructor(private readonly random: () => number = Math.random) {}

  /** Opens a lane; with `fill` there is already traffic on it. */
  flow(f: Flow, fill = true): void {
    if (this.flows.has(f.path)) { Object.assign(this.flows.get(f.path)!, f); return; }
    this.flows.set(f.path, { ...f, t: this.between(f.gap) * 0.5 }); if (!fill) return;
    const p = PATHS[f.path]; for (let s = p.length - 6 - this.random() * p.speed * f.gap[1]; s > 14; s -= p.speed * this.between(f.gap) + 9) this.add(this.pick(f.mix), f.path, s);
  }
  stop(path: PathId, clear = false): void { this.flows.delete(path); if (clear) for (const v of this.all.filter((q) => q.path === PATHS[path])) this.remove(v); }
  has(path: PathId): boolean { return this.flows.has(path); }
  remove(v: Vehicle): void { const i = this.all.indexOf(v); if (i >= 0) this.all.splice(i, 1); }
  private between([a, b]: [number, number]): number { return a + (b - a) * this.random(); }
  private pick(mix: keyof typeof MIX): Kind { const m = MIX[mix]; let r = this.random() * m.reduce((q, [, w]) => q + w, 0); for (const [k, w] of m) if ((r -= w) <= 0) return k; return m[0][0]; }
  add(kind: Kind, path: PathId, s: number, more: Partial<Vehicle> = {}): Vehicle {
    const p = PATHS[path], slow = kind === 'cycle' ? 3.8 : kind === 'bus' || kind === 'truck' ? p.speed * 0.88 : p.speed * (0.9 + this.random() * 0.2), two = kind === 'bike' || kind === 'scooter' || kind === 'cycle';
    const v: Vehicle = { id: ++this.n, kind, look: Math.floor(this.random() * 1e4), path: p, s, v: slow, want: slow, a: 0, off: two && path !== 'Dover' ? (this.random() - 0.5) * 0.7 : 0, x: 0, z: 0, dx: 1, dz: 0, yields: false, idle: 0, braking: false, honk: 0, careless: false, blink: path === 'up' || path === 'down' ? -1 : 0, still: false, ...more };
    this.place(v); this.all.push(v); return v;
  }
  private place(v: Vehicle): void { const q = v.path.at(v.s); v.dx = q.dx; v.dz = q.dz; v.x = q.x - q.dz * v.off; v.z = q.z + q.dx * v.off; }

  /** Is nothing tall between these two places? */
  clear(ax: number, az: number, bx: number, bz: number, not?: Vehicle): boolean {
    for (const b of this.still) if (cuts(ax, az, bx, bz, b.x, b.z, b.w / 2, b.d / 2)) return false;
    for (const v of this.all) { const z = SIZE[v.kind]; if (v === not || z.h < TALL) continue; const c = Math.abs(v.dx), s = Math.abs(v.dz); if (cuts(ax, az, bx, bz, v.x, v.z, (z.l * c + z.w * s) / 2, (z.w * c + z.l * s) / 2)) return false; }
    return true;
  }
  /** Can this driver see the person? */
  sees(v: Vehicle, p: { x: number; z: number }): boolean { const f = SIZE[v.kind].l / 2 - 0.6; return this.clear(v.x + v.dx * f, v.z + v.dz * f, p.x, p.z, v); }

  /** Two-wheelers use the hidden places. If he steps out where nobody can see him, one is really on its way there. */
  ambush(path: PathId, me: Ped, seconds: number): boolean {
    const p = PATHS[path], at = p.near(me.x, me.z), s = at.s - p.speed * seconds; if (this.ambushed > 0 || s < 4) return false;
    const q = p.at(s); if (this.clear(me.x, me.z, q.x, q.z) || this.all.some((v) => (v.path === p || Math.hypot(v.x - q.x, v.z - q.z) < 6) && v.s < at.s + 2 && v.s > s - 14 && v.path.road === p.road && Math.abs(v.z - q.z) < 1.6)) return false;
    this.add(this.random() < 0.6 ? 'bike' : 'scooter', path, s, { off: 0, v: p.speed, want: p.speed }); this.ambushed = 9; return true;
  }

  /** The vehicle that cannot stop in time for him any more, if there is one. Looks a third of a second ahead. */
  danger(p: Ped, ahead = 0.3): Vehicle | null {
    const x = p.x + p.vx * ahead, z = p.z + p.vz * ahead;
    for (const v of this.all) {
      if (v.v < 1.2) continue; const { l, w } = SIZE[v.kind], q = v.path.near(x, z), side = Math.abs(q.off); if (side - Math.abs(v.off) > w / 2 + 0.5 || beside(v, x, z) > w / 2 + 0.45) continue;
      // behind its front: he walks into the side of it
      const gap = q.s - v.s - l / 2; if (gap > 30 || gap < -l) continue; if (gap < -0.4) { if (v.v > 3 && Math.abs(p.z - v.z) > Math.abs(z - v.z)) return v; continue; } if ((v.v * v.v) / (2 * Math.max(gap, 0.1)) > 6 || gap / v.v < 0.7) return v;
    }
    return null;
  }

  /** Would this step bring him against a vehicle, standing or rolling past? Then he waits: nobody walks into the side of a car. */
  walled(p: Ped, dt: number): boolean { return this.all.some((v) => { const g = gapTo(v, p.x + p.vx * dt * 3, p.z + p.vz * dt * 3); return g < 0.35 && g <= gapTo(v, p.x, p.z); }); }

  update(dt: number, peds: Ped[]): void {
    this.signal.update(dt); this.panic = Math.max(0, this.panic - dt); this.ambushed = Math.max(0, this.ambushed - dt);
    for (const f of this.flows.values()) {
      f.t -= dt; if (f.t > 0) continue; const p = PATHS[f.path], start = p.at(0); if (this.all.some((v) => Math.hypot(v.x - start.x, v.z - start.z) < 15)) { f.t = 0.6; continue; }
      this.add(this.pick(f.mix), f.path, 0.1); f.t = this.between(f.gap);
    }
    for (const v of this.all) this.drive(v, dt, peds);
    for (const v of [...this.all]) if (v.s > v.path.length - 1) this.remove(v);
  }
  private drive(v: Vehicle, dt: number, peds: Ped[]): void {
    if (v.parked) { v.v = 0; v.a = 0; v.braking = true; return; }
    const { l, w, a: power } = SIZE[v.kind], front = v.s + l / 2, o = v.path.o; let want = v.want;
    // corners are taken slowly
    const bend = v.path.at(v.s + 2 + v.v * 0.9), turn = Math.abs(bend.dx * v.dz - bend.dz * v.dx) > 0.12 || (Math.abs(v.dx) > 0.05 && Math.abs(v.dz) > 0.05 && v.path.road === 'side'); if (turn && v.path.road === 'side') want = Math.min(want, 4.4);
    let acc = power * (1 - (v.v / Math.max(0.5, want)) ** 4); const hold = (gap: number, speed: number, room = 1.3) => { const b = 2.6, s = room + Math.max(0, v.v * 0.9 + (v.v * (v.v - speed)) / (2 * Math.sqrt(power * b))); acc = Math.min(acc, power * (1 - (v.v / Math.max(0.5, want)) ** 4 - (s / Math.max(gap, 0.15)) ** 2)); };
    // the vehicle in front
    for (const e of this.all) {
      if (e === v || Math.abs(e.x - v.x) > 45 || Math.abs(e.z - v.z) > 45) continue; const same = e.path === v.path; let s = e.s, off = Math.abs(e.off - v.off);
      if (!same) { const q = v.path.near(e.x, e.z); s = q.s; off = q.off; if (off > 4) continue; } if (s <= v.s) continue; const z = SIZE[e.kind], along = Math.abs(e.dx * v.dx + e.dz * v.dz), half = (z.l * along + z.w * Math.sqrt(1 - Math.min(1, along * along))) / 2, wide = (z.w * along + z.l * Math.sqrt(1 - Math.min(1, along * along))) / 2;
      if (off < w / 2 + wide + 0.2) hold(s - half - front, Math.max(0, e.v * (e.dx * v.dx + e.dz * v.dz)));
    }
    // the light and the give-way line
    if (o.stop !== undefined && o.light) { const light = o.light === 'road' ? this.signal.road : this.signal.side, gap = o.stop - front; if (light !== 'green' && gap > -0.5 && !(light === 'amber' && (v.v * v.v) / (2 * Math.max(gap, 0.1)) > 3.5)) hold(gap + 0.6, 0, 0.8); }
    if (o.giveWay !== undefined) { const gap = o.giveWay - front; if (gap > -0.5 && gap < 25 && this.all.some((e) => e !== v && e.path !== v.path && Math.abs(e.z - ROADS.B.lanes[3].z) < 1.5 && e.dx > 0.5 && e.x > -22 && e.x < SIDE.down + 8 && e.v > 0.5)) hold(gap + 0.6, 0, 0.8); }
    // people
    let stops = false;
    peds.forEach((p) => {
      const q = v.path.near(p.x, p.z), gap = q.s - front, need = (v.v * v.v) / (2 * Math.max(gap - 0.8, 0.1)); if (gap < -0.6 || gap > 60) return;
      const inWay = Math.min(q.off + Math.abs(v.off), beside(v, p.x, p.z)) < w / 2 + 0.6; if (inWay && (need > 7 || this.sees(v, p)) && !(v.careless && gap > 5)) { hold(gap, 0, 1.5); if (need > 3.4 && v.honk <= 0) { v.honk = 3; this.onHonk(v, false); } }
      if (this.asks(v, p)) stops = true;
    });
    const line = this.line(v); if (line !== null) {
      const need = (v.v * v.v) / (2 * Math.max(line, 0.1)); if (stops && !v.yields && line > 0.2 && need < 3.3 && peds.some((p) => this.asks(v, p) && this.sees(v, p))) v.yields = true;
      v.idle = stops ? 0 : v.idle + dt; if (v.yields && (v.idle > 0.9 || line < -1)) v.yields = false; if (v.yields) hold(line + 0.5, 0, 0.7);
    } else v.yields = false;
    if (this.panic > 0) acc = Math.min(acc, -8);
    acc = Math.max(-8.5, Math.min(power, acc)); v.a = acc; v.honk = Math.max(0, v.honk - dt); v.braking = acc < -0.7 || (v.v < 0.3 && acc < 0.2);
    const old = v.v; v.v = Math.max(0, v.v + acc * dt); if (v.v < 0.04 && acc <= 0.05) v.v = 0; v.s += ((old + v.v) / 2) * dt; v.still = v.v < 0.15; this.place(v);
  }
  /** Metres to the line before the zebra, or null when there is none in front (road C has its light instead). */
  private line(v: Vehicle): number | null {
    if (v.path.road !== 'B' && v.path.road !== 'D' && v.path !== PATHS.up) return null; const r = ROADS[v.path.road === 'side' ? 'B' : v.path.road], b = r.zebra!; if (v.path === PATHS.up && v.z < r.end) return null;
    const f = v.x + v.dx * (SIZE[v.kind].l / 2), d = v.dx < 0 ? f - (b[1] + 1.5) : b[0] - 1.5 - f; return d > -3 ? d : null;
  }
  /** Does this person want to cross in front of this vehicle, on the zebra? */
  private asks(v: Vehicle, p: Ped): boolean {
    const id = v.path.road === 'side' ? 'B' : v.path.road; if (id !== 'B' && id !== 'D') return false; const r = ROADS[id]; if (p.x < r.zebra![0] - 0.5 || p.x > r.zebra![1] + 0.5 || v.z > r.kerb + 1 || v.z < r.end - 1) return false;
    const m = r.median, near = !m || v.z > m[0], from = near ? r.kerb : m![1], to = m && near ? m[0] : r.end; if (p.z < v.z - 1.6 || p.z < to) return false; if (p.z > from) return p.hand && p.z < from + 1.5 && !(m && from - v.z > 3); return true; // a hand at the kerb reaches the first lane only, whoever stands on the zebra reaches both
  }
}
/** Metres between a place and the body of a vehicle. */
export function gapTo(v: Vehicle, x: number, z: number): number { const { l, w } = SIZE[v.kind], along = (x - v.x) * v.dx + (z - v.z) * v.dz; return Math.hypot(Math.max(0, Math.abs(along) - l / 2), Math.max(0, beside(v, x, z) - w / 2)); }
/** How far a place lies beside the line a vehicle points along. */
const beside = (v: Vehicle, x: number, z: number) => Math.abs((x - v.x) * v.dz - (z - v.z) * v.dx);
/** Does the line from a to b cut this block? */
export function cuts(ax: number, az: number, bx: number, bz: number, x: number, z: number, hw: number, hd: number): boolean {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - (x - hw)], [dx, x + hw - ax], [-dz, az - (z - hd)], [dz, z + hd - az]]) { if (Math.abs(p) < 1e-9) { if (q < 0) return false; } else { const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; } }
  return true;
}
