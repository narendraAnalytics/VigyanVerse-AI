// Respect Their Space: how the crowd thinks, without three.js, so that scripts/check-space-crowd.ts can play it many times.
// One rule drives the whole game: people copy what they SEE, not what they hear.
export const R = 0.26;
export interface One { x: number; z: number; vx: number; vz: number; /** 1 = wants to be at the car, 0 = has stepped back */ mood: number; /** the place at the car and on the footpath */ at: [number, number]; back: [number, number]; /** seconds with a raised hand */ hand: number; /** the gate: stands still and asks the others to wait; seconds until he copies */ hold: boolean; wait: number; in: boolean }
export interface Me { x: number; z: number; r: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const one = (x: number, z: number, at: [number, number], back: [number, number]): One => ({ x, z, vx: 0, vz: 0, mood: 1, at, back, hand: 0, hold: false, wait: 0, in: false });
/** Nobody stands inside anybody: pushes all bodies apart, a little in every picture. */
export function apart(all: One[], me: Me | null, rounds = 3): void {
  for (let n = 0; n < rounds; n++) for (let i = 0; i < all.length; i++) {
    const a = all[i]; for (let j = i + 1; j < all.length; j++) { const b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d < R * 2 && d > 1e-5) { const k = (R * 2 - d) / d / 2; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } }
    if (me) { const dx = a.x - me.x, dz = a.z - me.z, d = Math.hypot(dx, dz), need = R + me.r; if (d < need && d > 1e-5) { a.x += (dx / d) * (need - d); a.z += (dz / d) * (need - d); } }
  }
}
function step(o: One, tx: number, tz: number, v: number, dt: number): void { const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz), s = d < 0.05 ? 0 : Math.min(v, d * 3), k = 1 - Math.exp(-7 * dt); o.vx += ((d ? dx / d : 0) * s - o.vx) * k; o.vz += ((d ? dz / d : 0) * s - o.vz) * k; o.x += o.vx * dt; o.z += o.vz * dt; }

