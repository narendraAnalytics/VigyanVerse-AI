// Mission 3 "Water from ice": open three small mirrors, turn the big concave mirror to the Sun, move the ice until it melts,
// then do it again with a new mirror that has no name. The light is worked out in lib/moon-mirror.ts, the words are in lib/moon-ice.ts.
// The yard: the Sun is in the west (-x) and just above the ground, so its light runs along x. The student works from the south (+z).
import * as THREE from 'three';
import { ABC, COMPARE_MIRRORS, halfNote, ICE_HINTS, ICE_NEXT, ICE_NOTES, ICE_SAY, iceTip, looked, MELTING, missed, mixed, placed, SEEN, TESTS, type IceNear, type IceStep } from '@/lib/moon-ice';
import { at as lightAt, BIG, caught, COLD, face, fresh, goal, melts, small, SMALL_AT, trace, width, type Kind, type Mirror } from '@/lib/moon-mirror';
import type { Note } from '@/lib/moon-power';
import { moonHud, type IceHud } from '@/lib/moon-store';
import { join } from './buggy';
import { add, ball, canvasTexture, clamp, cyl, damp, foil, group, ring, std } from './kit';
import { ICE, type MoonScene } from './moon';
import type { SuitSound } from './sound';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** A box with soft edges; a thin part has plain edges, nobody sees the difference and it is drawn much faster. */
const box = (w: number, h: number, d: number, r = 0.04): THREE.BufferGeometry => (Math.min(w, h, d) < 0.045 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)));

type Spot = 'meter' | 'aim' | 'rail' | `t${number}` | `c${number}`;
interface Work { at: THREE.Vector3; t: number; stand: THREE.Vector3; roll: number; plug: true; time: number; reach: number; spot: Spot; did: boolean; /** the left hand does it */ left: boolean }

/** The light runs at this height and depth; the middle of the big mirror stands at PX. The ice stands between NEAREST and FARTHEST metres in front of it. */
const H = 1.5, B = -1.6, PX = 2.6, NEAREST = 0.9, FARTHEST = 3.4, FIRST_AT = 3.2;
/** The big mirror looks up too much at the start (radians), and what is straight enough. */
const TILT = 0.27, STRAIGHT = 0.016;
/** The small mirrors: a slanting row, so that none stands in the shadow of another. And the three new ones. */
const SMALL = [[-7, 2.8], [-5.2, 1.7], [-3.4, 0.6]] as const, SMALL_H = 1.32, CRATES = [6.6, 8.2, 9.8], CZ = -1.52;
/** How long the student watches before the cover closes again. */
const WATCH = 5.5, NEAR = 0.9;

/** The places for the right glove, from the middle of the yard. */
export const PLACES: Record<Spot, THREE.Vector3> = { meter: new THREE.Vector3(-0.95, 1.04, -0.36), aim: new THREE.Vector3(3.7, 1.22, -1), rail: new THREE.Vector3(4.8, 1.22, -1) };
SMALL.forEach(([x, z], i) => { PLACES[`t${i}`] = new THREE.Vector3(x + 0.16, 1.14, z + 0.44); });
CRATES.forEach((x, i) => { PLACES[`c${i}`] = new THREE.Vector3(x + 0.33, 1.04, CZ + 0.5); });
/** At a wheel he stands on its right side and turns it with the left hand: so the eye of the student sees the hand and the wheel. */
const turns = (s: Spot): s is 'aim' | 'rail' => s === 'aim' || s === 'rail';
export const stand = (s: Spot): THREE.Vector3 => PLACES[s].clone().add(new THREE.Vector3(turns(s) ? 0.33 : -0.33, -PLACES[s].y, 0.5));
const kindOf = (s: Spot | null): IceNear => (!s ? null : s[0] === 't' ? 'test' : s[0] === 'c' ? 'crate' : (s as 'meter' | 'aim' | 'rail'));

export class IceJob {
  step: IceStep = 'ice';
  active = false;
  shot = false;
  readonly view = { eye: new THREE.Vector3(), look: new THREE.Vector3() };
  act: Work | null = null;
  /** only the power job has a fuse */
  hit = false;
  readonly carry = false;
  /** the wheel in the hand */
  hold: 'aim' | 'rail' | null = null;
  private near: Spot | null = null;
  private hints = 0;
  private time = 0;
  /** A and D: -1 to 1, and how fast the wheel turns now */
  private want = 0;
  private turn = 0;
  private readonly spun = { aim: 0, rail: 0 };
  private tilt = TILT;
  private d = FIRST_AT;
  private temp = COLD;
  private melted = 0;
  private tank = 0;
  private mirror: Mirror | null = BIG;
  private lit = false;
  private open = [false, false, false];
  private rack: Kind[] = ['plane', 'concave', 'convex'];
  private looks = [false, false, false];
  private on: number | null = null;
  private tries = 0;
  private found: number | null = null;
  private again: number | null = null;
  /** seconds since the cover was opened in the last step */
  private run = 0;
  private warm = false;
  /** what was wrong when the cover was open: the mirror or the place */
  private bad: 'mirror' | 'place' | null = null;
  /** dark for a moment: a new box of ice (-1), or this mirror goes onto the machine */
  private swap: { t: number; to: number } | null = null;
  private part = 0;
  /** the small mirror that was opened last: only its light is drawn while the eye stands beside it */
  private last = 0;
  private was = '';
  private drawn = '';
  private shown = '';

  private readonly yard: THREE.Group;
  private readonly me = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly o = new THREE.Object3D();
  private readonly beams: THREE.InstancedMesh;
  private readonly blinds: { g: THREE.Group; k: number; open: () => boolean }[] = [];
  private readonly spots: THREE.Mesh[] = [];
  private readonly wheels: Record<'aim' | 'rail', THREE.Group>;
  private readonly yoke: THREE.Group;
  private readonly glass = {} as Record<'big' | Kind, THREE.Mesh>;
  private readonly cart: THREE.Group;
  private readonly ice: THREE.Mesh;
  private readonly water: THREE.Mesh;
  private readonly pool: THREE.Mesh;
  private readonly glow: THREE.Sprite;
  private readonly crates: { mirror: THREE.Group; image: THREE.Mesh; map: THREE.Texture }[] = [];
  private readonly screen: { map: THREE.CanvasTexture; draw: CanvasRenderingContext2D };

