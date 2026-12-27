// The water room of the Moon base, mission 4: a used water tank, the machine that works like one nephron (a ball of thin tubes in a cup,
// a long tube with four gates, a clean tank and a waste bottle), and later the spare machine that works like an artificial kidney.
// Every coloured dot is one thing in the water. Where a dot goes is worked out from lib/moon-water.ts, never made up here.
import * as THREE from 'three';
import { ABC, back, COLOURS, HOLDS, leftIn, SHARES, SMALL, STUFF, STUFF_NAMES, type Fluid, type Gates, type Stuff } from '@/lib/moon-water';
import { join } from './buggy';
import { add, ball, canvasTexture, clamp, cyl, damp, foil, group, ring, rng, smooth, std } from './kit';
import { box, Cabin, HX, HZ, type Screen } from './cabin';

export const DOOR = new THREE.Vector3(0, 0, 1.9);
/** the button under the screen of the used water tank */
export const BUTTON = new THREE.Vector3(-3.15, 1.06, -2.1);
const GX = [-1.3, -0.45, 0.4, 1.25], FX = [-1.72, -0.92, -0.12];
/** the handle of each gate; the water wheel takes the place of the first handle later */
export const gateAt = (i: number): THREE.Vector3 => new THREE.Vector3(GX[i], 1.1, -2.2);
/** the button in front of each fluid */
export const fluidAt = (i: number): THREE.Vector3 => new THREE.Vector3(FX[i] - 0.22, 1.01, -2.2);

const USED = { x: -3.25, z: -2.52, r: 0.4 }, CLEAN = { x: 3.3, z: -2.52, r: 0.36 }, CUP = new THREE.Vector3(-2.25, 1.62, -2.5), BOTTLE = { x: 2.25, z: -2.66, r: 0.17, y: 0.92 };
const RAIL = 0.955, TUBE_Y = 1.62, TUBE_Z = -2.55, BOX = { x: 1.2, y: 1.4, z: -2.55, w: 1.3 };

type Kind = Stuff | 'dust';
const DUST = '#8a6a48', TINT: Record<Kind, string> = { ...COLOURS, dust: DUST };
const COUNT: [Kind, number][] = [['water', 44], ['glucose', 14], ['salts', 18], ['urea', 16], ['dust', 12]];
/** seconds: the dots start one after the other, come through the pipe, go through the wall of the ball, and along the whole tube */
const SPREAD = 2.2, FEED = 1.1, WALL = 0.6, ALONG = 3.5, FAST = 2.3, DROP = 0.35;
export const RUN = { filter: SPREAD + FEED + WALL + 0.6, tube: SPREAD + FEED + WALL + ALONG + 1.9, spare: 7 };
interface Dot { kind: Kind; n: number; delay: number; cup: THREE.Vector3; to: THREE.Vector3; goes: 'back' | 'waste' | 'stay'; here: boolean }

