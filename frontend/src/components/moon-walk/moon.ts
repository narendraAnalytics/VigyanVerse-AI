// Part 2: the Moon. Grey dust and rock, craters, a black sky with the Earth in it, one hard sun. The lander, a research
// module and a rover are near. Footprints stay, and dust falls in clean curves because there is no air to hold it up.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { add, ball, box, canvasTexture, clamp, cyl, foil, group, noise, ring, rng, smooth, std, tiranga } from './kit';
import { Solids } from './solids';

export const SUN_MOON = new THREE.Vector3(0.78, 0.46, 0.42).normalize();
export const MOON_G = 1.62, EARTH_G = 9.8;
const SIZE = 260, CUT = 236, PRINTS = 420, DUST = 1200;
export const SPAWN = new THREE.Vector3(0, 0, 4);
export const MODULE = new THREE.Vector3(10, 0, -34);
/** job 1: the middle of the power yard */
export const YARD = new THREE.Vector3(-1, 0, -25);
/** mission 3: the middle of the ice yard. The low Sun shines on it from the west (-x), through a gap in the hills */
export const ICE = new THREE.Vector3(20, 0, -14);
export const FLAG = new THREE.Vector3(2.7, 0, -3.2);
/** its cloth: metres, and how far it is turned */
const CLOTH = { wide: 1.35, high: 0.9, top: 2.35, turn: 0.2 };
export const MOON_GOALS = [
  { at: new THREE.Vector3(-1.5, 0, -8), name: 'Yellow light' },
  { at: new THREE.Vector3(2, 0, -13), name: 'Jump here' },
  { at: new THREE.Vector3(5.4, 0, 1.4), name: 'Moon buggy' },
  { at: new THREE.Vector3(10, 0, -27.6), name: 'Research module' },
];

interface Crater { x: number; z: number; r: number; d: number }
/** Something solid, seen from above: a circle, or a box turned by `turn`. `top` = above this height the astronaut passes over it. */
interface Block { x: number; z: number; r: number; hx?: number; hz?: number; turn?: number; top?: number }
/** half the width of the astronaut, arms and all */
const GIRTH = 0.4;
/** What stands out of that circle: the backpack, the elbows, and the helmet when he leans forwards (to the side, forwards, how thick). */
const PARTS = [[0, -0.27, 0.34], [0.46, 0.1, 0.2], [-0.46, 0.1, 0.2], [0.42, 0.34, 0.14], [-0.42, 0.34, 0.14], [0, 0.2, 0.28]] as const;

export class MoonScene {
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  /** a soft light from the eye's side, for the views that look at the astronaut's shaded side */
  readonly fill = new THREE.DirectionalLight('#cfdcff', 0);
  private readonly craters: Crater[] = [];
  private readonly blocks: Block[] = [];
  private readonly part = new THREE.Vector3();
  private readonly still = new THREE.Vector3();
  /** A glove that swings stays out of the machines: the arm bends. */
  readonly clear = (glove: THREE.Vector3): void => { this.collide(glove, this.still.set(0, 0, 0), 0.2); };
  /** the same big things as round shapes: only for the eye, which must not go inside them */
  readonly solids = new Solids();
  /** the parked buggy, for a walker */
  readonly parked: Block = { x: 0, z: 0, r: -9 };
  /** low stones: wheels roll over them */
  private readonly stones: { x: number; z: number; r: number; h: number }[] = [];
  private readonly sky = new THREE.Group();
  private readonly prints: THREE.InstancedMesh;
  private printAt = 0;
  private readonly dustPos = new Float32Array(DUST * 3).fill(-999);
  private readonly dustVel = new Float32Array(DUST * 3);
  private readonly dustLife = new Float32Array(DUST);
  private readonly dust: THREE.Points;
  private dustAt = 0;
  private readonly beacon: THREE.Group;
  /** the way to the sun, and the things that change when it is low */
  private readonly toSun = SUN_MOON.clone();
  private land!: THREE.Mesh;
  /** the soft light of the sky now */
  soft = 0.55;
  /** a soft light from the eye, for the ice yard: the low Sun lights only one side of everything */
  front = 0;
  readonly hemi = new THREE.HemisphereLight('#4a5a7e', '#62646a', 0.55);
  private disc!: THREE.Mesh;
  private earth!: THREE.MeshStandardMaterial;
  /** the windows of the module: dark until the base has power */
  private windows!: THREE.MeshStandardMaterial;
  private door!: THREE.PointLight;

