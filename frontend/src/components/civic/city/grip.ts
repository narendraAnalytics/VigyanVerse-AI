// Clean City Mission: how things are held. Nothing hovers: a thing has places for the two hands, the arms reach for them (person.ts),
// and the brush and the hook touch what they clean or pull. Only numbers here, so scripts/check-city-bodies.ts can test it.
import * as THREE from 'three';
import type { FixId } from '@/lib/city-store';
import { clamp, smooth } from './paint';

type P3 = [number, number, number];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** A thing for the corner. `k`: 0 = it stands on the ground, 1 = it is carried. */
export interface Hold {
  /** how far in front of it he stands */ d: number;
  /** half its width, to walk around it */ half: number;
  /** the room it needs while he carries it: `d` ahead of him, round bodies of size `r`, `side` = how far to each side */ room: { d: number; r: number; side: number[] };
  /** how deep he bends to reach it */ bend: number;
  /** its foot seen from him: right, up, ahead, and how far it leans back over the shoulder */ at: (k: number) => [number, number, number, number];
  /** where the left and the right hand hold it, in its own numbers (its front looks at him) */ hands: (k: number) => [P3, P3];
}
const post: Hold = { d: 0.45, half: 0.28, room: { d: 0.45, r: 0.12, side: [0] }, bend: 0.9, at: (k) => [0, 0.45 * k, 0.45, 0], hands: (k) => [[0.03, mix(0.44, 0.56, k), 0.05], [-0.03, mix(0.62, 0.76, k), 0.05]] };
export const HOLDS: Record<FixId, Hold> = {
  fine: post, times: post,
  // over the right shoulder, like a ladder
  lamp: { d: 0.5, half: 0.28, room: { d: 0.6, r: 0.15, side: [0] }, bend: 0.3, at: (k) => [0.2 * Math.min(1, k * 2.5), 0.78 * k, mix(0.5, 0.67, k), 0.89 * smooth(k)], hands: (k) => [[0.03, mix(0.86, 0.56, k), 0.04], [-0.03, mix(1.08, 0.32, k), 0.04]] },
  garden: { d: 0.6, half: 0.9, room: { d: 0.5, r: 0.34, side: [-0.58, 0, 0.58] }, bend: 1, at: (k) => [0, 0.5 * k, mix(0.6, 0.5, k), 0], hands: () => [[0.32, 0.29, 0.24], [-0.32, 0.29, 0.24]] },
  // it has wheels: he pushes it
  bigbin: { d: 0.88, half: 0.73, room: { d: 0.88, r: 0.5, side: [-0.25, 0.25] }, bend: 0, at: () => [0, 0, 0.88, 0], hands: () => [[0.26, 1.13, 0.5], [-0.26, 1.13, 0.5]] },
};
/** How deep he bends while he lifts it. */
export const bendAt = (h: Hold, k: number): number => h.bend * (1 - k * k);
/** Puts the thing `g` in front of somebody who stands at `p` and looks along `yaw`. */
export function hold(g: THREE.Object3D, h: Hold, k: number, p: THREE.Vector3, yaw: number): void {
  const [x, y, z, lean] = h.at(k), s = Math.sin(yaw), c = Math.cos(yaw); g.position.set(p.x + x * c + z * s, p.y + y, p.z - x * s + z * c); g.rotation.set(lean, yaw + Math.PI, 0, 'YXZ');
}

export interface Tool { /** from the hand end to the tip */ long: number; /** the right hand seen from him, for a tip at height `y` */ hand: (y: number) => [number, number, number]; /** how deep he bends for that */ bend: (y: number) => number }
export const TOOLS: Record<'brush' | 'hook', Tool> = {
  brush: { long: 1.28, hand: (y) => [0.2, 1.12 + (y - 1.35) * 0.32, 0.3], bend: (y) => clamp((1 - y) * 0.7, 0, 0.6) },
  hook: { long: 1.2, hand: (y) => [0.17, 0.84 + y * 0.22, 0.24], bend: (y) => clamp((0.5 - y) * 0.9, 0, 0.5) },
};
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
/** Somebody at `p` works with a long tool whose tip is at `tip`: where the tool is, and where the hands hold it. */
export function wield(t: Tool, p: THREE.Vector3, tip: THREE.Vector3, out: { at: THREE.Vector3; turn: THREE.Quaternion; left: THREE.Vector3; right: THREE.Vector3 }): void {
  let fx = tip.x - p.x, fz = tip.z - p.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; const [hx, hy, hz] = t.hand(clamp(tip.y - p.y, 0, 2.6));
  out.right.set(p.x + fz * hx + fx * hz, p.y + hy, p.z - fx * hx + fz * hz); Y.copy(out.right).sub(tip); const far = Y.length(); Y.divideScalar(far || 1);
  if (far > t.long) out.right.copy(tip).addScaledVector(Y, t.long); out.left.copy(out.right).addScaledVector(Y, -0.15); out.at.copy(tip).addScaledVector(Y, t.long);
  X.set(fz, 0, -fx); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y); out.turn.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
