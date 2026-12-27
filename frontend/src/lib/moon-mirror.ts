// Lunar Mission, mission 3 "Water from ice": how light really comes back from a mirror. Every line of light, every width and
// every temperature in the game is worked out here from the shape of the mirror. Nothing is typed in by hand.
//
// Places are measured from the middle of the mirror (its pole), in metres: `u` = in front of the mirror, towards the Sun;
// `y` = up; `z` = to the side. Sunlight comes in along u. `tilt` = how far the mirror looks up, in radians.

export type Kind = 'plane' | 'convex' | 'concave';
export interface Mirror { kind: Kind; /** radius of the ball it is a part of, metres (not used for a plane mirror) */ R: number; /** half its width */ half: number }
export type V3 = [u: number, y: number, z: number];
export interface Ray { hit: V3; way: V3 }

/** The three small mirrors of the first test: 0.6 m wide, and the light is measured 0.6 m in front of them. */
export const SMALL_AT = 0.6;
export const small = (kind: Kind): Mirror => ({ kind, R: 1.2, half: 0.3 });
/** The big mirror of the machine, and the three new ones. */
export const BIG: Mirror = { kind: 'concave', R: 4, half: 0.6 };
export const fresh = (kind: Kind): Mirror => ({ kind, R: 3, half: 0.6 });
/** The window of the ice box: half its width. */
export const WINDOW = 0.07;
/** The Sun is not a point: seen from here it is about half a degree wide. */
const SUN = 0.00465;

/** One line of sunlight that comes in at height y and side z: where it meets the mirror, and which way it goes back. */
export function trace(m: Mirror, tilt: number, y: number, z: number): Ray {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  let u: number, n: V3;
  if (m.kind === 'plane') { u = (-y * s) / c; n = [c, s, 0]; } else {
    // the middle of the ball is in front of a concave mirror and behind a convex one
    const k = m.kind === 'concave' ? 1 : -1, cu = k * m.R * c, cy = k * m.R * s;
    u = cu - k * Math.sqrt(m.R * m.R - (y - cy) ** 2 - z * z);
    n = [(k * (cu - u)) / m.R, (k * (cy - y)) / m.R, (-k * z) / m.R];
  }
  const dot = -n[0]; // the light comes in as (-1, 0, 0)
  return { hit: [u, y, z], way: [-1 - 2 * dot * n[0], -2 * dot * n[1], -2 * dot * n[2]] };
}
/** Where a line of light is when it is `d` in front of the mirror, or null when it never gets there. */
export function at(r: Ray, d: number): [y: number, z: number] | null {
  if (r.way[0] <= 0.01) return null;
  const t = (d - r.hit[0]) / r.way[0];
  return [r.hit[1] + r.way[1] * t, r.hit[2] + r.way[2] * t];
}

/** Places on the mirror that each stand for the same piece of its surface. */
const RINGS = 10, ROUND = 12;
const SPOTS: [number, number][] = Array.from({ length: RINGS * ROUND }, (_, i) => { const r = Math.sqrt((Math.floor(i / ROUND) + 0.5) / RINGS), a = ((i % ROUND) + 0.5) * ((Math.PI * 2) / ROUND); return [r * Math.sin(a), r * Math.cos(a)]; });

/** The part of the mirror's light (0 to 1) that goes through the window of the box, `d` in front of the mirror. */
export function caught(m: Mirror, tilt: number, d: number, win = WINDOW): number {
  const soft = d * SUN;
  let sum = 0;
  for (const [y, z] of SPOTS) { const p = at(trace(m, tilt, y * m.half, z * m.half), d); if (p) sum += Math.min(1, Math.max(0, (win + soft - Math.hypot(p[0], p[1])) / (2 * soft))); }
  return sum / SPOTS.length;
}
/** How wide the light is, `d` in front of a mirror that looks straight at the Sun, in metres. */
export function width(m: Mirror, d: number): number {
  let far = 0;
  for (let i = 1; i <= 12; i++) { const p = at(trace(m, 0, (i / 12) * m.half, 0), d); if (p) far = Math.max(far, Math.abs(p[0])); }
  return 2 * (far + d * SUN);
}

/** Ice in a dark crater near the pole, degrees Celsius. */
export const COLD = -160;
const ZERO = 273.15;
/** The temperature the box goes to when it catches this part of the light. A thing in space gives heat away only as rays, so the 4th root rules. */
export const goal = (part: number): number => Math.pow((COLD + ZERO) ** 4 + 9.07e9 * part, 0.25) - ZERO;
/** Enough light to melt ice. */
export const melts = (part: number): boolean => goal(part) > 0;

/** Your own face, `u` metres in front of the mirror: how large its image is (1 = as large as you), and how large it looks from there beside a plane mirror. */
export function face(m: Mirror, u: number): { size: number; looks: number } {
  if (m.kind === 'plane') return { size: 1, looks: 1 };
  const f = m.R / 2, size = m.kind === 'concave' ? f / (f - u) : f / (f + u), behind = size * u;
  return { size, looks: (2 * size * u) / (u + behind) };
}
