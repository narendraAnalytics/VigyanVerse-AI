// Clean City Mission: who may stand where. Everything a body cannot go through (`push`), the neighbours who walk through the lane and
// step around others (Crowd), and the paths of the night visitors. No drawing here: scripts/check-city-bodies.ts runs it all.
import { clamp, damp, smooth } from './paint';
import type { FixId } from '@/lib/city-store';
import { CORNER, SHOP, STANDS, WALL, floorAt, type Block } from './lane';

/** A round thing with a body: a person, a dog, a pot. */
export interface Round { x: number; z: number; r: number }
/** Half the width of a person. */
export const BODY = 0.3;

/** Moves `p` out of everything it touches. */
export function push(p: { x: number; z: number }, r: number, blocks: readonly Block[], rounds: readonly Round[]): void {
  for (let n = 0; n < 3; n++) {
    let hit = false;
    for (const b of blocks) { const dx = p.x - b.x, dz = p.z - b.z, ox = b.w / 2 + r - Math.abs(dx), oz = b.d / 2 + r - Math.abs(dz); if (ox > 1e-4 && oz > 1e-4) { hit = true; if (ox < oz) p.x += (dx < 0 ? -1 : 1) * ox; else p.z += (dz < 0 ? -1 : 1) * oz; } }
    for (const o of rounds) { const dx = p.x - o.x, dz = p.z - o.z, l = Math.hypot(dx, dz), over = o.r + r - l; if (over > 1e-4) { hit = true; if (l < 1e-3) p.z += over; else { p.x += (dx / l) * over; p.z += (dz / l) * over; } } }
    if (!hit) return;
  }
}
const free = (x: number, z: number, r: number, blocks: readonly Block[], rounds: readonly Round[]): boolean => blocks.every((b) => Math.abs(x - b.x) >= b.w / 2 + r || Math.abs(z - b.z) >= b.d / 2 + r) && rounds.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + r);

export interface Walker { x: number; z: number; y: number; dir: 1 | -1; lane: number; pace: number; v: number; vz: number; here: boolean;
  /** the place at the counter of the general store he goes to, stands at or comes from; -1 = he only walks through the lane */ shop: number; way: 'go' | 'counter' | 'back'; /** seconds he has waited for a free way, or stood at the counter */ t: number;
  /** his cloth bag: 0 = not with him, 1 = empty, 2 = full */ bag: 0 | 1 | 2 }
