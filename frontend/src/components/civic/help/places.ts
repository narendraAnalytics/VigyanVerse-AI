// Community Helper: where things stand on the footpath in front of the school (metres; the road is at +z, the houses at -z). No three.js.
// A new solid thing needs an entry here, or people walk through it. Trees, lamps and poles: road/street.ts.
import { outOf, type Solid } from '../needs/places';
export { outOf, type Solid };
export const WALK = { x0: -25.6, x1: 48.6, z0: -137.95, z1: -134.32 }, YARD = { x: 1.28, z: -145 }, WALL_Z = -138.02;
/** Her house and the bank stand between the school wall and the shops. */
export const GRAN_HOUSE = { x: 28.3, w: 6 }, BANK = { x: 36.6, w: 10 }, ROW = 41.8;
/** The bank's ramp climbs along the wall from x0 to x1 (1 metre up in 12), then the platform with the door and two steps. */
export const RAMP = { x0: 32.3, x1: 35.9, top: 38.9, z0: -138, z1: -136.7, h: 0.3, door: 38 }, STAIR = { x0: 37.2, x1: 38.8, z: -136.1 };
export const TEA = { x: 45.2, z: -135.1, w: 1.7, d: 0.9 }, SAND = { x: -12.3, z: -135.3, w: 1.6, d: 1.5 }, PIT = { x: -17.4, z: -137, w: 1.6, d: 1.7 }, BENCH = { x: -23.6, z: -137.6, w: 1.8, d: 0.45 }, SIGN = { x: -20.2, z: -134.5 };
export const CRATES: [number, number][] = [[33.7, -137.35], [35, -137.35]], CRATE_PLACE: [number, number][] = [[29.75, -137.62], [30.35, -137.62]], SCOOTER = { x: 31.9, z: -137 };
/** The bus: where its front door is when it stands. */
export const STOP = { x: -21.5, z: -134.72 }, BUS_Z = -132.5, BUS_AT = STOP.x - 4.2;
const box = (x: number, z: number, w: number, d = w): Solid => ({ x, z, w, d });
export const SOLID: Solid[] = [
  box(25, -136.6, 1.1), box(40, -136.6, 1.1), box(-25, -136.6, 1.1), ...[32, 12, -14.5].map((x) => box(x, -134.6, 0.3)), ...[14.8, 31, -14.6].map((x) => box(x, -137.6, 0.26)), box(-5.4, -134.7, 0.14),
  TEA, SAND, PIT, BENCH, box(SIGN.x, SIGN.z, 0.16), box(GRAN_HOUSE.x, -137.6, 1.66, 0.8), box((33 + 37.1) / 2, -136.68, 4.1, 0.09), box(38.87, -137.35, 0.09, 1.3), // step of her door, rails of the ramp and of the platform
  ...[-1, 1].flatMap((s) => [box(s * 2, -138.2, 0.7, 0.75), box(s * 13.4, -138.2, 23, 0.36), ...[5.8, 9.6, 13.4, 17.2, 21, 24.8].map((x) => box(s * x, -138.2, 0.5, 0.56)), box(s * 1.74, -139.4, 0.1, 1.9)]), box(45, -137.8, 6.4, 0.7), box(-29, -137.8, 8, 0.7),
];
/** How high the ground is: the ramp, the platform, the two steps; 0.15 = the footpath. */
export function groundAt(x: number, z: number): number {
  const p = 0.15; if (z < RAMP.z1 && z > -138.3 && x > RAMP.x0 && x < RAMP.top) return p + RAMP.h * Math.min(1, (x - RAMP.x0) / (RAMP.x1 - RAMP.x0));
  if (x > STAIR.x0 && x < STAIR.x1 && z < STAIR.z) return p + (z < -136.4 ? 0.2 : 0.1); return z > -134.2 ? 0 : p;
}
/** Papers of the last part: [x, z, who picks it up]. */
export const PAPERS: [number, number, 'me' | 'gran' | 'lady' | 'boy'][] = [[9.3, -136.8, 'me'], [11.2, -136.9, 'me'], [12.6, -135.9, 'me'], [13.4, -137, 'me'], [8.6, -135.3, 'me'], [18.6, -137.1, 'gran'], [16.4, -136.6, 'gran'], [19.5, -135.2, 'lady'], [17, -135.1, 'lady'], [5.2, -136.9, 'boy'], [7, -137.2, 'boy']];