  constructor(env: THREE.Texture, low: boolean) {
    const s = this.scene, r = rng(31);
    s.background = new THREE.Color('#000000');
    s.environment = env; s.environmentIntensity = 0.3;
    this.sun = new THREE.DirectionalLight('#fffbf4', 3.5);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera; c.left = c.bottom = -28; c.right = c.top = 28; c.near = 1; c.far = 140;
    this.sun.shadow.mapSize.setScalar(low ? 1024 : 2048); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05;
    // light bounced by the ground and the Earth: shadows are deep but not blind
    this.fill.target = this.sun.target;
    s.add(this.fill, this.sun, this.sun.target, this.hemi);

    for (let i = 0; i < 90; i++) {
      const rad = 1.2 + r() * r() * r() * 17, x = (r() - 0.5) * 220, z = (r() - 0.5) * 220;
      if (Math.hypot(x, z - 4) < rad * 1.6 + 12 || Math.hypot(x - MODULE.x, z - MODULE.z) < rad * 1.6 + 16) continue;
      const d = rad * (0.14 + r() * 0.1);
      if (Math.hypot(x - YARD.x, z - YARD.z) > rad * 1.6 + 10 && Math.hypot(x - ICE.x, z - ICE.z) > rad * 1.6 + 12) this.craters.push({ x, z, r: rad, d });
    }
    this.blocks.push(this.parked);
    this.lay();
    this.rocks(r);
    this.lander(-9.5, -7);
    this.module(MODULE.x, MODULE.z);
    this.rover(-13, -21);
    this.flag(FLAG.x, FLAG.z);
    this.heavens();

    // footprints
    const boot = canvasTexture(64, 128, (g) => {
      g.clearRect(0, 0, 64, 128);
      g.fillStyle = 'rgba(20,18,16,0.55)'; g.beginPath(); g.roundRect(9, 6, 46, 116, 22); g.fill();
      g.fillStyle = 'rgba(6,5,4,0.5)';
      for (let y = 16; y < 110; y += 13) g.fillRect(14, y, 36, 6);
      g.strokeStyle = 'rgba(235,230,220,0.3)'; g.lineWidth = 4; g.beginPath(); g.roundRect(6, 3, 52, 122, 25); g.stroke();
    });
    this.prints = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.46).rotateX(-Math.PI / 2), std('#ffffff', 1, 0, { map: boot, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), PRINTS);
    this.prints.count = 0; this.prints.frustumCulled = false; this.prints.receiveShadow = true;
    s.add(this.prints);

