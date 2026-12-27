// Inside the Moon base: one cabin with a test bench, an air meter, a rack of filters, an air cleaner and the door of the crew cabin.
// It is built only when the student goes in. A wall is not drawn while the eye is behind it, so the eye can stand back.
// Kept light for a small laptop: two lamps only, few corners, and the soft shade and the glow are painted, not reckoned.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { JARS, LETTERS, pct, USUAL, type JarId, type Paper } from '@/lib/moon-air';
import { join } from './buggy';
import { add, ball, canvasTexture, capsule, clamp, cyl, damp, disposeAll, foil, group, noise, ring, rng, smooth, std } from './kit';
import { Solids } from './solids';

/** a box with one small rounded edge: a fifth of the corners of the outdoor one */
const box = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2, h / 2, d / 2));
/** What shiny things in the room reflect: pale walls, a dark floor and two light strips. */
function reflections(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const s = new THREE.Scene(), flat = (c: THREE.Color) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
  s.background = new THREE.Color(0.42, 0.45, 0.5);
  const low = new THREE.Mesh(new THREE.BoxGeometry(16, 0.1, 16), flat(new THREE.Color(0.1, 0.11, 0.13))); low.position.y = -3; s.add(low);
  for (const z of [-3, 3]) { const m = new THREE.Mesh(new THREE.BoxGeometry(9, 0.1, 0.9), flat(new THREE.Color(9, 8.8, 8.2))); m.position.set(0, 4, z); s.add(m); }
  const pm = new THREE.PMREMGenerator(renderer), out = pm.fromScene(s, 0.03); pm.dispose(); disposeAll(s);
  return out;
}

/** half the width, half the depth and the height of the cabin */
const HX = 4, HZ = 3, TOP = 3;
const BENCH = { x: 0.2, z: -2.6, wide: 3.9, deep: 0.7, y: 0.92 };
const JAR_X: Record<JarId, number> = { acid: -0.75, salt: 0.35, base: 1.45 }, JAR_Z = -2.5, JAR_Y = 1.1;
/** the front of the bench; the hose has this many links, and lies this high on the floor */
const BENCH_FRONT = BENCH.z + BENCH.deep / 2, LINKS = 40, LOW = 0.026;
/** What stands out of the round body: backpack, shoulders, and last a filter in the glove (sideways, forwards, size). */
const PARTS = [[0, -0.22, 0.3], [0.32, 0, 0.19], [-0.32, 0, 0.19], [-0.24, 0.68, 0.2]];
export const DOORSTEP = new THREE.Vector3(0, 0, 1.9);
/** the middle of the air meter's screen */
export const METER = new THREE.Vector3(-2.85, 1.7, -2.84);
/** where the hose leaves the pump, and where its end hangs */
export const PUMP_OUT = new THREE.Vector3(-1.62, 1.03, -2.3), HOOK = new THREE.Vector3(-1.32, 1.28, -2.24);
/** the hole in the stand of a jar */
export const portOf = (j: JarId): THREE.Vector3 => new THREE.Vector3(JAR_X[j] - 0.25, 1.01, -2.2);
export const jarAt = (j: JarId): THREE.Vector3 => new THREE.Vector3(JAR_X[j], JAR_Y + 0.26, JAR_Z);

/** the handle of each filter in the rack, of the filter in the air cleaner, and the fan switch */
export const SHELF = [-3.2, -2.8, -2.4].map((x) => new THREE.Vector3(x, 0.88, -2.58));
export const SLOT = new THREE.Vector3(3.15, 0.93, -2.07), SWITCH = new THREE.Vector3(2.74, 1.36, -2.12);
/** the three open beakers with the samples stand where the jars stood */
export const beakerAt = (i: number): THREE.Vector3 => new THREE.Vector3(JAR_X[JARS[i].id], 1.12, JAR_Z);
const INK: Record<Paper, string> = { red: '#e0506c', blue: '#3f63d6' };

interface Strip { g: THREE.Group; top: THREE.MeshStandardMaterial; end: THREE.MeshStandardMaterial }
interface Filter { g: THREE.Group; face: Screen; grip: THREE.MeshStandardMaterial }
interface Screen { map: THREE.CanvasTexture; g: CanvasRenderingContext2D; was: string }
interface Jar { milk: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; cloud: number; ring: THREE.MeshStandardMaterial; screen: Screen }
interface Bubble { x: number; z: number; y: number; v: number; s: number; t: number }