/* ------------------------------------------------------------ 1. the car */
/** The car stands on the far half of road B (map: road/traffic.ts) and looks to +x. */
export const CAR = { x: -14, z: -58, l: 4.5, w: 1.86 };
const HL = CAR.l / 2, HW = CAR.w / 2, KERB = -61.4;
export const toCar = (x: number, z: number): number => Math.hypot(Math.max(0, Math.abs(x - CAR.x) - HL), Math.max(0, Math.abs(z - CAR.z) - HW));
/** Out of the metal of the car. */
export function outOfCar(p: { x: number; z: number }, r: number): void { const dx = p.x - CAR.x, dz = p.z - CAR.z, ox = HL + r - Math.abs(dx), oz = HW + r - Math.abs(dz); if (ox > 0 && oz > 0) { if (ox < oz) p.x += Math.sign(dx || 1) * ox; else p.z += Math.sign(dz || 1) * oz; } }
/** A place on the ring around the car: `t` along it, `d` metres from the metal. */
function ring(t: number, d: number): [number, number] { const l = CAR.l, w = CAR.w; let q = (((t % 1) + 1) % 1) * (2 * (l + w)); if (q < w) return [CAR.x + HL + d, CAR.z - HW + q]; q -= w; if (q < l) return [CAR.x + HL - q, CAR.z + HW + d]; q -= l; if (q < w) return [CAR.x - HL - d, CAR.z + HW - q]; q -= w; return [CAR.x - HL + q, CAR.z - HW - d]; }
/** He is far enough away that people see him standing back. */
export const STAND = 1.45, HEAR = 3.3, /** so many have stepped back before the police comes */ POLICE = 0.4;
export class CarMob {
  readonly all: One[] = []; /** how hard they bang on the windows, 0 to 1 */ press = 1; private pause = 0;
  /** Two police officers: they come when the player has shown the way, and keep the road open with wide arms (owner 2026-12-31). */ readonly police: (One & { way: [number, number][] })[] = []; came = false;
  constructor(n: number) { const first = Math.round(n * 0.56); for (let i = 0; i < n; i++) { const row = i < first ? 0 : 1, [x, z] = ring((row ? (i - first + 0.5) / (n - first) : i / first) + 0.015, row ? 1.12 : 0.46); this.all.push(one(x, z, [x, z], [0, 0])); }
    // places on the footpath, the nearest one for each: first come from the front to the back of the car
    const spots = Array.from({ length: n }, (_, i): [number, number] => [CAR.x - 9.2 + Math.floor(i / 2) * (18.4 / Math.ceil(n / 2)), i % 2 ? -63.3 : -62.25]), order = [...this.all].sort((a, b) => a.x - b.x); order.forEach((o, i) => { o.back = spots[i]; }); }
  get away(): number { return this.all.filter((o) => o.z < KERB - 0.2 && o.mood < 0.5).length / this.all.length; }
  /** Is the road in front of the car free, and nobody at its side? */
  get free(): boolean { return ![...this.all, ...this.police].some((o) => toCar(o.x, o.z) < 0.75 || (o.x > CAR.x && Math.abs(o.z - CAR.z) < HW + 0.55)); }
  /** Stands with wide arms; else he walks. */
  stands(o: One): boolean { return Math.hypot(o.vx, o.vz) < 0.3; }
  private duty(dt: number): void {
    if (!this.came && this.away >= POLICE) { this.came = true; const W1: [number, number][] = [[3.5, 2.35], [-0.9, 2.45], [-2.9, 2.35], [3.7, 2.35], [4.1, -2.0], [2.5, -2.45]], W2: [number, number][] = [[4.3, -0.4], [4.0, -2.0], [-2.9, -2.2], [-0.7, -2.45]]; [W1, W2].forEach((w, i) => { const o = one(CAR.x + 11 + i * 0.7, CAR.z + 1.2 - i * 1.3, [0, 0], [0, 0]); o.mood = 0; this.police.push(Object.assign(o, { way: w.map(([x, z]): [number, number] => [CAR.x + x, CAR.z + z]) })); }); }
    for (const o of this.police) { const [x, z] = o.way[0], there = Math.hypot(o.x - x, o.z - z) < 0.45, busy = this.all.some((p) => p.mood >= 0.5 && Math.hypot(p.x - o.x, p.z - o.z) < 2.9); if (there && !busy && o.way.length > 1) o.way.shift(); step(o, x, z, busy && there ? 0.4 : 1.7, dt); for (const p of this.all) { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d < 2.9 && p.mood >= 0.5) p.mood -= dt * 0.55; } }
  }
  /** "Please step back!" Works only for somebody who has stepped back himself. */
  call(me: Me): 'near' | 'none' | number {
    if (toCar(me.x, me.z) < STAND) { for (const o of this.all) if (Math.hypot(o.x - me.x, o.z - me.z) < HEAR) o.mood = Math.min(1, o.mood + 0.15); return 'near'; }
    let n = 0; for (const o of this.all) { const d = Math.hypot(o.x - me.x, o.z - me.z); if (d < HEAR && o.mood >= 0.5) { o.mood -= Math.max(0.12, 0.66 - 0.15 * d); o.hand = 1.2 + d * 0.2; if (o.mood < 0.5) n++; } } return n || 'none';
  }
  update(dt: number, me: Me, playing: boolean): void {
    const near = playing && toCar(me.x, me.z) < 0.8, most = this.away > 0.8; this.pause += dt;
    for (const o of this.all) {
      let sum = 0, k = 0; for (const p of this.all) if (p !== o && Math.hypot(p.x - o.x, p.z - o.z) < 1.25) { sum += p.mood; k++; }
      if (playing) { if (k) o.mood += (sum / k - o.mood) * 0.22 * dt; if (near && Math.hypot(o.x - me.x, o.z - me.z) < 3) o.mood += 0.5 * dt; if (most) o.mood -= 0.35 * dt; o.mood += (o.mood < 0.5 ? -0.12 : 0.05) * dt; o.mood = clamp(o.mood, 0, 1); }
      o.hand = Math.max(0, o.hand - dt);
      if (o.mood >= 0.5) step(o, o.at[0], o.at[1], 1.3, dt); else {
        // round the car to the footpath
        const side = o.z > CAR.z - HW - 0.3, dx = o.x - CAR.x; if (side && Math.abs(dx) >= HL + 0.62) step(o, CAR.x + Math.sign(dx) * Math.max(Math.abs(dx), HL + 0.95), CAR.z - HW - 0.9, 1.5, dt); else if (side) step(o, CAR.x + (dx > -0.4 ? 1 : -1) * (HL + 0.95), Math.max(o.z, CAR.z + (o.z > CAR.z ? HW + 0.4 : -HW)), 1.5, dt); else step(o, o.back[0], o.back[1], 1.5, dt);
      }
    }
    if (playing) this.duty(dt); apart([...this.all, ...this.police], me); for (const o of this.police) outOfCar(o, R + 0.1); for (const o of this.all) { outOfCar(o, R); o.z = clamp(o.z, -63.6, -54.95); o.x = clamp(o.x, CAR.x - 9.6, CAR.x + 9.8); if (o.x < CAR.x - HL - 1.35 && o.z > KERB - 0.1) o.x = CAR.x - HL - 1.35; } // an auto waits behind the car
    const at = this.all.filter((o) => toCar(o.x, o.z) < 0.8).length; this.press += (clamp(at / (this.all.length * 0.5), 0, 1) - this.press) * (1 - Math.exp(-3 * dt));
  }
}