  constructor(private readonly moon: MoonScene, private readonly sound: SuitSound) {
    const white = std('#dcd9d1', 0.6, 0.25), metal = std('#a9afba', 0.34, 0.85), dark = std('#20252f', 0.55, 0.45), gold = foil(), yellow = std('#e0ac2c', 0.45, 0.5), cloth = std('#c9ccd4', 0.85, 0.1);
    const clear = std('#bfe2f5', 0.08, 0.1, { transparent: true, opacity: 0.2, depthWrite: false });
    const g = (this.yard = group(moon.scene, ICE.x, moon.height(ICE.x, ICE.z), ICE.z)), base = group(g), amber = std('#ffe2a8', 0.4, 0, { emissive: '#ffb347', emissiveIntensity: 1.2 }); // `base`: everything that never moves, drawn together
    const block = (x: number, z: number, r: number, hx?: number, hz?: number) => moon.solid(ICE.x + x, ICE.z + z, r, hx, hz), bulk = (x: number, z: number, y: number, r: number) => moon.bulk(ICE.x + x, 0.2, ICE.z + z, ICE.x + x, y, ICE.z + z, r);
    const sign = (to: THREE.Object3D, text: string, w: number, h: number, x: number, y: number, z: number, px = 512) => {
      const map = canvasTexture(px, Math.round((px * h) / w), (c, cw, ch) => { c.fillStyle = '#161c29'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#ffd574'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${Math.round(ch * 0.62)}px system-ui`; c.fillText(text, cw / 2, ch * 0.54, cw * 0.94); });
      return add(to, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }), { x, y, z, cast: false });
    };
    /** A piece of a ball (or a flat disc) that looks along +y. */
    const cap = (m: Mirror) => new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => { const r = (i / 12) * m.half; return new THREE.Vector2(r, m.kind === 'plane' ? 0 : ((m.kind === 'concave' ? 1 : -1) * r * r) / (2 * m.R)); }), 48), shine);
    const shine = std('#f3f6fb', 0.05, 1, { side: THREE.DoubleSide, envMapIntensity: 2.4, emissive: '#5d6b86', emissiveIntensity: 0.28 });
    /** A cloth on a roller hides a mirror until it is rolled up. */
    const blind = (to: THREE.Object3D, size: number, x: number, y: number, z: number, side: boolean, open: () => boolean) => {
      const r = group(to, x, y, z); if (side) r.rotation.y = -Math.PI / 2;
      add(r, cyl(0.035, size + 0.08, 12), metal, { rz: Math.PI / 2 }); const c = group(r); add(c, box(size, size, 0.012, 0.004), cloth, { y: -size / 2 }); this.blinds.push({ g: c, k: 0, open });
    };

    // the three small mirrors, each with a thin rod that shows how wide its light is
    TESTS.forEach((t, i) => {
      const [x, z] = SMALL[i], s = group(g, x, 0, z), still = group(base, x, 0, z), m = small(t.id);
      add(still, cyl(0.045, 0.94, 20, 0.075), white, { x: 0.12, y: 0.5 }); add(still, cyl(0.1, 0.2, 20, 0.12), gold, { x: 0.12, y: 0.17 }); add(still, cyl(0.25, 0.05, 32, 0.28), dark, { x: 0.12, y: 0.03 }); add(still, cyl(0.062, 0.03, 20), metal, { x: 0.12, y: 0.9 });
      add(still, box(0.1, 0.09, 0.78, 0.035), white, { x: 0.12, y: 0.945 }); add(still, cyl(0.35, 0.045, 40, 0.3), white, { x: 0.13, y: SMALL_H, rz: Math.PI / 2 }); // the back shell of the mirror
      for (const k of [-1, 1]) { add(still, box(0.07, 0.76, 0.05, 0.02), white, { x: 0.1, y: SMALL_H, z: k * 0.365 }); add(still, box(0.012, 0.3, 0.018, 0.004), amber, { x: 0.058, y: SMALL_H, z: k * 0.365 }); add(still, cyl(0.026, 0.02, 12), metal, { x: 0.1, y: SMALL_H, z: k * 0.395, rx: Math.PI / 2 }); }
      add(still, box(0.68, 0.21, 0.03, 0.03), white, { x: 0.12, y: 0.76, z: 0.09 });
      add(still, new THREE.TorusGeometry(m.half + 0.01, 0.018, 8, 40), metal, { x: 0.01, y: SMALL_H, ry: Math.PI / 2 });
      add(still, box(0.05, 0.05, 0.16, 0.015), yellow, { x: 0.16, y: 1.14, z: 0.4 });
      add(still, cyl(0.012, 1.7, 8), dark, { x: -SMALL_AT, y: 0.98 }); add(still, cyl(0.13, 0.03, 20), dark, { x: -SMALL_AT, y: 0.02 });
      const c = cap(m); c.rotation.z = Math.PI / 2; c.position.y = SMALL_H; s.add(c);
      sign(s, t.name.toUpperCase(), 0.62, 0.15, 0.12, 0.76, 0.108);
      const wide = Math.min(1.24, width(m, SMALL_AT)), glare = clamp(0.35 + 0.05 / wide, 0.4, 1.5);
      this.spots.push(add(s, box(0.022, wide, 0.022, 0.004), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4 * glare, 1.9 * glare, 0.9 * glare) }), { x: -SMALL_AT, y: SMALL_H, cast: false }));
      blind(s, 0.68, -0.07, SMALL_H + 0.36, 0, true, () => this.open[i]);
      block(x + 0.12, z, 0, 0.36, 0.5); block(x - SMALL_AT, z, 0.1); bulk(x + 0.1, z, 1.6, 0.3);
    });

    // the machine: the big mirror in its fork, the rail with its metres, the ice box, a low fence that keeps people out of the hot light
    const len = 3.6;
    add(base, box(0.46, 0.74, 0.46, 0.06), gold, { x: PX + 0.34, y: 0.4, z: B }); add(base, box(0.52, 0.14, 0.52, 0.05), white, { x: PX + 0.34, y: 0.83, z: B }); add(base, box(0.02, 0.03, 0.34, 0.008), amber, { x: PX + 0.602, y: 0.83, z: B }); add(base, box(0.34, 0.03, 0.02, 0.008), amber, { x: PX + 0.34, y: 0.83, z: B + 0.262 }); add(base, box(0.9, 0.08, 1.6, 0.03), metal, { x: PX + 0.3, y: 0.02, z: B });
    for (const k of [-1, 1]) { add(base, box(0.12, 1.26, 0.09, 0.035), white, { x: PX + 0.16, y: 0.99, z: B + k * 0.72 }); add(base, cyl(0.075, 0.03, 24), metal, { x: PX + 0.12, y: H, z: B + k * 0.775, rx: Math.PI / 2 }); add(base, box(0.17, 0.2, 0.13, 0.03), gold, { x: PX + 0.16, y: 0.3, z: B + k * 0.72 }); } add(base, box(0.12, 0.1, 1.5, 0.02), white, { x: PX + 0.2, y: 0.48, z: B });
    for (const k of [-0.09, 0.09]) add(base, cyl(0.025, len, 10), metal, { x: PX - len / 2, y: 0.36, z: B + k, rz: Math.PI / 2 });
    for (let i = 0; i < 5; i++) add(base, box(0.06, 0.4, 0.3, 0.015), dark, { x: PX - 0.12 - i * 0.84, y: 0.17, z: B });
    for (let i = 0; i < 4; i++) add(base, cyl(0.022, 0.6, 8), yellow, { x: -1.75 + i * 1.38, y: 0.27, z: B + 0.92 }); add(base, cyl(0.022, 4.14, 8), yellow, { x: 0.32, y: 0.56, z: B + 0.92, rz: Math.PI / 2 });
    const metres = canvasTexture(1800, 90, (c, w, h) => {
      c.fillStyle = '#f2efe6'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b2233'; c.textAlign = 'center';
      for (let i = 1; i < 36; i++) { const x = w - (i * w) / 36, big = i % 10 === 0; c.fillRect(x - (big ? 4 : 2), 0, big ? 8 : 4, big ? 26 : i % 5 ? 13 : 20); if (big) { c.font = '700 54px system-ui'; c.fillText(`${i / 10} m`, x, 78); } }
    });
    add(g, new THREE.PlaneGeometry(len, 0.18), new THREE.MeshBasicMaterial({ map: metres, color: '#c9c4b8' }), { x: PX - len / 2, y: 0.24, z: B + 0.17, cast: false });
    this.yoke = group(g, PX, H, B);
    add(this.yoke, new THREE.TorusGeometry(0.615, 0.03, 10, 64), metal, { ry: Math.PI / 2 }); for (const k of [-1, 1]) add(this.yoke, cyl(0.03, 0.14, 10), metal, { x: 0.04, z: k * 0.67, rx: Math.PI / 2 });
    for (const [name, m] of [['big', BIG], ['plane', fresh('plane')], ['convex', fresh('convex')], ['concave', fresh('concave')]] as const) { const c = cap(m); c.rotation.z = Math.PI / 2; this.yoke.add(c); this.glass[name] = c; }
    blind(this.yoke, 1.3, -0.12, 0.68, 0, true, () => this.lit);
    this.cart = group(g, 0, 0, B); const c = this.cart;
    add(c, box(0.3, 0.08, 0.34, 0.02), dark, { y: 0.43 }); add(c, cyl(0.03, 0.88, 12), metal, { y: 0.88 });
    for (const y of [-0.17, 0.17]) add(c, box(0.36, 0.03, 0.36, 0.01), white, { y: H + y }); for (const x of [-0.165, 0.165]) for (const z of [-0.165, 0.165]) add(c, box(0.03, 0.34, 0.03, 0.008), white, { x, y: H, z });
    add(c, box(0.02, 0.33, 0.33, 0.004), dark, { x: -0.17, y: H }); // the side to the Sun is closed: the light comes in from the mirror
    add(c, new THREE.TorusGeometry(0.08, 0.014, 8, 28), yellow, { x: 0.185, y: H, ry: Math.PI / 2 }); add(c, box(0.31, 0.31, 0.31, 0.01), clear, { y: H, cast: false });
    const lump = new THREE.IcosahedronGeometry(0.145, 1); lump.translate(0, 0.12, 0);
    this.ice = add(c, lump, std('#e4f4ff', 0.18, 0, { transparent: true, opacity: 0.92, flatShading: true, emissive: '#7fb6e0', emissiveIntensity: 0.22 }), { y: H - 0.15 });
    const wet = std('#4aa3df', 0.08, 0.1, { transparent: true, opacity: 0.72, emissive: '#1d6fb5', emissiveIntensity: 0.35 }), fill = (r: number, h: number) => { const q = cyl(r, h, 28); q.translate(0, h / 2, 0); return q; }, bath = box(0.3, 0.2, 0.3, 0.01); bath.translate(0, 0.1, 0);
    this.water = add(c, bath, wet, { y: H - 0.155, cast: false });
    const halo = canvasTexture(128, 128, (q, w) => { const r = q.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, '#ffffff'); r.addColorStop(0.2, '#ffe9b0'); r.addColorStop(0.5, '#8a6426'); r.addColorStop(1, '#000000'); q.fillStyle = r; q.fillRect(0, 0, w, w); });
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.glow.position.set(0.2, H, 0); c.add(this.glow);
    // the water tank of the crew
    add(base, cyl(0.4, 0.06, 32), metal, { x: -0.4, y: 0.05, z: B - 1.45 }); add(base, cyl(0.4, 0.06, 32), metal, { x: -0.4, y: 1.22, z: B - 1.45 }); for (let i = 0; i < 4; i++) add(base, cyl(0.018, 1.16, 10), white, { x: -0.4 + Math.cos(i * 1.571 + 0.785) * 0.39, y: 0.64, z: B - 1.45 + Math.sin(i * 1.571 + 0.785) * 0.39 }); add(base, cyl(0.24, 0.1, 32, 0.38), white, { x: -0.4, y: 1.29, z: B - 1.45 }); add(base, cyl(0.42, 0.1, 32), gold, { x: -0.4, y: 0.09, z: B - 1.45 }); add(g, cyl(0.37, 1.12, 32), clear, { x: -0.4, y: 0.64, z: B - 1.45, cast: false });
    this.pool = add(g, fill(0.35, 1.08), wet, { x: -0.4, y: 0.09, z: B - 1.45, cast: false }); add(base, box(0.56, 0.19, 0.03, 0.03), white, { x: -0.4, y: 1.4, z: B - 1.215 }); sign(g, 'WATER', 0.5, 0.13, -0.4, 1.4, B - 1.198);
    // the thermometer of the ice box, where the student starts
    add(base, cyl(0.035, 0.84, 16, 0.055), white, { x: -0.95, y: 0.44, z: B + 1.14 }); add(base, cyl(0.08, 0.14, 20, 0.1), gold, { x: -0.95, y: 0.12, z: B + 1.14 }); add(base, cyl(0.17, 0.04, 28, 0.2), dark, { x: -0.95, y: 0.03, z: B + 1.14 });
    add(base, box(0.5, 0.36, 0.06, 0.04), white, { x: -0.95, y: 0.98, z: B + 1.13 }); add(base, box(0.44, 0.3, 0.05, 0.03), dark, { x: -0.95, y: 0.98, z: B + 1.15 });
    let draw!: CanvasRenderingContext2D; const map = canvasTexture(256, 160, (q) => { draw = q; }); this.screen = { map, draw };
    add(g, new THREE.PlaneGeometry(0.39, 0.245), new THREE.MeshBasicMaterial({ map, toneMapped: false }), { x: -0.95, y: 0.98, z: B + 1.18, cast: false });
    // two wheels
    const wheel = (name: 'aim' | 'rail', text: string) => {
      const p = PLACES[name], w = group(g, p.x, p.y, p.z - 0.06);
      const at = { x: p.x, z: p.z - 0.2 };
      add(base, box(0.42, 0.06, 0.36, 0.025), dark, { ...at, y: 0.04 }); add(base, box(0.27, 0.3, 0.13, 0.04), gold, { x: p.x, y: 0.2, z: p.z - 0.265 }); add(base, box(0.22, 0.86, 0.16, 0.05), white, { ...at, y: 0.76 }); add(base, box(0.08, 0.44, 0.05, 0.02), metal, { ...at, y: 1.34 });
      add(base, cyl(0.075, 0.03, 24), metal, { x: p.x, y: p.y, z: p.z - 0.115, rx: Math.PI / 2 }); add(base, box(0.12, 0.022, 0.02, 0.006), amber, { x: p.x, y: 0.9, z: p.z - 0.118 }); add(base, box(0.12, 0.022, 0.02, 0.006), amber, { x: p.x, y: 0.84, z: p.z - 0.118 });
      add(base, box(0.58, 0.25, 0.04, 0.035), white, { x: p.x, y: p.y + 0.27, z: p.z - 0.15 }); add(base, cyl(0.025, 0.12, 10), metal, { x: p.x, y: p.y, z: p.z - 0.11, rx: Math.PI / 2 });
      add(w, ring(0.15, 0.018), yellow); for (let i = 0; i < 3; i++) add(w, cyl(0.011, 0.3, 8), metal, { rz: (i * Math.PI) / 3 }); add(w, ball(0.035, 14), metal);
      add(w, cyl(0.021, 0.1, 12), metal, { y: 0.14, z: 0.05, rx: Math.PI / 2 }); add(w, ball(0.034, 14), yellow, { y: 0.14, z: 0.1 }); join(w, []); // the handle in the glove
      sign(g, text, 0.46, 0.13, p.x, p.y + 0.27, p.z - 0.11); add(base, box(0.5, 0.17, 0.03, 0.01), dark, { x: p.x, y: p.y + 0.27, z: p.z - 0.13 }); block(p.x, p.z - 0.17, 0, 0.3, 0.23);
      return w;
    };
    this.wheels = { aim: wheel('aim', 'TURN'), rail: wheel('rail', 'MOVE') };
    const mid = (PLACES.aim.x + PLACES.rail.x) / 2; for (const y of [0.3, 0.62]) add(base, cyl(0.026, 0.92, 12), metal, { x: mid, y, z: PLACES.aim.z - 0.2, rz: Math.PI / 2 }); block(mid, PLACES.aim.z - 0.17, 0, 0.3, 0.2); // two bars join the wheels: no gap for a boot
    block(0.495, B, 0, 2.345, 0.99); block(PX + 0.34, B, 0, 0.28, 0.28); block(-0.95, B + 1.14, 0, 0.25, 0.08); block(-0.4, B - 1.45, 0.43); bulk(PX + 0.25, B, 2, 0.5); bulk(-0.4, B - 1.45, 1.2, 0.42);

    // three new mirrors that look away from the Sun, so that one may look into them
    const own = canvasTexture(512, 512, (q, w) => {
      q.fillStyle = '#0a0e18'; q.fillRect(0, 0, w, w); q.fillStyle = '#4b4a48'; q.fillRect(0, 360, w, w - 360); const m = w / 2;
      q.fillStyle = '#d7d3ca'; q.beginPath(); q.roundRect(m - 128, 330, 256, 220, 60); q.fill(); q.fillStyle = '#c86a2c'; q.fillRect(m - 60, 420, 120, 14);
      q.fillStyle = '#ece8df'; q.beginPath(); q.arc(m, 250, 104, 0, 7); q.fill(); const v = q.createLinearGradient(0, 180, 0, 320); v.addColorStop(0, '#5a4014'); v.addColorStop(0.45, '#f1b944'); v.addColorStop(1, '#6d4a16'); q.fillStyle = v; q.beginPath(); q.roundRect(m - 78, 196, 156, 108, 52); q.fill(); q.fillStyle = 'rgba(255,255,255,0.75)'; q.beginPath(); q.ellipse(m - 36, 222, 20, 9, -0.5, 0, 7); q.fill();
    });
    CRATES.forEach((x, i) => {
      const s = group(g, x, 0, CZ), still = group(base, x, 0, CZ), mirror = group(s, 0, H - 0.04, 0);
      for (const k of [-1, 1]) {
        add(still, box(0.09, 2.16, 0.12, 0.035), white, { x: k * 0.71, y: 1.1 }); add(still, box(0.11, 0.24, 0.15, 0.03), gold, { x: k * 0.71, y: 0.3 }); add(still, box(0.016, 0.9, 0.012, 0.005), amber, { x: k * 0.71, y: H - 0.04, z: 0.062 });
        add(still, box(0.1, 0.07, 0.92, 0.03), white, { x: k * 0.71, y: 0.1 }); for (const f of [-0.42, 0.42]) add(still, cyl(0.075, 0.05, 20, 0.095), dark, { x: k * 0.71, y: 0.035, z: f });
        add(still, box(0.05, 0.05, 0.52, 0.02), metal, { x: k * 0.71, y: 1.04, z: 0.26 }); add(still, cyl(0.034, 0.05, 14), dark, { x: k * 0.69, y: 1.04, z: 0.5, rz: Math.PI / 2 });
      }
      add(still, box(1.54, 0.13, 0.3, 0.05), white, { y: 2.2, z: 0.02 }); add(still, box(1.1, 0.02, 0.03, 0.008), amber, { y: 2.132, z: 0.13 }); // the roof over the roller, with a strip of light
      add(still, box(1.44, 0.3, 0.16, 0.05), white, { y: 0.6 }); add(still, box(0.4, 0.24, 0.03, 0.04), dark, { y: 0.6, z: 0.085 }); for (const k of [-0.46, 0.46]) add(still, box(0.34, 0.16, 0.02, 0.02), gold, { x: k, y: 0.6, z: 0.08 });
      add(still, cyl(0.022, 1.46, 10), yellow, { y: 1.04, z: 0.5, rz: Math.PI / 2 }); add(still, cyl(0.03, 1.36, 12), metal, { y: 0.1, z: -0.3, rz: Math.PI / 2 }); add(still, box(1.36, 1.36, 0.04, 0.01), dark, { y: H - 0.04, z: -0.09 }); add(still, box(1.42, 1.42, 0.05, 0.03), white, { y: H - 0.04, z: -0.13 });
      const disc = cap(fresh('plane')); disc.rotation.x = Math.PI / 2; mirror.add(disc); add(mirror, new THREE.TorusGeometry(0.615, 0.03, 10, 56), metal);
      const map = own.clone(); map.center.set(0.5, 0.5); map.needsUpdate = true; const image = add(mirror, new THREE.CircleGeometry(0.595, 56), new THREE.MeshBasicMaterial({ map }), { z: 0.012, cast: false });
      sign(s, ABC[i], 0.24, 0.2, 0, 0.6, 0.103, 128); blind(s, 1.3, 0, H + 0.64, 0.07, false, () => this.looks[i]);
      this.crates.push({ mirror, image, map }); block(x, CZ + 0.02, 0, 0.79, 0.54); bulk(x, CZ, 2, 0.5);
    });
    own.dispose(); join(base, []);

    this.beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0062, 0.0062, 1, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.76, 0.26), toneMapped: false, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 160);
    this.beams.frustumCulled = false; this.beams.count = 0; g.add(this.beams);
    this.pose(0); this.meter();
  }

  get busy(): boolean { return this.active && this.step !== 'done'; }
  /** the student turns a wheel: A and D belong to it */
  get tied(): boolean { return !!this.hold; }

  begin(): void {
    this.active = true; this.shot = false; this.act = this.hold = this.near = this.swap = this.on = this.found = this.again = this.bad = null; this.want = this.turn = this.run = this.tries = this.tank = this.time = 0;
    this.tilt = TILT; this.open = [false, false, false]; this.fill(BIG, false); this.go('ice');
  }
  end(): void { if (!this.active) return; this.active = this.shot = this.lit = false; this.act = this.hold = this.swap = null; this.sound.motor(-1); moonHud.set({ ice: null }); }
  /** A new box of ice, and a mirror (or none) on the machine. */
  private fill(m: Mirror | null, looks: boolean): void { this.d = FIRST_AT; this.temp = COLD; this.melted = 0; this.warm = this.lit = false; this.mirror = m; if (!looks) this.looks = [false, false, false]; }

  private go(step: IceStep): void { this.step = step; this.hints = 0; this.tell(step === 'half' && this.found !== null && Math.abs(this.found - BIG.R / 2) > 0.06 ? halfNote(this.found) : ICE_NOTES[step]); }
  private get next_(): string | null { return this.swap ? null : this.step === 'mirrors' ? (this.open.every(Boolean) && !this.act ? COMPARE_MIRRORS : null) : ICE_NEXT[this.step] ?? null; }
  /** the cover is open in the last step */
  private get close(): boolean { return this.shot && this.step === 'mirrors'; }
  private get runs(): boolean { return this.step === 'proof' && this.lit; }
  private tell(note: Note): void { this.set({ note }); }
  private set(patch: Partial<IceHud> = {}): void {
    const old = moonHud.get().ice;
    moonHud.set({ ice: { note: ICE_NOTES.ice, prompt: null, tip: '', ...old, step: this.step, next: this.next_, help: !this.next_ && !this.runs && (ICE_HINTS[this.step]?.length ?? 0) > this.hints, open: TESTS.filter((_, i) => this.open[i]).map((t) => t.id), tilt: this.tilt, d: this.d, temp: this.temp, melted: this.melted, lit: this.lit, hold: this.hold, rack: this.rack, looks: this.looks, on: this.on, tries: this.tries, found: this.found, again: this.again, mirror: this.mirror, ...patch } });
  }

  /** Where the yellow light stands: only the place, never which mirror. */
  place(_from?: THREE.Vector3): { at: THREE.Vector3; name: string } | null {
    if (this.act || this.next_ || this.swap || this.runs) return null;
    const left = this.open.indexOf(false), s: [Spot, string] | null = this.step === 'ice' ? ['meter', 'Ice box'] : this.step === 'mirrors' ? (left < 0 ? null : [`t${left}`, 'Small mirror']) : this.step === 'aim' ? ['aim', 'TURN wheel'] : this.step === 'focus' ? ['rail', 'MOVE wheel'] : this.step === 'proof' ? (this.on !== null && this.bad !== 'mirror' ? ['rail', 'MOVE wheel'] : ['c1', 'Mirrors A, B, C']) : null;
    if (!s || this.near === s[0] || (kindOf(this.near) === 'crate' && (this.on === null || this.bad === 'mirror'))) return null;
    return { at: this.v.copy(stand(s[0])).add(ICE), name: s[1] };
  }

  /** Enter: the student has read the note. */
  next(): void {
    if (!this.next_ || this.act) return;
    this.shot = false;
    if (this.step === 'cold') this.go('mirrors');
    else if (this.step === 'mirrors') { this.sound.chime(); this.go('found'); }
    else if (this.step === 'found') { this.lit = true; this.film(); this.go('aim'); }
    else if (this.step === 'melt') { this.film(); this.go('half'); }
    else if (this.step === 'half') { this.swap = { t: 0, to: -1 }; moonHud.set({ fade: 'New ice, and three new mirrors…' }); this.set({ prompt: null }); }
    else if (this.step === 'done') moonHud.set({ phase: 'done' });
  }
  hint(): void { const h = ICE_HINTS[this.step]; if (!h || this.hints >= h.length) return; this.hints += 1; this.tell(h[this.hints - 1]); }

  /** Q: the cover of the big mirror, in the last step. */
  toggle(): void {
    if (this.step !== 'proof' || this.swap || (this.act && !this.hold)) return;
    const at = stand('rail').add(ICE), no = this.lit ? ICE_SAY.lightOn : this.on === null ? ICE_SAY.noMirror : !this.hold && Math.hypot(this.me.x - at.x, this.me.z - at.z) > 2.2 ? ICE_SAY.far : null;
    if (no) { this.tell({ text: no, tone: 'no' }); return; }
    this.lit = true; this.bad = null; this.run = this.turn = this.want = 0; this.warm = false; this.tries += 1; this.temp = COLD; this.melted = 0; this.film(); this.sound.thud(0.4); this.set({ prompt: null });
  }

  /** E: the thermometer, a cover, a wheel, a new mirror. */
  press(): boolean {
    if (this.hold) { if (!this.runs) this.leave(); return true; }
    const s = this.near;
    if (this.act || this.swap || this.runs || !s) return true;
    const i = Number(s[1]);
    if (s[0] === 't' && this.open[i]) { this.tell({ text: ICE_SAY.open, tone: 'no' }); return true; }
    if (s === 'rail' && this.step === 'proof' && this.on === null) { this.tell({ text: ICE_SAY.noMirror, tone: 'no' }); return true; }
    const p = PLACES[s], to = stand(s).add(ICE), reach = clamp(Math.hypot(this.me.x - to.x, this.me.z - to.z) / 1.5 + 0.14, 0.36, 0.95), wheel = turns(s);
    to.y = this.me.y; this.act = { at: p.clone().add(ICE).setY(this.yard.position.y + p.y), t: wheel ? Infinity : reach + 0.6, stand: to, roll: 0, plug: true, time: 0, reach, spot: s, did: false, left: wheel };
    if (turns(s)) { this.hold = s; this.film(); }
    this.set({ prompt: null }); return true;
  }
  /** X lets go of a wheel too. */
  take(): void { if (this.hold && !this.runs) this.leave(); }
  /** The hand leaves the wheel. */
  leave(): void { if (this.runs) return; this.act = this.hold = null; this.want = this.turn = 0; this.shot = false; this.sound.motor(-1); this.set(); }
  /** A and D while a wheel is held. */
  steer(k: number): void { this.want = this.hold && !this.runs ? k : 0; }

  /** The eye stands beside the machine, with room for the panels on the left. While a wheel is held it stands further right: the hand on the wheel and the ice are both seen. */
  private film(): void { if (this.hold) this.see(2, 2.35, 5, 2, 1.3, B); else this.see(0.55, 2.3, 4.3, 0.55, 1.36, B); }
  private see(x: number, y: number, z: number, lx: number, ly: number, lz: number): void { this.view.eye.set(x, y, z).add(this.yard.position); this.view.look.set(lx, ly, lz).add(this.yard.position); this.shot = true; }

  look(pos: THREE.Vector3, walking: boolean): void {
    this.me.copy(pos);
    const s: Spot[] = this.step === 'ice' ? ['meter'] : this.step === 'mirrors' ? ['t0', 't1', 't2'] : this.step === 'aim' ? ['aim'] : this.step === 'focus' ? ['rail'] : this.step === 'proof' ? ['rail', 'c0', 'c1', 'c2'] : [];
    let best: Spot | null = null, far = NEAR;
    if (walking) for (const k of s) { const p = PLACES[k], d = Math.hypot(pos.x - ICE.x - p.x + (turns(k) ? -0.33 : 0.33), pos.z - ICE.z - p.z - 0.5); if (d < far && !(k[0] === 'c' && Number(k[1]) === this.on)) { far = d; best = k; } }
    this.near = best;
    const i = Number(best?.[1]), kind = kindOf(best), seen = kind === 'test' ? this.open[i] : kind === 'crate' && this.looks[i];
    let prompt: IceHud['prompt'] = null;
    if (!this.swap && !this.runs) {
      if (this.hold) prompt = { e: 'Let go', ...(this.step === 'proof' ? { q: 'Open the cover' } : {}) };
      else if (this.act || !best) prompt = null;
      else if (kind === 'meter') prompt = { e: 'Read the thermometer' };
      else if (kind === 'test') prompt = seen ? null : { e: `Open the cover: ${TESTS[i].name}` };
      else if (kind === 'crate') prompt = { e: seen ? `Put mirror ${ABC[i]} on the machine` : `Look into mirror ${ABC[i]}` };
      else if (kind === 'aim') prompt = { e: 'Hold the TURN wheel' };
      else if (this.step !== 'proof' || this.on !== null) prompt = { e: 'Hold the MOVE wheel', ...(this.step === 'proof' ? { q: 'Open the cover' } : {}) };
    }
    const was = moonHud.get().ice, tip = this.act && !this.hold ? was?.tip ?? '' : iceTip({ step: this.step, next: !!this.next_, near: kind, busy: this.runs, hold: this.hold, lit: this.lit, on: this.on !== null, bad: this.bad, looks: this.looks.filter(Boolean).length, seen, left: this.open.filter((x) => !x).length });
    if (was?.prompt?.e !== prompt?.e || was?.prompt?.q !== prompt?.q || was?.tip !== tip) this.set({ prompt, tip });
  }

  update(dt: number, playing: boolean): void {
    if (!playing) return;
    this.time += dt;
    if (this.act) this.works(dt);
    if (this.swap) this.swaps(dt);
    const key = `${this.mirror?.kind}${this.mirror?.R}${this.tilt.toFixed(4)}${this.d.toFixed(3)}`, clear = this.lit && this.blinds[3].k > 0.85;
    if (key !== this.was) { this.was = key; this.part = this.mirror ? caught(this.mirror, this.tilt, this.d) : 0; }
    this.heat(dt, clear ? this.part : 0);
    this.pose(dt);
    const now = `${this.tilt.toFixed(3)}${this.d.toFixed(2)}${Math.round(this.temp)}${this.melted.toFixed(2)}${this.lit}`; if (now !== this.shown) { this.shown = now; this.meter(); this.set(); }
  }

  /** The ice gets warmer or colder; at 0 degrees it melts, and stays at 0 until all of it is water. */
  private heat(dt: number, part: number): void {
    if (this.step === 'melt' || this.step === 'half' || this.step === 'done') return;
    const hot = melts(part);
    if (this.melted < 1) this.temp = hot && this.temp > -1.5 ? 0 : Math.min(0, damp(this.temp, goal(part), 0.55, dt));
    if (hot && this.temp === 0) {
      if (!this.warm) { this.warm = true; this.sound.bubble(); this.tell(MELTING); }
      this.melted = Math.min(1, this.melted + dt / 6.5); this.tank = Math.max(this.tank, (this.step === 'proof' ? 0.45 : 0) + this.melted * 0.45); if (Math.random() < dt * 3) this.sound.bubble();
    } else if (this.warm && !hot) this.warm = false;
    if (this.melted >= 1 && this.step === 'focus') { this.found = this.d; this.free(); this.go('melt'); }
    if (!this.runs) return;
    this.run += dt;
    if (this.melted >= 1) { this.again = this.d; this.free(); this.go('done'); return; }
    if (this.run < WATCH || hot) return;
    // the cover closes again: what happened, and why
    const kind = this.mirror!.kind; this.bad = kind === 'concave' ? 'place' : 'mirror'; this.lit = false; this.sound.clunk(); if (kind !== 'concave') this.leave(); this.tell(missed(kind, this.d, ABC[this.on!]));
  }
  /** The hand comes off the wheel, and the eye stays with the water. */
  private free(): void { this.act = this.hold = null; this.want = this.turn = 0; this.sound.motor(-1); this.sound.chime(); this.sound.radio(); }

  private works(dt: number): void {
    const a = this.act!; a.time += dt; a.t -= dt;
    if (!a.did && a.time > a.reach + 0.1) { a.did = true; this.sound.grip(); if (a.spot[0] === 't') { this.sound.thud(0.3); this.open[Number(a.spot[1])] = true; const [x, z] = SMALL[Number(a.spot[1])]; this.last = Number(a.spot[1]); this.see(x - 2.5, 2.75, z + 1.9, x - 0.85, 1.12, z - 0.1); } }
    if (this.hold && a.did) {
      const h = this.hold; this.turn = damp(this.turn, this.want, 7, dt); this.spun[h] += this.turn * dt * 3.4;
      const p = PLACES[h], f = this.spun[h]; a.at.set(ICE.x + p.x + Math.sin(f) * 0.14, this.yard.position.y + p.y + Math.cos(f) * 0.14, ICE.z + p.z);
      this.sound.motor(Math.abs(this.turn) > 0.08 ? 0.2 + Math.abs(this.turn) * 0.3 : -1);
      if (h === 'rail') this.d = clamp(this.d - this.turn * 0.5 * dt, NEAREST, FARTHEST);
      else {
        this.tilt = clamp(this.tilt - this.turn * 0.13 * dt, -0.34, 0.34);
        if (Math.abs(this.tilt) < STRAIGHT && !this.want && Math.abs(this.turn) < 0.06) { this.tilt = 0; this.free(); this.go('focus'); }
      }
      return;
    }
    if (a.t > 0) return;
    this.act = null; const i = Number(a.spot[1]);
    if (a.spot === 'meter') { this.sound.radio(); this.go('cold'); }
    else if (a.spot[0] === 't') this.tell(SEEN[TESTS[i].id]);
    else if (a.spot[0] === 'c' && !this.looks[i]) { this.looks = this.looks.map((x, k) => x || k === i); this.see(CRATES[i] + 1.8, 1.95, 0.85, CRATES[i] - 0.4, 1.32, CZ); this.tell(looked(this.rack[i], ABC[i])); }
    else if (a.spot[0] === 'c') { this.swap = { t: 0, to: i }; moonHud.set({ fade: `Mirror ${ABC[i]} goes onto the machine…` }); this.set({ prompt: null }); }
  }

  private swaps(dt: number): void {
    const s = this.swap!, was = s.t; s.t += dt;
    if (was < 1.3 && s.t >= 1.3) {
      this.shot = false; this.sound.thud(0.5); moonHud.set({ fade: null });
      if (s.to < 0) { this.rack = mixed(); this.on = null; this.fill(null, false); this.tilt = 0; this.rack.forEach((k, i) => { this.crates[i].map.repeat.setScalar(0.41 / (0.3 * face(fresh(k), 1).looks)); }); } else { this.on = s.to; this.mirror = fresh(this.rack[s.to]); this.lit = false; this.bad = null; }
    }
    if (s.t < 2) return;
    this.swap = null; if (s.to < 0) this.go('proof'); else this.tell(placed(ABC[s.to]));
  }

  /** Everything that moves is put in its place. */
  private pose(dt: number): void {
    let all = 0; for (const b of this.blinds) { b.k = damp(b.k, b.open() ? 1 : 0, 3.6, dt); b.g.scale.y = Math.max(0.03, 1 - b.k); all += b.k; }
    this.yoke.rotation.z = -this.tilt; this.cart.position.x = PX - this.d;
    for (const k of ['aim', 'rail'] as const) this.wheels[k].rotation.z = -this.spun[k];
    const m = this.mirror; for (const k of ['big', 'plane', 'convex', 'concave'] as const) this.glass[k].visible = !!m && (k === 'big' ? m === BIG : m !== BIG && m.kind === k);
    this.crates.forEach((c, i) => { c.mirror.visible = this.on !== i; c.image.visible = this.looks[i] && this.near === `c${i}`; });
    this.spots.forEach((s, i) => { s.visible = this.blinds[i].k > 0.85; });
    this.ice.scale.setScalar(Math.max(0.001, 1 - this.melted * 0.98)); this.water.visible = this.melted > 0.02; this.water.scale.y = Math.max(0.01, this.melted); this.pool.visible = this.tank > 0.01; this.pool.scale.y = Math.max(0.01, this.tank);
    const light = this.lit && this.blinds[3].k > 0.85 ? this.part : 0; this.glow.visible = light > 0.004; this.glow.scale.setScalar(0.2 + 0.75 * Math.sqrt(light)); this.glow.material.opacity = Math.min(1, 0.15 + light);
    const key = `${this.was}${this.lit}${this.close}${this.last}${this.blinds.slice(0, 4).map((b) => b.k > 0.85)}`; if (all > 0 || this.drawn) if (key !== this.drawn) { this.drawn = key; this.rays(); }
  }

  /** The lines of light, straight from the shape of each mirror. They are drawn for the student: on the Moon there is no air that would show a beam. */
  private rays(): void {
    let n = 0; const o = this.o, UP = this.v2.set(0, 1, 0);
    const line = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      if (n >= 160) return; const to = this.v.set(bx - ax, by - ay, bz - az), len = to.length(); if (len < 0.01) return;
      o.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); o.quaternion.setFromUnitVectors(UP, to.divideScalar(len)); o.scale.set(1, len, 1); o.updateMatrix(); this.beams.setMatrixAt(n, o.matrix); n += 1;
    };
    /** `px`, `py`, `pz` = the middle of the mirror; `from` = where the drawn light starts; `end` = where it stops in front of the mirror */
    const fan = (m: Mirror, tilt: number, px: number, py: number, pz: number, rings: number[], round: number, from: number, stop: (y: number, z: number, d: number) => boolean, d: number, long: number) => rings.forEach((r, k) => {
      for (let i = 0; i < round; i++) {
        const a = ((i + (k % 2) * 0.5) / round) * Math.PI * 2, y = Math.sin(a) * r * m.half, z = Math.cos(a) * r * m.half, ray = trace(m, tilt, y, z), [hu] = ray.hit;
        line(px - from, py + y, pz + z, px - hu, py + y, pz + z);
        const q = lightAt(ray, d); let t = long; if (q && stop(q[0], q[1], d)) t = (d - hu) / ray.way[0]; else if (ray.way[1] < 0) t = Math.min(t, (py - 0.1 + y) / -ray.way[1]);
        line(px - hu, py + y, pz + z, px - hu - ray.way[0] * t, py + y + ray.way[1] * t, pz + z + ray.way[2] * t);
      }
    });
    SMALL.forEach(([x, z], i) => { if (this.blinds[i].k > 0.85 && (!this.close || i === this.last)) fan(small(TESTS[i].id), 0, x, SMALL_H, z, [0.45, 0.9], 6, 1.9, () => false, SMALL_AT, 1.35); });
    if (this.mirror && this.lit && this.blinds[3].k > 0.85) fan(this.mirror, this.tilt, PX, H, B, [0.44, 0.7, 0.95], 8, 5.2, (y, z) => Math.hypot(y, z) < 0.165, this.d - 0.18, 3.9);
    this.beams.count = n; this.beams.instanceMatrix.needsUpdate = true;
  }

  private meter(): void {
    const { draw: q, map } = this.screen, hot = this.temp > -1;
    q.fillStyle = '#07101f'; q.fillRect(0, 0, 256, 160); q.textAlign = 'center'; q.fillStyle = '#9fb4d6'; q.font = '600 30px system-ui'; q.fillText('ICE BOX', 128, 44); q.fillStyle = hot ? '#ffd574' : '#8fd8ff'; q.font = '800 62px system-ui'; q.fillText(`${Math.round(this.temp) < 0 ? '−' : ''}${Math.abs(Math.round(this.temp))} °C`, 128, 116); map.needsUpdate = true;
  }
}