    const grain = canvasTexture(32, 32, (g) => { const k = g.createRadialGradient(16, 16, 0, 16, 16, 16); k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 32, 32); });
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#b8b1a4', size: 0.07, map: grain, transparent: true, depthWrite: false }));
    this.dust.frustumCulled = false; s.add(this.dust);

    this.beacon = group(s);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.7, 0.3), transparent: true, opacity: 0.9, depthWrite: false });
    add(this.beacon, ring(0.85, 0.022), glow, { rx: Math.PI / 2, y: 0.06, cast: false }); add(this.beacon, ring(0.55, 0.014), glow, { rx: Math.PI / 2, y: 0.06, cast: false });
    add(this.beacon, cyl(0.012, 2.6, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.7, 0.3), transparent: true, opacity: 0.35 }), { y: 1.3, cast: false });
  }

  /** The height of the ground, the same for what is drawn and for what is walked on. */
  height(x: number, z: number): number {
    const flat = smooth((Math.hypot(x, z - 4) - 7) / 16) * smooth((Math.hypot(x - MODULE.x, z - MODULE.z) - 9) / 9) * smooth((Math.hypot(x - YARD.x, z - YARD.z) - 9) / 8) * smooth((Math.hypot(x - ICE.x, z - ICE.z) - 11) / 8);
    let h = ((noise(x / 34, z / 34) - 0.5) * 4.6 + (noise(x / 11, z / 11) - 0.5) * 1.1) * flat + (noise(x / 2.7, z / 2.7) - 0.5) * 0.17;
    for (const c of this.craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      if (d >= 1.7) continue;
      if (d < 1) h -= c.d * (1 - d * d);
      h += c.d * 0.34 * Math.exp(-((d - 1.04) * (d - 1.04)) / 0.06); // the raised rim
    }
    // hills far away close the horizon
    let far = smooth((Math.hypot(x, z) - 70) / 50);
    const west = ICE.x - x; if (far && west > 40) far *= 1 - 0.95 * smooth((0.34 - Math.abs(z - ICE.z) / west) / 0.16); // the gap for the low Sun
    return h + far * (noise(x / 27 + 9, z / 27) * 17 + noise(x / 9, z / 9) * 3);
  }

  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const e = 0.25;
    return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize();
  }

  /** The ground with its low stones: what a wheel rolls on. */
  ground(x: number, z: number): number {
    let up = 0;
    for (const s of this.stones) { const dx = x - s.x, dz = z - s.z, d = (dx * dx + dz * dz) / (s.r * s.r); if (d < 1) up = Math.max(up, s.h * Math.sqrt(1 - d)); }
    return this.height(x, z) + up;
  }

  private lay(): void {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, CUT, CUT).rotateX(-Math.PI / 2), pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3), tint = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = this.height(x, z);
      pos.setY(i, y);
      let light = 0.78 + noise(x / 19, z / 19) * 0.3 + noise(x / 4, z / 4) * 0.14;
      for (const c of this.craters) {
        const d = Math.hypot(x - c.x, z - c.z) / c.r;
        if (d < 1.5) light += d < 0.82 ? -0.09 : 0.13 * Math.max(0, 1 - Math.abs(d - 1.1) * 3); // dark floor, bright rim
      }
      tint.setScalar(light); col.set([tint.r, tint.g, tint.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const paint = (bump: boolean) => (g: CanvasRenderingContext2D, w: number) => {
      const img = g.createImageData(w, w), r = rng(5);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
        const v = noise(x / 64, y / 64, 8) * 0.4 + noise(x / 16, y / 16, 32) * 0.32 + noise(x / 4, y / 4, 128) * 0.28, i = (y * w + x) * 4;
        const out = bump ? v * 255 : 94 + v * 96;
        img.data[i] = img.data[i + 1] = out; img.data[i + 2] = Math.min(255, out * (bump ? 1 : 1.015)); img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      // pebbles and tiny pits
      for (let i = 0; i < 900; i++) {
        const x = 8 + r() * (w - 16), y = 8 + r() * (w - 16), k = 0.8 + r() * r() * 5;
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(x, y, k, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.24)'; g.beginPath(); g.arc(x - k * 0.7, y - k * 0.7, k * 0.75, 0, 7); g.fill();
      }
    };
    const map = canvasTexture(512, 512, paint(false), true, 44), bumpMap = canvasTexture(512, 512, paint(true), false, 44);
    this.land = add(this.scene, geo, std('#c2c4c8', 0.97, 0, { map, bumpMap, bumpScale: 2.2, vertexColors: true }), { cast: true });
  }

  private rocks(r: () => number): void {
    const mat = std('#8a8b8d', 0.95, 0);
    const shapes = [0, 1, 2, 3].map((k) => {
      const raw = new THREE.IcosahedronGeometry(1, 2); raw.deleteAttribute('normal'); raw.deleteAttribute('uv');
      const g = mergeVertices(raw), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
      raw.dispose();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = 0.62 + noise(v.x * 1.9 + k * 7, v.y * 1.9 + v.z * 1.3) * 0.62 + noise(v.z * 4.2 + k, v.x * 4.2) * 0.2;
        v.multiplyScalar(n); p.setXYZ(i, v.x, v.y * 0.68, v.z);
      }
      g.computeVertexNormals();
      return g;
    });
    const o = new THREE.Object3D();
    shapes.forEach((shape) => {
      const n = 160, m = new THREE.InstancedMesh(shape, mat, n);
      for (let i = 0; i < n; i++) {
        const big = i < 9;
        let x = 0, z = 0, k = 0;
        for (let t = 0; t < 20; t++) {
          const spread = big ? 110 : i < 120 ? 56 : 180;
          x = (r() - 0.5) * spread; z = (r() - 0.5) * spread - 8; k = big ? 0.55 + r() * 1.5 : 0.04 + r() * r() * r() * 0.5;
          const clear = Math.hypot(x, z - 4) > 3 + k * 3 && Math.hypot(x - FLAG.x, z - FLAG.z) > 1 + k && Math.hypot(x - MODULE.x, z - MODULE.z) > 9 + k && Math.hypot(x + 9.5, z + 7) > 4 + k && Math.hypot(x + 13, z + 21) > 4 + k && Math.hypot(x - MOON_GOALS[2].at.x, z - MOON_GOALS[2].at.z) > 3 + k
            && MOON_GOALS.every((q) => Math.hypot(x - q.at.x, z - q.at.z) > 1.6 + k);
          if (clear) break;
        }
        if (Math.hypot(x - YARD.x, z - YARD.z) < 11 + k) k = 0.0001; // the yard is cleared
        if (Math.hypot(x - ICE.x, z - ICE.z) < 12 + k || (k > 0.4 && x < ICE.x && x > ICE.x - 60 && Math.abs(z - ICE.z) < 5 + k)) k = 0.0001; // no stone in the ice yard, and no rock in its sunlight
        o.position.set(x, this.height(x, z) + k * 0.18, z); o.rotation.set(r() * 0.5, r() * 7, r() * 0.5); o.scale.setScalar(k); o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        if (k > 0.2) this.blocks.push({ x, z, r: k * 0.85, top: k * 0.75 });
        if (k > 0.07 && k * 0.75 < 0.3) this.stones.push({ x, z, r: k + 0.12, h: k * 0.75 });
        if (k > 0.6) this.bulk(x, 0, z, x, 0, z, k * 0.8);
      }
      m.castShadow = m.receiveShadow = true; this.scene.add(m);
    });
  }

  /** Something new that nobody walks through. */
  solid(x: number, z: number, r: number, hx?: number, hz?: number): void { this.blocks.push({ x, z, r, hx, hz }); }
  bulk(x: number, y: number, z: number, x2: number, y2: number, z2: number, r: number): void {
    const g = this.height(x, z);
    this.solids.bar(new THREE.Vector3(x, g + y, z), new THREE.Vector3(x2, g + y2, z2), r);
  }

  private lander(x: number, z: number): void {
    const g = group(this.scene, x, this.height(x, z), z), gold = foil(), metal = std('#b9bec7', 0.35, 0.85), white = std('#dcd9d1', 0.6, 0.25), dark = std('#1c222e', 0.2, 0.8);
    g.rotation.y = 0.5;
    add(g, cyl(2.1, 1.3, 8), gold, { y: 1.55 });
    add(g, cyl(0.45, 0.7, 24, 0.75), dark, { y: 0.55 });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), leg = group(g, c * 2.1, 1.3, s * 2.1);
      leg.rotation.y = -a;
      add(leg, cyl(0.09, 1.9, 10), metal, { x: 0.55, y: -0.5, rz: 0.62 });
      add(leg, cyl(0.06, 1.3, 8), metal, { x: 0.3, y: -0.2, rz: 1.25 });
      add(leg, cyl(0.45, 0.1, 20), gold, { x: 1.1, y: -1.25 });
    }
    add(g, box(2.4, 1.7, 2.2, 0.35), white, { y: 3.05 });
    add(g, cyl(0.85, 0.5, 8), white, { y: 4.1 });
    add(g, box(0.7, 0.5, 0.06, 0.05), dark, { x: -0.55, y: 3.3, z: 1.12 }); add(g, box(0.7, 0.5, 0.06, 0.05), dark, { x: 0.55, y: 3.3, z: 1.12 });
    for (const sx of [-0.32, 0.32]) add(g, cyl(0.04, 2.5, 8), metal, { x: sx, y: 1.1, z: 2.35, rx: -0.3 });
    for (let i = 0; i < 6; i++) add(g, cyl(0.03, 0.64, 8), metal, { y: 0.3 + i * 0.36, z: 2.69 - i * 0.111, rz: Math.PI / 2 });
    add(g, cyl(0.03, 1.4, 6), metal, { x: 0.9, y: 4.6 });
    add(g, new THREE.SphereGeometry(0.55, 28, 10, 0, Math.PI * 2, 0, 0.8), std('#e6e4dd', 0.4, 0.5, { side: THREE.DoubleSide }), { x: 0.9, y: 5.6, rx: Math.PI + 0.7 });
    this.blocks.push({ x, z, r: 2.2 }); this.bulk(x, 1.6, z, x, 3.2, z, 2.1);
    // the four feet, and the ladder
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2 - 0.5; for (const d of [2.7, 3.2]) this.blocks.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: 0.42 }); }
    this.blocks.push({ x: x + Math.sin(0.5) * 2.5, z: z + Math.cos(0.5) * 2.5, r: 0.4 });
  }

  private module(x: number, z: number): void {
    const g = group(this.scene, x, this.height(x, z), z), white = std('#d5d2ca', 0.65, 0.3), metal = std('#9aa0ab', 0.35, 0.85), dark = std('#2a303c', 0.5, 0.6), gold = foil();
    const warm = std('#ffdca8', 0.5, 0, { emissive: '#ffa53c', emissiveIntensity: 0.04 }), rail = std('#e0ac2c', 0.45, 0.5);
    add(g, cyl(3.1, 3.2, 8), white, { y: 2.5, ry: Math.PI / 8 });
    add(g, cyl(2.2, 0.7, 8, 3.1), white, { y: 4.45, ry: Math.PI / 8 });
    add(g, ring(2.2, 0.06), metal, { y: 4.82, rx: Math.PI / 2 });
    for (const sx of [-1, 1]) {
      add(g, cyl(1.35, 4.2, 32), white, { x: sx * 4.9, y: 2.3, rz: Math.PI / 2 });
      for (let i = 0; i < 4; i++) add(g, ring(1.37, 0.07), metal, { x: sx * (3.2 + i * 1.25), y: 2.3, ry: Math.PI / 2 });
      add(g, box(0.5, 0.75, 0.1, 0.06), warm, { x: sx * 4.9, y: 2.4, z: 1.34 });
      for (const px of [3.6, 6.2]) add(g, box(0.3, 1.1, 1.8, 0.06), dark, { x: sx * px, y: 0.55 });
    }
    for (const sx of [-2, 2]) for (const sz of [-2, 2]) add(g, box(0.45, 1.1, 0.45, 0.08), metal, { x: sx, y: 0.5, z: sz });
    this.windows = warm;
    // the door with its steps
    add(g, box(1.55, 2.2, 0.3, 0.12), metal, { y: 2.2, z: 2.83 });
    add(g, box(1.15, 1.85, 0.06, 0.08), warm, { y: 2.12, z: 2.99 });
    add(g, box(1.9, 0.14, 1.2, 0.04), metal, { y: 1.05, z: 3.5 });
    for (let i = 0; i < 5; i++) add(g, box(1.6, 0.09, 0.34, 0.03), metal, { y: 0.89 - i * 0.19, z: 4.2 + i * 0.3 });
    for (const sx of [-0.88, 0.88]) {
      add(g, cyl(0.035, 2.2, 8), rail, { x: sx, y: 1.4, z: 4.75, rx: -1.0 });
      for (const [y, zz] of [[1.55, 4], [0.55, 5.6]] as const) add(g, cyl(0.03, 0.9, 8), rail, { x: sx, y, z: zz });
    }
    add(g, box(3.3, 0.85, 0.06, 0.04), std('#ffffff', 0.7, 0.1, {
      map: canvasTexture(512, 132, (c, w, h) => {
        c.fillStyle = '#d5d2ca'; c.fillRect(0, 0, w, h); c.fillStyle = '#20242e'; c.textAlign = 'center';
        c.font = '600 46px system-ui'; c.fillText('LUNAR RESEARCH', w / 2, 55); c.fillText('MODULE - A', w / 2, 108);
      }),
    }), { y: 3.75, z: 2.92, rx: -0.02 });
    // roof things
    add(g, cyl(0.04, 2.6, 6), metal, { x: -1.3, y: 6 });
    add(g, new THREE.SphereGeometry(1, 32, 10, 0, Math.PI * 2, 0, 0.75), std('#e6e4dd', 0.4, 0.5, { side: THREE.DoubleSide }), { x: 1.1, y: 6.3, rx: Math.PI + 0.75 });
    add(g, cyl(0.07, 1.2, 8), metal, { x: 1.1, y: 5.3 });
    add(g, ball(0.12, 12), std('#ff6a5a', 0.4, 0, { emissive: '#ff3b2a', emissiveIntensity: 3 }), { x: -1.3, y: 7.35 });
    // gold boxes beside the module (its power comes from the yard: power.ts)
    add(g, box(1.3, 0.95, 1, 0.12), gold, { x: 5.6, y: 0.5, z: 4 }); add(g, box(0.8, 0.6, 0.7, 0.1), white, { x: 7, y: 0.32, z: 4.4, ry: 0.5 });
    const door = (this.door = new THREE.PointLight('#ffb35c', 0, 14, 1.8)); door.position.set(0, 2.2, 3.9); g.add(door);
    this.bulk(x, 1.5, z, x, 2.6, z, 3.2); this.bulk(x - 6, 2.2, z, x + 6, 2.2, z, 1.5); this.bulk(x, 0.6, z + 3.4, x, 0.2, z + 5, 0.9); this.bulk(x + 5.6, 0.5, z + 4, x + 7, 0.3, z + 4.4, 0.7);
    this.blocks.push({ x, z, r: 3.1 }, { x, z, r: 0, hx: 7, hz: 1.4 }, { x, z: z + 4.2, r: 0, hx: 0.95, hz: 1.45 }, { x: x + 5.6, z: z + 4, r: 0, hx: 0.65, hz: 0.5, top: 0.98 }, { x: x + 7, z: z + 4.4, r: 0, hx: 0.4, hz: 0.35, turn: 0.5, top: 0.62 });
  }

  private rover(x: number, z: number): void {
    const g = group(this.scene, x, this.height(x, z), z), white = std('#d8d5cd', 0.6, 0.3), metal = std('#8e95a1', 0.4, 0.85), tyre = std('#2a2c31', 0.9, 0.2), dark = std('#10182a', 0.1, 0.9);
    g.rotation.y = 0.75;
    add(g, box(3, 0.5, 1.7, 0.14), white, { y: 0.95 });
    add(g, box(1.3, 0.8, 1.5, 0.22), white, { x: 0.6, y: 1.55 });
    add(g, box(0.06, 0.45, 1.2, 0.02), dark, { x: 1.27, y: 1.65 });
    add(g, box(1.2, 0.3, 1.3, 0.08), foil(), { x: -0.8, y: 1.35 });
    for (const dz of [-0.55, 0.55]) add(g, ball(0.09, 12), std('#fff2cf', 0.3, 0, { emissive: '#ffd27a', emissiveIntensity: 3 }), { x: 1.52, y: 0.98, z: dz });
    for (const wx of [-1.1, 0, 1.1]) for (const wz of [-1.02, 1.02]) {
      add(g, cyl(0.43, 0.32, 24), tyre, { x: wx, y: 0.43, z: wz, rx: Math.PI / 2 });
      add(g, ring(0.43, 0.04), metal, { x: wx, y: 0.43, z: wz + Math.sign(wz) * 0.13 });
      add(g, cyl(0.17, 0.36, 12), metal, { x: wx, y: 0.43, z: wz, rx: Math.PI / 2 });
    }
    add(g, cyl(0.035, 1.3, 6), metal, { x: -1.2, y: 1.9, z: 0.5 });
    add(g, box(0.3, 0.2, 0.2, 0.05), dark, { x: -1.2, y: 2.6, z: 0.5 });
    this.blocks.push({ x, z, r: 0, hx: 1.65, hz: 1.2, turn: 0.75 }); this.bulk(x - 0.7, 1, z + 0.65, x + 0.7, 1, z - 0.65, 1.15);
  }

  /** The flag of India. No wind: a rod along the top holds it out, and the folds it was packed with stay. */
  private flag(x: number, z: number): void {
    const g = group(this.scene, x, this.height(x, z), z), metal = std('#cfd3da', 0.3, 0.85), w = CLOTH.wide, h = CLOTH.high, top = CLOTH.top;
    g.rotation.y = -CLOTH.turn;
    add(g, cyl(0.028, top + 0.1, 12), metal, { y: (top + 0.1) / 2 });
    add(g, cyl(0.018, w, 10), metal, { x: w / 2, y: top, rz: Math.PI / 2 });
    add(g, ball(0.045, 12), metal, { y: top + 0.12 });
    const cloth = new THREE.PlaneGeometry(w, h, 48, 24), p = cloth.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w + 0.5, down = 0.5 - p.getY(i) / h;
      p.setZ(i, Math.sin(u * 15) * 0.028 * (0.25 + down) + (noise(u * 7, down * 5) - 0.5) * 0.04 * down);
    }
    cloth.computeVertexNormals();
    const mat = std('#ffffff', 0.75, 0, { map: tiranga(), side: THREE.DoubleSide });
    mat.emissiveMap = mat.map; mat.emissive.set('#ffffff'); mat.emissiveIntensity = 0.22;
    add(g, cloth, mat, { x: w / 2 + 0.02, y: top - h / 2 });
    this.blocks.push({ x, z, r: 0.05 }, { x: x + Math.cos(0.2) * 0.7, z: z + Math.sin(0.2) * 0.7, r: 0, hx: 0.68, hz: 0.05, turn: -0.2 });
  }

  /** Would our flag hide a man at `man` (the middle of his chest) from an eye at `eye`? The flag is always drawn (owner 2026-12-28): the eye goes to one side instead. */
  veiled(man: THREE.Vector3, eye: THREE.Vector3): boolean {
    // the way along the cloth (u) and through it (v), both from the pole
    const c = Math.cos(CLOTH.turn), s = Math.sin(CLOTH.turn), mx = man.x - FLAG.x, mz = man.z - FLAG.z, ex = eye.x - FLAG.x, ez = eye.z - FLAG.z, v0 = mz * c - mx * s, v1 = ez * c - ex * s;
    if (v0 * v1 >= 0) return false; // both on the same side of the cloth
    const k = v0 / (v0 - v1), u0 = mx * c + mz * s, u = u0 + (ex * c + ez * s - u0) * k, body = 0.5 * (1 - k) + 0.12, mid = man.y + (eye.y - man.y) * k - this.height(FLAG.x, FLAG.z);
    return u > -body && u < CLOTH.wide + body && mid + 0.65 * (1 - k) > CLOTH.top - CLOTH.high && mid - 1.2 * (1 - k) < CLOTH.top;
  }
  /** Keeps the eye a little away from the cloth. */
  offCloth(eye: THREE.Vector3, gap: number): void {
    const c = Math.cos(CLOTH.turn), s = Math.sin(CLOTH.turn), x = eye.x - FLAG.x, z = eye.z - FLAG.z, u = x * c + z * s, v = z * c - x * s, y = eye.y - this.height(FLAG.x, FLAG.z);
    if (u < -gap || u > CLOTH.wide + gap || y < CLOTH.top - CLOTH.high - gap || y > CLOTH.top + gap || Math.abs(v) >= gap) return;
    const out = (v < 0 ? -gap : gap) - v; eye.x -= s * out; eye.z += c * out;
  }

  /** The Earth and the sun, as far away as the sky: they move with the eye. */
  private heavens(): void {
    this.scene.add(this.sky);
    const map = new THREE.TextureLoader().load('/games/moon/earth.webp');
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const dir = new THREE.Vector3(-0.34, 0.17, -1).normalize().multiplyScalar(600);
    // lit from the same side as the ground, so it shows its night edge
    const earth = new THREE.Mesh(new THREE.SphereGeometry(34, 64, 48), new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: '#0c1a33', emissiveIntensity: 0.4 }));
    this.earth = earth.material; earth.position.copy(dir); earth.rotation.set(0.3, 3.5, 0.1); this.sky.add(earth);
    const halo = canvasTexture(256, 256, (g) => {
      const k = g.createRadialGradient(128, 128, 76, 128, 128, 128);
      k.addColorStop(0, 'rgba(90,160,255,0)'); k.addColorStop(0.12, 'rgba(90,160,255,0.55)'); k.addColorStop(1, 'rgba(90,160,255,0)');
      g.fillStyle = k; g.fillRect(0, 0, 256, 256);
    });
    const air = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false }));
    air.position.copy(dir); air.scale.setScalar(104); this.sky.add(air);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 15, 13) }));
    this.disc = sun; sun.position.copy(SUN_MOON).multiplyScalar(650); this.sky.add(sun);
  }

  /** The sun is low behind the hills: long shadows, a dark base, and the light of the Earth. */
  dusk(on: boolean): void {
    this.land.castShadow = true; this.front = 0;
    this.fill.visible = !on; // one lamp less to reckon with: in the dark the sky does its work
    if (on) this.toSun.set(0.82, 0.1, 0.55).normalize(); else this.toSun.copy(SUN_MOON);
    this.disc.position.copy(this.toSun).multiplyScalar(650);
    this.sun.intensity = on ? 0.42 : 3.5; this.sun.color.set(on ? '#ffd7a6' : '#fffbf4');
    this.scene.environmentIntensity = on ? 0.15 : 0.3; this.hemi.intensity = this.soft = on ? 0.72 : 0.55; this.hemi.color.set(on ? '#5f7fc0' : '#4a5a7e'); this.hemi.groundColor.set(on ? '#30343f' : '#62646a');
    this.earth.emissive.set(on ? '#ffffff' : '#0c1a33'); this.earth.emissiveMap = on ? this.earth.map : null; this.earth.emissiveIntensity = on ? 0.6 : 0.4; this.earth.needsUpdate = true;
  }
  /** Near the pole: the Sun stands just above the ground all day. Bright on one side, with very long shadows. */
  pole(): void {
    this.dusk(true); this.land.castShadow = false; // the ground is lit almost from the side: its own small hills would darken all of it
    this.toSun.set(-1, 0.09, 0).normalize(); this.disc.position.copy(this.toSun).multiplyScalar(650);
    this.sun.intensity = 3.4; this.sun.color.set('#fff0d8');
    this.scene.environmentIntensity = 0.26; this.hemi.intensity = this.soft = 1.25; this.front = 0.95; this.fill.visible = true; this.hemi.color.set('#8fa3d0'); this.hemi.groundColor.set('#4d4a45');
  }
  /** Power in the module: its windows and the door light come on, 0 to 1. */
  wake(k: number): void { this.windows.emissiveIntensity = 0.04 + k * 1.9; this.door.intensity = k * 26; }

  /** The backpack, the elbows and the helmet stay outside too, also when he turns on the spot. `way` = where he looks. */
  settle(pos: THREE.Vector3, vel: THREE.Vector3, way: number): void {
    const c = Math.cos(way), s = Math.sin(way);
    for (let i = 0; i < 2; i++) for (const [X, Z, r] of PARTS) {
      const x = pos.x + X * c + Z * s, z = pos.z - X * s + Z * c; this.part.set(x, pos.y, z);
      this.collide(this.part, vel, r); pos.x += this.part.x - x; pos.z += this.part.z - z;
    }
  }

  /** Rocks and machines stop the astronaut (not when jumping over a low one). */
  collide(pos: THREE.Vector3, vel: THREE.Vector3, girth = GIRTH, /** lower things do not stop it */ over = 0): boolean {
    let hit = false;
    for (let i = 0; i < 3; i++) {
      let moved = false;
      for (const b of this.blocks) {
        let dx = pos.x - b.x, dz = pos.z - b.z;
        if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
        let nx: number, nz: number, deep: number;
        if (b.hx && b.hz) {
          const c = Math.cos(b.turn ?? 0), s = Math.sin(b.turn ?? 0), u = dx * c - dz * s, w = dx * s + dz * c, ou = Math.abs(u) - b.hx, ow = Math.abs(w) - b.hz;
          let nu = 0, nw = 0;
          if (ou > 0 || ow > 0) { const a = Math.max(ou, 0), e = Math.max(ow, 0), d = Math.hypot(a, e); deep = girth - d; nu = (a / d) * Math.sign(u); nw = (e / d) * Math.sign(w); }
          else if (ou > ow) { deep = girth - ou; nu = Math.sign(u) || 1; } else { deep = girth - ow; nw = Math.sign(w) || 1; }
          nx = nu * c + nw * s; nz = -nu * s + nw * c;
        } else {
          const d = Math.hypot(dx, dz);
          if (d < 0.001) { dx = 1; dz = 0; }
          deep = b.r + girth - d; nx = dx / (d || 1); nz = dz / (d || 1);
        }
        if (deep <= 0.0005 || (b.top && b.top < over) || (b.top && pos.y > this.height(b.x, b.z) + b.top)) continue;
        pos.x += nx * deep; pos.z += nz * deep; moved = true;
        const into = vel.x * nx + vel.z * nz;
        if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; if (into < -0.8) hit = true; }
      }
      if (!moved) break;
    }
    pos.x = clamp(pos.x, -62, 62); pos.z = clamp(pos.z, -62, 62);
    return hit;
  }

  print(x: number, z: number, heading: number): void {
    const o = new THREE.Object3D(), n = this.normal(x, z, new THREE.Vector3());
    o.position.set(x, this.height(x, z) + 0.012, z);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading));
    o.updateMatrix();
    this.prints.setMatrixAt(this.printAt % PRINTS, o.matrix);
    this.printAt += 1; this.prints.count = Math.min(this.printAt, PRINTS); this.prints.instanceMatrix.needsUpdate = true;
  }

  /** Dust thrown by a boot. `vx`, `vz` = the way the astronaut was going. */
  kick(at: THREE.Vector3, n: number, power: number, vx = 0, vz = 0): void {
    for (let i = 0; i < n; i++) {
      const k = (this.dustAt++ % DUST) * 3, a = Math.random() * Math.PI * 2, out = (0.2 + Math.random()) * power;
      this.dustPos.set([at.x + Math.cos(a) * 0.14, at.y + 0.04, at.z + Math.sin(a) * 0.14], k);
      this.dustVel.set([Math.cos(a) * out + vx * 0.3, (0.25 + Math.random() * 0.75) * power, Math.sin(a) * out + vz * 0.3], k);
      this.dustLife[k / 3] = 3;
    }
  }

  update(dt: number, time: number, eye: THREE.Vector3, focus: THREE.Vector3, place: THREE.Vector3 | null): void {
    const p = this.dustPos, v = this.dustVel;
    for (let i = 0; i < DUST; i++) {
      if (this.dustLife[i] <= 0) continue;
      const k = i * 3;
      this.dustLife[i] -= dt; v[k + 1] -= MOON_G * dt; // no air: nothing slows it, nothing holds it up
      p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt;
      if (this.dustLife[i] <= 0 || (v[k + 1] < 0 && p[k + 1] < this.height(p[k], p[k + 2]))) { this.dustLife[i] = 0; p[k + 1] = -999; }
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
    this.sky.position.copy(eye);
    this.fill.position.copy(eye);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(this.toSun, 70);
    this.beacon.visible = !!place;
    if (place) {
      const q = place;
      this.beacon.position.set(q.x, this.height(q.x, q.z), q.z); this.beacon.scale.setScalar(1 + 0.07 * Math.sin(time * 3));
    }
  }
}
