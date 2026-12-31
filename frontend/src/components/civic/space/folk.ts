// Respect Their Space: the people. How they look (each one different: hair, clothes, height), what they hold and how they move. Where they
// go is decided in mob.ts; nothing here moves a body. Faces and hands: city/face.ts (owner 2026-12-31). All of them are made up.
import * as THREE from 'three';
import { Person, clothOf, type Look, type Pose } from '../city/person';
import { Build, clamp, damp, spot, type Paints } from '../city/paint';
import { floorAt } from '../road/street';
import { CAR, toCar, type One } from './mob';
import { halfAt } from './car';

const SKIN = ['#a8683f', '#8f5733', '#b87a4e', '#c08a5e', '#7a4a2c'], man = (shirt: string, legs: string, i: number, more: Partial<Look> = {}): Look => ({ shirt, legs, skin: SKIN[i % 5], tall: 1.66 + ((i * 7) % 5) * 0.035, lite: true, ...more }), woman = (shirt: string, legs: string, scarf: string, i: number, more: Partial<Look> = {}): Look => ({ shirt, legs, scarf, kurta: true, skin: SKIN[(i + 2) % 5], tall: 1.54 + ((i * 3) % 4) * 0.03, lite: true, hairdo: (['braid', 'long', 'bun'] as const)[i % 3], ...more });
export const LOOKS: Look[] = [
  man('#2f6fb0', '#2b3550', 0, { tee: true, hairdo: 'quiff' }), woman('#d8476a', '#f2e2c4', '#f4b73a', 0), man('#e9e2d2', '#4a4046', 1), man('#c8452a', '#33506e', 2, { tee: true, cap: '#2f6fb0' }), woman('#2f8f86', '#1f5f5a', '#f6d9a0', 1), man('#f0a63a', '#5a4a3a', 3, { tee: true }),
  man('#6f9a62', '#3b3a45', 4), { shirt: '#7a2342', legs: '#7a2342', sari: '#d98a2b', skin: SKIN[1], tall: 1.58, lite: true }, man('#3b4f86', '#a08a68', 0, { hairdo: 'quiff' }), woman('#8a5aa8', '#e8d9ef', '#e9b9d2', 2), man('#b9c7d6', '#2c3a55', 2), man('#1f7a5a', '#3a3a44', 1, { tee: true, hairdo: 'quiff' }),
  man('#f2ead8', '#efe4cc', 3, { kurta: true, hair: '#8f8a84' }), woman('#e58a4a', '#8e1d3f', '#8e1d3f', 3), man('#8e3b46', '#40465a', 0), man('#5d8fc7', '#2f3440', 2, { tee: true, cap: '#e8b92c' }), { shirt: '#24544f', legs: '#24544f', sari: '#c23b62', skin: SKIN[3], tall: 1.55, lite: true }, man('#d9c27a', '#4e5a45', 4, { tee: true }),
  woman('#4f79b8', '#f0ead8', '#cfe0f2', 4), man('#707a86', '#2b2d38', 1, { tee: true }), man('#f4f0e4', '#36507a', 3, { hairdo: 'quiff' }), woman('#b8394a', '#3a2a36', '#f0c987', 5), man('#3f7d78', '#c2b190', 2), man('#e4c9b0', '#5b4636', 0, { tee: true, hairdo: 'quiff' }), man('#93406a', '#2f3a4e', 4, { tee: true }), woman('#5b9a4a', '#f4ead0', '#f4d35e', 6),
];
/** Each one has a face of their own. */
export const faced = (k: Look, i = 0, mood: 'smile' | 'calm' | 'worry' = 'smile'): Look => { const woman = !!(k.scarf || k.sari || (k.hairdo && k.hairdo !== 'quiff')); return { ...k, face: { mood, woman, own: (i * 0.37) % 1, old: !!k.hair && parseInt(k.hair.slice(1, 3), 16) > 120, hair: woman || k.shorts ? undefined : (['stubble', 'moustache', undefined, 'beard', undefined] as const)[i % 5], bindi: woman && !k.child && i % 3 !== 1 } }; };
export const OFFICER: Look = { shirt: '#b7995f', legs: '#a88a52', belt: '#6d3a20', cap: '#8f713d', skin: '#94603a', tall: 1.78 };
export const CRICKETER: Look = { shirt: '#2b63ad', legs: '#22304d', cap: '#224f8e', skin: '#a8683f', tall: 1.83, tee: true }, DAUGHTER: Look = { shirt: '#f4b73a', legs: '#d8476a', kurta: true, child: true, skin: '#b87a4e', tall: 1.06, hairdo: 'braid', scarf: undefined }, GRAN: Look = { shirt: '#9c1f4a', legs: '#9c1f4a', sari: '#0f8f8a', hair: '#cfcac2', skin: '#9c6239', tall: 1.5 };