const FAR = 34, Z0 = -0.1, Z1 = 4.95;
export class Crowd {
  readonly all: Walker[] = [];
  /** `n` neighbours in the lane, and one more who is already at the counter of the shop. */
  constructor(n: number) {
    const L = [3.3, 1.2, 4.8, 2.3, 0.7]; for (let i = 0; i < n; i++) this.all.push({ x: [9, -17, -3, 21, -29][i], z: L[i], y: floorAt(L[i]), dir: i % 2 ? 1 : -1, lane: L[i], pace: [1.25, 1.05, 1.4, 1.15, 1.3][i], v: 0, vz: 0, here: true, shop: -1, way: 'go', t: 0, bag: 1 });
    this.all.push({ x: SHOP.slots[0], z: SHOP.z, y: 0.2, dir: 1, lane: 1.8, pace: 1.1, v: 0, vz: 0, here: true, shop: 0, way: 'counter', t: 0, bag: 1 });
  }
  /** Who is at this place at the counter, or on the way there. */
  at(slot: number): Walker | undefined { return this.all.find((w) => w.here && w.shop === slot); }
  leave(w: Walker): void { w.way = 'back'; w.t = 0; }
  /** `hurry`: rain is coming, everybody goes home. */
  update(dt: number, me: Round, blocks: readonly Block[], rounds: readonly Round[], hurry = false): void {
    for (const w of this.all) {
      if (!w.here) { if (hurry) continue; w.x = -w.dir * FAR; w.z = w.lane; w.y = floorAt(w.z); if (this.all.some((o) => o !== w && o.here && Math.hypot(o.x - w.x, o.z - w.z) < 1.2)) continue; w.here = true; w.shop = -1; w.bag = w.bag === 2 ? 0 : 1; }
      const others = this.all.filter((o) => o !== w && o.here), bodies: Round[] = [...rounds, me, ...others.map((o) => ({ x: o.x, z: o.z, r: BODY }))];
      if (w.shop >= 0) { this.errand(w, dt, hurry, blocks, bodies); continue; }
      if (!hurry && w.bag === 1) for (let i = 0; i < SHOP.slots.length; i++) { const d = (SHOP.slots[i] - w.x) * w.dir; if (d > 1.5 && d < 3.4 && !this.at(i)) { w.shop = i; w.way = 'go'; w.t = 0; break; } }
      // which way past: the nearest free line, a little early for those who come towards us
      let best = w.z, low = Infinity; for (let z = Z0; z <= Z1; z += 0.2) {
        let cost = Math.abs(z - w.lane) * 0.35 + Math.abs(z - w.z);
        for (const o of rounds) cost += this.block(w, z, o.x, o.z, o.r, 2.6); for (const b of blocks) if ((b.x - w.x) * w.dir > -b.w / 2 - 0.4 && (b.x - w.x) * w.dir - b.w / 2 < 3 && Math.abs(z - b.z) < b.d / 2 + BODY + 0.12) cost += 9;
        cost += this.block(w, z, me.x, me.z, me.r + 0.15, 3); for (const o of others) if (o.dir !== w.dir || o.v < w.pace) cost += this.block(w, z, o.x, o.z, BODY + 0.1, o.dir === w.dir ? 2 : 4.2);
        if (cost < low) { low = cost; best = z; }
      }
      const pace = w.pace * (hurry ? 1.9 : 1), wall = blocks.some((b) => { const d = (b.x - w.x) * w.dir - b.w / 2; return d > -b.w && d < 0.75 && Math.abs(w.z - b.z) < b.d / 2 + BODY; }), shut = wall || bodies.some((o) => { const d = (o.x - w.x) * w.dir; return d > 0 && d < o.r + BODY + 0.35 && Math.abs(o.z - w.z) < o.r + BODY; });
      w.v = damp(w.v, shut ? 0 : pace, shut ? 12 : 4, dt); w.vz = damp(w.vz, clamp((best - w.z) * 2.2, -0.95, 0.95), 7, dt);
      const nx = w.x + w.dir * w.v * dt, nz = clamp(w.z + w.vz * dt, Z0, Z1); // a step is only taken where there is room
      if (free(nx, w.z, BODY, blocks, bodies)) w.x = nx; else w.v = 0; if (free(w.x, nz, BODY, blocks, bodies)) w.z = nz; else w.vz = 0;
      w.y = damp(w.y, floorAt(w.z), 14, dt); if (w.x * w.dir > FAR) w.here = false;
    }
  }
  /** To the counter and back to the lane: straight there, and around whoever is in the way. A place that is not free after a while is given up. */
  private errand(w: Walker, dt: number, hurry: boolean, blocks: readonly Block[], bodies: readonly Round[]): void {
    w.y = damp(w.y, floorAt(w.z), 14, dt); if (w.way === 'counter') { w.v = w.vz = 0; w.t += dt; if (hurry || w.t > 40) this.leave(w); return; }
    if (w.way === 'go' && (hurry || w.t > 3)) this.leave(w); if (w.way === 'back' && w.z > 0.1) { w.shop = -1; return; }
    const gx = SHOP.slots[w.shop] + (w.way === 'go' ? 0 : w.dir * 2.4), gz = w.way === 'go' ? SHOP.z : w.lane + 0.4, dx = gx - w.x, dz = gz - w.z, far = Math.hypot(dx, dz); if (w.way === 'go' && far < 0.05) { w.way = 'counter'; w.t = 0; return; }
    const a = Math.atan2(dx, dz), ahead = [0.12, 0.35, 0.65].map((d) => Math.min(d, far)); let turn: number | null = null;
    for (let k = 0; k < 8 && turn === null; k++) for (const s of [w.dir, -w.dir]) if (ahead.every((d) => free(w.x + Math.sin(a + s * k * 0.35) * d, w.z + Math.cos(a + s * k * 0.35) * d, BODY, blocks, bodies))) { turn = a + s * k * 0.35; break; }
    const pace = turn === null ? 0 : Math.min(w.pace, 0.2 + far * 1.8) * (hurry ? 1.6 : 1), k = turn === null ? 14 : 7; let vx = damp(w.v * w.dir, pace ? Math.sin(turn!) * pace : 0, far < 0.4 ? 20 : k, dt), vz = damp(w.vz, pace ? Math.cos(turn!) * pace : 0, far < 0.4 ? 20 : k, dt);
    if (free(w.x + vx * dt, w.z, BODY, blocks, bodies)) w.x += vx * dt; else vx = 0; if (free(w.x, w.z + vz * dt, BODY, blocks, bodies)) w.z += vz * dt; else vz = 0;
    w.v = vx * w.dir; w.vz = vz; w.t = Math.hypot(vx, vz) < 0.08 ? w.t + dt : 0;
  }
  private block(w: Walker, z: number, x: number, oz: number, r: number, ahead: number): number { const d = (x - w.x) * w.dir; return d < -r - BODY || d > ahead + r || Math.abs(z - oz) > r + BODY + 0.08 ? 0 : 6 + (ahead + r - d); }
  /** Everybody out of sight at once (a little film begins). */
  clear(): void { for (const w of this.all) { w.here = false; w.v = 0; w.shop = -1; } }
}