/* ------------------------------------------------------------ 2. the gate */
export const GATE = { z: -138.2, half: 1.42 }, LADY = { x: 0.25, z: -136.1 }, /** seconds: the people stand still; he helps her up; both of them get their breath back */ CALM = 2.4, HELP = 4.2, REST = 2.6, WALLS = 0.45;
/** The edge of the footpath before the gate: nobody stops with the shoes half over it. */
const EDGE = -134.2;
/** The school wall with its narrow gate. */
export function wall(p: { x: number; z: number }, r: number): void { if (p.z < GATE.z + WALLS + r && p.z > GATE.z - WALLS - r - 0.4) { if (Math.abs(p.x) < GATE.half + 0.25) p.x = clamp(p.x, -GATE.half + r, GATE.half - r); else p.z = GATE.z + WALLS + r; } }
export class GateMob {
  readonly all: One[] = []; fallen = false; /** how long they stand still, 0 to 1 */ calm = 0; /** they stay where they are without him: now he can turn to her */ guarded = false; /** the two who hold hands and keep the place around her free: left, right */ chain: One[] = []; /** how far she is up, 0 to 1 */ lift = 0; done = false; /** seconds since she stands */ rest = 0;
  constructor(n: number) { for (let i = 0; i < n; i++) { const row = Math.floor(i / 5), x = ((i % 5) - 2) * 0.82 + (row % 2) * 0.35, z = -133.4 + row * 0.86; this.all.push(one(x, z, [((i % 3) - 1) * 0.72, -146 - (i % 5) * 0.9], [x, z])); } }
  /** How tight it is around a place, 0 to 1. */
  tight(x: number, z: number): number { return clamp((this.all.filter((o) => Math.hypot(o.x - x, o.z - z) < 1.15).length - 1) / 6, 0, 1); }
  /** `holds` = he stands between her and the crowd and holds Space; `helps` = he has her hands and pulls. */
  update(dt: number, me: Me, holds: boolean, helps = false): 'let' | 'calm' | 'up' | null {
    let out: 'let' | 'calm' | 'up' | null = null; if (this.done) this.rest += dt; const go = this.done && this.rest > REST, still = !go && (holds || this.guarded);
    for (const o of this.all) {
      const sees = (holds && Math.hypot(o.x - me.x, o.z - me.z) < 1.35) || this.all.some((p) => p !== o && p.hold && Math.hypot(o.x - p.x, o.z - p.z) < 1.2);
      if (this.fallen && still && sees) { o.wait += dt; if (o.wait > 0.28) o.hold = true; } else if (!still) { o.wait -= dt * 2; if (o.wait <= 0) { o.wait = 0; o.hold = false; } o.wait = Math.min(o.wait, 0.6); }
    }
    if (this.fallen && !this.guarded) {
      if (holds && this.all.filter((o) => o.hold).length / this.all.length > 0.6) this.calm += dt / CALM; else if (!holds) this.calm = Math.max(0, this.calm - dt * 0.6); if (!holds && this.hot) out = 'let'; this.hot = holds && this.calm > 0.12;
      if (this.calm >= 1) { this.guarded = true; out = 'calm'; const row = this.all.filter((o) => o.hold); for (const s of [-1, 1]) { const o = row.filter((p) => !this.chain.includes(p)).sort((a, b) => Math.hypot(a.x - LADY.x - s * 0.62, a.z - LADY.z - 0.88) - Math.hypot(b.x - LADY.x - s * 0.62, b.z - LADY.z - 0.88))[0]; if (o) this.chain.push(o); } }
    } else if (this.guarded && !this.done) { this.lift = helps ? this.lift + dt / HELP : Math.max(0, this.lift - dt * 0.16); if (this.lift >= 1) { this.lift = 1; this.done = true; out = 'up'; } }
    this.all.forEach((o, i) => {
      if (o.hold) {
        // two of them take the place he has left; the others make room for their arms and get off the edge of the footpath
        const c = this.chain.indexOf(o); if (c >= 0 && me.z < LADY.z + 0.6) { step(o, LADY.x + (c ? 0.62 : -0.62), LADY.z + 0.88, 0.7, dt); return; } o.vx *= 0.8; o.vz *= 0.8; const d = o.z - EDGE;
        if (c < 0 && this.chain.length && o.z < LADY.z + 1.62 && Math.abs(o.x - LADY.x) < 1.8) o.z += dt * 0.5; else if (Math.abs(d) < 0.26) o.z += (d > 0 ? 1 : -1) * dt * 0.35; return;
      }
      if (o.z < GATE.z - 1) o.in = true; const first = this.all.filter((p) => !p.in && p.z < o.z).length;
      if (o.in) step(o, o.at[0] + (i % 2 ? 1 : -1) * 0.75, o.at[1], 1.2, dt); else if (go) { const turn = first < 3 || o.z > GATE.z + 4; step(o, o.z < GATE.z + 4.2 ? o.x * 0.12 : o.x * 0.75, turn ? GATE.z - 2 : o.z, 1.15, dt); } else step(o, o.x * 0.55, this.fallen ? LADY.z + 0.75 : -135.2, 0.75, dt);
    });
    apart(this.all, me); for (const o of this.all) { wall(o, R); if (this.fallen && !go) { const dx = o.x - LADY.x, dz = o.z - LADY.z, d = Math.hypot(dx, dz); if (d < 0.85) { o.x += (dx / (d || 1)) * (0.85 - d); o.z += (dz / (d || 1)) * (0.85 - d); } } }
    return out;
  }
  private hot = false;
}

