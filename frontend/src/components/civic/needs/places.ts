// Needs vs Wants: where the solid things stand, in the room and in the lane (metres). No three.js. A new solid thing needs an entry here, or people walk through it.
export interface Solid { x: number; z: number; w: number; d: number }
/** The room: back wall at z -2.5, the camera looks in from the front. */
export const ROOM = { x0: -3.7, x1: 3.95, z0: -2.5, z1: 3.3 }, BED = { x: -2.72, z: 2.5, w: 1.95, d: 0.95 }, TABLE = { x: -3.36, z: 0.75, w: 0.62, d: 1.7 }, STOVE = { x: -3.05, z: -2.16, w: 1.25, d: 0.62 }, RACK = { x: 2.35, z: -2.25, w: 1.5, d: 0.42 }, STOOL = { x: -1.26, z: 2.45 };
/** The trunk below the uniforms. */
export const TRUNK = { x: -1.25, z: -2.26, w: 0.84, d: 0.46 };
/** Last: the umbrella, the stool, and what hangs on the wall (the two uniforms, the school bag). */
export const HOME_SOLID: Solid[] = [BED, TABLE, STOVE, RACK, TRUNK, { x: 3.77, z: -1.1, w: 0.4, d: 0.5 }, { x: STOOL.x, z: STOOL.z, w: 0.3, d: 0.3 }, { x: -1.25, z: -2.41, w: 1.7, d: 0.14 }, { x: 0.65, z: -2.34, w: 0.32, d: 0.3 }];
export const HOME_DOOR = { x: 3.35, z: 1.1 };
/** The lane: the shops stand at the back, neighbours walk on two ways, the camera stands in front. */
export const LANE = { x0: -13.9, x1: 18, z0: -2.12, z1: 1.35, front: -5, ways: [0.35, 1.2] }, LANE_DOOR = { x: -13.6, z: -1.7 }, GATE_X = 18.4;
/** One stall: from x to x, what stands on it, who sells. */
export interface Stall { x0: number; x1: number; name: string; colour: string; seller: number; low?: boolean }
export const STALLS: Stall[] = [
  { x0: -11.9, x1: -8.8, name: 'Sri Lakshmi Dresses', colour: '#c23b62', seller: -10.35 }, { x0: -8.0, x1: -3.8, name: 'Star Shoes', colour: '#2f7a72', seller: -6.5 }, { x0: -3.1, x1: 0.95, name: 'Gyan Books and Bags', colour: '#b04c0c', seller: -0.5 },
  { x0: 1.7, x1: 4.6, name: 'Champion Sports', colour: '#5b7f2a', seller: 3.15 }, { x0: 5.3, x1: 6.95, name: 'Umbrella Corner', colour: '#7a3b8f', seller: 5.62 }, { x0: 7.7, x1: 9.3, name: 'Golgappa', colour: '#d9822b', seller: 8.05 }, { x0: 10.5, x1: 13.1, name: 'We mend everything', colour: '#8c4030', seller: 12.2, low: true },
  { x0: 14.5, x1: 17.1, name: 'Seva Medical Shop', colour: '#2f8a57', seller: 15.6 },
];
/** The medical shop: in the evening he can talk to the chemist, on Sunday night he gets the medicine here, with the doctor's paper only. */
export const CHEMIST = { x: 15.8, r: 0.95, stall: STALLS.length - 1 };
/** The two wooden posts in front of every shop with an awning. */
export const POSTS: Solid[] = STALLS.filter((s) => !s.low).flatMap((s) => [s.x0 + 0.05, s.x1 - 0.05].map((x) => ({ x, z: -2.28, w: 0.07, d: 0.07 })));
/** Out of every solid thing: `p` is a body with the radius `r`. */
export function outOf(list: readonly Solid[], p: { x: number; z: number }, r: number): void {
  for (const b of list) { const dx = p.x - b.x, dz = p.z - b.z, ox = b.w / 2 - Math.abs(dx), oz = b.d / 2 - Math.abs(dz); if (ox > 0 && oz > 0) { if (ox < oz) p.x += (dx < 0 ? -1 : 1) * (ox + r); else p.z += (dz < 0 ? -1 : 1) * (oz + r); continue; } const ex = Math.max(0, -ox) * (dx < 0 ? -1 : 1), ez = Math.max(0, -oz) * (dz < 0 ? -1 : 1), d = Math.hypot(ex, ez); if (d < r && d > 1e-6) { p.x += (ex / d) * (r - d); p.z += (ez / d) * (r - d); } }
}