export class BaseRoom {
  readonly scene = new THREE.Scene();
  readonly solids = new Solids();
  readonly env: THREE.WebGLRenderTarget;
  /** the end of the air hose */
  readonly nozzle = new THREE.Group();
  private readonly hose: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly walls: { g: THREE.Group; hide: (p: THREE.Vector3) => boolean }[] = [];
  private readonly blocks: { x: number; z: number; hx: number; hz: number }[] = [];
  /** the hose stands out of the bench here: at the pump always, and at the jar where it is plugged in */
  private readonly loop = { x: PUMP_OUT.x + 0.15, z: PUMP_OUT.z + 0.05, hx: 0.19, hz: 0.15 };
  private readonly plug = { x: 0, z: BENCH_FRONT + 0.14, hx: 0.05, hz: 0.14 };
  /** the hose along the bench, from the pump to that jar: only backpack and shoulders come so near */
  private readonly along = { x: 0, z: BENCH_FRONT + 0.05, hx: 0, hz: 0.06 };
  private solid: { x: number; z: number; hx: number; hz: number }[] = [];
  private near: { x: number; z: number; hx: number; hz: number }[] = [];
  private readonly jars = {} as Record<JarId, Jar>;
  private readonly rotor: THREE.Group;
  private readonly lamp: THREE.MeshStandardMaterial;
  private readonly amber: THREE.MeshBasicMaterial;
  private readonly meter: Screen;
  private readonly foam: THREE.InstancedMesh;
  private readonly bubbles: Bubble[] = [];
  private bubbling: JarId | null = null;
  private spin = 0;
  /** the three filters: the place of each group is its handle */
  readonly filters: Filter[] = [];
  private readonly sign: Screen;
  private readonly blades: THREE.Group;
  private readonly led: THREE.MeshStandardMaterial;
  private fan = false;
  private turn = 0;
  /** the pipes and caps of the jars; the jars themselves; the open beakers */
  private readonly rig: THREE.Group;
  private readonly closed: THREE.Object3D[] = [];
  private readonly open = new THREE.Group();
  private readonly strips: Record<Paper, Strip>[] = [];
  /** the litmus paper in the glove */
  readonly paper: Strip;
  /** a soft light on the empty place in the rack, where the filter in the glove belongs */
  private readonly empty: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor(renderer: THREE.WebGLRenderer, low: boolean) {
    const s = this.scene;
    s.background = new THREE.Color('#070a11');
    this.env = reflections(renderer); s.environment = this.env.texture; s.environmentIntensity = 0.5;

    const pad = std('#d3d6d8', 0.72, 0, { vertexColors: true }), white = std('#c9ccce', 0.72, 0), grey = std('#8a919c', 0.55, 0.25), dark = std('#20252e', 0.6, 0.3), metal = std('#aeb5bf', 0.32, 0.85), gold = foil(), orange = std('#d9762b', 0.55, 0.1);
    const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.22, 1.14) });

    // the floor: dark plates that do not slip, and a yellow line in front of the bench
    const plates = canvasTexture(256, 256, (g, w, h) => {
      const r = rng(7), img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 62 + noise(x / 26, y / 26, 20) * 16 + r() * 7, i = (y * w + x) * 4; img.data[i] = v; img.data[i + 1] = v + 4; img.data[i + 2] = v + 10; img.data[i + 3] = 255; }
      g.putImageData(img, 0, 0);
      g.fillStyle = 'rgba(190,205,225,0.13)'; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.beginPath(); g.arc(x * 16 + 8, y * 16 + 8, 2.6, 0, 7); g.fill(); }
      g.strokeStyle = '#14181f'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
    });
    plates.wrapS = plates.wrapT = THREE.RepeatWrapping; plates.repeat.set(8, 6);
    const ground = group(s);
    const floor = add(ground, new THREE.PlaneGeometry(HX * 2, HZ * 2), std('#ffffff', 0.5, 0.25, { map: plates }), { rx: -Math.PI / 2, cast: false }); floor.receiveShadow = true;
    add(ground, box(HX * 2 + 0.3, 0.2, HZ * 2 + 0.3, 0.05), dark, { y: -0.11, cast: false });
    add(ground, new THREE.PlaneGeometry(4.3, 0.05), std('#e8b52e', 0.6, 0), { x: BENCH.x, y: 0.004, z: -1.98, rx: -Math.PI / 2, cast: false });

    // painted on the floor: the soft dark along the walls and under the bench, and the blue light that falls from the bench
    const shade = canvasTexture(256, 192, (g, w, h) => {
      const edge = (x0: number, y0: number, x1: number, y1: number, k: number) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, `rgba(4,6,12,${k})`); q.addColorStop(1, 'rgba(4,6,12,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); };
      edge(0, 0, 0, 62, 0.85); edge(0, h, 0, h - 34, 0.6); edge(0, 0, 36, 0, 0.65); edge(w, 0, w - 36, 0, 0.65);
    });
    const dim = add(ground, new THREE.PlaneGeometry(HX * 2, HZ * 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }), { y: 0.006, rx: -Math.PI / 2, cast: false }); dim.receiveShadow = false;
    const halo = canvasTexture(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#ffffff'); q.addColorStop(0.35, '#6a6a6a'); q.addColorStop(1, '#000000'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
    const glow = (c: string, k: number) => new THREE.MeshBasicMaterial({ map: halo, color: new THREE.Color(c).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const cool = new THREE.MeshBasicMaterial({ color: '#8fdcff' });
    add(ground, new THREE.PlaneGeometry(5, 1.7), glow('#3f9fe0', 0.42), { x: BENCH.x, y: 0.009, z: -1.95, rx: -Math.PI / 2, cast: false });

    /* ---- the back wall */
    const back = this.wall((p) => p.z < -HZ);
    this.padded(back, HX * 2, pad, dark, (x, y, g) => g.position.set(x, y, -HZ));
    for (const [y, r, m] of [[2.72, 0.05, metal], [2.86, 0.032, orange]] as const) add(back, cyl(r, HX * 2, 14), m, { y, z: -HZ + 0.17, rz: Math.PI / 2 });
    for (let i = -3; i <= 3; i++) add(back, box(0.07, 0.3, 0.16, 0.015), grey, { x: i * 1.2 + 0.1, y: 2.78, z: -HZ + 0.13 });
    add(back, box(HX * 2 - 0.3, 0.022, 0.03, 0.008), cool, { y: 2.6, z: -HZ + 0.09, cast: false });
    // the window: the hills of the Moon in the last sunlight, and the Earth
    const wx = 0.4, wy = 2.2, ww = 2, wh = 0.62;
    add(back, box(ww + 0.24, wh + 0.24, 0.12, 0.06), grey, { x: wx, y: wy, z: -HZ + 0.1 }); add(back, box(ww + 0.08, wh + 0.08, 0.14, 0.05), dark, { x: wx, y: wy, z: -HZ + 0.115 });
    for (let i = 0; i < 12; i++) add(back, cyl(0.014, 0.02, 8), metal, { x: wx - ww / 2 - 0.06 + (i % 6) * ((ww + 0.12) / 5), y: wy + (i < 6 ? 1 : -1) * (wh / 2 + 0.075), z: -HZ + 0.17, rx: Math.PI / 2, cast: false });
    const outside = canvasTexture(1024, 320, (g, w, h) => {
      const r = rng(21); g.fillStyle = '#020307'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#dfe7f5'; for (let i = 0; i < 70; i++) { g.globalAlpha = 0.25 + r() * 0.6; g.fillRect(r() * w, r() * h * 0.62, 1.5, 1.5); } g.globalAlpha = 1;
      for (const [base, high, c1, c2, seed] of [[0.6, 0.3, '#a9a49b', '#3b3a3c', 3], [0.76, 0.2, '#85817b', '#232327', 9]] as const) {
        const k = g.createLinearGradient(0, h * (base - high), 0, h); k.addColorStop(0, c1); k.addColorStop(0.75, c2); g.fillStyle = k; g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= w; x += 4) g.lineTo(x, h * (base - high * (noise(x / 150 + seed, seed) * 0.75 + noise(x / 36 + seed, seed + 4) * 0.2 + noise(x / 9, seed) * 0.03)));
        g.lineTo(w, h); g.fill();
      }
    });
    const view = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: outside, toneMapped: false })); view.position.set(wx, wy, -HZ + 0.19);
    const map = new THREE.TextureLoader().load('/games/moon/earth.webp'); map.colorSpace = THREE.SRGBColorSpace;
    const earth = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 16), new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55, roughness: 1, envMapIntensity: 0 })); earth.position.set(wx + 0.62, wy + 0.13, -HZ + 0.195); earth.scale.z = 0.06; earth.rotation.set(0, 0, 0.2);
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), std('#ffffff', 0.05, 0, { transparent: true, opacity: 0.07, depthWrite: false })); glint.position.set(wx, wy, -HZ + 0.21);

    // the air meter
    add(back, box(1.24, 0.92, 0.12, 0.05), grey, { x: METER.x, y: METER.y, z: -HZ + 0.09 }); add(back, box(1.12, 0.78, 0.05, 0.03), dark, { x: METER.x, y: METER.y, z: -HZ + 0.14 });
    add(back, box(0.5, 0.05, 0.2, 0.02), grey, { x: METER.x, y: METER.y - 0.5, z: -HZ + 0.13 });
    this.lamp = std('#5b3a12', 0.35, 0, { emissive: '#ff9a2c', emissiveIntensity: 0 });
    const beacon = add(back, capsule(0.055, 0.12), this.lamp, { x: METER.x, y: METER.y + 0.57, z: -HZ + 0.16, rz: Math.PI / 2, cast: false });
    this.meter = this.screen(640, 448); const glass = add(back, new THREE.PlaneGeometry(1.04, 0.728), new THREE.MeshBasicMaterial({ map: this.meter.map, toneMapped: false }), { x: METER.x, y: METER.y, z: METER.z + 0.012, cast: false });
    this.amber = glow('#ff9a3c', 1); const aura = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.1), this.amber); aura.position.set(METER.x, METER.y + 0.57, -HZ + 0.24);

    // the test bench
    const b = BENCH, bench = group(back);
    add(bench, box(b.wide, 0.07, b.deep, 0.025), std('#dadde0', 0.36, 0.1), { x: b.x, y: b.y - 0.035, z: b.z });
    add(bench, box(b.wide - 0.06, 0.05, 0.02, 0.008), orange, { x: b.x, y: b.y - 0.1, z: b.z + b.deep / 2 - 0.03 });
    for (let i = 0; i < 4; i++) { const x = b.x - 1.44 + i * 0.96; add(bench, box(0.93, 0.68, 0.56, 0.03), white, { x, y: 0.46, z: b.z - 0.04 }); add(bench, box(0.34, 0.035, 0.035, 0.012), metal, { x, y: 0.68, z: b.z + 0.265 }); }
    add(bench, box(b.wide - 0.2, 0.12, 0.5, 0.02), dark, { x: b.x, y: 0.07, z: b.z - 0.05 });
    add(bench, box(b.wide - 0.1, 0.02, 0.025, 0.008), cool, { x: b.x, y: b.y - 0.14, z: b.z + b.deep / 2 - 0.05, cast: false });
    const lit = canvasTexture(256, 64, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#f6faff'); k.addColorStop(1, '#a9bdd2'); g.fillStyle = k; g.fillRect(0, 0, w, h); });
    add(bench, box(3.1, 0.7, 0.04, 0.02), grey, { x: 0.35, y: 1.4, z: -2.87 }); add(bench, new THREE.PlaneGeometry(3, 0.6), new THREE.MeshBasicMaterial({ map: lit, color: '#c3ccd6' }), { x: 0.35, y: 1.41, z: -2.845, cast: false });

    // the pump: a box with a round window, and a wheel that turns behind it
    const pump = group(bench, -1.45, b.y, -2.62);
    add(pump, box(0.62, 0.56, 0.46, 0.06), std('#c4702f', 0.5, 0.15), { y: 0.3 }); add(pump, cyl(0.17, 0.05, 36), dark, { x: 0, y: 0.36, z: 0.225, rx: Math.PI / 2 }); add(pump, ring(0.17, 0.018), metal, { y: 0.36, z: 0.25 });
    for (let i = 0; i < 4; i++) add(pump, box(0.36, 0.014, 0.012, 0.004), dark, { y: 0.61 - i * 0.03, z: 0.215 - i * 0.002, cast: false });
    const word = this.label('AIR PUMP', 256, 48, 30); add(pump, new THREE.PlaneGeometry(0.3, 0.056), word, { x: 0.06, y: 0.12, z: 0.232, cast: false });
    add(pump, cyl(0.04, 0.09, 16), metal, { x: -0.17, y: 0.11, z: 0.25, rx: Math.PI / 2 });
    add(pump, box(0.05, 0.05, 0.1, 0.01), metal, { x: 0.13, y: 0.29, z: 0.27 }); add(pump, new THREE.TorusGeometry(0.05, 0.011, 8, 20, Math.PI * 1.2), metal, { x: 0.13, y: 0.3, z: 0.33, rz: Math.PI * 0.9 });
    this.rotor = group(back, -1.45, b.y + 0.36, -2.36);
    for (let i = 0; i < 6; i++) add(this.rotor, box(0.045, 0.13, 0.012, 0.004), metal, { x: -Math.sin((i * Math.PI) / 3) * 0.075, y: Math.cos((i * Math.PI) / 3) * 0.075, rz: (i * Math.PI) / 3 + 0.35, cast: false });
    add(this.rotor, cyl(0.03, 0.02, 16), orange, { rx: Math.PI / 2, cast: false });

    /* ---- the three jars */
    const rig = (this.rig = group(back)), moving: THREE.Object3D[] = [this.rotor, glass, beacon, rig];
    const clear = std('#eaf4ff', 0.04, 0, { transparent: true, opacity: 0.17, depthWrite: false, envMapIntensity: 2.4 }), water = std('#cfe3f2', 0.08, 0, { transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 1.6 }), tube = std('#f3f8ff', 0.1, 0, { transparent: true, opacity: 0.6 });
    for (const j of JARS) {
      const x = JAR_X[j.id];
      add(bench, box(0.84, 0.18, 0.56, 0.035), white, { x, y: 1.01, z: -2.49 }); add(bench, cyl(0.175, 0.02, 36), dark, { x, y: 1.105, z: JAR_Z, cast: false });
      add(rig, cyl(0.155, 0.05, 36), metal, { x, y: JAR_Y + 0.535, z: JAR_Z }); add(rig, cyl(0.1, 0.05, 28), orange, { x, y: JAR_Y + 0.58, z: JAR_Z });
      // the air comes up behind the jar, goes down the inner tube, and leaves through the bent pipe on the right
      const pipe = (pts: number[][], r: number, m: THREE.Material) => add(rig, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, y, z]) => new THREE.Vector3(x + a, y, z)), false, 'centripetal'), 24, r, 10), m, { cast: false });
      pipe([[-0.25, 1.09, -2.6], [-0.25, 1.6, -2.6], [-0.2, 1.74, -2.57], [-0.05, 1.77, -2.52], [-0.02, 1.7, JAR_Z], [-0.02, 1.62, JAR_Z]], 0.014, metal);
      pipe([[0.05, 1.68, JAR_Z], [0.07, 1.76, -2.51], [0.2, 1.74, -2.56], [0.25, 1.6, -2.6], [0.25, 1.09, -2.6]], 0.014, metal);
      const inner = add(back, cyl(0.013, 0.5, 12), tube, { x: x - 0.02, y: JAR_Y + 0.29, z: JAR_Z, cast: false });
      const liquid = add(back, cyl(0.137, 0.36, 36), water, { x, y: JAR_Y + 0.19, z: JAR_Z, cast: false }); liquid.renderOrder = 2;
      const milk = new THREE.Mesh(cyl(0.139, 0.362, 36), std('#e9ebe8', 0.75, 0, { transparent: true, opacity: 0, depthWrite: false })); milk.position.copy(liquid.position); milk.renderOrder = 3; milk.visible = false; back.add(milk);
      const hull = add(back, new THREE.CylinderGeometry(0.15, 0.15, 0.52, 40, 1, true), clear, { x, y: JAR_Y + 0.265, z: JAR_Z, cast: false }); hull.renderOrder = 5;
      const paper = canvasTexture(384, 160, (g, w, h) => { g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#22314f'; g.fillRect(0, 0, w, 10); g.textAlign = 'center'; g.font = '800 74px system-ui'; g.fillText(j.kind, w / 2, 84); g.font = '600 27px system-ui'; g.fillText(j.name, w / 2, 130, w - 24); });
      const tag = add(back, new THREE.CylinderGeometry(0.1525, 0.1525, 0.125, 24, 1, true, -0.98, 1.96), std('#ffffff', 0.8, 0, { map: paper }), { x, y: JAR_Y + 0.44, z: JAR_Z, cast: false }); tag.renderOrder = 6;
      // the port for the hose, and the two numbers
      const p = portOf(j.id), light = std('#c9ced6', 0.4, 0.3, { emissive: '#ffc94a', emissiveIntensity: 0 });
      add(bench, cyl(0.062, 0.03, 28), dark, { x: p.x, y: p.y, z: p.z - 0.005, rx: Math.PI / 2 }); const eyelet = add(back, new THREE.TorusGeometry(0.064, 0.011, 6, 24), light, { x: p.x, y: p.y, z: p.z + 0.012, cast: false });
      const screen = this.screen(384, 128), face = add(back, new THREE.PlaneGeometry(0.42, 0.14), new THREE.MeshBasicMaterial({ map: screen.map, toneMapped: false }), { x: x + 0.13, y: p.y, z: -2.201, cast: false });
      add(bench, box(0.45, 0.165, 0.012, 0.005), dark, { x: x + 0.13, y: p.y, z: -2.212, cast: false });
      this.jars[j.id] = { milk, cloud: 0, ring: light, screen }; moving.push(inner, liquid, milk, hull, tag, eyelet, face); this.closed.push(inner, liquid, hull, tag);
      this.show(j.id, null);
    }

    // three open beakers for the litmus test, and the papers that were used: they lie beside their beaker
    this.open.visible = false;
    JARS.forEach((_, i) => {
      const at = beakerAt(i), o = this.open;
      const w = add(o, cyl(0.106, 0.13, 32), water, { x: at.x, y: at.y + 0.066, z: at.z, cast: false }); w.renderOrder = 2;
      const h = add(o, new THREE.CylinderGeometry(0.114, 0.114, 0.24, 36, 1, true), clear, { x: at.x, y: at.y + 0.12, z: at.z, cast: false }); h.renderOrder = 5;
      add(o, ring(0.114, 0.005), tube, { x: at.x, y: at.y + 0.24, z: at.z, rx: Math.PI / 2, cast: false });
      const lay = (p: Paper, dx: number) => { const t = this.strip(o); t.g.position.set(at.x + dx, 1.107, at.z + 0.02); t.g.rotation.set(-Math.PI / 2, 0, 0); t.g.visible = false; this.ink(t, p, p); return t; };
      this.strips.push({ red: lay('red', 0.21), blue: lay('blue', 0.3) });
    });

    // the rack under the air meter, with the three filters
    const q = SHELF[1].x, shelf = group(back);
    add(shelf, box(1.36, 0.74, 0.3, 0.03), white, { x: q, y: 0.4, z: -2.83 }); add(shelf, box(1.4, 0.035, 0.34, 0.012), metal, { x: q, y: 0.782, z: -2.82 }); add(shelf, box(1.36, 0.04, 0.02, 0.008), orange, { x: q, y: 0.72, z: -2.672 });
    for (const x of [-0.69, 0.69]) add(shelf, box(0.03, 0.34, 0.26, 0.01), metal, { x: q + x, y: 0.96, z: -2.83 });
    add(shelf, new THREE.PlaneGeometry(0.62, 0.116), this.label('FILTERS', 256, 48, 32), { x: q, y: 0.55, z: -2.678, cast: false });
    const mesh = canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#4a515d'; g.fillRect(0, 0, w, h); g.fillStyle = '#c3c9d1'; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc(x * 8 + (y % 2 ? 6 : 2), y * 8 + 4, 2.5, 0, 7); g.fill(); } }), grain = std('#ffffff', 0.8, 0, { map: mesh });
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Group(), grip = std('#d9762b', 0.5, 0.1, { emissive: '#ffc94a', emissiveIntensity: 0 }), face = this.screen(320, 170);
      add(f, box(0.36, 0.36, 0.26, 0.03), white, { y: 0.09, z: -0.19 }); add(f, box(0.37, 0.03, 0.27, 0.01), dark, { y: 0.255, z: -0.19 }); add(f, box(0.37, 0.03, 0.27, 0.01), dark, { y: -0.075, z: -0.19 });
      add(f, new THREE.PlaneGeometry(0.32, 0.085), grain, { y: -0.012, z: -0.058, cast: false }); add(f, new THREE.PlaneGeometry(0.28, 0.2), grain, { y: 0.275, z: -0.19, rx: -Math.PI / 2, cast: false });
      const name = add(f, new THREE.PlaneGeometry(0.32, 0.17), new THREE.MeshBasicMaterial({ map: face.map, toneMapped: false }), { y: 0.145, z: -0.057, cast: false });
      add(f, box(0.17, 0.026, 0.026, 0.011), grip, {}); for (const x of [-0.075, 0.075]) add(f, box(0.022, 0.024, 0.07, 0.008), grip, { x, z: -0.032 });
      join(f, [name]); f.position.copy(SHELF[i]); s.add(f); this.filters.push({ g: f, face, grip });
    }

    this.empty = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), glow('#ffc94a', 1.5)); this.empty.rotation.x = -Math.PI / 2; this.empty.visible = false; s.add(this.empty);

    // the air cleaner: it has power, but nothing in its filter slot
    const c = group(back, 3.15, 0, -2.55);
    add(c, box(1.1, 2.1, 0.78, 0.06), white, { y: 1.06 }); add(c, box(0.94, 0.08, 0.7, 0.02), dark, { y: 0.03 }); add(c, box(0.84, 0.66, 0.03, 0.02), grey, { y: 1.02, z: 0.385 }); add(c, box(0.42, 0.42, 0.02, 0.01), std('#07090d', 1, 0), { y: 1.02, z: 0.398, cast: false });
    for (const y of [0.74, 1.3]) add(c, box(0.76, 0.025, 0.05, 0.008), metal, { y, z: 0.41 });
    // the fan behind its round grille, and the switch with its light
    add(c, cyl(0.225, 0.03, 40), dark, { y: 0.4, z: 0.38, rx: Math.PI / 2, cast: false }); add(c, ring(0.225, 0.016), metal, { y: 0.4, z: 0.4 }); for (const a of [0, 1, 2, 3]) add(c, box(0.45, 0.01, 0.01, 0.004), metal, { y: 0.4, z: 0.428, rz: (a * Math.PI) / 4, cast: false });
    this.blades = group(back, 3.15, 0.4, -2.14); for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; add(this.blades, box(0.085, 0.17, 0.008, 0.003), grey, { x: -Math.sin(a) * 0.115, y: Math.cos(a) * 0.115, rz: a + 0.3, cast: false }); } add(this.blades, cyl(0.045, 0.02, 20), orange, { rx: Math.PI / 2, cast: false });
    this.led = std('#39424f', 0.4, 0, { emissive: '#45e0a4', emissiveIntensity: 0 });
    add(c, cyl(0.062, 0.03, 28), dark, { x: SWITCH.x - 3.15, y: SWITCH.y, z: 0.4, rx: Math.PI / 2 }); const lamp2 = add(back, new THREE.TorusGeometry(0.058, 0.01, 6, 24), this.led, { x: SWITCH.x, y: SWITCH.y, z: -2.13, cast: false }); add(c, cyl(0.04, 0.03, 24), orange, { x: SWITCH.x - 3.15, y: SWITCH.y, z: 0.42, rx: Math.PI / 2 });
    add(c, new THREE.PlaneGeometry(0.17, 0.045), this.label('FAN', 128, 34, 24), { x: SWITCH.x - 3.15, y: SWITCH.y - 0.1, z: 0.394, cast: false });
    add(c, cyl(0.12, 0.9, 20), metal, { y: 2.5, z: -0.1 }); add(c, box(0.86, 0.32, 0.03, 0.02), dark, { y: 1.72, z: 0.385 });
    this.sign = this.screen(512, 180);
    const plate = add(back, new THREE.PlaneGeometry(0.8, 0.28), new THREE.MeshBasicMaterial({ map: this.sign.map, toneMapped: false }), { x: 3.15, y: 1.72, z: -2.145, cast: false }); moving.push(plate, lamp2, this.blades);
    join(rig, []); join(this.blades, []); join(back, moving); back.add(view, earth, glint, aura, this.open);
    this.paper = this.strip(s); this.paper.g.visible = false;

    /* ---- the left wall: the door of the crew cabin. The crew are asleep and are never seen */
    const left = this.wall((p) => p.x < -HX + 0.05), dz = -0.7;
    this.padded(left, HZ * 2, pad, dark, (z, y, g) => { g.position.set(-HX, y, z); g.rotation.y = Math.PI / 2; });
    add(left, box(0.12, 2.3, 1.24, 0.05), grey, { x: -HX + 0.1, y: 1.15, z: dz }); add(left, box(0.1, 2.1, 1.02, 0.05), std('#dcdfe2', 0.45, 0.15), { x: -HX + 0.14, y: 1.09, z: dz });
    add(left, ring(0.2, 0.03), metal, { x: -HX + 0.2, y: 1.6, z: dz, ry: Math.PI / 2 }); add(left, box(0.05, 0.26, 0.05, 0.02), metal, { x: -HX + 0.23, y: 1.05, z: dz + 0.36 });
    const night = add(left, new THREE.CircleGeometry(0.195, 32), new THREE.MeshBasicMaterial({ color: '#4b3a5e' }), { x: -HX + 0.196, y: 1.6, z: dz, ry: Math.PI / 2, cast: false });
    const sleep = canvasTexture(512, 176, (g, w, h) => { g.fillStyle = '#101a33'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd574'; g.textAlign = 'center'; g.font = '700 52px system-ui'; g.fillText('CREW CABIN', w / 2, 72); g.fillStyle = '#cfe0f7'; g.font = '600 42px system-ui'; g.fillText('2 asleep · quiet please', w / 2, 134); });
    const board = add(left, new THREE.PlaneGeometry(0.86, 0.295), new THREE.MeshBasicMaterial({ map: sleep, toneMapped: false }), { x: -HX + 0.075, y: 2.52, z: dz, ry: Math.PI / 2, cast: false });
    // lockers and cargo bags at the front of this wall
    for (let i = 0; i < 2; i++) { add(left, box(0.5, 1.9, 0.86, 0.05), white, { x: -HX + 0.3, y: 0.98, z: 1.1 + i * 0.92 }); add(left, box(0.03, 0.3, 0.03, 0.01), metal, { x: -HX + 0.57, y: 1.1, z: 1.4 + i * 0.92 - 0.6 * i }); }
    join(left, [night, board]);

    /* ---- the right wall: lockers, bags and a hatch wheel */
    const right = this.wall((p) => p.x > HX - 0.05);
    this.padded(right, HZ * 2, pad, dark, (z, y, g) => { g.position.set(HX, y, z); g.rotation.y = -Math.PI / 2; });
    for (let i = 0; i < 4; i++) { const z = -1.35 + i * 0.95; add(right, box(0.5, 0.86, 0.88, 0.05), i % 2 ? grey : white, { x: HX - 0.3, y: 0.47, z }); add(right, box(0.03, 0.03, 0.3, 0.01), metal, { x: HX - 0.57, y: 0.72, z }); add(right, box(0.46, 0.4 + (i % 2) * 0.1, 0.78, 0.14), i % 2 ? std('#e2ddd0', 0.9, 0) : gold, { x: HX - 0.32, y: 1.14 + (i % 2) * 0.05, z }); add(right, box(0.48, 0.03, 0.05, 0.01), orange, { x: HX - 0.32, y: 1.35 + (i % 2) * 0.1, z }); }
    join(right, []);

    /* ---- the wall behind the student (the way in), and the ceiling */
    const front = this.wall((p) => p.z > HZ - 0.05);
    this.padded(front, HX * 2, pad, dark, (x, y, g) => { g.position.set(x, y, HZ); g.rotation.y = Math.PI; });
    add(front, box(1.5, 2.4, 0.14, 0.08), grey, { y: 1.2, z: HZ - 0.1 }); add(front, box(1.2, 2.14, 0.14, 0.06), metal, { y: 1.1, z: HZ - 0.13 }); add(front, ring(0.22, 0.024), orange, { y: 1.25, z: HZ - 0.24 }); for (const a of [0, 1]) add(front, box(0.44, 0.03, 0.03, 0.01), orange, { y: 1.25, z: HZ - 0.24, rz: a * Math.PI / 2 });
    join(front, []);
    const roof = this.wall((p) => p.y > TOP - 0.06);
    add(roof, box(HX * 2, 0.08, HZ * 2, 0.02), white, { y: TOP + 0.04, cast: false }); for (const z of [-1.5, 1.2]) { add(roof, box(5.6, 0.05, 0.34, 0.02), grey, { y: TOP - 0.02, z, cast: false }); add(roof, box(5.3, 0.03, 0.2, 0.01), strip, { y: TOP - 0.045, z, cast: false }); }
    join(roof, []);

    /* ---- light: one lamp gives the shadows, the rest is soft */
    s.add(new THREE.HemisphereLight('#eef4ff', '#5a5f69', 1.05));
    const sun = new THREE.DirectionalLight('#fff4e2', 1.5); sun.position.set(1.8, 6, 3.4); sun.target.position.set(0, 0, -1.2); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 512 : 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4.5, bottom: -4.5, near: 0.5, far: 12 }); s.add(sun, sun.target);
    for (const g of [roof, left, right, front]) g.traverse((o) => { o.castShadow = false; });
    this.shaded(pad);

    // the hose and its end
    this.hose = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(new THREE.BufferGeometry(), std('#5f86a6', 0.5, 0.1)); this.hose.castShadow = true; this.hose.frustumCulled = false; s.add(this.hose);
    const n = this.nozzle; add(n, cyl(0.02, 0.07, 16), metal, { z: -0.015, rx: Math.PI / 2 }); add(n, cyl(0.036, 0.035, 20), orange, { z: 0.035, rx: Math.PI / 2 }); add(n, cyl(0.03, 0.11, 18), dark, { z: 0.105, rx: Math.PI / 2 }); for (let i = 0; i < 4; i++) add(n, ring(0.031, 0.004), dark, { z: 0.07 + i * 0.022, cast: false }); add(n, cyl(0.026, 0.05, 16), metal, { z: 0.175, rx: Math.PI / 2 });
    join(n, []); n.rotation.order = 'YXZ'; s.add(n);

    this.foam = new THREE.InstancedMesh(ball(1, 7), std('#ffffff', 0.12, 0, { envMapIntensity: 2.2, transparent: true, opacity: 0.72, depthWrite: false }), 32); this.foam.frustumCulled = false; this.foam.renderOrder = 1; this.foam.count = 0; s.add(this.foam);
    for (let i = 0; i < 32; i++) this.bubbles.push({ x: 0, z: 0, y: 2, v: 0, s: 0, t: Math.random() * 1.2 });

    // what the astronaut and the eye cannot pass
    this.blocks.push({ x: q, z: -2.83, hx: 0.7, hz: 0.17 }, { x: b.x, z: b.z, hx: b.wide / 2, hz: b.deep / 2 }, { x: 3.15, z: -2.55, hx: 0.58, hz: 0.44 }, { x: -HX + 0.3, z: 1.56, hx: 0.28, hz: 0.92 }, { x: HX - 0.3, z: 0.59, hx: 0.28, hz: 2.41 });
    this.solids.box(0, 1.5, -HZ - 0.4, 12, 6, 1); this.solids.box(b.x, 0.75, b.z, b.wide, 1.5, b.deep); this.solids.box(3.15, 1.1, -2.55, 1.2, 2.2, 0.9); this.solids.box(0, -0.5, 0, 14, 1.1, 14); this.solids.box(q, 0.6, -2.83, 1.4, 1.2, 0.4);
  }

  private wall(hide: (p: THREE.Vector3) => boolean): THREE.Group { const g = group(this.scene); this.walls.push({ g, hide }); return g; }
  /** White padded panels with dark gaps. `put` stands one panel on its wall: along it, how high. */
  private padded(g: THREE.Group, len: number, soft: THREE.Material, dark: THREE.Material, put: (along: number, y: number, p: THREE.Group) => void): void {
    const n = Math.round(len), w = len / n, h = TOP / 3, behind = group(g); put(0, TOP / 2, behind); add(behind, box(len, TOP, 0.06, 0.01), dark, { z: -0.03, cast: false });
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const p = group(g); put((i + 0.5) * w - len / 2, (k + 0.5) * h, p); { const b = box(w - 0.035, h - 0.035, 0.09, 0.042); b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.attributes.position.count * 3), 3)); add(p, b, soft, { cast: false }); } }
  }
  /** The panels are a little darker near the floor, the ceiling and the corners, as in a real room. */
  private shaded(mat: THREE.Material): void {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.material !== mat) return;
      o.castShadow = false;
      const p = (o.geometry as THREE.BufferGeometry).attributes.position, c = (o.geometry as THREE.BufferGeometry).attributes.color;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), side = Math.min(HX - Math.abs(x), 9) + Math.min(HZ - Math.abs(z), 9), k = (0.62 + 0.38 * smooth(y / 1.3)) * (0.86 + 0.14 * smooth((TOP - y) / 0.5)) * (0.74 + 0.26 * smooth(side / 1.1)); c.setXYZ(i, k * 0.985, k * 0.995, k); }
    });
  }
  private label(text: string, w: number, h: number, size: number): THREE.Material { const map = canvasTexture(w, h, (g) => { g.fillStyle = '#161c29'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd574'; g.textAlign = 'center'; g.font = `700 ${size}px system-ui`; g.fillText(text, w / 2, h / 2 + size * 0.36); }); return new THREE.MeshBasicMaterial({ map, toneMapped: false }); }
  private screen(w: number, h: number): Screen { let g!: CanvasRenderingContext2D; const map = canvasTexture(w, h, (c) => { g = c; }); return { map, g, was: '' }; }

  /** One litmus paper: the lower end is the one that goes into the liquid. */
  private strip(parent: THREE.Object3D): Strip {
    const g = group(parent), top = std('#ffffff', 0.9, 0), end = std('#ffffff', 0.9, 0);
    add(g, box(0.036, 0.14, 0.004, 0.001), top, { y: 0.06, cast: false }); add(g, box(0.036, 0.12, 0.004, 0.001), end, { y: -0.07, cast: false });
    return { g, top, end };
  }
  ink(t: Strip, top: Paper, end: Paper): void { t.top.color.set(INK[top]); t.end.color.set(INK[end]); }

  /** The floor is flat. */
  height(): number { return 0; }
  /** The body stays in the room and outside the furniture. True = a hard knock. */
  collide(pos: THREE.Vector3, vel: THREE.Vector3): boolean {
    const r = 0.34; let hit = false;
    const stop = (nx: number, nz: number) => { const into = vel.x * nx + vel.z * nz; if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; if (into < -0.8) hit = true; } };
    for (const b of this.solid) {
      const dx = pos.x - b.x, dz = pos.z - b.z, ox = b.hx + r - Math.abs(dx), oz = b.hz + r - Math.abs(dz);
      if (ox <= 0 || oz <= 0) continue;
      if (ox < oz) { const n = Math.sign(dx) || 1; pos.x += n * ox; stop(n, 0); } else { const n = Math.sign(dz) || 1; pos.z += n * oz; stop(0, n); }
    }
    const x = clamp(pos.x, -HX + r + 0.08, HX - r - 0.08), z = clamp(pos.z, -HZ + r + 0.12, HZ - r - 0.1);
    if (x !== pos.x) { stop(Math.sign(x - pos.x), 0); pos.x = x; } if (z !== pos.z) { stop(0, Math.sign(z - pos.z)); pos.z = z; }
    return hit;
  }

  /** Backpack, shoulders and a carried filter stay outside the furniture too: the feet give way softly while he turns. */
  settle(pos: THREE.Vector3, way: number, load: boolean, dt: number): void {
    const c = Math.cos(way), s = Math.sin(way), most = 1.6 * dt; let px = 0, pz = 0;
    const far = (n: number, was: number) => (Math.abs(n) > Math.abs(was) ? n : was);
    PARTS.forEach(([X, Z, r], i) => {
      if (i === 3 && !load) return;
      const x = pos.x + X * c + Z * s, z = pos.z - X * s + Z * c;
      for (const b of this.near) {
        if (Math.abs(x - b.x) >= b.hx + r || Math.abs(z - b.z) >= b.hz + r) continue;
        // back to the side where he stands, never through to the other side
        const nx = Math.sign(pos.x - b.x) || 1, nz = Math.sign(pos.z - b.z) || 1, ox = Math.abs(pos.x - b.x) > b.hx ? b.hx + r - nx * (x - b.x) : 9, oz = Math.abs(pos.z - b.z) > b.hz ? b.hz + r - nz * (z - b.z) : 9;
        if (ox < oz) px = far(nx * ox, px); else if (oz < 9) pz = far(nz * oz, pz);
      }
      if (X && i < 3) return;
      px = far(clamp(x, -HX + 0.06 + r, HX - 0.06 - r) - x, px); pz = far(clamp(z, -HZ + 0.06 + r, HZ - 0.06 - r) - z, pz);
    });
    pos.x += clamp(px, -most, most); pos.z += clamp(pz, -most, most);
  }

  /* ---------------------------------------------------------------- what changes */

  /** Everything as it was before the first test. */
  reset(): void { for (const j of JARS) { this.jars[j.id].cloud = 0; this.show(j.id, null); } this.bubbling = null; this.beakers(false); this.blowing(false); this.paper.g.visible = false; }
  /** The three jars go, and three open beakers with the samples stand there, or the other way round. */
  beakers(on: boolean): void {
    this.open.visible = on; this.rig.visible = !on; for (const o of this.closed) o.visible = !on;
    for (const t of this.strips) t.red.g.visible = t.blue.g.visible = false;
    JARS.forEach((j, i) => {
      const q = this.jars[j.id]; if (on) q.cloud = 0;
      if (!on) { q.screen.was = ''; this.show(j.id, null); return; }
      const g = q.screen.g; q.screen.was = 'beaker'; g.fillStyle = '#07101c'; g.fillRect(0, 0, 384, 128); g.textAlign = 'center'; g.fillStyle = '#ffd574'; g.font = '800 66px system-ui'; g.fillText(`Beaker ${LETTERS[i]}`, 192, 87); q.screen.map.needsUpdate = true;
    });
  }
  /** A used litmus paper lies beside its beaker. */
  used(i: number, p: Paper, to: Paper): void { const t = this.strips[i][p]; this.ink(t, p, to); t.g.visible = true; }
  /** What stands on a filter: the name of the chemical, or only a letter. */
  tag(i: number, text: string): void {
    const f = this.filters[i].face; if (f.was === text) return; f.was = text;
    const g = f.g, w = text.split(' '), one = text.length === 1; g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 320, 170); g.fillStyle = '#22314f'; g.fillRect(0, 0, 320, 12); g.textAlign = 'center';
    g.font = `800 ${one ? 140 : 58}px system-ui`; if (one) g.fillText(text, 160, 142); else w.forEach((t, k) => g.fillText(t, 160, 78 + k * 62, 296));
    f.map.needsUpdate = true;
  }
  /** The light on the handle of a filter: 0 = off. */
  lit(i: number, k: number): void { this.filters[i].grip.emissiveIntensity = k; }
  /** Lights up the empty place of filter `i`, or none. */
  gap(i: number | null, k = 1): void { this.empty.visible = i !== null; if (i !== null) { this.empty.position.set(SHELF[i].x, 0.806, SHELF[i].z - 0.2); this.empty.material.opacity = k; } }
  /** The screen of the air cleaner. */
  notice(text: string, colour: string): void {
    const m = this.sign, key = text + colour; if (m.was === key) return; m.was = key;
    const g = m.g; g.fillStyle = '#0b1220'; g.fillRect(0, 0, 512, 180); g.textAlign = 'center'; g.fillStyle = '#cfe0f7'; g.font = '700 40px system-ui'; g.fillText('AIR CLEANER', 256, 58); g.fillStyle = colour; g.font = '700 50px system-ui'; g.fillText(text, 256, 134, 488); m.map.needsUpdate = true;
  }
  /** The fan of the air cleaner. */
  blowing(on: boolean): void { this.fan = on; }
  /** Bubbles in one jar, or in none. */
  blow(j: JarId | null): void { this.bubbling = j; }
  /** 0 = clear, 1 = milky. */
  cloud(j: JarId, k: number): void { this.jars[j].cloud = k; }
  /** The small screen under a jar: the air that goes in, the air that comes out. */
  show(j: JarId, t: { into: number; out: number | null } | null): void {
    const s = this.jars[j].screen, key = t ? `${pct(t.into)}${t.out === null ? '' : pct(t.out)}` : '-';
    if (key === s.was) return; s.was = key;
    const g = s.g; g.fillStyle = '#07101c'; g.fillRect(0, 0, 384, 128); g.textAlign = 'center';
    [['CO₂ IN', t ? pct(t.into) : '–', '#ffd574'], ['CO₂ OUT', t && t.out !== null ? pct(t.out) : '–', '#8fd8ff']].forEach(([name, n, c], i) => { const x = 98 + i * 188; g.fillStyle = '#9fb4d6'; g.font = '600 27px system-ui'; g.fillText(name, x, 38); g.fillStyle = c; g.font = '700 56px system-ui'; g.fillText(n, x, 101); });
    s.map.needsUpdate = true;
  }
  /** The big screen: what the air of the cabin holds now. */
  gauge(co2: number, way: 'up' | 'down' | 'usual' = 'up'): void {
    const m = this.meter, key = pct(co2) + way; if (key === m.was) return; m.was = key;
    const g = m.g, w = 640, x0 = 54, x1 = w - 54, at = (v: number) => x0 + ((x1 - x0) * v) / 2;
    g.fillStyle = '#07101c'; g.fillRect(0, 0, w, 448); g.textAlign = 'left'; g.fillStyle = '#9fb4d6'; g.font = '700 34px system-ui'; g.fillText('AIR METER', x0, 62); g.textAlign = 'right'; g.fillStyle = way === 'up' ? '#ffb13b' : '#45e0a4'; g.fillText(way === 'up' ? '▲ RISING' : way === 'down' ? '▼ FALLING' : '● USUAL', x1, 62);
    g.textAlign = 'left'; g.fillStyle = '#ffffff'; g.font = '800 138px system-ui'; g.fillText(pct(co2), x0 - 6, 216); g.fillStyle = '#9fb4d6'; g.font = '600 36px system-ui'; g.fillText('carbon dioxide (CO₂)', x0, 268);
    g.fillStyle = '#1d2a40'; g.fillRect(x0, 312, x1 - x0, 34); const k = g.createLinearGradient(at(USUAL), 0, at(1.6), 0); k.addColorStop(0, '#45e0a4'); k.addColorStop(0.35, '#ffc94a'); k.addColorStop(1, '#ff7a4d'); g.fillStyle = k; g.fillRect(x0, 312, at(co2) - x0, 34);
    g.fillStyle = '#ffffff'; g.fillRect(at(USUAL) - 3, 300, 6, 58); g.textAlign = 'center'; g.font = '600 30px system-ui'; g.fillText(`usual ${pct(USUAL)}`, at(USUAL), 396);
    m.map.needsUpdate = true;
  }
  /** The light round a port: 0 = off. */
  mark(j: JarId, k: number, good = false): void { const r = this.jars[j].ring; r.emissive.set(good ? '#7ff0c8' : '#ffc94a'); r.emissiveIntensity = k; }

  /** the hose as it lies now, and as it wants to lie: it follows a little late, like a real one */
  private readonly line: THREE.Vector3[] = Array.from({ length: LINKS }, () => new THREE.Vector3());
  /** round which side of the boots it goes, and how long it still slides under them to the other side */
  private side = 0;
  private slide = 0;
  /** The hose from the pump to its end. In the glove (`body` = who holds it) it hangs down beside the right leg and lies on the
   *  floor round the boots; else it hangs close to the bench. It never goes through the astronaut. dt 0 = at once. */
  lay(dt: number, body: { x: number; z: number; way: number } | null, plugged: JarId | null = null): void {
    if (plugged) { const x = portOf(plugged).x; this.plug.x = x; this.along.x = (x + PUMP_OUT.x) / 2; this.along.hx = Math.abs(x - PUMP_OUT.x) / 2; }
    this.solid = plugged ? [...this.blocks, this.loop, this.plug] : [...this.blocks, this.loop]; this.near = plugged ? [...this.solid, this.along] : this.solid;
    const p = PUMP_OUT, h = this.nozzle.localToWorld(new THREE.Vector3(0, 0, 0.19)), out = this.nozzle.localToWorld(new THREE.Vector3(0, 0, plugged ? 0.21 : 0.28)), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const c = body ? Math.cos(body.way) : 1, s = body ? Math.sin(body.way) : 0, by = (X: number, y: number, Z: number) => V(body!.x + X * c + Z * s, y, body!.z - X * s + Z * c), pts = [p.clone(), V(p.x, p.y - 0.01, p.z + 0.1)];
    this.slide = Math.max(0, this.slide - dt);
    if (body) {
      const foot = V(p.x + 0.06, LOW, p.z + 0.24), end = by(-0.5, LOW, 0.28);
      pts.push(V(p.x + 0.03, 0.5, p.z + 0.16), foot, ...this.round(foot, end, body), end, by(-0.47, 0.36, 0.33), by(-0.42, 0.7, 0.37));
    } else {
      this.side = 0;
      const d = Math.abs(h.x - p.x), sag = clamp((3.3 - d) * 0.24, 0.1, 0.66);
      for (const k of [0.25, 0.5, 0.75]) pts.push(V(p.x + (out.x - p.x) * k, Math.max(0.05, p.y + (out.y - p.y) * k - sag * Math.sin(k * Math.PI)), BENCH_FRONT + 0.075));
    }
    out.y -= plugged ? 0.035 : 0.02; pts.push(out, h);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); curve.arcLengthDivisions = 90;
    let moved = dt ? 0 : 1;
    curve.getSpacedPoints(LINKS - 1).forEach((q, i) => {
      const n = this.line[i], x = n.x, y = n.y, z = n.z, tight = 1 - smooth(Math.min(i, LINKS - 1 - i) / 6);
      n.lerp(q, dt ? tight + (1 - tight) * (1 - Math.exp(-11 * dt)) : 1);
      if (i > 2 && i < LINKS - 1) { n.y = Math.max(n.y, LOW); if (body) this.clear(n, body, c, s); if (n.y < 0.85) this.beside(n); }
      moved = Math.max(moved, Math.abs(n.x - x) + Math.abs(n.y - y) + Math.abs(n.z - z));
    });
    if (moved < 0.0006) return;
    this.hose.geometry.dispose(); this.hose.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(this.line, false, 'centripetal'), 56, 0.022, 7);
  }
  /** The shortest way on the floor from `a` to `b` round the boots. It keeps its side until the other one is clearly shorter. */
  private round(a: THREE.Vector3, b: THREE.Vector3, o: { x: number; z: number }): THREE.Vector3[] {
    const ra = Math.hypot(a.x - o.x, a.z - o.z), rb = Math.hypot(b.x - o.x, b.z - o.z), r = Math.min(0.42, ra - 0.01, rb - 0.01), ta = Math.atan2(a.z - o.z, a.x - o.x), tb = Math.atan2(b.z - o.z, b.x - o.x);
    const ka = Math.acos(clamp(r / ra, 0, 1)), kb = Math.acos(clamp(r / rb, 0, 1)), turn = (d: number) => (((tb - ta) * d) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), arc = (d: number) => Math.max(0, turn(d) - ka - kb);
    if (!this.side) this.side = arc(1) <= arc(-1) ? 1 : -1;
    else if ((arc(this.side) - arc(-this.side)) * r > 0.4) { this.side = -this.side; this.slide = 0.5; }
    const d = this.side, w = arc(d), out: THREE.Vector3[] = [];
    if (w > 0) for (let i = 0, n = Math.ceil(w / 0.5) + 1; i <= n; i++) { const t = ta + d * (ka + (w * i) / n); out.push(new THREE.Vector3(o.x + Math.cos(t) * r, LOW, o.z + Math.sin(t) * r)); }
    else out.push(a.clone().lerp(b, 0.5));
    return out;
  }
  /** Moves one place of the hose out of the suit: boots, legs, then chest and backpack. */
  private clear(n: THREE.Vector3, o: { x: number; z: number }, c: number, s: number): void {
    if (n.y > 1.8 || (n.y < 0.12 && this.slide)) return;
    const dx = n.x - o.x, dz = n.z - o.z, X = dx * c - dz * s, Z = dx * s + dz * c, w = n.y < 0.98 ? 0.32 : 0.36, front = n.y < 0.98 ? 0.27 : 0.31, back = n.y < 0.98 ? -0.27 : -0.52;
    if (Math.abs(X) >= w || Z >= front || Z <= back) return;
    let x = X, z = Z; const a = w - Math.abs(X), f = front - Z, b = Z - back;
    if (a <= f && a <= b) x = X > 0 ? w : -w; else z = f < b ? front : back;
    n.x = o.x + x * c + z * s; n.z = o.z - x * s + z * c;
  }
  /** Moves one place of the hose out of the furniture. */
  private beside(n: THREE.Vector3): void {
    for (const b of this.blocks) {
      const dx = n.x - b.x, dz = n.z - b.z, ox = b.hx + 0.035 - Math.abs(dx), oz = b.hz + 0.035 - Math.abs(dz);
      if (ox > 0 && oz > 0) { if (ox < oz) n.x += (Math.sign(dx) || 1) * ox; else n.z += (Math.sign(dz) || 1) * oz; }
    }
  }

  update(dt: number, time: number, eye: THREE.Vector3, alarm: boolean): void {
    for (const w of this.walls) w.g.visible = !w.hide(eye);
    const beat = alarm ? 0.5 + 0.5 * Math.sin(time * 2.6) : 0;
    this.lamp.emissiveIntensity = damp(this.lamp.emissiveIntensity, beat * 2.4, 8, dt); this.amber.opacity = damp(this.amber.opacity, beat * 0.75, 8, dt);
    this.spin = damp(this.spin, this.bubbling ? 13 : 0, 2.6, dt); this.rotor.rotation.z -= this.spin * dt;
    this.turn = damp(this.turn, this.fan ? 15 : 0, 1.8, dt); this.blades.rotation.z -= this.turn * dt; this.led.emissiveIntensity = damp(this.led.emissiveIntensity, this.fan ? 2 : 0, 8, dt);
    for (const j of JARS) {
      const q = this.jars[j.id], k = q.cloud, high = smooth(k * 1.25);
      q.milk.visible = k > 0.004; q.milk.material.opacity = Math.min(0.96, k * 1.7); q.milk.scale.y = 0.12 + 0.88 * high; q.milk.position.y = JAR_Y + 0.01 + 0.181 * q.milk.scale.y;
    }
    // bubbles leave the end of the inner tube, spread, and rise to the top of the liquid
    const m = MAT, x = this.bubbling ? JAR_X[this.bubbling] : 0; let live = 0;
    this.bubbles.forEach((b, i) => {
      if (b.y > JAR_Y + 0.365) { if (!this.bubbling || (b.t -= dt) > 0) return; const a = Math.random() * 6.3, r = 0.012 + Math.random() * 0.03; Object.assign(b, { x: x - 0.02 + Math.cos(a) * r, z: JAR_Z + Math.sin(a) * r, y: JAR_Y + 0.045, v: 0.16 + Math.random() * 0.12, s: 0.0055 + Math.random() * 0.0085, t: Math.random() * 0.35 }); }
      b.y += b.v * dt; const wide = (b.y - JAR_Y) * 0.09; b.x += Math.sin(time * 9 + i * 2) * wide * dt; b.z += Math.cos(time * 8 + i * 3) * wide * dt;
      m.makeScale(b.s, b.s * 0.86, b.s).setPosition(b.x, b.y, b.z); this.foam.setMatrixAt(live++, m);
    });
    this.foam.count = live; if (live) this.foam.instanceMatrix.needsUpdate = true;
  }
}
const MAT = new THREE.Matrix4();