/* ------------------------------------------------------------ 3. the address */
export const RING = 9.5;
export interface Friend { x: number; z: number; state: 'idle' | 'ring' | 'off'; /** seconds until he sends it on */ left: number }
export interface Plane { from: [number, number]; to: [number, number]; t: number; long: number; who: number /** -1 = into the world: people come */ }
export class Chain {
  readonly friends: Friend[]; readonly planes: Plane[] = []; came = 0;
  constructor(at: [number, number][], private readonly door: [number, number], private readonly rnd: () => number = Math.random) { this.friends = at.map(([x, z]) => ({ x, z, state: 'idle', left: 0 })); }
  private fly(from: [number, number], to: [number, number], who: number): void { this.planes.push({ from, to, who, t: 0, long: 1.1 + Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.09 }); }
  /** Somebody sends it on: to one friend who does not have it yet, and out into the world. */
  send(x: number, z: number, friends = 1): void { const idle = this.friends.map((f, i) => ({ f, i })).filter(({ f, i }) => f.state === 'idle' && !this.planes.some((p) => p.who === i)); for (let n = 0; n < friends && idle.length; n++) { const { f, i } = idle.splice(Math.floor(this.rnd() * idle.length), 1)[0]; this.fly([x, z], [f.x, f.z], i); } this.fly([x, z], [x + (this.rnd() - 0.5) * 8, 24], -1); }
  stop(i: number): void { this.friends[i].state = 'off'; }
  get over(): boolean { return !this.planes.length && !this.friends.some((f) => f.state === 'ring'); }
  update(dt: number, busy = -1): void {
    for (const [i, f] of this.friends.entries()) if (f.state === 'ring' && i !== busy && (f.left -= dt) <= 0) { this.send(f.x, f.z); f.left = RING; }
    for (let i = this.planes.length - 1; i >= 0; i--) { const p = this.planes[i]; if ((p.t += dt) < p.long) continue; this.planes.splice(i, 1); if (p.who < 0) this.came += 2; else if (this.friends[p.who].state === 'idle') { this.friends[p.who].state = 'ring'; this.friends[p.who].left = RING; } }
  }
}