/** Night: visitor `i` comes with a bag, stops at the corner, and goes on (left) or turns back (right, `home`). `t` = seconds since the start. */
export const NIGHT_GAP = 2.75, NIGHT_STOP = 2.1, NIGHT_GO = NIGHT_STOP + 2.1, NIGHT_END = NIGHT_GO + 2.6;
export const nightStop = (i: number): number => CORNER.x + 1.7 - [3.1, 2.6, 1.8, 1.3, 0.5, 0][i]; // the first one goes farthest in: nobody has to pass a person who stands
export function nightPath(i: number, home: boolean, t: number): { x: number; z: number } {
  const stop = nightStop(i), mix = (a: number, b: number, k: number) => a + (b - a) * k;
  if (t < NIGHT_STOP) { const k = Math.max(0, t / NIGHT_STOP); return { x: mix(-13.5, stop, k), z: mix(-1.4, -2.7, smooth((k - 0.7) / 0.3)) }; }
  if (t < NIGHT_GO) return { x: stop, z: -2.7 };
  const k = Math.min(1, (t - NIGHT_GO) / (NIGHT_END - NIGHT_GO)); return { x: mix(stop, home ? -13 : -32, k * k * (2 - k)), z: mix(-2.7, home ? 2.2 : -0.8, smooth(k / 0.42)) };
}

/** Where the five things stand in the corner (seen from CORNER), and the room they take there: a board counts with its full width. */
export const PLACE: Record<FixId, [number, number]> = { lamp: [-3, -0.2], garden: [-0.5, 0.35], times: [2.4, 0.1], fine: [-1.85, 0.2], bigbin: [1.15, -0.25] };
const TAKES: Record<FixId, [number, number]> = { lamp: [0.26, 0.26], garden: [1.8, 0.62], times: [1.6, 0.14], fine: [1.35, 0.14], bigbin: [1.45, 0.95] };
export const thingsAt = (placed: readonly FixId[]): Block[] => placed.map((id) => ({ x: CORNER.x + PLACE[id][0], z: CORNER.z + PLACE[id][1], w: TAKES[id][0], d: TAKES[id][1] }));
/** Half the width of a bag. */
export const BAG = 0.34;
/** Where the bag of visitor `i` lands: beside the things in the corner, never in them, never behind them, never on another bag. */
export function nightSpot(i: number, things: readonly Block[], bags: readonly { x: number; z: number }[]): { x: number; z: number } {
  const want = { x: nightStop(i) - 0.2, z: CORNER.z + 0.6 - (i % 2) * 0.7 }; let best = want, low = Infinity;
  const ok = (x: number, z: number) => things.every((b) => Math.abs(x - b.x) >= b.w / 2 + BAG || z >= b.z + b.d / 2 + BAG) && bags.every((b) => Math.hypot(x - b.x, z - b.z) >= BAG * 2 - 0.02) && STANDS.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + BAG) && x < WALL.x0 - 0.2;
  if (ok(want.x, want.z)) return want;
  for (let x = CORNER.x - 3.3; x < WALL.x0; x += 0.05) for (let z = CORNER.z - 0.1; z <= CORNER.z + 0.75; z += 0.05) { const cost = Math.abs(x - want.x) + Math.abs(z - want.z) * 0.3; if (cost < low && ok(x, z)) { low = cost; best = { x, z }; } }
  return best;
}
