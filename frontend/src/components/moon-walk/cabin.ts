// A cabin inside the Moon base: what every room there shares. Padded walls, a floor, and a body that stays out of the furniture.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { join } from './buggy';
import { add, canvasTexture, clamp, disposeAll, group, noise, rng, smooth, std } from './kit';
import { Solids } from './solids';

/** a box with one small rounded edge: a fifth of the corners of the outdoor one */
export const box = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2, h / 2, d / 2));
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
export const HX = 4, HZ = 3, TOP = 3;
/** What stands out of the round body: backpack, shoulders, and last a filter in the glove (sideways, forwards, size). */
const PARTS = [[0, -0.22, 0.3], [0.32, 0, 0.19], [-0.32, 0, 0.19], [-0.24, 0.68, 0.2]];

export interface Screen { map: THREE.CanvasTexture; g: CanvasRenderingContext2D; was: string }
interface Block { x: number; z: number; hx: number; hz: number }

export abstract class Cabin {
  readonly scene = new THREE.Scene();
  readonly solids = new Solids();
  readonly env: THREE.WebGLRenderTarget;
  private readonly walls: { g: THREE.Group; hide: (p: THREE.Vector3) => boolean }[] = [];
  protected readonly blocks: Block[] = [];
  /** what stops the feet, and what stops backpack and shoulders */
  protected solid: Block[] = [];
  protected near: Block[] = [];

  constructor(renderer: THREE.WebGLRenderer) {
    this.scene.background = new THREE.Color('#070a11');
    this.env = reflections(renderer); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.5;
  }
  abstract update(dt: number, time: number, eye: THREE.Vector3, alarm: boolean): void;
  /** A wall is not drawn while the eye is behind it. */
  protected unwall(eye: THREE.Vector3): void { for (const w of this.walls) w.g.visible = !w.hide(eye); }

  protected wall(hide: (p: THREE.Vector3) => boolean): THREE.Group { const g = group(this.scene); this.walls.push({ g, hide }); return g; }
  /** White padded panels with dark gaps. `put` stands one panel on its wall: along it, how high. */
  protected padded(g: THREE.Group, len: number, soft: THREE.Material, dark: THREE.Material, put: (along: number, y: number, p: THREE.Group) => void): void {
    const n = Math.round(len), w = len / n, h = TOP / 3, behind = group(g); put(0, TOP / 2, behind); add(behind, box(len, TOP, 0.06, 0.01), dark, { z: -0.03, cast: false });
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const p = group(g); put((i + 0.5) * w - len / 2, (k + 0.5) * h, p); { const b = box(w - 0.035, h - 0.035, 0.09, 0.042); b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.attributes.position.count * 3), 3)); add(p, b, soft, { cast: false }); } }
  }
  /** Dark floor plates that do not slip, with the soft dark along the walls painted on them. */
  protected floor(dark: THREE.Material): THREE.Group {
    const plates = canvasTexture(256, 256, (g, w, h) => {
      const r = rng(7), img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 62 + noise(x / 26, y / 26, 20) * 16 + r() * 7, i = (y * w + x) * 4; img.data[i] = v; img.data[i + 1] = v + 4; img.data[i + 2] = v + 10; img.data[i + 3] = 255; }
      g.putImageData(img, 0, 0);
      g.fillStyle = 'rgba(190,205,225,0.13)'; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.beginPath(); g.arc(x * 16 + 8, y * 16 + 8, 2.6, 0, 7); g.fill(); }
      g.strokeStyle = '#14181f'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
    });
    plates.wrapS = plates.wrapT = THREE.RepeatWrapping; plates.repeat.set(8, 6);
    const ground = group(this.scene);
    add(ground, new THREE.PlaneGeometry(HX * 2, HZ * 2), std('#ffffff', 0.5, 0.25, { map: plates }), { rx: -Math.PI / 2, cast: false });
    add(ground, box(HX * 2 + 0.3, 0.2, HZ * 2 + 0.3, 0.05), dark, { y: -0.11, cast: false });
    const shade = canvasTexture(256, 192, (g, w, h) => {
      const edge = (x0: number, y0: number, x1: number, y1: number, k: number) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, `rgba(4,6,12,${k})`); q.addColorStop(1, 'rgba(4,6,12,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); };
      edge(0, 0, 0, 62, 0.85); edge(0, h, 0, h - 34, 0.6); edge(0, 0, 36, 0, 0.65); edge(w, 0, w - 36, 0, 0.65);
    });
    const dim = add(ground, new THREE.PlaneGeometry(HX * 2, HZ * 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }), { y: 0.006, rx: -Math.PI / 2, cast: false }); dim.receiveShadow = false;
    return ground;
  }
  private halo: THREE.CanvasTexture | null = null;
  /** Light that is painted, not reckoned: a soft round spot. */
  protected glow(c: string, k: number): THREE.MeshBasicMaterial {
    this.halo ??= canvasTexture(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#ffffff'); q.addColorStop(0.35, '#6a6a6a'); q.addColorStop(1, '#000000'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
    return new THREE.MeshBasicMaterial({ map: this.halo, color: new THREE.Color(c).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  }
  /** The ceiling with its two long lights. */
  protected roof(white: THREE.Material, grey: THREE.Material): void {
    const roof = this.wall((p) => p.y > TOP - 0.06), strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.22, 1.14) });
    add(roof, box(HX * 2, 0.08, HZ * 2, 0.02), white, { y: TOP + 0.04, cast: false }); for (const z of [-1.5, 1.2]) { add(roof, box(5.6, 0.05, 0.34, 0.02), grey, { y: TOP - 0.02, z, cast: false }); add(roof, box(5.3, 0.03, 0.2, 0.01), strip, { y: TOP - 0.045, z, cast: false }); }
    join(roof, []); roof.traverse((o) => { o.castShadow = false; });
  }
  /** One lamp gives the shadows, the rest is soft. */
  protected lamps(low: boolean): void {
    const s = this.scene; s.add(new THREE.HemisphereLight('#eef4ff', '#5a5f69', 1.05));
    const sun = new THREE.DirectionalLight('#fff4e2', 1.5); sun.position.set(1.8, 6, 3.4); sun.target.position.set(0, 0, -1.2); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 512 : 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4.5, bottom: -4.5, near: 0.5, far: 12 }); s.add(sun, sun.target);
  }
  /** The panels are a little darker near the floor, the ceiling and the corners, as in a real room. */
  protected shaded(mat: THREE.Material): void {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.material !== mat) return;
      o.castShadow = false;
      const p = (o.geometry as THREE.BufferGeometry).attributes.position, c = (o.geometry as THREE.BufferGeometry).attributes.color;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), side = Math.min(HX - Math.abs(x), 9) + Math.min(HZ - Math.abs(z), 9), k = (0.62 + 0.38 * smooth(y / 1.3)) * (0.86 + 0.14 * smooth((TOP - y) / 0.5)) * (0.74 + 0.26 * smooth(side / 1.1)); c.setXYZ(i, k * 0.985, k * 0.995, k); }
    });
  }
  protected label(text: string, w: number, h: number, size: number): THREE.Material { const map = canvasTexture(w, h, (g) => { g.fillStyle = '#161c29'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd574'; g.textAlign = 'center'; g.font = `700 ${size}px system-ui`; g.fillText(text, w / 2, h / 2 + size * 0.36); }); return new THREE.MeshBasicMaterial({ map, toneMapped: false }); }
  protected screen(w: number, h: number): Screen { let g!: CanvasRenderingContext2D; const map = canvasTexture(w, h, (c) => { g = c; }); return { map, g, was: '' }; }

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
}