/** A way that the dots take, cut into equal steps. */
class Way {
  readonly pts: THREE.Vector3[]; readonly len: number;
  constructor(readonly curve: THREE.CatmullRomCurve3, n: number) { curve.arcLengthDivisions = n * 2; this.pts = curve.getSpacedPoints(n); this.len = curve.getLength(); }
  at(u: number, out: THREE.Vector3): THREE.Vector3 { const n = this.pts.length - 1, k = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(k)); return out.copy(this.pts[i]).lerp(this.pts[i + 1], k - i); }
}
const line = (...p: number[][]) => new THREE.CatmullRomCurve3(p.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');

export class WaterRoom extends Cabin {
  /** everything of the first machine, and of the spare one */
  private readonly kidney: THREE.Group;
  private readonly spare: THREE.Group;
  private readonly levers: { g: THREE.Group; light: THREE.MeshStandardMaterial; plate: Screen; open: boolean }[] = [];
  private readonly wheel: THREE.Group;
  private wheelTo = 0;
  private readonly big: Screen;
  private readonly tank: Screen;
  private readonly plates: Screen[] = [];
  private readonly buttons: THREE.MeshStandardMaterial[] = [];
  private readonly press: THREE.MeshStandardMaterial;
  private readonly rotor: THREE.Group;
  private spin = 0;
  private readonly cleanWater: THREE.Mesh;
  private readonly waste: THREE.Mesh;
  private readonly bath: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly dots: THREE.InstancedMesh;
  /** the machine that runs now, or that ran last */
  private plan: 'none' | 'filter' | 'tube' = 'none';
  private t = 0;
  /** the cup is still full from the filter: the dots start there */
  private full = false;
  private on = false;
  private readonly run: Dot[] = [];
  private readonly rest: { kind: Kind; at: THREE.Vector3 }[] = [];
  private readonly feed: Way;
  private readonly tube: Way;
  private readonly branch: { from: number; way: Way }[];
  /** the spare machine: which fluid each jar holds, which ones were tested, which one is in the box, and how far the run is (0 to 1) */
  private rack: Fluid[] = [];
  private looks: boolean[] = [false, false, false];
  private inBox: number | null = null;
  private k = 0;
  private readonly blood: { s: number; n: number; y: number; z: number; out: THREE.Vector3 }[] = [];
  private readonly around: { s: number; at: THREE.Vector3 }[] = [];
  private readonly inJar: { jar: number; s: number; at: THREE.Vector3 }[] = [];

  constructor(renderer: THREE.WebGLRenderer, low: boolean) {
    super(renderer);
    const s = this.scene, r = rng(17);
    const pad = std('#d3d6d8', 0.72, 0, { vertexColors: true }), white = std('#c9ccce', 0.72, 0), grey = std('#8a919c', 0.55, 0.25), dark = std('#20252e', 0.6, 0.3), metal = std('#aeb5bf', 0.32, 0.85), gold = foil(), orange = std('#d9762b', 0.55, 0.1), teal = std('#2f8f9d', 0.5, 0.15);
    const clear = std('#eaf4ff', 0.04, 0, { transparent: true, opacity: 0.15, depthWrite: false, envMapIntensity: 2.2 }), cool = new THREE.MeshBasicMaterial({ color: '#8fdcff' });
    const fluid = (c: string, k: number) => std(c, 0.08, 0, { transparent: true, opacity: k, depthWrite: false, envMapIntensity: 1.4 });
    const pipe = (g: THREE.Object3D, c: THREE.Curve<THREE.Vector3>, rad: number, m: THREE.Material, n = 24, k = 8) => add(g, new THREE.TubeGeometry(c, n, rad, k), m, { cast: false });
    const face = (g: THREE.Object3D, q: Screen, w: number, h: number, x: number, y: number, z: number) => add(g, new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: q.map, toneMapped: false }), { x, y, z, cast: false });

    const ground = this.floor(dark);
    add(ground, new THREE.PlaneGeometry(5.6, 0.05), std('#37a3b4', 0.6, 0), { y: 0.004, z: -1.86, rx: -Math.PI / 2, cast: false });
    add(ground, new THREE.PlaneGeometry(6.6, 1.7), this.glow('#3fb6e0', 0.4), { y: 0.009, z: -1.85, rx: -Math.PI / 2, cast: false });

    /* ---- the back wall, the big screen, a round window, and the cabinet */
    const wall = this.wall((p) => p.z < -HZ);
    this.padded(wall, HX * 2, pad, dark, (x, y, g) => g.position.set(x, y, -HZ));
    for (const [y, rad, m] of [[2.72, 0.05, metal], [2.86, 0.032, teal]] as const) add(wall, cyl(rad, HX * 2, 14), m, { y, z: -HZ + 0.17, rz: Math.PI / 2 });
    for (let i = -3; i <= 3; i++) add(wall, box(0.07, 0.3, 0.16, 0.015), grey, { x: i * 1.2 + 0.1, y: 2.78, z: -HZ + 0.13 });
    add(wall, box(2.5, 0.54, 0.1, 0.05), grey, { x: 0.1, y: 2.27, z: -HZ + 0.1 }); add(wall, box(2.4, 0.46, 0.04, 0.02), dark, { x: 0.1, y: 2.27, z: -HZ + 0.145 });
    this.big = this.screen(1024, 184); const sign = face(wall, this.big, 2.32, 0.417, 0.1, 2.27, -HZ + 0.17);
    add(wall, new THREE.TorusGeometry(0.3, 0.05, 10, 36), grey, { x: 2.15, y: 2.28, z: -HZ + 0.13 }); for (let i = 0; i < 8; i++) add(wall, cyl(0.013, 0.03, 8), metal, { x: 2.15 + Math.cos(i * 0.785) * 0.3, y: 2.28 + Math.sin(i * 0.785) * 0.3, z: -HZ + 0.18, rx: Math.PI / 2, cast: false });
    const sky = canvasTexture(256, 256, (g, w, h) => { const q = rng(4); g.fillStyle = '#020307'; g.fillRect(0, 0, w, h); g.fillStyle = '#dfe7f5'; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.3 + q() * 0.6; g.fillRect(q() * w, q() * h * 0.7, 1.6, 1.6); } g.globalAlpha = 1; const k = g.createLinearGradient(0, 160, 0, h); k.addColorStop(0, '#b2ada4'); k.addColorStop(1, '#46444a'); g.fillStyle = k; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, 182 - Math.sin(x / 38) * 14 - Math.sin(x / 13) * 4); g.lineTo(w, h); g.fill(); });
    const view = add(wall, new THREE.CircleGeometry(0.28, 36), new THREE.MeshBasicMaterial({ map: sky, toneMapped: false }), { x: 2.15, y: 2.28, z: -HZ + 0.12, cast: false });
    add(wall, box(5.4, 0.06, 0.72, 0.025), std('#dadde0', 0.36, 0.1), { y: 0.87, z: -2.6 }); add(wall, box(5.34, 0.05, 0.02, 0.008), teal, { y: 0.8, z: -2.27 });
    for (let i = 0; i < 6; i++) { const x = -2.23 + i * 0.892; add(wall, box(0.86, 0.66, 0.56, 0.03), white, { x, y: 0.44, z: -2.62 }); add(wall, box(0.32, 0.035, 0.035, 0.012), metal, { x, y: 0.64, z: -2.325 }); }
    add(wall, box(5.2, 0.12, 0.5, 0.02), dark, { y: 0.07, z: -2.64 }); add(wall, box(5.3, 0.02, 0.025, 0.008), cool, { y: 0.765, z: -2.29, cast: false });
    const lit = canvasTexture(256, 64, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#31475f'); k.addColorStop(1, '#1d2b3d'); g.fillStyle = k; g.fillRect(0, 0, w, h); });
    add(wall, box(5.2, 1.02, 0.04, 0.02), grey, { x: 0, y: 1.44, z: -2.89 }); add(wall, new THREE.PlaneGeometry(5.1, 0.92), new THREE.MeshBasicMaterial({ map: lit }), { x: 0, y: 1.45, z: -2.865, cast: false }); // a dark panel behind the glass: the coloured dots stand out

    /* ---- two big tanks: used water on the left, clean water on the right */
    for (const [q, top, m] of [[USED, 2.12, orange], [CLEAN, 1.92, teal]] as const) {
      add(wall, cyl(q.r, 0.86, 36), white, { x: q.x, y: 0.55, z: q.z }); add(wall, cyl(q.r + 0.02, 0.1, 36), dark, { x: q.x, y: 0.06, z: q.z }); add(wall, cyl(q.r + 0.015, 0.05, 36), m, { x: q.x, y: 0.985, z: q.z });
      add(wall, cyl(q.r + 0.015, 0.07, 36), metal, { x: q.x, y: top, z: q.z }); add(wall, cyl(0.08, 0.1, 18), m, { x: q.x, y: top + 0.07, z: q.z });
      add(wall, new THREE.CylinderGeometry(q.r, q.r, top - 1, 40, 1, true), clear, { x: q.x, y: (top + 1) / 2, z: q.z, cast: false });
      for (const a of [0.7, 2.4, 3.9, 5.5]) add(wall, cyl(0.014, top - 1, 8), metal, { x: q.x + Math.cos(a) * (q.r + 0.01), y: (top + 1) / 2, z: q.z + Math.sin(a) * (q.r + 0.01), cast: false });
    }
    add(wall, cyl(USED.r - 0.02, 0.98, 32), fluid('#8f9c78', 0.3), { x: USED.x, y: 1.5, z: USED.z, cast: false });
    this.cleanWater = add(wall, cyl(CLEAN.r - 0.02, 1, 32), fluid('#5fc0ff', 0.34), { x: CLEAN.x, z: CLEAN.z, cast: false });
    add(wall, new THREE.PlaneGeometry(0.46, 0.086), this.label('CLEAN WATER', 320, 60, 38), { x: CLEAN.x, y: 0.62, z: CLEAN.z + CLEAN.r + 0.004, cast: false });
    // the screen of the used water tank, with its button
    add(wall, box(0.6, 0.5, 0.07, 0.03), grey, { x: -3.2, y: 1.32, z: -2.13 }); add(wall, box(0.54, 0.4, 0.02, 0.01), dark, { x: -3.2, y: 1.35, z: -2.095 });
    this.tank = this.screen(480, 348); const list = face(wall, this.tank, 0.51, 0.37, -3.2, 1.35, -2.082);
    this.press = std('#d9762b', 0.4, 0.1, { emissive: '#ffc94a', emissiveIntensity: 0 }); add(wall, box(0.2, 0.1, 0.07, 0.03), grey, { x: BUTTON.x, y: BUTTON.y, z: -2.14 }); const knob = add(wall, cyl(0.032, 0.03, 20), this.press, { x: BUTTON.x, y: BUTTON.y, z: BUTTON.z, rx: Math.PI / 2, cast: false });

    /* ---- the first machine: pump, ball of thin tubes in its cup, long tube, four gates, rail and waste bottle */
    const kit = (this.kidney = group(wall));
    const feed = line([USED.x, 2.16, USED.z], [USED.x + 0.04, 2.36, USED.z + 0.02], [USED.x + 0.25, 2.42, -2.5], [CUP.x - 0.2, 2.42, -2.5], [CUP.x, 2.34, CUP.z], [CUP.x, 1.95, CUP.z], [CUP.x, 1.68, CUP.z]); this.feed = new Way(feed, 60);
    pipe(kit, feed, 0.032, clear, 40, 10);
    add(kit, cyl(0.12, 0.2, 28), std('#c4702f', 0.5, 0.15), { x: -2.74, y: 2.42, z: -2.5, rx: Math.PI / 2 }); add(kit, ring(0.12, 0.014), metal, { x: -2.74, y: 2.42, z: -2.4 }); add(kit, cyl(0.1, 0.01, 28), dark, { x: -2.74, y: 2.42, z: -2.396, rx: Math.PI / 2, cast: false });
    this.rotor = group(kit, -2.74, 2.42, -2.38); for (let i = 0; i < 5; i++) add(this.rotor, box(0.03, 0.08, 0.01, 0.003), metal, { x: -Math.sin(i * 1.257) * 0.05, y: Math.cos(i * 1.257) * 0.05, rz: i * 1.257 + 0.35, cast: false }); add(this.rotor, cyl(0.018, 0.014, 14), orange, { rx: Math.PI / 2, cast: false });
    // the ball: one thin red tube, wound up; and the cup round it
    const knot = Array.from({ length: 64 }, (_, i) => { const a = i * 0.9, b = Math.sin(i * 0.37) * 1.25, q = 0.105 + (i % 3) * 0.014; return new THREE.Vector3(CUP.x + Math.cos(a) * Math.cos(b) * q, CUP.y + Math.sin(b) * q * 1.05, CUP.z + Math.sin(a) * Math.cos(b) * q); });
    pipe(kit, new THREE.CatmullRomCurve3(knot, false, 'centripetal'), 0.014, std('#c23a3f', 0.38, 0.05), low ? 220 : 320, 6);
    add(kit, new THREE.SphereGeometry(0.27, 32, 20, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.7), clear, { x: CUP.x, y: CUP.y, z: CUP.z, cast: false }); add(kit, ring(0.218, 0.009), metal, { x: CUP.x, y: CUP.y + 0.159, z: CUP.z, rx: Math.PI / 2, cast: false });
    add(kit, cyl(0.05, 0.03, 20), metal, { x: CUP.x, y: CUP.y - 0.27, z: CUP.z }); for (const dx of [-0.29, 0.29]) add(kit, box(0.03, 0.9, 0.03, 0.01), metal, { x: CUP.x + dx, y: 1.33, z: CUP.z - 0.12 }); add(kit, box(0.62, 0.03, 0.03, 0.01), metal, { x: CUP.x, y: 1.77, z: CUP.z - 0.235 });
    // the long tube winds, as in a kidney
    const bends = [[CUP.x, 1.38, CUP.z], [CUP.x + 0.03, 1.29, CUP.z], [CUP.x + 0.2, 1.24, -2.51], [CUP.x + 0.38, 1.4, -2.53], [-1.74, TUBE_Y - 0.03, TUBE_Z]], TURNS = 9;
    for (let i = 0; i <= TURNS * 8; i++) { const a = (i / 8) * Math.PI * 2, x = -1.64 + (3.36 * i) / (TURNS * 8); bends.push([x, TUBE_Y - Math.cos(a) * 0.075, TUBE_Z + Math.sin(a) * 0.075]); }
    bends.push([1.86, TUBE_Y - 0.03, TUBE_Z], [2.1, TUBE_Y + 0.02, -2.6], [BOTTLE.x, TUBE_Y - 0.06, BOTTLE.z], [BOTTLE.x, 1.44, BOTTLE.z], [BOTTLE.x, 1.34, BOTTLE.z]);
    const long = line(...bends); this.tube = new Way(long, 420); pipe(kit, long, 0.034, clear, low ? 220 : 300, 8);
    for (const x of [-1.72, -0.02, 1.72]) add(kit, box(0.03, 0.74, 0.03, 0.01), metal, { x, y: 1.26, z: -2.72 });
    // the rail that carries what goes back to the clean tank
    const home = [[2.7, RAIL, -2.4], [2.79, RAIL + 0.07, -2.41], [2.82, 1.3, -2.44], [2.82, 1.95, -2.5], [2.9, 2.12, -2.52], [3.1, 2.17, -2.52], [CLEAN.x, 2.1, CLEAN.z], [CLEAN.x, 1.85, CLEAN.z]];
    pipe(kit, line([GX[0] - 0.12, RAIL, -2.4], [0, RAIL, -2.4], ...home.slice(0, 7)), 0.033, clear, 70, 9);
    this.branch = GX.map((x) => { const i = this.tube.pts.findIndex((p) => p.x >= x && p.y > 1.5), p = this.tube.pts[i], way = [[p.x, p.y, p.z], [x + 0.01, 1.47, -2.52], [x, 1.32, -2.45], [x, 1.08, -2.41], [x + 0.05, RAIL + 0.01, -2.4], [x + 0.2, RAIL, -2.4]]; pipe(kit, line([x, 1.545, -2.54], ...way.slice(1, 5)), 0.033, clear, 14, 8); return { from: i / (this.tube.pts.length - 1), way: new Way(line(...way, ...home), 120) }; });
    const moving: THREE.Object3D[] = [this.rotor];
    GX.forEach((x, i) => {
      add(kit, box(0.4, 0.31, 0.2, 0.03), white, { x, y: 1.155, z: -2.37 }); add(kit, box(0.42, 0.02, 0.21, 0.008), teal, { x, y: 1.312, z: -2.37 });
      const plate = this.screen(384, 100), light = std('#c9ced6', 0.4, 0.3, { emissive: '#ffc94a', emissiveIntensity: 0 }), g = group(kit, x, 1.1, -2.235);
      add(kit, box(0.375, 0.105, 0.012, 0.004), dark, { x, y: 1.235, z: -2.268, cast: false }); const f = face(kit, plate, 0.36, 0.094, x, 1.235, -2.258), eye = add(kit, new THREE.TorusGeometry(0.068, 0.009, 6, 26), light, { x, y: 1.1, z: -2.262, cast: false });
      add(g, cyl(0.026, 0.07, 16), metal, { rx: Math.PI / 2 }); add(g, box(0.034, 0.17, 0.028, 0.012), i ? orange : orange, { y: 0, z: 0.035 }); join(g, []);
      this.levers.push({ g, light, plate, open: false }); moving.push(g, f, eye);
    });
    // the water wheel: it stands at the first gate when the student has sorted the four things
    this.wheel = group(kit, GX[0], 1.1, -2.2); add(this.wheel, new THREE.TorusGeometry(0.095, 0.014, 8, 30), std('#2f7fd0', 0.45, 0.15), {}); for (const a of [0, 1.047, 2.094]) add(this.wheel, box(0.19, 0.018, 0.014, 0.005), metal, { rz: a }); add(this.wheel, cyl(0.026, 0.08, 16), metal, { z: -0.02, rx: Math.PI / 2 }); add(this.wheel, ball(0.021, 12), orange, { y: 0.095, z: 0.02 }); join(this.wheel, []); moving.push(this.wheel);
    // the waste bottle
    const b = BOTTLE; add(kit, new THREE.CylinderGeometry(b.r, b.r, 0.38, 36, 1, true), clear, { x: b.x, y: b.y + 0.19, z: b.z, cast: false }); add(kit, new THREE.CylinderGeometry(0.06, b.r, 0.08, 30, 1, true), clear, { x: b.x, y: b.y + 0.42, z: b.z, cast: false }); add(kit, cyl(b.r + 0.01, 0.025, 30), dark, { x: b.x, y: b.y - 0.005, z: b.z }); add(kit, ring(0.06, 0.009), metal, { x: b.x, y: b.y + 0.46, z: b.z, rx: Math.PI / 2, cast: false });
    this.waste = add(kit, cyl(b.r - 0.01, 1, 30), fluid('#f0cf62', 0.36), { x: b.x, z: b.z, cast: false }); moving.push(this.waste);
    add(kit, new THREE.PlaneGeometry(0.3, 0.07), this.label('WASTE', 240, 56, 36), { x: b.x, y: 0.71, z: -2.332, cast: false });
    join(kit, moving);

    /* ---- the spare machine: three fluids, a clear box with thin tubes, and a bottle of model blood */
    const two = (this.spare = group(wall)), still: THREE.Object3D[] = [], red = fluid('#ff8f8f', 0.34);
    FX.forEach((x, i) => {
      add(two, box(0.74, 0.18, 0.56, 0.035), white, { x, y: 0.99, z: -2.49 }); add(two, cyl(0.17, 0.02, 32), dark, { x, y: 1.085, z: -2.5, cast: false });
      add(two, cyl(0.142, 0.36, 32), fluid('#bfe0ea', 0.3), { x, y: 1.28, z: -2.5, cast: false }); add(two, new THREE.CylinderGeometry(0.155, 0.155, 0.46, 36, 1, true), clear, { x, y: 1.325, z: -2.5, cast: false }); add(two, cyl(0.16, 0.05, 32), teal, { x, y: 1.57, z: -2.5 });
      pipe(two, line([x, 1.58, -2.5], [x, 1.72, -2.52], [x + 0.06, 1.8, -2.56], [x + 0.2, 1.82, -2.56]), 0.014, metal);
      const p = fluidAt(i), light = std('#2f8f9d', 0.4, 0.1, { emissive: '#ffc94a', emissiveIntensity: 0 }), plate = this.screen(400, 136);
      add(two, cyl(0.05, 0.03, 24), dark, { x: p.x, y: p.y, z: -2.215, rx: Math.PI / 2 }); const kn = add(two, cyl(0.036, 0.035, 22), light, { x: p.x, y: p.y, z: p.z, rx: Math.PI / 2, cast: false });
      add(two, box(0.46, 0.165, 0.012, 0.005), dark, { x: x + 0.1, y: 0.99, z: -2.212, cast: false }); still.push(kn, face(two, plate, 0.44, 0.15, x + 0.1, 0.99, -2.2)); this.buttons.push(light); this.plates.push(plate);
    });
    pipe(two, line([FX[0] + 0.1, 1.82, -2.56], [0, 1.82, -2.56], [0.6, 1.82, -2.56], [0.78, 1.8, -2.56], [0.82, 1.6, -2.55]), 0.017, metal, 30);
    const q = BOX; add(two, box(q.w, 0.52, 0.4, 0.02), clear, { x: q.x, y: q.y, z: q.z, cast: false }); add(two, box(q.w + 0.06, 0.04, 0.46, 0.015), teal, { x: q.x, y: q.y - 0.28, z: q.z }); add(two, box(q.w + 0.06, 0.03, 0.46, 0.012), metal, { x: q.x, y: q.y + 0.275, z: q.z });
    for (const e of [-1, 1]) { add(two, box(0.07, 0.44, 0.32, 0.02), metal, { x: q.x + e * (q.w / 2 - 0.05), y: q.y, z: q.z }); add(two, box(0.05, 0.24, 0.3, 0.012), dark, { x: q.x + e * 0.5, y: 1.0, z: q.z }); }
    this.bath = add(two, box(q.w - 0.16, 0.48, 0.36, 0.015), fluid('#a9dcec', 0.3), { x: q.x, y: q.y, z: q.z, cast: false }) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; still.push(this.bath);
    for (let i = 0; i < 6; i++) add(two, cyl(0.03, q.w - 0.16, 12), red, { x: q.x, y: q.y - 0.185 + i * 0.074, z: q.z + (i % 2 ? 0.07 : -0.07), rz: Math.PI / 2, cast: false });
    add(two, cyl(0.15, 0.34, 32), std('#a8262e', 0.25, 0, { envMapIntensity: 1.2 }), { x: b.x + 0.06, y: 1.09, z: -2.6 }); add(two, cyl(0.06, 0.09, 24), metal, { x: b.x + 0.06, y: 1.3, z: -2.6 }); add(two, new THREE.PlaneGeometry(0.42, 0.07), this.label('MODEL BLOOD', 320, 54, 34), { x: b.x + 0.02, y: 0.71, z: -2.332, cast: false });
    const dr = std('#b8323a', 0.4, 0.05); pipe(two, line([b.x + 0.06, 1.33, -2.6], [b.x + 0.06, 1.46, -2.6], [b.x - 0.1, 1.5, -2.58], [q.x + q.w / 2 - 0.02, 1.5, -2.55]), 0.017, dr); pipe(two, line([b.x - 0.08, 1.1, -2.58], [b.x - 0.2, 1.18, -2.56], [q.x + q.w / 2 - 0.02, 1.24, -2.55]), 0.017, dr);
    join(two, still); two.visible = false;
    join(wall, [kit, two, sign, view, list, knob, this.cleanWater]);

    /* ---- left: the small garden that drinks the clean water. Right: lockers. Behind: the way in */
    const left = this.wall((p) => p.x < -HX + 0.05), leaf = std('#4f9d4a', 0.7, 0), leaf2 = std('#86bf4e', 0.7, 0);
    this.padded(left, HZ * 2, pad, dark, (z, y, g) => { g.position.set(-HX, y, z); g.rotation.y = Math.PI / 2; });
    for (const y of [0.62, 1.42]) {
      add(left, box(0.46, 0.05, 2.5, 0.015), metal, { x: -HX + 0.32, y, z: 0.95 }); add(left, box(0.34, 0.13, 2.36, 0.03), white, { x: -HX + 0.32, y: y + 0.09, z: 0.95 }); add(left, box(0.28, 0.02, 2.2, 0.008), new THREE.MeshBasicMaterial({ color: '#ffd9f0' }), { x: -HX + 0.32, y: y + 0.66, z: 0.95, cast: false }); add(left, box(0.36, 0.05, 2.4, 0.015), grey, { x: -HX + 0.32, y: y + 0.7, z: 0.95 });
      for (let i = 0; i < 7; i++) for (let k = 0; k < 6; k++) { const a = k * 1.05 + r() * 0.4, h = k < 3 ? 0.06 : 0.12, o = add(left, ball(0.06 + r() * 0.02, 7), k % 2 ? leaf : leaf2, { x: -HX + 0.32 + Math.cos(a) * 0.065, y: y + 0.17 + h, z: -0.05 + i * 0.335 + Math.sin(a) * 0.065, cast: false }); o.scale.set(1, 0.5, 1); o.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); }
    }
    for (const z of [-0.3, 2.2]) add(left, box(0.46, 2.2, 0.05, 0.015), metal, { x: -HX + 0.32, y: 1.12, z });
    const beds = add(left, new THREE.PlaneGeometry(0.7, 0.13), this.label('GARDEN', 300, 56, 36), { x: -HX + 0.56, y: 0.44, z: 0.95, ry: Math.PI / 2, cast: false }); add(left, box(0.02, 0.17, 0.76, 0.008), dark, { x: -HX + 0.546, y: 0.44, z: 0.95 });
    join(left, [beds]);
    const right = this.wall((p) => p.x > HX - 0.05);
    this.padded(right, HZ * 2, pad, dark, (z, y, g) => { g.position.set(HX, y, z); g.rotation.y = -Math.PI / 2; });
    for (let i = 0; i < 3; i++) { const z = -0.45 + i * 0.95; add(right, box(0.5, 0.86, 0.88, 0.05), i % 2 ? grey : white, { x: HX - 0.3, y: 0.47, z }); add(right, box(0.03, 0.03, 0.3, 0.01), metal, { x: HX - 0.57, y: 0.72, z }); add(right, box(0.46, 0.42, 0.78, 0.14), i === 1 ? gold : std('#e2ddd0', 0.9, 0), { x: HX - 0.32, y: 1.14, z }); add(right, box(0.48, 0.03, 0.05, 0.01), teal, { x: HX - 0.32, y: 1.36, z }); }
    join(right, []);
    const front = this.wall((p) => p.z > HZ - 0.05);
    this.padded(front, HX * 2, pad, dark, (x, y, g) => { g.position.set(x, y, HZ); g.rotation.y = Math.PI; });
    add(front, box(1.5, 2.4, 0.14, 0.08), grey, { y: 1.2, z: HZ - 0.1 }); add(front, box(1.2, 2.14, 0.14, 0.06), metal, { y: 1.1, z: HZ - 0.13 }); add(front, ring(0.22, 0.024), teal, { y: 1.25, z: HZ - 0.24 }); for (const a of [0, 1]) add(front, box(0.44, 0.03, 0.03, 0.01), teal, { y: 1.25, z: HZ - 0.24, rz: (a * Math.PI) / 2 });
    join(front, []);
    this.roof(white, grey); this.lamps(low); for (const g of [left, right, front]) g.traverse((o) => { o.castShadow = false; }); this.shaded(pad);

    /* ---- the coloured dots: one mesh for all of them */
    const total = COUNT.reduce((n, [, c]) => n + c, 0), order = Array.from({ length: total }, (_, i) => i).sort(() => r() - 0.5); let id = 0;
    for (const [kind, n] of COUNT) for (let i = 0; i < n; i++) {
      const a = r() * 6.3, low2 = -0.25 - r() * 0.95, q2 = kind === 'dust' ? 0.15 : 0.215 + r() * 0.02, up = kind === 'dust' ? 0.2 + r() * 1.1 : low2;
      this.run.push({ kind, n: i, delay: (order[id++] / total) * SPREAD, cup: new THREE.Vector3(CUP.x + Math.cos(a) * Math.cos(up) * q2, CUP.y + Math.sin(up) * q2, CUP.z + Math.sin(a) * Math.cos(up) * q2), to: new THREE.Vector3(), goes: 'stay', here: false });
    }
    const mix: Kind[] = ['water', 'glucose', 'water', 'salts', 'urea', 'water', 'dust'];
    for (let i = 0; i < 56; i++) { const a = r() * 6.3, q2 = Math.sqrt(r()) * 0.33; this.rest.push({ kind: mix[i % 7], at: new THREE.Vector3(USED.x + Math.cos(a) * q2, 1.08 + r() * 0.84, USED.z + Math.sin(a) * q2) }); }
    SMALL.forEach((_, k) => {
      for (let i = 0; i < 16; i++) { const row = (i * 5 + k * 2) % 6; this.blood.push({ s: k, n: i, y: q.y - 0.185 + row * 0.074, z: q.z + (row % 2 ? 0.07 : -0.07), out: this.bathe(r) }); }
      for (let i = 0; i < 10; i++) this.around.push({ s: k, at: this.bathe(r) });
      for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const a = r() * 6.3, q2 = 0.03 + r() * 0.09; this.inJar.push({ jar: j, s: k, at: new THREE.Vector3(FX[j] + Math.cos(a) * q2, 1.13 + r() * 0.28, -2.5 + Math.sin(a) * q2) }); }
    });
    const kinds: Kind[] = [...this.run.map((d) => d.kind), ...this.rest.map((d) => d.kind), ...[...this.blood, ...this.around, ...this.inJar].map((d) => SMALL[d.s])];
    this.dots = new THREE.InstancedMesh(ball(1, 6), std('#ffffff', 0.45, 0, { envMapIntensity: 0.8 }), kinds.length); this.dots.frustumCulled = false; this.dots.castShadow = false;
    kinds.forEach((k, i) => this.dots.setColorAt(i, new THREE.Color(TINT[k]))); s.add(this.dots);

    // what the astronaut and the eye cannot pass
    this.blocks.push({ x: USED.x - 0.04, z: -2.52, hx: 0.42, hz: 0.45 }, { x: 0, z: -2.6, hx: 2.7, hz: 0.36 }, { x: CLEAN.x, z: -2.52, hx: 0.42, hz: 0.4 }, { x: -HX + 0.3, z: 1.32, hx: 0.3, hz: 1.68 }, { x: HX - 0.3, z: 1.04, hx: 0.28, hz: 1.96 });
    this.solid = this.near = this.blocks;
    this.solids.box(0, 1.5, -HZ - 0.4, 12, 6, 1); this.solids.box(0, 0.75, -2.6, 5.4, 1.5, 0.7); this.solids.box(USED.x, 1.1, USED.z, 0.86, 2.2, 0.84); this.solids.box(CLEAN.x, 1, CLEAN.z, 0.76, 2, 0.74); this.solids.box(0, -0.5, 0, 14, 1.1, 14);
    this.reset();
  }

  /** A free place in the fluid of the box, between the thin tubes. */
  private bathe(r: () => number): THREE.Vector3 { const row = Math.floor(r() * 5); return new THREE.Vector3(BOX.x + (r() - 0.5) * 1.05, BOX.y - 0.148 + row * 0.074 + (r() - 0.5) * 0.02, BOX.z + 0.15 - r() * 0.05); }

  /* ---------------------------------------------------------------- what changes */

  reset(): void {
    this.plan = 'none'; this.t = 0; this.full = this.on = false; this.spin = 0; this.swap(false); this.rack = []; this.looks = [false, false, false]; this.inBox = null; this.k = 0;
    this.gauge(false); this.wheel.visible = false; this.levers[0].g.visible = true; this.wheelTo = 0; STUFF.forEach((s, i) => { this.levers[i].open = false; this.levers[i].g.rotation.z = Math.PI / 2; this.tag(i, STUFF_NAMES[s], COLOURS[s]); }); this.settleAll();
  }
  /** The first machine goes and the spare one comes, or the other way round. */
  swap(spare: boolean, rack: Fluid[] = []): void { this.spare.visible = spare; this.kidney.visible = !spare; this.rack = rack; this.looks = [false, false, false]; this.inBox = null; this.k = 0; this.bath.visible = false; if (spare) rack.forEach((_, i) => this.card(i)); }

  /** The pump presses used water into the ball. `filter`: the tube is shut, all stays in the cup. */
  start(what: 'filter' | 'tube', open?: Gates, share = 100): void {
    this.full = what === 'tube' && this.plan === 'filter'; this.plan = what; this.t = 0; this.on = true;
    const b = open ? back(open, share) : null, bins = { back: 0, waste: 0 };
    for (const d of [...this.run].sort((a, z) => a.delay - z.delay)) {
      const n = COUNT.find(([k]) => k === d.kind)![1]; d.goes = 'stay';
      if (!b || d.kind === 'dust') continue;
      const pct = b[d.kind], some = pct === 100 ? n : Math.min(n - 1, Math.round((n * pct) / 100)); // 99 %: at least one dot of water still leaves
      if (d.kind === 'urea' && pct === 100 && !open!.urea) continue; // no water leaves, so the urea stays in the tube
      d.goes = (d.n * 13) % n < some ? 'back' : 'waste';
      const i = bins[d.goes]++, a = i * 2.4, back2 = d.goes === 'back', q = back2 ? CLEAN : BOTTLE, wide = (q.r - 0.045) * Math.sqrt(((i * 7) % 10) / 10 + 0.06);
      d.to.set(q.x + Math.cos(a) * wide, back2 ? 1.04 + Math.floor(i / 10) * 0.045 : BOTTLE.y + 0.035 + Math.floor(i / 10) * 0.034, q.z + Math.sin(a) * wide);
    }
  }
  /** Everything has arrived. */
  private settleAll(): void { this.t = 99; }
  /** The pump stands still again; what has come stays where it is. */
  stop(): void { this.on = false; this.settleAll(); }
  pumping(on: boolean): void { this.on = on; }

  gate(i: number, open: boolean): void { this.levers[i].open = open; }
  /** The wheel takes the place of the first handle; `at` = which of the four places. */
  turn(at: number): void { this.wheel.visible = true; this.levers[0].g.visible = false; this.wheelTo = -at * 1.2; this.tag(0, `Water ${SHARES[at]} %`, COLOURS.water); }
  private tag(i: number, text: string, colour: string): void {
    const p = this.levers[i].plate; if (p.was === text) return; p.was = text;
    const g = p.g; g.fillStyle = '#07101c'; g.fillRect(0, 0, 384, 100); g.fillStyle = colour; g.beginPath(); g.arc(48, 50, 21, 0, 7); g.fill(); g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = '700 50px system-ui'; g.fillText(text, 88, 68, 288); p.map.needsUpdate = true;
  }
  /** The light round a handle, or on a button: 0 = off. */
  mark(what: 'tank' | 'gate' | 'fluid', i: number, k: number, good = false): void { const m = what === 'tank' ? this.press : what === 'gate' ? this.levers[i].light : this.buttons[i]; m.emissive.set(good ? '#45e0a4' : '#ffc94a'); m.emissiveIntensity = k; }

  /** The screen of the used water tank. */
  gauge(read: boolean): void {
    const m = this.tank, key = String(read); if (m.was === key) return; m.was = key;
    const g = m.g; g.fillStyle = '#07101c'; g.fillRect(0, 0, 480, 348); g.textAlign = 'left'; g.fillStyle = '#ffb13b'; g.font = '700 38px system-ui'; g.fillText('USED WATER', 28, 54);
    if (!read) { g.fillStyle = '#cfe0f7'; g.font = '600 36px system-ui'; g.fillText('What is in it?', 28, 150); g.fillStyle = '#9fb4d6'; g.font = '600 30px system-ui'; g.fillText('Press the button', 28, 300); }
    else (['water', 'glucose', 'salts', 'urea', 'dust'] as Kind[]).forEach((k, i) => { const y = 108 + i * 52; g.fillStyle = TINT[k]; g.beginPath(); g.arc(46, y - 12, 16, 0, 7); g.fill(); g.fillStyle = '#ffffff'; g.font = '600 38px system-ui'; g.fillText(k === 'dust' ? 'Dust' : STUFF_NAMES[k], 82, y); });
    m.map.needsUpdate = true;
  }
  /** The big screen over the machine. */
  notice(title: string, text: string, colour: string): void {
    const m = this.big, key = title + text + colour; if (m.was === key) return; m.was = key;
    const g = m.g; g.fillStyle = '#0b1220'; g.fillRect(0, 0, 1024, 184); g.textAlign = 'center'; g.fillStyle = '#cfe0f7'; g.font = '700 42px system-ui'; g.fillText(title, 512, 62); g.fillStyle = colour; g.font = '700 58px system-ui'; g.fillText(text, 512, 138, 980); m.map.needsUpdate = true;
  }

  /** A fluid was tested: its card and its dots show what it holds. */
  tested(i: number): void { this.looks[i] = true; this.card(i); }
  /** This fluid lies round the thin tubes now, with new model blood in them. */
  fill(i: number): void { this.inBox = i; this.k = 0; this.bath.visible = true; }
  /** How far the spare machine has run, 0 to 1. */
  clean(k: number): void { this.k = k; }
  private card(i: number): void {
    const g = this.plates[i].g, h = HOLDS[this.rack[i]]; this.plates[i].was = '';
    g.fillStyle = '#07101c'; g.fillRect(0, 0, 400, 136); g.textAlign = 'center'; g.fillStyle = '#ffd574'; g.font = '800 92px system-ui'; g.fillText(ABC[i], 56, 100);
    SMALL.forEach((s, k) => { const y = 38 + k * 42, has = this.looks[i] && h[s]; g.textAlign = 'left'; g.fillStyle = has ? '#ffffff' : '#7f90b0'; g.font = '600 31px system-ui'; g.fillText(STUFF_NAMES[s], 166, y); g.strokeStyle = COLOURS[s]; g.fillStyle = COLOURS[s]; g.lineWidth = 3; g.beginPath(); g.arc(138, y - 11, 11, 0, 7); if (has) g.fill(); else g.stroke(); g.fillStyle = has ? '#7ff0c8' : '#7f90b0'; g.fillText(!this.looks[i] ? '?' : has ? 'yes' : 'no', 326, y); });
    this.plates[i].map.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- one picture */

  /** Where a dot of the first machine is now. False = not to be seen yet. */
  private place(d: Dot, out: THREE.Vector3): boolean {
    if (this.plan === 'none') return false;
    let t = this.t - d.delay; d.here = false;
    if (this.full || d.kind === 'dust' && this.plan === 'tube') { if (t < 0 || d.kind === 'dust') { out.copy(d.cup); return true; } t += FEED + WALL; }
    if (t < 0) return false;
    if (t < FEED) { this.feed.at(t / FEED, out); return true; }
    if ((t -= FEED) < WALL || this.plan === 'filter' || d.kind === 'dust') { out.copy(CUP).lerp(d.cup, smooth(t / WALL)); return true; } // through the thin wall of the ball
    t -= WALL;
    const g = d.goes === 'back' ? this.branch[STUFF.indexOf(d.kind)] : null, end = g ? g.from : d.goes === 'stay' ? 0.955 - d.n * 0.011 : 1, u = t / ALONG;
    if (u < end) { this.tube.at(u, out); if (t < 0.35) out.lerpVectors(d.cup, V.copy(out), smooth(t / 0.35)); return true; }
    if (d.goes === 'stay') { this.tube.at(end, out); return true; }
    t -= end * ALONG;
    if (g) { const long = g.way.len / FAST; if (t < long) { g.way.at(t / long, out); return true; } t -= long; g.way.at(1, out); } else this.tube.at(1, out);
    out.lerp(d.to, smooth(t / DROP)); d.here = t > DROP * 0.5;
    return true;
  }

  update(dt: number, time: number, eye: THREE.Vector3): void {
    this.unwall(eye);
    if (this.on) this.t += dt;
    this.spin = damp(this.spin, this.on ? 13 : 0, 2.6, dt); this.rotor.rotation.z -= this.spin * dt;
    this.levers.forEach((l) => { l.g.rotation.z = damp(l.g.rotation.z, l.open ? 0 : Math.PI / 2, 9, dt); }); this.wheel.rotation.z = damp(this.wheel.rotation.z, this.wheelTo, 6, dt);
    const spare = this.spare.visible, m = MAT; let i = 0, clean = 0, lost = 0;
    const put = (p: THREE.Vector3, r: number) => { m.makeScale(r, r, r).setPosition(p); this.dots.setMatrixAt(i++, m); };
    for (const d of this.run) { const seen = !spare && this.place(d, P); if (seen && d.here && d.kind === 'water') { if (d.goes === 'back') clean += 1; else lost += 1; } put(P, seen ? (d.kind === 'dust' ? 0.03 : 0.029) : 0); }
    this.rest.forEach((d, n) => { P.copy(d.at); P.y += Math.sin(time * 0.7 + n * 1.7) * 0.03; P.x += Math.cos(time * 0.5 + n) * 0.015; put(P, d.kind === 'dust' ? 0.024 : 0.018); });
    // the spare machine: the blood runs through the thin tubes; what the fluid has less of goes out through the walls
    const f = this.inBox === null ? null : this.rack[this.inBox];
    for (const d of this.blood) {
      const x = BOX.x - 0.52 + ((((d.n * 0.618 + d.s * 0.21) % 1) + (this.on ? time * 0.22 : 0)) % 1) * 1.04; P.set(x, d.y, d.z);
      const gone = f && !HOLDS[f][SMALL[d.s]] ? smooth((this.k * RUN.spare - (-Math.log((d.n + 0.5) / 16) / 2.6) * RUN.spare) / 0.9) : 0;
      if (gone) P.lerp(d.out, gone); put(P, spare ? 0.02 : 0);
    }
    this.around.forEach((d, n) => { P.copy(d.at); P.y += Math.sin(time * 1.1 + n * 2.1) * 0.008; put(P, spare && f && HOLDS[f][SMALL[d.s]] ? 0.02 : 0); });
    this.inJar.forEach((d, n) => { P.copy(d.at); P.y += Math.sin(time * 0.9 + n * 1.3) * 0.012; put(P, spare && this.looks[d.jar] && HOLDS[this.rack[d.jar]][SMALL[d.s]] ? 0.0165 : 0); });
    this.dots.instanceMatrix.needsUpdate = true;
    const n = COUNT[0][1], level = (q: THREE.Mesh, k: number, low: number, high: number, dn: number) => { q.visible = k > 0; const h = Math.max(0.03, high * k); q.scale.y = damp(q.scale.y, h, 6, dn); q.position.y = low + q.scale.y / 2; };
    if (spare) level(this.cleanWater, 1, 1.01, 0.52, dt); else { level(this.cleanWater, clean / n, 1.01, 0.52, dt); level(this.waste, lost / n, BOTTLE.y + 0.01, 0.33, dt); }
  }
  /** What is left in the model blood now, percent (for the check: the same numbers as on the screen). */
  left(s: (typeof SMALL)[number]): number { return this.inBox === null ? 100 : leftIn(this.rack[this.inBox], s, this.k); }
}
const MAT = new THREE.Matrix4(), P = new THREE.Vector3(), V = new THREE.Vector3();
