// Respect Their Space, the lake in the evening: where things stand (metres from the middle of the square; the lake is at -z). No three.js.
export const LAKE = { x: 400, z: 0 };
/** The door of the guest house. */
export const DOOR: [number, number] = [-6, -5.4];
/** Friends with their phones. */
export const FRIENDS: [number, number][] = [[-3.4, 2.2], [3.2, 1.2], [6.6, 4.4], [-6.9, 4.6], [0.4, -2.6], [5.6, -3.4], [-1.2, 5.9], [7.9, 0.4]];
export const BENCH = { x: 3, z: -4.3, w: 2, d: 0.6 }, STALL = { x: 9.1, z: 2.6, w: 1.5, d: 2.6 };
export const SOLID = [BENCH, STALL, { x: -9.2, z: 1.6, w: 1.1, d: 1.1 }, { x: 9, z: -4.6, w: 1.1, d: 1.1 }, { x: -2.2, z: -4.9, w: 0.7, d: 0.7 }, { x: 5.2, z: 6.6, w: 0.35, d: 0.35 }, { x: -5.2, z: 6.6, w: 0.35, d: 0.35 }];
/** The square: he stays on it. */
export const SQUARE = { x0: -9.6, x1: 9.8, z0: -5.55, z1: 7.4 };
/** Where father and daughter stand and look at the water. */
export const LOOKOUT: [number, number] = [0.4, -5.1];
/** Part 1, on the street: the lamp, the tree and the vehicles that wait behind the car (see road/street.ts). */
export const STREET_SOLID = [{ x: -18.5, z: -63, w: 1.1, d: 1.1 }, { x: -9, z: -61.8, w: 0.3, d: 0.3 }];
/** Out of every solid thing: `p` is a body with the radius `r`. */
export function outOf(list: readonly { x: number; z: number; w: number; d: number }[], p: { x: number; z: number }, r: number): void {
  for (const b of list) { const dx = p.x - b.x, dz = p.z - b.z, ox = b.w / 2 - Math.abs(dx), oz = b.d / 2 - Math.abs(dz); if (ox > 0 && oz > 0) { if (ox < oz) p.x += (dx < 0 ? -1 : 1) * (ox + r); else p.z += (dz < 0 ? -1 : 1) * (oz + r); continue; } const ex = Math.max(0, -ox) * (dx < 0 ? -1 : 1), ez = Math.max(0, -oz) * (dz < 0 ? -1 : 1), d = Math.hypot(ex, ez); if (d < r && d > 1e-6) { p.x += (ex / d) * (r - d); p.z += (ez / d) * (r - d); } }
}
/** Where the people stand who come to the family's door. */
export const DOORSTEP: [number, number][] = Array.from({ length: 14 }, (_, i) => [-7.7 + (i % 5) * 0.82 + (Math.floor(i / 5) % 2) * 0.4, -4.3 + Math.floor(i / 5) * 0.82]);
/** Father and daughter: from the door round the flower pot to the water. */
export const STROLL: [number, number][] = [[-6, -5.2], [-5.4, -3.9], [-2, -3.75], [0.4, -5.1]];