/** One of the people with a phone in the hand. */
export class Fan {
  readonly p: Person; readonly phone: THREE.Mesh; readonly k: number; /** one of those who only came for a photo */ readonly shoots: boolean; private readonly flash: THREE.Sprite; private snap: number; private lit = 0; private readonly level = new Level(); private x = 1e9; private z = 0; private v = 0; pose: Pose = 'free'; private next: number;
  constructor(readonly i: number, paints: Paints, shadow: THREE.Texture, cloth: THREE.Material, slab: THREE.BufferGeometry, glow: THREE.Material, light: THREE.SpriteMaterial, look = LOOKS[i % LOOKS.length]) {
    this.shoots = i % 5 < 2; this.p = new Person(paints, faced(look, i), shadow, cloth); this.k = ((i * 0.618) % 1); this.next = this.k * 4; this.phone = new THREE.Mesh(slab, glow); this.snap = 1 + ((i * 1.7) % 5); this.flash = new THREE.Sprite(light); this.flash.position.set(0.022, 0.03, -0.03); this.flash.visible = false; this.phone.add(this.flash); this.phone.position.set(0, -0.055, 0.026); this.phone.visible = false; this.p.hand.add(this.phone);
  }
  /** Goes to where mob.ts has put him; the feet follow the real way, so nobody slides. `to` = what he looks at while he stands. */
  place(dt: number, x: number, y: number, z: number, to: [number, number], turn = 7): number {
    const q = this.p.root.position, jump = this.x > 1e8, dx = jump ? 0 : x - this.x, dz = jump ? 0 : z - this.z, v = dt > 0 ? Math.hypot(dx, dz) / dt : 0; this.v = damp(this.v, Math.min(4, v), 9, dt); this.x = x; this.z = z; const floor = this.level.at(y, this.v, dt); q.set(x, jump ? y : damp(q.y, floor, floor > q.y ? 18 : 9, dt), z);
    const go = this.v > 0.45; this.p.face(go ? dx || Math.sin(this.p.root.rotation.y) : to[0] - x, go ? dz || Math.cos(this.p.root.rotation.y) : to[1] - z, dt, go ? 6 : turn); return this.v;
  }
  forget(): void { this.x = 1e9; this.level.reset(); }
  /** At the car: the first row has the hands on the glass, the others film over the heads. */
  atCar(dt: number, t: number, o: One, press: number): void {
    const p = this.p, d = toCar(o.x, o.z), side = Math.abs(o.z - CAR.z) > CAR.w / 2 && Math.abs(o.x - CAR.x) < CAR.l / 2 - 0.35, near = d < 0.62 && this.v < 0.5, hands = near && side && !this.shoots; p.flat = 1; p.speak = o.mood > 0.5 && this.k > 0.3 ? press * 0.95 : o.hand > 0 ? 0.6 : 0; p.grip = damp(p.grip, hands ? 1 : 0, 8, dt); p.bend = damp(p.bend, hands ? 0.12 : 0, 5, dt);
    if (p.grip > 0.01) { const s = Math.sign(o.z - CAR.z), a = p.root.rotation.y, wide = 0.17; for (const h of [0, 1]) { const q = h ? 1 : -1, y = 1.17 + 0.2 * ((this.k * 3 + h * 0.4) % 1) + Math.sin(t * 1.3 + this.i + h) * 0.02, tap = Math.max(0, Math.sin(t * (6 + this.k * 3) + this.i * 2 + h * 2.4)) ** 3 * 0.07 * press; p.reach[h].set(clamp(o.x + Math.cos(a) * wide * q, CAR.x - CAR.l / 2 + 0.3, CAR.x + CAR.l / 2 - 1.15), y, CAR.z + s * (halfAt(y) + 0.098 + tap)); } }
    this.next -= dt; if (this.next < 0) { this.next = 3 + this.k * 5; this.pose = ((this.shoots ? ['high', 'film'] : ['high', 'cheer', 'cheer', 'free', 'free']) as Pose[])[Math.floor(Math.random() * (this.shoots ? 2 : 5))]; } this.show(o.hand > 0 ? 'ask' : this.v > 0.6 ? 'free' : o.mood < 0.5 ? (this.k > 0.7 ? 'fold' : 'free') : hands ? 'free' : near && !side ? 'high' : this.pose === 'film' && d < 1 ? 'high' : this.pose); p.update(dt, this.v);
  }
  show(pose: Pose): void { this.p.pose = pose; this.phone.visible = pose === 'film' || pose === 'high'; }
  /** Takes a photo now and then: true in the picture when it clicks. */
  photo(dt: number): boolean { this.lit -= dt; const up = this.p.pose === 'film' || this.p.pose === 'high'; if (up && (this.snap -= dt) < 0) { this.snap = 2.2 + this.k * 4 + Math.random() * 3; this.lit = 0.11; } this.flash.visible = up && this.lit > 0; if (this.flash.visible) this.flash.scale.setScalar(0.2 + this.lit * 2); return this.lit > 0.11 - dt * 0.5; }
  update(dt: number): void { this.p.grip = damp(this.p.grip, 0, 8, dt); this.p.update(dt, this.v); }
}
/** The shared things of all people: cloth, phones, the light of a phone. */
/** The ground under both shoes, not only under the middle of the body: whoever is this near to a kerb stands on it, never in it. */
export function under(x: number, z: number): number { const a = floorAt(x, z), b = floorAt(x, z - 0.2), c = floorAt(x, z + 0.2), top = Math.max(a, b, c); return top - Math.min(a, b, c) > 0.1 ? top + 0.02 : top; }
/** The height under somebody's feet: up at once (nobody stands inside a kerb), down only when he walks on, so that nobody hops at the edge. */
export class Level { private y = 0; private off = 0; private fresh = true; at(ground: number, v: number, dt: number): number { if (this.fresh || v > 0.5 || ground > this.y) { this.y = ground; this.off = 0; this.fresh = false; } else if (ground !== this.y) { this.off += dt; if (this.off > 0.6) { this.y = ground; this.off = 0; } } else this.off = 0; return this.y; } reset(): void { this.fresh = true; } }
export class Folk {
  readonly cloth = clothOf(); readonly slab: THREE.BufferGeometry; readonly glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: '#8fb6c9', emissiveIntensity: 0.25 }); readonly light = new THREE.SpriteMaterial({ map: spot('rgba(255,252,236,1)', 'rgba(255,240,200,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); readonly ring = spot('rgba(255,214,110,0.95)', 'rgba(255,190,70,0)');
  constructor(private readonly paints: Paints, private readonly shadow: THREE.Texture) { this.slab = new Build().box(0, -0.085, 0, 0.082, 0.17, 0.012, '#2a2833', { foot: 0 }).box(0, -0.077, 0.0065, 0.074, 0.154, 0.002, '#bfe0ec', { foot: 0 }).box(0, -0.077, 0.0076, 0.074, 0.05, 0.001, '#8c8a90', { foot: 0 }).box(0.004, -0.045, 0.0082, 0.046, 0.022, 0.001, '#fbf6ea', { foot: 0 }).ball(0, -0.064, 0.0078, 0.0052, '#f0b92a', { foot: 0, s: [1, 1, 0.2], seg: 10 }).box(0.022, 0.045, -0.0068, 0.026, 0.026, 0.003, '#6a6874', { foot: 0 }).ball(0.022, 0.058, -0.0085, 0.008, '#1c1b22', { foot: 0, s: [1, 1, 0.3], seg: 10 }).geo(); }
  fan(i: number, look?: Look): Fan { return new Fan(i, this.paints, this.shadow, this.cloth, this.slab, this.glow, this.light, look); }
  dispose(): void { this.cloth.map?.dispose(); this.cloth.bumpMap?.dispose(); this.cloth.dispose(); this.slab.dispose(); this.glow.dispose(); this.ring.dispose(); this.light.map?.dispose(); this.light.dispose(); }
}
