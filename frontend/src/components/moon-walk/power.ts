// Job 1 "Power" on the Moon: the power yard (a tall solar tower, a power box, a lamp, a heater, a radio, a water pump), cables
// that are carried by hand and plugged in, and the steps of the job. The volts come from lib/moon-circuit.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MACHINES, shapeOf, solve, VOLTS, type MachineId, type Socket, type Solved, type Wire } from '@/lib/moon-circuit';
import { explain, HINTS, NEXT, NOTES, tipFor, type Note, type PowerStep } from '@/lib/moon-power';
import { moonHud, type JobHud } from '@/lib/moon-store';
import { join } from './buggy';
import { add, ball, box, canvasTexture, capsule, cells, clamp, cyl, damp, foil, group, ring, smooth, std } from './kit';
import { YARD, type MoonScene } from './moon';
import type { SuitSound } from './sound';

const LIVE = 'The power is on. Switch it off with Q before you touch the cables.';
const Z = YARD.z, HIGH = 1.14, FACE = 0.16, REACH = 1.15, LONG = 17, HOLES = [[-0.07, 0.07], [0.07, 0.07], [-0.07, -0.07], [0.07, -0.07]] as const;
const AT: Record<'box' | MachineId, number> = { box: -7.2, lamp: -4, heater: -1, radio: 2, pump: 5 };
const THREE_ONES: MachineId[] = ['lamp', 'heater', 'radio'];
/** where the whole yard is seen from */
export const YARD_EYE = new THREE.Vector3(-1.9, 3.1, Z + 12), YARD_LOOK = new THREE.Vector3(-2.3, 2, Z - 1);

interface Plug { root: THREE.Group; at: THREE.Vector3; ring: THREE.MeshStandardMaterial }
/** One end of a cable: the plug, the ring that turns to lock it, and the hole it belongs to. */
interface End { root: THREE.Group; lock: THREE.Mesh; at: THREE.Vector3 | null; sock: Socket | null; slot: number }
/** `pts` = how the cable lies now, `to` = how it comes to rest, `mix` = how far it is on the way */
interface Lead { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; ends: [End, End]; map: THREE.Texture; lane: number; pts: THREE.Vector3[]; from: THREE.Vector3[]; to: THREE.Vector3[]; mix: number }
/** The hand at work. `stand` = where the feet go first, `roll` = the turn of the wrist that locks the plug. */
export interface Work { at: THREE.Vector3; t: number; stand?: THREE.Vector3; roll: number; plug?: { lead: Lead; end: End; out: boolean; from: THREE.Vector3; /** how it is turned in the hand */ turn: number; reach: number; time: number; beat: number } }

// a plug: from its metal nose (z < 0) over the locking ring and the rubber grip to the cable (z = TAIL)
const TAIL = 0.2, GRIP = 0.095, PUSH = 0.2, TURN = 0.24, REST = 0.12, FLARE = 0.55, SEAT = -0.03;
// a cable: how thick, how many points and rings, and how much of each end gets more of them (there it bends most)
const THICK = 0.026, PTS = 48, SEG = 72, END = 2;
/** in the hand the cable leaves the plug to his right, away from the chest */
const ASIDE = 1.15;
/** how far from the middle of a machine he stands while his hand is at a socket */
const CLOSE = 0.8;
const share = (u: number, len: number) => { const e = Math.min(END / len, 0.35); return u < 0.25 ? (u / 0.25) * e : u > 0.75 ? 1 - ((1 - u) / 0.25) * e : e + ((u - 0.25) / 0.5) * (1 - 2 * e); };
const curve = (p: THREE.Vector3[]) => new THREE.CatmullRomCurve3(p, false, 'centripetal');
const paintOf = (g: THREE.BufferGeometry, c: string, z = 0, round = true) => { if (round) g.rotateX(Math.PI / 2); g.translate(0, 0, z); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
function plugShape(): THREE.BufferGeometry {
  const ribs = [0.06, 0.08, 0.1, 0.12].map((z) => paintOf(new THREE.TorusGeometry(0.0375, 0.0055, 6, 20), '#2b303a', z, false));
  return mergeGeometries([paintOf(cyl(0.031, 0.05, 20), '#cfd5de', -0.012), paintOf(cyl(0.012, 0.03, 10), '#e0a13c', -0.045), paintOf(cyl(0.037, 0.095, 20, 0.04), '#3a414d', 0.09), ...ribs, paintOf(cyl(0.028, 0.065, 16, 0.036), '#20242c', 0.168)])!;
}
/** the ring that locks: ridges for a thick glove, and one white mark that shows the turn */
function lockShape(): THREE.BufferGeometry {
  const parts = [paintOf(cyl(0.047, 0.03, 24), '#f0a22e', 0.024)];
  for (let i = 0; i < 10; i++) { const b = paintOf(new THREE.BoxGeometry(0.011, 0.012, 0.028), i ? '#d98a1c' : '#ffffff', 0.024, false); b.translate(0, 0.048, 0).rotateZ((i * Math.PI) / 5); parts.push(b); }
  return mergeGeometries(parts)!;
}
interface Screen { map: THREE.CanvasTexture; draw: CanvasRenderingContext2D; was: string }

export class PowerJob {
  step: PowerStep = 'cables';
  active = false;
  /** the eye shows the whole yard until the student moves */
  shot = false;
  readonly view = { eye: YARD_EYE, look: YARD_LOOK };
  /** a hand on its way to a socket */
  act: Work | null = null;
  /** one end is plugged in here, the other is in the hand */
  carry: Socket | null = null;
  private wires: Wire[] = [];
  private leads = new Map<number, Lead>();
  private live: Lead | null = null;
  private nextId = 1;
  private on = false;
  private broken: MachineId | null = null;
  private solved: Solved = solve([], THREE_ONES);
  private hints = 0;
  /** the cables of Test 1 that are still in when Test 2 starts */
  private kept = '';
  private tries = 0;
  private line: number[] = [];
  private side: number[] = [];
  private near: Socket | null = null;
  private readonly plugs = new Map<Socket, Plug>();
  private readonly meters = new Map<MachineId | 'box', Screen>();
  private readonly power: Record<MachineId, number> = { lamp: 0, heater: 0, radio: 0, pump: 0 };
  private readonly bulbs = {} as Record<MachineId | 'box', THREE.MeshStandardMaterial>;
  private readonly glow: THREE.MeshStandardMaterial;
  private readonly hot: THREE.MeshStandardMaterial;
  private readonly wheel: THREE.Group;
  private readonly dish: THREE.Group;
  private readonly lever: THREE.Group;
  private readonly lights = new THREE.Group();
  private readonly beam = new THREE.SpotLight('#fff0d2', 0, 46, 0.95, 0.7, 1.1);
  private readonly warm = new THREE.PointLight('#ff6a2c', 0, 9, 1.6);
  readonly helmet = new THREE.SpotLight('#e6efff', 3.6, 16, 0.62, 0.85, 0.35);
  private readonly dash: HTMLCanvasElement;
  private readonly hand = new THREE.Vector3();
  private readonly sparks: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
  private spark = 0;
  private readonly shapes = { plug: plugShape(), lock: lockShape(), mat: std('#ffffff', 0.46, 0.25, { vertexColors: true }) };
  /** where the student stands, the loose cable in the glove, and the socket that has just locked */
  private readonly me = new THREE.Vector3();
  private readonly loose = new THREE.Vector3();
  private flash: { s: Socket; t: number } | null = null;
  /** a short circuit: the switch is on, and in a moment the fuse goes */
  private fuse = 0;
  /** true for one picture: the fuse has just gone (the engine shakes the view and pushes the astronaut) */
  hit = false;
  private readonly desks = {} as Record<MachineId | 'box', THREE.Group>;
  /** what shakes now: `t` < 0 = it still waits until the eye sees the yard */
  private jerk: { ids: (MachineId | 'box')[]; t: number; size: number; heard: boolean } | null = null;
  /** cables that jump: the big current pushes them */
  private hops: { mesh: Lead['mesh']; geo: THREE.BufferGeometry; y: Float32Array; k: number }[] = [];
  private hopT = 0;
  private flare!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private flareT = 0;
  private time = 0;
  private wake = 0;
  private readonly deep = std('#040507', 1, 0);
  private readonly pin = std('#d79a3a', 0.35, 0.8);

  constructor(private readonly moon: MoonScene, private readonly sound: SuitSound, private readonly reels: THREE.Group, low: boolean) {
    const s = moon.scene, white = std('#d9d6ce', 0.6, 0.25), metal = std('#a9afba', 0.34, 0.85), dark = std('#20252f', 0.55, 0.45), gold = foil(), solar = cells();
    solar.emissive.set('#ffe2b4'); solar.emissiveMap = solar.map; solar.emissiveIntensity = 0.42; // the last sun on the tower. Not a lamp: every lamp slows the whole picture
    const paint = { white, metal, dark };
    // the power box and its battery
    const b = this.desk('box', 'SOLAR POWER · 120 V', paint);
    add(b, box(1.7, 1.35, 0.8, 0.08), gold, { y: 0.78, z: -1.05 }); add(b, box(1.5, 0.08, 0.7, 0.02), white, { y: 1.5, z: -1.05 });
    for (let i = 0; i < 4; i++) add(b, box(0.3, 0.9, 0.05, 0.02), dark, { x: -0.6 + i * 0.4, y: 0.75, z: -0.63 });
    this.lever = group(b, -0.3, 1.5, -0.06); add(this.lever, capsule(0.02, 0.14), std('#f2b52c', 0.5, 0.2), { y: 0.09 }); add(this.lever, ball(0.04, 16), std('#d8402c', 0.6, 0), { y: 0.2 });
    this.body(AT.box, 1.05, 0.85, 0.42);
    // the tower: a thin mast that holds its cells up where the low sun still shines
    const t = group(s, AT.box - 1, moon.height(AT.box - 1, Z - 4), Z - 4);
    add(t, cyl(0.16, 9.6, 14, 0.24), metal, { y: 4.8 }); add(t, box(1.1, 0.5, 1.1, 0.08), gold, { y: 0.3 });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; add(t, cyl(0.045, 2.5, 8), metal, { x: Math.sin(a) * 0.75, y: 0.85, z: Math.cos(a) * 0.75, rx: -Math.cos(a) * 0.75, rz: Math.sin(a) * 0.75 }); }
    const wings = group(t, 0, 6.8, 0); wings.rotation.y = 0.75;
    for (const k of [-1, 1]) {
      for (let i = 0; i < 3; i++) add(wings, box(1.55, 1.68, 0.05, 0.01), solar, { x: k * 1.02, y: -1.75 + i * 1.75 });
      for (const y of [-2.65, 2.65]) add(wings, cyl(0.035, 1.8, 8), metal, { x: k * 0.95, y, rz: Math.PI / 2 });
      add(wings, cyl(0.02, 5.3, 6), metal, { x: k * 1.82 });
    }
    join(t, []); moon.solid(AT.box - 1, Z - 4, 0.75); moon.bulk(AT.box - 1, 0, Z - 4, AT.box - 1, 9, Z - 4, 0.5);

    // the lamp
    const l = this.desk('lamp', 'LAMP', paint);
    this.glow = std('#fff6e2', 0.4, 0, { emissive: '#ffe9bd', emissiveIntensity: 0 });
    add(l, cyl(0.055, 3.4, 12), metal, { y: 1.7, z: -1.15 });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; add(l, cyl(0.03, 1.15, 8), metal, { x: Math.sin(a) * 0.36, y: 0.42, z: -1.15 + Math.cos(a) * 0.36, rx: -Math.cos(a) * 0.72, rz: Math.sin(a) * 0.72 }); }
    const head = group(l, 0, 3.5, -1.1); head.rotation.x = 0.42;
    add(head, box(1.9, 0.1, 0.1, 0.03), metal);
    for (const x of [-0.52, 0.52]) { add(head, box(0.92, 0.62, 0.16, 0.04), dark, { x }); for (let i = 0; i < 8; i++) add(head, ball(0.085, 14), this.glow, { x: x - 0.3 + (i % 4) * 0.2, y: i < 4 ? 0.13 : -0.13, z: 0.07, cast: false }); }
    this.body(AT.lamp, 1.15, 0.45, 0.45);

    // the heater: seven bars in front of a mirror
    const h = this.desk('heater', 'HEATER', paint);
    this.hot = std('#7c6a62', 0.5, 0.3, { emissive: '#ff4a12', emissiveIntensity: 0 });
    add(h, box(1.75, 1.5, 0.12, 0.05), std('#b4bac4', 0.42, 0.6), { y: 2.15, z: -1.1 }); add(h, box(1.9, 0.1, 0.4, 0.03), white, { y: 2.94, z: -1 }); add(h, box(1.9, 0.1, 0.4, 0.03), white, { y: 1.38, z: -1 });
    for (const x of [-0.88, 0.88]) { add(h, box(0.09, 1.6, 0.4, 0.03), white, { x, y: 2.15, z: -1 }); add(h, cyl(0.045, 1.4, 10), metal, { x, y: 0.7, z: -1 }); }
    for (let i = 0; i < 7; i++) add(h, capsule(0.032, 1.6), this.hot, { y: 1.6 + i * 0.185, z: -0.92, rz: Math.PI / 2, cast: false });
    this.body(AT.heater, 1, 0.95, 0.25);

    // the radio
    const r = this.desk('radio', 'RADIO', paint);
    add(r, box(1.3, 1.5, 0.7, 0.07), white, { y: 0.8, z: -1.1 }); add(r, box(1.05, 0.62, 0.06, 0.03), dark, { y: 1.95, z: -0.98 }); add(r, cyl(0.05, 1, 10), metal, { y: 2.1, z: -1.2 });
    const scope = this.screen(256, 144); this.meters.set('scope' as MachineId, scope);
    add(r, new THREE.PlaneGeometry(0.97, 0.54), new THREE.MeshBasicMaterial({ map: scope.map, toneMapped: false }), { y: 1.95, z: -0.945, cast: false });
    this.dish = group(r, 0, 2.75, -1.2); this.dish.rotation.set(0.9, 0, 0);
    add(this.dish, new THREE.SphereGeometry(0.85, 32, 10, 0, Math.PI * 2, Math.PI - 0.75, 0.75), std('#e9e6dd', 0.45, 0.4, { side: THREE.DoubleSide }), { y: 0.85 }); add(this.dish, cyl(0.014, 0.6, 6), metal, { y: 0.3 }); add(this.dish, ball(0.05, 12), gold, { y: 0.6 });
    this.body(AT.radio, 1.1, 0.65, 0.4);

    // the water pump: a big wheel that shows how fast it runs
    const p = this.desk('pump', 'WATER PUMP', paint), blue = std('#3f7fb5', 0.45, 0.4);
    add(p, cyl(0.72, 0.36, 40), blue, { y: 1.95, z: -1.15, rx: Math.PI / 2 }); add(p, ring(0.72, 0.05), metal, { y: 1.95, z: -0.96 });
    for (const x of [-0.5, 0.5]) add(p, cyl(0.06, 1.5, 10), metal, { x, y: 0.75, z: -1.15 });
    add(p, cyl(0.13, 3.4, 16), blue, { x: 1.2, y: 1.2, z: -1.7, rx: 0.5 }); add(p, box(1.5, 0.12, 0.7, 0.03), white, { y: 1.18, z: -1.15 });
    this.wheel = group(p, 0, 1.95, -0.94);
    for (let i = 0; i < 6; i++) add(this.wheel, box(0.09, 0.6, 0.03, 0.01), i ? white : std('#f2b52c', 0.45, 0.3), { x: -Math.sin((i * Math.PI) / 3) * 0.32, y: Math.cos((i * Math.PI) / 3) * 0.32, rz: (i * Math.PI) / 3, cast: false });
    add(this.wheel, cyl(0.12, 0.06, 20), metal, { rx: Math.PI / 2, cast: false });
    this.body(AT.pump, 1.15, 0.75, 0.3);

    for (const [g, moving] of [[b, [this.lever]], [l, []], [h, []], [r, [this.dish]], [p, [this.wheel]]] as [THREE.Group, THREE.Object3D[]][]) join(g, [...moving, ...[...this.plugs.values()].map((x) => x.root)]);

    // light in the dark yard: from the lamp, the heater and the student's helmet
    this.beam.position.set(AT.lamp, 3.6, Z - 0.7); this.beam.target.position.set(AT.lamp + 2.6, 0, Z + 4.5); this.warm.position.set(AT.heater, 2, Z + 0.3);
    this.lights.add(this.beam, this.beam.target, this.helmet, this.helmet.target); if (!low) this.lights.add(this.warm);
    this.lights.visible = false; s.add(this.lights);

    this.dash = document.createElement('canvas'); this.dash.width = 64; this.dash.height = 8;
    const g = this.dash.getContext('2d')!, k = g.createLinearGradient(6, 0, 34, 0); k.addColorStop(0, '#000'); k.addColorStop(0.75, '#fff'); k.addColorStop(1, '#000'); g.fillStyle = '#000'; g.fillRect(0, 0, 64, 8); g.fillStyle = k; g.fillRect(6, 0, 28, 8);
    const fire = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.7) });
    for (let i = 0; i < 22; i++) { const m = add(s, ball(0.022, 6), fire, { cast: false }); m.visible = m.frustumCulled = false; this.sparks.push({ m, v: new THREE.Vector3() }); }
    // the flash of the fuse: one soft ball of light, not a lamp
    const halo = canvasTexture(128, 128, (c, w) => { const r = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, '#ffffff'); r.addColorStop(0.16, '#dcefff'); r.addColorStop(0.45, '#3f6f9c'); r.addColorStop(1, '#000000'); c.fillStyle = r; c.fillRect(0, 0, w, w); });
    this.flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: halo, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.flare.visible = this.flare.frustumCulled = false; s.add(this.flare);
    // one plug and one cable wait under the ground, so that the first real ones appear without a stop
    this.live = this.lead(); this.live.ends[0].root.visible = true; this.live.ends.forEach((e) => { e.root.position.set(AT.box, -3, Z); e.root.children.forEach((m) => { m.frustumCulled = false; }); }); this.lay(this.live, [new THREE.Vector3(AT.box, -3, Z), new THREE.Vector3(AT.box + 0.2, -3, Z)]);
    this.spare = this.live; this.live = null; this.lit(this.spare, false);
    this.show();
  }
  private spare: Lead;
  private lit(l: Lead, on: boolean): void { l.mesh.visible = l.ends[0].root.visible = on; }

  /** The front of a machine: a panel with its name, a meter, and two sockets that hold four cables each. */
  private desk(id: MachineId | 'box', name: string, c: { white: THREE.Material; metal: THREE.Material; dark: THREE.Material }): THREE.Group {
    const x = AT[id], g = (this.desks[id] = group(this.moon.scene, x, this.moon.height(x, Z), Z));
    add(g, box(1.72, 0.74, 0.2, 0.05), c.white, { y: 1.16 }); for (const k of [-0.62, 0.62]) { add(g, box(0.1, 0.85, 0.12, 0.03), c.metal, { x: k, y: 0.42 }); add(g, box(0.3, 0.05, 0.5, 0.02), c.metal, { x: k, y: 0.03 }); }
    const label = canvasTexture(512, 72, (d, w, h) => { d.fillStyle = '#161c29'; d.fillRect(0, 0, w, h); d.fillStyle = '#ffd574'; d.textAlign = 'center'; d.font = '700 44px system-ui'; d.fillText(name, w / 2, 52); });
    add(g, new THREE.PlaneGeometry(1.5, 0.2), std('#ffffff', 0.6, 0, { map: label, emissive: '#ffffff', emissiveMap: label, emissiveIntensity: 0.55 }), { y: 1.415, z: 0.106, cast: false });
    const m = this.screen(256, 160); this.meters.set(id, m);
    add(g, box(0.56, 0.38, 0.04, 0.02), c.dark, { y: 1.08, z: 0.1 }); add(g, new THREE.PlaneGeometry(0.5, 0.31), new THREE.MeshBasicMaterial({ map: m.map, toneMapped: false }), { y: 1.08, z: 0.124, cast: false });
    this.bulbs[id] = std('#39404d', 0.35, 0, { emissive: '#000000', emissiveIntensity: 2.2 }); add(g, ball(0.055, 16), this.bulbs[id], { x: 0.74, y: 1.56 });
    ([-0.56, 0.56] as const).forEach((sx, i) => {
      const sock: Socket = id === 'box' ? (i ? '-' : '+') : `${id}.${i ? 'b' : 'a'}`, root = group(g, sx, HIGH - 0.06, 0.1), light = std(id === 'box' ? (i ? '#3f8fe8' : '#e8432f') : '#c9ced6', 0.4, 0.3, { emissive: '#000000' });
      add(root, cyl(0.19, 0.05, 32), c.dark, { rx: Math.PI / 2 }); add(root, ring(0.19, 0.022), light, { z: 0.02 });
      for (const [hx, hy] of HOLES) { add(root, ring(0.045, 0.009), c.metal, { x: hx, y: hy, z: 0.028, cast: false }); add(root, new THREE.CircleGeometry(0.044, 20), this.deep, { x: hx, y: hy, z: 0.027, cast: false }); add(root, cyl(0.013, 0.012, 10), this.pin, { x: hx, y: hy, z: 0.03, rx: Math.PI / 2, cast: false }); }
      if (id === 'box') { const sign = std(i ? '#6fb4ff' : '#ff7a66', 0.5, 0, { emissive: i ? '#3f8fe8' : '#e8432f', emissiveIntensity: 0.9 }); add(root, box(0.13, 0.03, 0.012, 0.004), sign, { y: -0.27, z: 0.01 }); if (!i) add(root, box(0.03, 0.13, 0.012, 0.004), sign, { y: -0.27, z: 0.01 }); }
      join(root, []); root.children.forEach((m) => { m.castShadow = false; }); // too small for a shadow, and there are ten
      this.plugs.set(sock, { root, at: new THREE.Vector3(x + sx, g.position.y + HIGH - 0.06, Z + FACE), ring: light });
    });
    this.moon.solid(x, Z + 0.07, 0, 0.88, 0.19); // with the plugs and the cables that hang in front
    return g;
  }
  private body(x: number, back: number, hx: number, hz: number): void { this.moon.solid(x, Z - back, 0, hx, hz); this.moon.bulk(x, 0.8, Z - back, x, 2.4, Z - back, Math.max(hz, 0.45)); }
  private screen(w: number, h: number): Screen { let draw!: CanvasRenderingContext2D; const map = canvasTexture(w, h, (g) => { draw = g; }); map.anisotropy = 4; return { map, draw, was: '' }; }

  /* ---------------------------------------------------------------- the job */

  begin(): void {
    this.act = null; this.flash = null; this.active = true; this.lights.visible = true; this.lit(this.spare, true); this.burst(this.v.set(AT.box, -4, Z)); this.spark = 0.3; this.flare.position.set(AT.box, -4, Z); this.flareT = 0.3; this.fuse = 0; this.calm(); this.reels.visible = true;
    this.off(); this.wires.forEach((w) => this.drop(w.id)); this.wires = []; this.let(); this.broken = null; this.line = []; this.side = []; this.tries = this.wake = 0; this.moon.wake(0);
    this.go('cables');
  }
  /** The student goes on to another mission: the machines stay as they are, the lamps of the yard go off. */
  end(): void { this.act = null; this.active = this.shot = false; this.lights.visible = false; this.lit(this.spare, false); this.let(); this.reels.visible = false; moonHud.set({ job: null }); }
  private get ids(): MachineId[] { return this.step === 'pump' || this.step === 'done' ? [...THREE_ONES, 'pump'] : THREE_ONES; }
  private get wiring(): boolean { return this.step === 'line' || this.step === 'full' || this.step === 'pump'; }
  /** the job needs the hands: E is for the cables, not for the buggy */
  get busy(): boolean { return this.active && this.step !== 'done'; }
  /** where the yellow light stands: only the place, never which socket */
  place(from: THREE.Vector3): { at: THREE.Vector3; name: string } | null {
    if (!this.active) return null;
    if (this.step === 'cables') return { at: this.reels.getWorldPosition(this.v), name: 'Cables' };
    return Math.hypot(from.x - YARD.x, from.z - YARD.z) > 13 ? { at: this.v.set(YARD.x, 0, YARD.z + 2.5), name: 'Power yard' } : null;
  }
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();

  private get ties(): string { return this.wires.map((w) => w.id).join(); }
  private go(step: PowerStep): void { this.step = step; this.kept = step === 'full' ? this.ties : ''; this.hints = 0; this.work(); this.tell(NOTES[step]); }
  private tell(note: Note): void { this.set({ note, next: NEXT[this.step] ?? null, help: (HINTS[this.step]?.length ?? 0) > this.hints }); }
  private set(patch: Partial<JobHud>): void {
    const s = this.solved, old = moonHud.get().job;
    moonHud.set({ job: { note: NOTES.cables, next: null, help: false, prompt: null, tip: '', ...old, step: this.step, on: this.on, carry: this.carry, wires: this.wires.map((w) => ({ ...w, amps: this.on ? s.wires[w.id] ?? 0 : 0 })), machines: s.machines, total: s.total, broken: this.broken, line: this.line, side: this.side, tries: this.tries, ...patch } });
  }
  private work(): void { this.solved = this.on ? solve(this.wires, this.ids, this.broken) : { short: false, total: 0, wires: {}, machines: this.ids.map((id) => ({ id, volts: 0, amps: 0, power: 0, why: 'open' })) }; this.show(); }
  private off(): void { this.on = false; this.work(); }

  /** Q: the main switch, worked from the suit. */
  toggle(): void {
    if (!this.active || !this.wiring || this.fuse) return;
    this.finish();
    if (this.on) { this.off(); this.sound.thud(0.3); if (moonHud.get().job?.note.text === LIVE) this.tell(NOTES[this.step]); else this.set({}); return; }
    if (this.carry) { this.tell({ text: 'You still hold a cable. Plug it in, or press X to put it away.', tone: 'no' }); return; }
    if (!this.wires.length) { this.tell({ text: 'No cable is plugged in yet. Go to a socket and press E.', tone: 'no' }); return; }
    this.on = true; this.shot = true; this.work(); this.tries += 1;
    const shape = shapeOf(this.solved), volts = this.solved.machines.map((m) => Math.round(m.volts));
    if (shape === 'short') { this.fuse = 0.45; this.sound.thud(0.4); return; } // the eye turns to the yard first, then bang()
    const most = Math.max(...this.solved.machines.map((m) => m.power));
    if (most) this.sound.power(most); else this.sound.thud(0.4);
    if (this.step === 'line' && shape === 'line') { this.line = volts; this.go('weak'); }
    else if (this.step === 'full' && shape === 'side') { this.side = volts; this.sound.chime(); this.tries = 0; this.go('bright'); }
    else if (this.step === 'pump' && shape === 'side') { this.sound.chime(); this.go('done'); }
    else {
      // a wrong test jerks what is wrong: no power, or weak. Not yet one line = the whole circuit, so all of them.
      const wrong = this.solved.machines.filter((m) => (shape === 'open' ? m.why !== 'ok' : this.step === 'line' || m.volts < VOLTS * 0.98));
      this.jolt(wrong.map((m) => m.id), 0.065, 0.4);
      this.tell(explain(this.solved, this.step, this.wires));
    }
  }

  /** The fuse goes: flash, sparks, the cables jump, and the power is off. */
  private bang(): void {
    const at = this.plugs.get('+')!.at, note = explain(this.solved, this.step, this.wires);
    this.burst(at); this.sound.crack(); this.flare.position.copy(at).setZ(at.z + 0.3); this.flareT = FLARE; this.hit = true;
    this.jolt(['box'], 0.07, 0);
    this.hops = [...this.leads.values()].filter((l) => l.mix >= 1).map((l, i) => { const p = l.mesh.geometry.attributes.position, y = new Float32Array(p.count); for (let n = 0; n < p.count; n++) y[n] = p.getY(n); return { mesh: l.mesh, geo: l.mesh.geometry, y, k: i }; }); this.hopT = 0;
    this.on = false; this.work(); this.tell(note);
  }
  private jolt(ids: (MachineId | 'box')[], size: number, wait: number): void { this.calm(); if (ids.length) this.jerk = { ids, t: -wait, size, heard: !wait }; }
  /** Everything stands still again, exactly where it was. */
  private calm(): void {
    if (this.jerk) { for (const id of this.jerk.ids) this.shift(id, 0); this.jerk = null; this.show(); }
    this.hop(1); this.hops = [];
  }
  /** a machine and the plugs in it, a little to one side */
  private shift(id: MachineId | 'box', x: number): void {
    this.desks[id].position.x = AT[id] + x; this.desks[id].rotation.z = x * 0.5;
    for (const l of this.leads.values()) for (const e of l.ends) if (e.at && e.sock && e !== this.act?.plug?.end && (id === 'box' ? e.sock === '+' || e.sock === '-' : e.sock.startsWith(id))) e.root.position.x = e.at.x + x;
  }
  /** `k` 0 to 1: the cables leave the ground and come down again. Their ends stay in the sockets. */
  private hop(k: number): void {
    for (const h of this.hops) {
      if (h.mesh.geometry !== h.geo) continue; // this cable was moved by hand
      const p = h.geo.attributes.position, up = Math.sin(Math.min(1, k) * Math.PI) * 0.24;
      for (let n = 0; n < p.count; n++) { const u = Math.floor(n / 8) / SEG, s = Math.sin(u * Math.PI), free = smooth((Math.hypot(p.getX(n) - this.me.x, p.getZ(n) - this.me.z) - 0.5) / 0.5); /* not under his boots */ p.setY(n, h.y[n] + up * free * s * s * (0.55 + 0.45 * Math.sin(u * 15 + h.k * 1.9))); }
      p.needsUpdate = true;
    }
  }
  private shakes(dt: number): void {
    if (this.fuse && (this.fuse -= dt) <= 0) { this.fuse = 0; this.bang(); }
    if (this.hops.length) { this.hopT += dt / 0.75; this.hop(this.hopT); if (this.hopT >= 1) this.hops = []; }
    if (this.flareT > 0) { this.flareT -= dt; const k = clamp(this.flareT / FLARE, 0, 1); this.flare.visible = k > 0; this.flare.scale.setScalar(1.2 + k * 2.6); this.flare.material.opacity = k * k; if (this.flare.position.y > -2) { this.warm.position.copy(this.flare.position); this.warm.color.set('#cfe6ff'); this.warm.intensity = k * k * 46; } }
    else if (this.warm.position.x !== AT.heater) { this.warm.position.set(AT.heater, 2, Z + 0.3); this.warm.color.set('#ff6a2c'); }
    const j = this.jerk;
    if (!j) return;
    j.t += dt;
    if (j.t < 0) return;
    if (!j.heard) { j.heard = true; this.sound.clunk(); }
    const k = clamp(1 - j.t / 0.7, 0, 1), x = Math.sin(j.t * 38) * j.size * k, red = j.t % 0.45 < 0.24;
    for (const id of j.ids) { this.shift(id, x); this.bulbs[id].emissive.set(red ? '#ff2a12' : '#000000'); }
    if (j.t > 0.9) this.calm();
  }

  /** The student has read the note. */
  next(): void {
    if (!this.active || !NEXT[this.step]) return;
    if (this.step === 'weak' || this.step === 'bright') { this.broken = 'radio'; this.burst(this.v.set(AT.radio, this.plugs.get('radio.a')!.at.y + 0.8, Z - 0.6)); this.sound.trip(); this.shot = true; this.go(this.step === 'weak' ? 'fault1' : 'fault2'); }
    else if (this.step === 'fault1' || this.step === 'fault2') { this.on = false; this.broken = null; this.shot = false; this.go(this.step === 'fault1' ? 'full' : 'pump'); }
    else if (this.step === 'done') { this.shot = false; moonHud.set({ phase: 'done' }); }
  }
  hint(): void { const h = HINTS[this.step]; if (!h || this.hints >= h.length) return; this.hints += 1; this.tell({ text: h[this.hints - 1], tone: 'ask' }); }
  /** All cables back on the reel. */
  clear(): void { if (!this.wiring) return; this.fuse = 0; this.calm(); this.finish(); this.off(); this.wires.forEach((w) => this.drop(w.id)); this.wires = []; this.let(); this.sound.grip(); this.set({}); }

  /** E beside a socket or the cables. False = there is nothing for the hand here. */
  press(pos: THREE.Vector3): boolean {
    if (!this.active) return false;
    if (this.act) return true;
    if (this.step === 'cables') {
      const at = this.reels.getWorldPosition(this.v);
      if (Math.hypot(pos.x - at.x, pos.z - at.z) > 2.8) return false;
      this.act = { at: at.clone(), t: 0.55, roll: 0 }; this.reels.visible = false; this.sound.grip(); this.sound.chime(); this.go('line'); return true;
    }
    const s = this.near;
    if (!s) return false;
    if (!this.wiring) { this.set({ prompt: { e: 'Read the note first, then press Enter' } }); return true; }
    if (this.on) { this.tell({ text: LIVE, tone: 'no' }); return true; }
    const full = this.wires.filter((w) => w.a === s || w.b === s).length >= 4;
    if (full) { this.tell({ text: 'This socket is full: it holds four cables.', tone: 'no' }); return true; }
    if (this.carry === s) return true; // this end is in: the line on the screen says to walk on
    if (!this.carry) { this.carry = s; this.live = this.lead(); this.work(); this.start(this.live, 0, s); }
    else if (this.wires.some((w) => (w.a === s && w.b === this.carry) || (w.b === s && w.a === this.carry))) { this.tell({ text: 'These two sockets are already joined.', tone: 'no' }); return true; }
    else { const w = { id: this.nextId++, a: this.carry, b: s }, l = this.live!; this.wires.push(w); this.leads.set(w.id, l); this.live = null; this.carry = null; this.work(); this.start(l, 1, s); }
    this.sound.grip(); this.set({});
    return true;
  }
  /** X: put the cable in the hand away, or pull the last one out of this socket. */
  take(): void {
    if (!this.active || this.act) return;
    if (this.carry) { this.let(); this.sound.grip(); this.set({}); return; }
    const s = this.near;
    if (!s || !this.wiring) return;
    if (this.on) { this.tell({ text: LIVE, tone: 'no' }); return; }
    const w = [...this.wires].reverse().find((k) => k.a === s || k.b === s);
    if (!w) return;
    const l = this.leads.get(w.id)!; this.leads.delete(w.id);
    this.wires = this.wires.filter((k) => k !== w); this.work(); this.start(l, w.a === s ? 0 : 1, s, true); this.sound.grip(); this.set({});
  }

  /** The hand goes to a socket: step close, line the plug up, push it in, turn the ring. Or the same backwards. */
  private start(lead: Lead, i: 0 | 1, s: Socket, out = false): void {
    const end = lead.ends[i], seat = out ? end.at! : this.seat(end, s), stand = new THREE.Vector3(this.plugs.get(s)!.at.x - 0.34, 0, Z + CLOSE), reach = clamp(Math.hypot(this.me.x - stand.x, this.me.z - stand.z) / 1.5 + 0.2, 0.34, 1);
    const from = out ? seat.clone() : lead === this.live ? seat.clone().add(this.v.set(0.06, -0.06, 0.15)) : end.root.position.clone();
    const held = lead !== this.live && !out ? end.root.rotation.y : -0.35, turn = Math.atan2(Math.sin(held), Math.cos(held));
    this.act = { at: seat.clone().setZ(seat.z + GRIP), t: reach + PUSH + TURN + REST, stand, roll: 0, plug: { lead, end, out, from, turn, reach, time: 0, beat: 0 } };
    if (!out) end.lock.rotation.z = -1.1;
    end.root.visible = true;
  }
  /** What is still in the hand goes to its place at once. */
  private finish(): void {
    const p = this.act?.plug; this.act = null;
    if (!p) return;
    if (p.out) { this.free(p.lead); return; }
    p.end.root.position.copy(p.end.at!); p.end.root.rotation.set(0, 0, 0); p.end.lock.rotation.z = 0;
    if (p.lead !== this.live) this.settle(p.lead);
  }
  private works(dt: number): void {
    const a = this.act!, p = a.plug;
    a.t -= dt;
    if (!p) { if (a.t <= 0) this.act = null; return; }
    p.time += dt;
    a.stand!.z = Z + CLOSE + clamp(Math.abs(this.me.x - a.stand!.x) - 0.04, 0, 0.4) * 0.6; // to the side first, then close: clear of the plugs
    const seat = p.end.at!, body = p.end.root, k = p.time - p.reach, half = Math.sin(clamp(k / (p.out ? TURN : PUSH), 0, 1) * Math.PI);
    const beat = (n: number, sound: () => void) => { if (p.beat < n) { p.beat = n; sound(); } };
    if (!p.out) {
      const go = smooth(p.time / p.reach), push = clamp(k / PUSH, 0, 1), turn = smooth((k - PUSH) / TURN);
      this.v.copy(seat).setZ(seat.z + 0.13); body.position.lerpVectors(p.from, this.v, go); body.position.y -= Math.sin(go * Math.PI) * 0.03;
      if (k > 0) { body.position.z = seat.z + 0.13 * (1 - push * push); beat(1, () => this.sound.plug(0)); }
      body.rotation.set((1 - go) * 0.5, (1 - go) * p.turn, 0); p.end.lock.rotation.z = -1.1 * (1 - turn); a.roll = 0.55 * Math.sin(turn * Math.PI);
      if (k > PUSH + TURN * 0.7) beat(2, () => { this.sound.plug(1); this.flash = { s: p.end.sock!, t: 0.5 }; });
    } else {
      const turn = clamp(k / TURN, 0, 1), pull = smooth((k - TURN) / PUSH);
      p.end.lock.rotation.z = -1.1 * smooth(turn); a.roll = 0.55 * half; body.position.copy(seat); body.position.z += 0.2 * pull; body.position.y -= 0.05 * pull; body.rotation.x = 0.3 * pull;
      if (k > 0) beat(1, () => this.sound.plug(1));
      if (k > TURN) beat(2, () => this.sound.plug(2));
    }
    a.at.copy(body.position); a.at.z += GRIP;
    if (a.t <= 0) this.finish();
  }

  /* ---------------------------------------------------------------- cables */

  private lead(): Lead {
    const map = new THREE.CanvasTexture(this.dash); map.wrapS = THREE.RepeatWrapping;
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new THREE.BufferGeometry(), std('#c65a26', 0.6, 0.05, { emissive: '#bff0ff', emissiveMap: map, emissiveIntensity: 0 }));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.moon.scene.add(mesh);
    const end = (): End => { const root = group(this.moon.scene); add(root, this.shapes.plug, this.shapes.mat); const lock = add(root, this.shapes.lock, this.shapes.mat, { cast: false }); root.visible = false; return { root, lock, at: null, sock: null, slot: 0 }; };
    const lanes = this.all().map((l) => l.lane); let lane = 0; while (lanes.includes(lane)) lane += 1;
    return { mesh, ends: [end(), end()], map, lane, pts: [], from: [], to: [], mix: 1 };
  }
  private all(): Lead[] { return [...this.leads.values(), ...(this.live ? [this.live] : [])]; }
  /** The plugs share their shape and paint, so only the cable is thrown away. */
  private free(l: Lead): void { l.mesh.removeFromParent(); l.mesh.geometry.dispose(); l.mesh.material.dispose(); l.map.dispose(); l.ends.forEach((e) => e.root.removeFromParent()); }
  private drop(id: number): void { const l = this.leads.get(id); if (l) this.free(l); this.leads.delete(id); }
  private let(): void { this.carry = null; if (this.act?.plug && this.act.plug.lead === this.live) this.act = null; if (this.live) this.free(this.live); this.live = null; }
  /** The first free hole of a socket. A plug keeps its hole when others come and go. */
  private seat(e: End, s: Socket): THREE.Vector3 {
    const used = this.all().flatMap((l) => l.ends).filter((o) => o !== e && o.sock === s).map((o) => o.slot); let slot = 0; while (used.includes(slot)) slot += 1;
    const [x, y] = HOLES[slot % 4], p = this.plugs.get(s)!.at; e.sock = s; e.slot = slot; e.at = new THREE.Vector3(p.x + x, p.y + y, p.z + SEAT);
    return e.at;
  }
  private ground(x: number, z: number): number { return this.moon.height(x, z) + 0.032; }
  private lay(l: Lead, pts: THREE.Vector3[]): void {
    const c = curve(pts), len = c.getLength(), at = c.getPointAt.bind(c), along = c.getTangentAt.bind(c);
    c.getPointAt = (u, out) => at(share(u, len), out); c.getTangentAt = (u, out) => along(share(u, len), out);
    const g = new THREE.TubeGeometry(c, SEG, THICK, 7), uv = g.attributes.uv;
    for (let n = 0; n < uv.count; n++) uv.setX(n, share(Math.floor(n / 8) / SEG, len)); // the light on the cable keeps its even dashes
    l.mesh.geometry.dispose(); l.mesh.geometry = g; l.map.repeat.set(len / 0.62, 1); l.pts = pts;
  }
  /** where the cable leaves a plug */
  private tail(e: End): THREE.Vector3 { return e.root.localToWorld(new THREE.Vector3(0, 0, TAIL - 0.02)); }
  /** From a plug straight down, close to the machine, to the ground: nobody can stand there. The upper holes hang in front of the lower ones. */
  private fall(e: End, k: number): THREE.Vector3[] {
    const p = this.tail(e), d = this.v.set(0, 0, 1).applyQuaternion(e.root.quaternion), out = e.slot % 4 < 2 ? 0.05 : 0, z = Z + 0.3 + out, floor = this.ground(p.x, z);
    return [p, new THREE.Vector3(p.x + d.x * 0.05, p.y - 0.02, p.z + d.z * 0.05 + out), new THREE.Vector3(p.x + d.x * 0.05 + k * 0.01, p.y - 0.14, (p.z + Z + 0.31) / 2 + d.z * 0.055 + out), new THREE.Vector3(p.x + k * 0.02, p.y - 0.5, z), new THREE.Vector3(p.x + k * 0.03, floor + 0.12, z), new THREE.Vector3(p.x + k * 0.06, floor, z + 0.08)];
  }
  /** a place at his right side */
  private beside(way: number, side: number, front: number, y: number): THREE.Vector3 { const c = Math.cos(way), s = Math.sin(way); return this.v2.set(this.me.x - c * side + s * front, y, this.me.z + s * side + c * front); }
  /** From the ground beside his boots up to what he holds: past his legs, never through them. */
  private rise(way: number, h: THREE.Vector3, last: THREE.Vector3[]): THREE.Vector3[] {
    const top = h.clone(), g = this.beside(way, 0.58, 0.16, 0).clone(); g.y = this.ground(g.x, g.z);
    const up = (k: number, y: number) => new THREE.Vector3(g.x + (top.x - g.x) * k, g.y + (top.y - g.y) * y, g.z + (top.z - g.z) * k);
    const turn = this.beside(way, 0.64, 0.22, g.y + 0.07).clone(); // a round bend, not a sharp one
    return [g, turn, up(0.1, 0.24), up(0.45, 0.6), ...last, top];
  }
  /** Both ends are in: the cable sinks to its own lane on the ground, so that every one can be followed with the eye. */
  private settle(l: Lead): void {
    const a = l.ends[0].at!, b = l.ends[1].at!, way = Math.sign(b.x - a.x) || 1, z = Z + 0.95 + (l.lane % 9) * 0.24, pts = this.fall(l.ends[0], way);
    const x1 = a.x + way * 0.45, x2 = b.x - way * 0.45, n = Math.max(1, Math.round(Math.abs(x2 - x1) / 0.9));
    const out = (x: number, k: number) => { const zz = (Z + 0.4 + z) / 2; return new THREE.Vector3(x + k * 0.14, this.ground(x, zz), zz); };
    pts.push(out(a.x, way));
    if ((x2 - x1) * way > 0) for (let k = 0; k <= n; k++) { const x = x1 + ((x2 - x1) * k) / n, zz = z + Math.sin(x * 1.7 + l.lane * 2) * 0.06; pts.push(new THREE.Vector3(x, this.ground(x, zz), zz)); }
    pts.push(out(b.x, -way), ...this.fall(l.ends[1], -way).reverse());
    const even = (p: THREE.Vector3[]) => { const c = curve(p), len = c.getLength(); return Array.from({ length: PTS + 1 }, (_, i) => c.getPointAt(share(i / PTS, len))); };
    l.to = even(pts); l.from = l.pts.length > 1 ? even(l.pts) : l.to; l.mix = 0;
  }
  /** A cable that is plugged in at `e` and goes over the ground to `up` (its first point lies on the ground). */
  private hang(l: Lead, e: End, up: THREE.Vector3[]): void {
    const g = up[0], pts = this.fall(e, Math.sign(g.x - e.at!.x) || 1), a = pts[pts.length - 1], d = Math.hypot(g.x - a.x, g.z - a.z), n = Math.round(d / 1.1);
    for (let i = 1; i < n; i++) { const k = i / n, x = a.x + (g.x - a.x) * k, z = (Z + 0.9) * (1 - k) + g.z * k; pts.push(new THREE.Vector3(x, this.ground(x, z), z)); }
    this.lay(l, [...pts, ...up]);
  }
  /** Plugs and cables hang in front of this machine up to here (z), or null when nothing is plugged in. */
  private front(x: number): number | null {
    for (const id of Object.keys(AT) as (keyof typeof AT)[]) if (Math.abs(x - AT[id]) < 1.15 && this.all().some((l) => l.ends.some((e) => e.at && Math.abs(e.at.x - AT[id]) < 0.8))) return Z + 0.45;
    return null;
  }
  /** Beside a machine with cables he keeps his elbow and his backpack clear of them, also when he turns. */
  aside(p: THREE.Vector3, way: number, dt: number): void { const f = p.z > Z ? this.front(p.x) : null; if (f !== null) p.z += clamp(f + 0.4 + 0.27 * Math.abs(Math.sin(way)) - p.z, 0, 2 * dt); }
  /** how far a boot can swing ahead before the toe is at the cables */
  room(p: THREE.Vector3, way: number): number { const f = p.z > Z && Math.cos(way) < -0.2 ? this.front(p.x) : null; return f === null ? 9 : Math.max(0.02, (p.z - f) / -Math.cos(way) - 0.28); }
  /** How high a boot must stand here, so that it is on the cables and not in them. `at` = the ankle, `way` = where the toe points. */
  over(at: THREE.Vector3, way: number): number {
    const c = Math.cos(way), s = Math.sin(way), low = this.me.y; let up = 0;
    for (const l of this.all()) for (let i = 1; i < l.pts.length; i++) {
      const p = l.pts[i - 1], q = l.pts[i], long = Math.hypot(q.x - p.x, q.z - p.z);
      if (Math.min(p.y, q.y) > low + 0.12 || Math.hypot((p.x + q.x) / 2 - at.x, (p.z + q.z) / 2 - at.z) > long / 2 + 0.4) continue;
      for (let k = 0, n = Math.max(1, Math.ceil(long / 0.06)); k <= n; k++) {
        const t = k / n, y = p.y + (q.y - p.y) * t; if (y > low + 0.12) continue;
        const x = p.x + (q.x - p.x) * t - at.x, z = p.z + (q.z - p.z) * t - at.z, side = Math.max(0, Math.abs(x * c - z * s) - 0.103), front = Math.max(0, Math.abs(x * s + z * c - 0.052) - 0.17);
        up = Math.max(up, (y + THICK + 0.01 - low) * (1 - smooth((Math.hypot(side, front) - THICK - 0.05) / 0.12)));
      }
    }
    return up;
  }

  /* ---------------------------------------------------------------- what is seen */

  private burst(at: THREE.Vector3): void { this.spark = 1.1; for (const s of this.sparks) { s.m.visible = true; s.m.position.copy(at); s.v.set((Math.random() - 0.5) * 2.4, 0.6 + Math.random() * 2, 0.4 + Math.random() * 1.6); } }

  /** Meters, small lights and the radio's screen: drawn again only when something changes. */
  private show(): void {
    const paint = (id: MachineId | 'box', key: string, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => { const m = this.meters.get(id)!; if (m.was === key) return; m.was = key; const c = m.draw.canvas; m.draw.fillStyle = '#07101c'; m.draw.fillRect(0, 0, c.width, c.height); draw(m.draw, c.width, c.height); m.map.needsUpdate = true; };
    const light = (id: MachineId | 'box', c: string) => this.bulbs[id].emissive.set(c), words = (g: CanvasRenderingContext2D, big: string, small: string, c: string, w: number) => { g.textAlign = 'center'; g.fillStyle = c; g.font = '700 72px system-ui'; g.fillText(big, w / 2, 82); g.font = '600 32px system-ui'; g.fillStyle = '#9fb4d6'; g.fillText(small, w / 2, 132); };
    paint('box', `${this.on}${this.solved.short}${this.solved.total.toFixed(1)}`, (g, w) => words(g, this.solved.short ? 'TOO BIG' : this.on ? 'ON' : 'OFF', this.solved.short ? 'current' : this.on ? `${this.solved.total.toFixed(1)} A out` : `${VOLTS} V ready`, this.on ? '#7ff0c8' : '#ffd574', w)); light('box', this.on ? '#2fe39a' : '#7a4a00');
    for (const m of MACHINES) {
      const r = this.solved.machines.find((k) => k.id === m.id), v = Math.round(r?.volts ?? 0), bad = r?.why === 'broken', ok = v >= VOLTS * 0.98, c = bad ? '#ff6a55' : ok ? '#7ff0c8' : v ? '#ffc14a' : '#8393b0';
      paint(m.id, `${v}${bad}${this.on}`, (g, w) => words(g, bad ? 'FAULT' : `${v} V`, bad ? 'broken' : `needs ${VOLTS} V`, c, w)); light(m.id, bad ? '#ff2a12' : ok ? '#2fe39a' : v ? '#ff9a1c' : '#000000');
    }
    const r = this.solved.machines.find((k) => k.id === 'radio')!, k = r.why === 'broken' ? 3 : r.power > 0.95 ? 2 : r.power > 0 ? 1 : 0;
    paint('scope' as MachineId, `${k}`, (g, w, h) => {
      if (!k) return;
      g.textAlign = 'center'; g.font = '700 26px system-ui';
      if (k !== 2) { g.fillStyle = k === 3 ? '#ff6a55' : '#ffc14a'; g.fillText(k === 3 ? 'NO SIGNAL' : 'TOO WEAK TO START', w / 2, h / 2 + 8); return; }
      g.fillStyle = '#7ff0c8'; g.fillText('EARTH IS LISTENING', w / 2, 36); g.strokeStyle = '#5fd8ff'; g.lineWidth = 4; g.beginPath(); for (let x = 12; x < w - 12; x += 3) g.lineTo(x, 88 + Math.sin(x * 0.16) * 26 * Math.sin((x / w) * Math.PI)); g.stroke();
    });
  }

  /** Which socket the hand can reach, and what the keys do here. */
  look(pos: THREE.Vector3, walking: boolean): void {
    this.me.copy(pos);
    let best: Socket | null = null, far = REACH;
    if (walking && this.step !== 'cables') for (const [s, p] of this.plugs) { if (s.startsWith('pump') && !this.ids.includes('pump')) continue; const d = Math.hypot(pos.x - p.at.x, (pos.z - p.at.z) * 0.75); if (d < far && pos.z > Z) { far = d; best = s; } }
    this.near = best;
    let prompt: JobHud['prompt'] = null;
    if (this.step === 'cables') { const at = this.reels.getWorldPosition(this.v); if (walking && Math.hypot(pos.x - at.x, pos.z - at.z) < 2.8) prompt = { e: 'Take the cables' }; }
    else if (best && this.wiring) {
      const has = this.wires.some((w) => w.a === best || w.b === best), name = best === '+' ? 'the + socket' : best === '-' ? 'the − socket' : `${MACHINES.find((m) => best!.startsWith(m.id))!.name}, ${best.endsWith('a') ? 'left' : 'right'} side`;
      prompt = this.on ? { e: 'Switch the power off first (Q)' } : this.carry === best ? { x: 'Put the cable back' } : this.carry ? { e: `Plug in: ${name}` } : { e: `New cable from ${name}`, ...(has ? { x: 'Pull the last cable out' } : {}) };
    } else if (this.carry) prompt = { x: 'Put the cable away' };
    if (this.act || this.fuse) prompt = null; // the hand is busy
    const was = moonHud.get().job, old = was?.prompt ?? null;
    const tip = this.act || this.fuse ? was?.tip ?? '' : tipFor({ step: this.step, far: Math.hypot(pos.x - YARD.x, pos.z - YARD.z) > 13, on: this.on, carry: !!this.carry, near: this.step === 'cables' ? !!prompt : !!best, same: this.carry !== null && this.carry === best, wires: this.wires.length, old: !!this.kept && this.kept === this.ties });
    if (old?.e !== prompt?.e || old?.x !== prompt?.x || was?.tip !== tip) this.set({ prompt, tip });
    if (this.carry && Math.hypot(pos.x - this.plugs.get(this.carry)!.at.x, pos.z - Z) > LONG) { this.let(); this.tell({ text: 'The cable was not long enough, so it went back to the reel.', tone: 'no' }); }
  }

  /** `hand` = where the right glove is; `way` = where the astronaut looks */
  update(dt: number, hand: THREE.Vector3, way: number): void {
    this.time += dt;
    if (this.act) this.works(dt);
    this.helmet.intensity = damp(this.helmet.intensity, this.act?.plug ? 8 : 3.6, 5, dt); // more light on the hand at work
    const p = this.act?.plug, hip = this.beside(way, 0.33, 0.08, this.me.y + 0.95);
    // the loose end: at the belt while the hand is busy, then in the glove
    if (this.live && this.carry) {
      const [a, e] = this.live.ends, busy = p?.lead === this.live;
      e.root.visible = !busy;
      if (busy) { this.loose.copy(hip); this.hang(this.live, a, this.rise(way, hip, [])); }
      else {
        this.loose.lerp(hand, 1 - Math.exp(-26 * dt)); const to = way + Math.PI + ASIDE; e.root.rotation.set(0, to, 0); e.root.position.copy(this.loose).sub(this.hand.set(Math.sin(to) * GRIP, 0, Math.cos(to) * GRIP));
        const h = this.tail(e); this.hang(this.live, a, this.rise(way, h, [new THREE.Vector3(h.x + Math.sin(to) * 0.1, h.y - 0.05, h.z + Math.cos(to) * 0.1)]));
      }
    } else if (p && !p.out) this.hang(p.lead, p.lead.ends[0], this.fall(p.end, Math.sign(p.lead.ends[0].at!.x - p.end.at!.x) || 1).reverse());
    else if (p) {
      // pulled out: the loose cable runs back to the reel on the belt
      const h = this.tail(p.end), k = smooth((p.time - p.reach - TURN) / (PUSH + REST)), l = p.lead, other = l.ends[l.ends[0] === p.end ? 1 : 0];
      if (!l.from.length || l.mix !== 2) { l.from = l.pts.map((q) => q.clone()); l.mix = 2; }
      if (k > 0) {
        // it slides along the way it lies, so it never sweeps through him
        other.root.visible = false;
        const first = l.ends[0] === p.end, c = curve(first ? l.from : [...l.from].reverse()), len = c.getLength(), left = len * (1 - 0.96 * k), off = h.clone().sub(c.points[0]);
        this.lay(l, Array.from({ length: PTS + 1 }, (_, i) => { const s = share(i / PTS, left) * left; return c.getPointAt(s / len).addScaledVector(off, clamp(1 - s / 0.4, 0, 1)); }));
      }
    }
    for (const l of this.leads.values()) if (l.mix < 1 && l.to.length) { l.mix = Math.min(1, l.mix + dt / 0.55); const k = smooth(l.mix); this.lay(l, l.to.map((q, i) => l.from[i].clone().lerp(q, k))); }
    for (const w of this.wires) {
      const l = this.leads.get(w.id)!, i = this.on ? this.solved.wires[w.id] ?? 0 : 0, m = l.mesh.material;
      m.emissiveIntensity = damp(m.emissiveIntensity, i ? 1.5 + Math.min(1.3, Math.abs(i) * 0.2) : 0, 7, dt); l.map.offset.x -= Math.sign(i) * (0.5 + Math.abs(i) * 0.42) * dt;
    }
    const P = this.power;
    for (const m of MACHINES) { const r = this.solved.machines.find((k) => k.id === m.id); P[m.id] = damp(P[m.id], r?.power ?? 0, m.id === 'heater' ? 1.6 : 4, dt); }
    this.glow.emissiveIntensity = Math.pow(P.lamp, 0.8) * 7; this.beam.intensity = P.lamp * 62; this.hot.emissiveIntensity = P.heater * 2.6; this.warm.intensity = P.heater * 11;
    this.shakes(dt);
    const r = this.solved.machines.find((k) => k.id === 'radio'), up = r && r.power > 0.95 ? 1 : 0;
    this.dish.rotation.set(damp(this.dish.rotation.x, up ? -1.05 : 0.9, 1.4, dt), damp(this.dish.rotation.y, up ? 0.3 : 0, 1.4, dt), 0);
    this.wheel.rotation.z -= P.pump * 7 * dt; this.lever.rotation.z = damp(this.lever.rotation.z, this.on ? -0.75 : 0.75, 9, dt);
    const done = this.step === 'done' ? 1 : 0; if (Math.abs(this.wake - done) > 0.004) { this.wake = damp(this.wake, done, 1.1, dt); this.moon.wake(this.wake); }
    for (const [s, p] of this.plugs) { const here = s === this.near && this.wiring && !this.on, k = here ? 1.3 + Math.sin(this.time * 6) * 0.5 : s === this.carry ? 1 : 0; const lit = this.flash?.s === s ? this.flash.t * 6 : 0, j = this.jerk, bad = j && j.t >= 0 && j.t % 0.45 < 0.24 && j.ids.some((id) => id !== 'box' && s.startsWith(id)); p.ring.emissive.set(bad ? '#ff2a12' : lit ? '#7ff0c8' : '#ffc94a'); p.ring.emissiveIntensity = bad ? 2.4 : lit || k; }
    if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
    if (this.spark > 0) { this.spark -= dt; for (const s of this.sparks) { s.v.y -= 1.62 * dt; s.m.position.addScaledVector(s.v, dt); s.m.scale.setScalar(clamp(this.spark, 0.01, 1)); s.m.visible = this.spark > 0 && (s.m.position.y < -2 || s.m.position.y > this.moon.height(s.m.position.x, s.m.position.z)); } }
  }
  dispose(): void { this.finish(); this.free(this.spare); this.shapes.plug.dispose(); this.shapes.lock.dispose(); this.shapes.mat.dispose(); this.let(); this.wires.forEach((w) => this.drop(w.id)); }
}
