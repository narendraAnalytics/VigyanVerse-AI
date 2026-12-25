// The AI Detective, job 4 of the night when the leopard was real: the land behind the school, made in code. Wet earth that shines
// under the moon, a stream, stones, painted trees, and paw prints pressed into the mud: they show only where the drone's lamp falls.
// Ground and prints share one light (NIGHT), so a print has no edge. 1 unit = 30 cm: a paw print of 10.5 cm is 0.35 long.
import * as THREE from 'three';
import type { PrintKind } from '@/lib/detective-store';
import { dice } from './leopard';
import { paw } from './school';

export const PRINT: PrintKind[] = ['cat', 'dog', 'old'];
export const PRINT_CM: Record<PrintKind, number> = { cat: 10.5, dog: 7, old: 10.5 };
/** One print picture covers this many cm of ground. */
const SHEET = 16, UNIT = 1 / 30;
/** Where the stream runs. */
export const STREAM = -21;
/** The last step of a shader when it draws straight on the screen (weak computers); it does nothing where the glow is on. */
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!]; };

/* ------------------------------------------------------------------ pictures */

/** Soft hills and little stones that fit together at every edge: slopes in r and g, height in b. */
function bakeEarth(): THREE.DataTexture {
  const S = 512, r = dice(31), h = new Float32Array(S * S), out = new Uint8Array(S * S * 4);
  for (const [n, k] of [[4, 0.40], [9, 0.26], [21, 0.17], [47, 0.11], [113, 0.06]]) {
    const g = Float32Array.from({ length: n * n }, r), soft = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < S; y++) {
      const v = (y / S) * n, j = Math.floor(v), b = soft(v - j), j1 = ((j + 1) % n) * n, j0 = j * n;
      for (let x = 0; x < S; x++) { const w = (x / S) * n, i = Math.floor(w), a = soft(w - i), i1 = (i + 1) % n; h[y * S + x] += k * ((g[j0 + i] * (1 - a) + g[j0 + i1] * a) * (1 - b) + (g[j1 + i] * (1 - a) + g[j1 + i1] * a) * b); }
    }
  }
  for (let i = 0; i < 170; i++) {
    const cx = Math.floor(r() * S), cy = Math.floor(r() * S), R = 2 + r() ** 4 * 11, k = 0.03 + 0.006 * R;
    for (let y = -Math.ceil(R); y <= R; y++) for (let x = -Math.ceil(R); x <= R; x++) { const q = 1 - (x * x + y * y) / (R * R); if (q > 0) h[((cy + y + S) % S) * S + ((cx + x + S) % S)] += k * Math.sqrt(q); }
  }
  const code = (d: number) => 255 * Math.max(0, Math.min(1, 0.5 + d * 3.2));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, o = i * 4;
    out[o] = code(h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]); out[o + 1] = code(h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]); out[o + 2] = 255 * Math.min(1, h[i]); out[o + 3] = 255;
  }
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Dry leaves that have fallen into an old print; measured in cm from its middle, toes to the right. */
const LEAVES = [[-3.6, 1.7, 3.7, 0.5], [2.6, -2.0, 3.3, -0.7], [5.6, 3.9, 3.0, 2.3], [-1.6, -5.6, 3.0, 1.2]];
function leaf(g: CanvasRenderingContext2D, x: number, y: number, long: number, turn: number, color: string, vein?: string): void {
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(long, long); g.fillStyle = color;
  g.beginPath(); g.moveTo(-0.5, 0); g.bezierCurveTo(-0.25, -0.30, 0.2, -0.26, 0.5, 0); g.bezierCurveTo(0.2, 0.22, -0.25, 0.28, -0.5, 0); g.fill();
  if (vein) { g.strokeStyle = vein; g.lineWidth = 0.025; g.beginPath(); g.moveTo(-0.62, 0.02); g.lineTo(0.42, 0); for (const k of [-0.2, 0.02, 0.22]) { g.moveTo(k, 0); g.lineTo(k + 0.12, -0.13); g.moveTo(k, 0); g.lineTo(k + 0.12, 0.12); } g.stroke(); }
  g.restore();
}

/** Three times a running mean along rows and columns: as soft as a real blur, and it works in every browser. */
function blur(from: Float32Array, S: number, R: number): Float32Array {
  let a = from.slice(), b = new Float32Array(S * S);
  for (let pass = 0; pass < 6; pass++) { // every pass also turns the picture, so that rows and columns take turns
    for (let y = 0; y < S; y++) { let sum = 0; for (let x = -R; x < S; x++) { if (x + R < S) sum += a[y * S + x + R]; if (x - R - 1 >= 0) sum -= a[y * S + x - R - 1]; if (x >= 0) b[x * S + y] = sum / (2 * R + 1); } }
    [a, b] = [b, a];
  }
  return a;
}

/** The three prints side by side: height in r (0.5 = flat ground), the pressed-in part in g, leaves in b, a soft halo in a. */
function bakePrints(): THREE.DataTexture {
  const S = 512, k = S / SHEET, out = new Uint8Array(S * S * 3 * 4);
  PRINT.forEach((kind, n) => {
    const old = kind === 'old', long = PRINT_CM[kind] * k, read = (draw: (g: CanvasRenderingContext2D) => void) => { const [, g] = canvas(S, S); draw(g); const d = g.getImageData(0, 0, S, S).data; return Float32Array.from({ length: S * S }, (_, i) => d[i * 4 + 3] / 255); };
    const shape = read((g) => paw(g, S / 2 - long / 2, S / 2, long, kind === 'dog', '#fff')), into = blur(shape, S, old ? 7 : 2), wide = blur(shape, S, old ? 14 : 8), halo = blur(shape, S, 20);
    const dry = old ? blur(read((g) => { for (const [x, y, l, t] of LEAVES) leaf(g, S / 2 + x * k, S / 2 + y * k, l * k, t, '#fff'); }), S, 1) : null;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, o = ((S - 1 - y) * S * 3 + n * S + x) * 4, l = dry ? dry[i] : 0; // a texture begins at the bottom
      out[o] = 255 * (0.5 - (old ? 0.42 : 0.40) * into[i] + (old ? 0.22 : 0.34) * Math.max(0, wide[i] - into[i]) + 0.10 * l);
      out[o + 1] = 255 * into[i] * (old ? 0.85 : 1); out[o + 2] = 255 * l; out[o + 3] = 255 * halo[i];
    }
  });
  const t = new THREE.DataTexture(out, S * 3, S); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** The same print for the card beside the game, seen from above: the top is the way to the forest. `back` = its toes point to the school. */
export function printPicture(to: HTMLCanvasElement, kind: PrintKind, back = false): void {
  const g = to.getContext('2d')!, { width: W, height: H } = to, k = H / SHEET, r = dice(kind === 'dog' ? 5 : 9), long = PRINT_CM[kind] * k, old = kind === 'old';
  const mud = g.createLinearGradient(0, 0, W, H); mud.addColorStop(0, '#a47a50'); mud.addColorStop(1, '#7d5836'); g.fillStyle = mud; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 420; i++) { const s = 1 + r() ** 3 * H * 0.02; g.fillStyle = r() > 0.5 ? 'rgba(255,226,180,.13)' : 'rgba(50,26,10,.16)'; g.beginPath(); g.ellipse(r() * W, r() * H, s * 1.4, s, 0, 0, 7); g.fill(); }
  // the shape, pressed in: light comes from the top left, so the far wall is bright and the near one is dark
  const press = (color: string, dx: number, dy: number, soft: number) => {
    const [c, s] = canvas(W, H); s.save(); s.translate(W / 2 + dx, H / 2 + dy); s.rotate(back ? Math.PI / 2 : -Math.PI / 2); paw(s, -long / 2, 0, long, kind === 'dog', color); s.restore();
    if (soft > 1) { const [m, q] = canvas(Math.ceil(W / soft), Math.ceil(H / soft)); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, m.width, m.height); g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, W, H); } else g.drawImage(c, 0, 0);
  };
  const d = H * 0.013;
  if (old) { press('rgba(255,228,184,.35)', d * 1.4, d * 1.4, 9); press('rgba(66,38,18,.8)', 0, 0, 9); press('rgba(66,38,18,.35)', 0, 0, 6); } else { press('rgba(255,232,192,.75)', d, d, 2.4); press('rgba(30,14,4,.85)', -d * 0.6, -d * 0.6, 2.4); press('#4d2f18', 0, 0, 1); press('rgba(30,14,4,.4)', -d * 0.3, -d * 0.3, 3); }
  if (old) { g.save(); g.translate(W / 2, H / 2); g.rotate(back ? Math.PI / 2 : -Math.PI / 2); for (const [x, y, l, t] of LEAVES) { leaf(g, x * k + d, y * k + d, l * k, t, 'rgba(40,20,6,.4)'); leaf(g, x * k, y * k, l * k, t, '#c98a3c', '#8a5a22'); } g.restore(); }
}

/** Painted trees (upper row) and small plants (lower row). */
function paintPlants(): THREE.CanvasTexture {
  const [c, g] = canvas(2048, 1024), r = dice(77);
  const dab = (x: number, y: number, s: number, tone: number, warm: number) => { g.fillStyle = `hsl(${164 - warm * 62 - tone * 26} ${36 + tone * 12}% ${9 + tone * 41}%)`; g.beginPath(); g.ellipse(x, y, s * 1.5, s * 0.72, r() * 3, 0, 7); g.fill(); };
  for (let n = 0; n < 4; n++) {
    const X = n * 512 + 256, base = 700, ends: [number, number, number][] = [], warm = [0.1, 0.45, 0, 0.25][n];
    g.save(); g.beginPath(); g.rect(n * 512 + 4, 4, 504, 700); g.clip(); g.lineCap = 'round';
    const grow = (x: number, y: number, a: number, long: number, wide: number, left: number) => {
      const x1 = x + Math.sin(a) * long, y1 = y - Math.cos(a) * long, bend = (r() - 0.5) * long * 0.3;
      for (const [k, tone] of [[1, '#2a2119'], [0.45, '#5d4a35']] as const) { g.strokeStyle = tone; g.lineWidth = wide * k; g.beginPath(); g.moveTo(x - wide * (1 - k) * 0.35, y); g.quadraticCurveTo((x + x1) / 2 + bend, (y + y1) / 2, x1, y1); g.stroke(); }
      if (left < 2) ends.push([x1, y1, 40 + r() * 26]);
      if (!left) return;
      const many = left > 2 ? 3 : 2; for (let i = 0; i < many; i++) grow(x1, y1, a * 0.7 + (i - (many - 1) / 2) * (0.62 + r() * 0.3) + (r() - 0.5) * 0.3, long * (0.66 + r() * 0.18), wide * 0.6, left - 1);
    };
    grow(X + (r() - 0.5) * 30, base, (r() - 0.5) * 0.16, [190, 160, 220, 175][n], [30, 36, 26, 32][n], 3);
    for (const pass of [0, 1, 2]) for (const [x, y, R] of ends) for (let i = 0; i < [34, 44, 26][pass]; i++) {
      const a = r() * 6.28, q = Math.sqrt(r()), dx = Math.cos(a) * q * R * 1.25, dy = Math.sin(a) * q * R * 0.8, up = 0.5 - (dy / R) * 0.5 - (dx / R) * 0.2;
      dab(x + dx, y + dy, [15, 9, 6][pass], Math.max(0, Math.min(1, [0.02, 0.16, 0.34][pass] + up * [0.08, 0.32, 0.55][pass] + (r() - 0.5) * 0.2)), warm);
    }
    g.restore();
  }
  for (let n = 0; n < 4; n++) {
    const X = n * 512 + 256, base = 1020;
    g.save(); g.beginPath(); g.rect(n * 512 + 4, 716, 504, 306); g.clip(); g.lineCap = 'round';
    if (n === 2) for (let i = 0; i < 420; i++) { const a = r() * Math.PI, q = Math.sqrt(r()); dab(X + Math.cos(a) * q * 200, base - Math.sin(a) * q * 200, 13 - i * 0.017, Math.max(0, (i / 420) * 0.55 + Math.sin(a) * q * 0.3 - 0.1), 0.2); }
    else for (let i = 0; i < [70, 26, 0, 44][n]; i++) {
      const lean = (r() - 0.5) * [2.2, 2.8, 0, 1.1][n], tall = [150, 210, 0, 270][n] * (0.45 + r() * 0.55), x = X + (r() - 0.5) * [240, 60, 0, 200][n], x1 = x + lean * tall * 0.6, y1 = base - tall * (1 - Math.abs(lean) * 0.13), t = r();
      g.strokeStyle = `hsl(${[92, 128, 0, 72][n] - t * 24} ${34 + t * 14}% ${13 + t * 27}%)`; g.lineWidth = [7, 5, 0, 5][n] * (0.6 + r() * 0.6); g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + lean * tall * 0.08, base - tall * 0.75, x1, y1); g.stroke();
      if (n === 1) for (let k = 2; k < 13; k++) { const p = k / 13, px = x + (x1 - x) * p * p, py = base + (y1 - base) * (1 - (1 - p) ** 1.6), s = 27 * (1 - p) + 5; g.lineWidth = 5; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(px, py); g.lineTo(px + d * s, py - s * 0.35 + 6); g.stroke(); } }
      if (n === 3 && r() > 0.5) { g.strokeStyle = '#7d5b34'; g.lineWidth = 13; g.beginPath(); g.moveTo(x1, y1 + 4); g.lineTo(x1 + lean * 5, y1 - 30); g.stroke(); }
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ------------------------------------------------------------------ light */

const NIGHT = /* glsl */ `
  uniform vec4 uSpot; uniform vec3 uLens; uniform float uTime; uniform sampler2D uEarth;
  const vec3 MOON = vec3(-0.330, 0.375, -0.866);
  vec3 haze(vec3 d) { return mix(vec3(0.006, 0.020, 0.040), vec3(0.036, 0.092, 0.118), pow(max(dot(d, MOON), 0.0), 4.0)); }
  vec3 air(vec3 c, vec3 p) { vec3 v = p - cameraPosition; float d = length(v); return mix(c, haze(v / d), (1.0 - exp(-pow(d * 0.0185, 2.0))) * mix(1.0, 0.72, smoothstep(1.0, 10.0, p.y))); }
  float lamp(vec3 p) { float s = distance(p, uSpot.xyz) / uSpot.w; return exp(-s * s * 1.6); }
  /** wet: 0 = dry, 1 = a film of water that mirrors the moon and the lamp */
  vec3 shade(vec3 p, vec3 n, vec3 c, float wet) {
    vec3 v = normalize(cameraPosition - p), l = normalize(uLens - p); float k = lamp(p);
    vec3 o = c * (vec3(0.065, 0.120, 0.190) * (0.4 + 0.6 * n.y) + vec3(0.24, 0.42, 0.60) * max(dot(n, MOON), 0.0) + vec3(2.7, 2.55, 2.0) * k * (0.10 + 0.90 * max(dot(n, l), 0.0)));
    vec3 r = reflect(-v, n); float f = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 4.0), m = max(dot(r, MOON), 0.0);
    return o + wet * (haze(r) * f * 2.2 + vec3(0.42, 0.66, 0.80) * (0.9 * pow(m, 120.0) + 0.10 * pow(m, 14.0)) + vec3(1.0, 0.93, 0.74) * k * 0.55 * pow(max(dot(r, l), 0.0), 36.0));
  }
  vec3 earth(vec2 p, out vec3 n, out float wet) {
    vec4 a = texture2D(uEarth, p * 0.21), b = texture2D(uEarth, p.yx * 0.83 + 0.37), c = texture2D(uEarth, p * 0.041 + 0.2);
    float h = a.z * 0.55 + c.z * 0.45, side = smoothstep(8.5, 14.0, abs(p.x) + (c.z - 0.5) * 12.0), pool = smoothstep(0.445, 0.385, h) * (1.0 - side);
    vec2 g = ((a.xy - 0.5) * 2.0 + (b.xy - 0.5) * 1.3) * (1.0 - 0.9 * pool);
    n = normalize(vec3(-g.x, 1.0, -g.y)); wet = mix(0.34 * (1.0 - side), 1.25, pool);
    vec3 mud = mix(vec3(0.150, 0.084, 0.044), vec3(0.330, 0.205, 0.115), a.z * 0.5 + b.z * 0.5), grass = mix(vec3(0.030, 0.060, 0.030), vec3(0.120, 0.165, 0.062), b.z);
    return mix(mud, grass, side) * (1.0 - 0.5 * pool);
  }`;
const PLACE = 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

export interface Solid { x: number; y?: number; z: number; w: number; h: number; d: number; c: THREE.Color; /** turned round the upright axis */ turn?: number }
interface Plant { x: number; z: number; w: number; h: number; cell: number; flip: boolean; dim: number }
export interface Step { x: number; z: number; /** where the toes point */ dx: number; dz: number; kind: PrintKind }

export class Land {
  readonly u = { uSpot: { value: new THREE.Vector4(0, 0, 0, 2.7) }, uLens: { value: new THREE.Vector3(0, 2, 0) }, uTime: { value: 0 }, uEarth: { value: bakeEarth() }, uPrint: { value: bakePrints() }, uPlants: { value: paintPlants() } };
  /** the hut of the school dog: not there until its track is followed, or it would tell the answer from far away */
  hut!: THREE.Object3D;
  private readonly lit: THREE.InstancedBufferAttribute;
  private readonly tone: THREE.InstancedBufferAttribute;

  /** `free` = how far a place is from the next paw print: nothing grows on the tracks. `end` = where the forest begins. */
  constructor(scene: THREE.Scene, low: boolean, steps: Step[], gaps: THREE.Vector3[], end: THREE.Vector3, free: (x: number, z: number) => number, more: Solid[]) {
    const add = <T extends THREE.Object3D>(o: T): T => { o.frustumCulled = false; scene.add(o); return o; }, r = dice(19), pick = (...c: string[]) => new THREE.Color(c[Math.floor(r() * c.length)]);
    // the sky, and the ground with its stream
    const sky = add(new THREE.Mesh(new THREE.SphereGeometry(170, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.u, vertexShader: PLACE,
      fragmentShader: `${NIGHT} varying vec3 vP; float H(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); } void main() {
        vec3 d = normalize(vP - cameraPosition); float h = max(d.y, 0.0), m = dot(d, MOON); vec3 c = mix(haze(d), vec3(0.003, 0.010, 0.032), smoothstep(0.02, 0.5, h));
        vec2 q = vec2(atan(d.x, -d.z), d.y) * 62.0, f = fract(q) - 0.5; float s = H(floor(q)); c += vec3(0.75, 0.88, 1.0) * step(0.955, s) * smoothstep(0.10, 0.0, length(f + (vec2(H(floor(q) + 3.0), H(floor(q) + 7.0)) - 0.5) * 0.6)) * (0.3 + 0.9 * fract(s * 91.0)) * smoothstep(0.04, 0.2, h);
        c += vec3(1.25, 1.32, 1.2) * smoothstep(0.99885, 0.99905, m) + vec3(0.10, 0.17, 0.19) * pow(max(m, 0.0), 160.0); gl_FragColor = vec4(c, 1.0);${OUT}`,
    }))); sky.renderOrder = -3; sky.position.set(0, 0, -30);
    const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(130, 170).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: PLACE,
      fragmentShader: `${NIGHT} varying vec3 vP; void main() {
        vec3 n; float wet; vec3 c = earth(vP.xz, n, wet);
        float b = abs(vP.z - (${STREAM.toFixed(1)}) - sin(vP.x * 0.33) * 0.7) + (texture2D(uEarth, vP.xz * 0.07).z - 0.5) * 1.5, water = smoothstep(1.62, 1.42, b);
        c *= 1.0 - 0.45 * smoothstep(2.5, 1.6, b);
        if (water > 0.0) {
          vec4 a = texture2D(uEarth, vec2(vP.x * 0.15 - uTime * 0.085, vP.z * 0.30)), d = texture2D(uEarth, vec2(vP.x * 0.34 - uTime * 0.15, vP.z * 0.62 + 0.3)); vec2 g = (a.xy + d.xy - 1.0) * 1.1;
          n = normalize(mix(n, vec3(-g.x, 1.0, -g.y), water)); c = mix(c, vec3(0.020, 0.062, 0.066), water) + vec3(0.30, 0.36, 0.34) * smoothstep(0.24, 0.0, abs(b - 1.38)) * smoothstep(0.48, 0.66, d.z); wet = max(wet, 1.7 * water);
        }
        gl_FragColor = vec4(air(shade(vP, n, c, wet), vP), 1.0);${OUT}`,
    }))); ground.position.z = -34; ground.renderOrder = -1;

    // the prints: the same ground once more, with a shape pressed into it
    const quad = new THREE.PlaneGeometry(SHEET * UNIT, SHEET * UNIT).rotateX(-Math.PI / 2), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(steps.length).fill(1e9), 1); this.tone = new THREE.InstancedBufferAttribute(new Float32Array(steps.length), 1);
    quad.setAttribute('aKind', new THREE.InstancedBufferAttribute(Float32Array.from(steps, (s) => PRINT.indexOf(s.kind)), 1)); quad.setAttribute('aLit', this.lit); quad.setAttribute('aTone', this.tone);
    const prints = add(new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({
      uniforms: this.u, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `attribute float aKind, aLit, aTone; uniform float uTime; varying vec3 vP; varying vec2 v, vX; varying float vKind, vGlow, vTone;
        void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = w.xyz; v = uv; vX = normalize(instanceMatrix[0].xz); vKind = aKind; vTone = aTone; float t = uTime - aLit; vGlow = t < 0.0 ? 0.0 : smoothstep(0.0, 0.25, t) * (0.55 + 0.75 * exp(-t * 1.6)) * (0.9 + 0.1 * sin(uTime * 3.0 + w.z)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${NIGHT} uniform sampler2D uPrint; varying vec3 vP; varying vec2 v, vX; varying float vKind, vGlow, vTone;
        vec4 T(vec2 q) { return texture2D(uPrint, vec2((clamp(q.x, 0.004, 0.996) + floor(vKind + 0.5)) / 3.0, q.y)); }
        void main() {
          vec3 n; float wet; vec3 c = earth(vP.xz, n, wet); vec4 a = T(v); const float e = 0.0034;
          vec2 g = vec2(T(v + vec2(e, 0.0)).x - T(v - vec2(e, 0.0)).x, T(v + vec2(0.0, e)).x - T(v - vec2(0.0, e)).x) * 9.0; float k = smoothstep(0.03, 0.40, lamp(vP)), old = step(1.5, vKind);
          vec2 s = vX * g.x + vec2(vX.y, -vX.x) * g.y; n = normalize(n - vec3(s.x, 0.0, s.y) * k);
          c *= 1.0 - (old > 0.5 ? 0.40 : 0.62) * a.y * k; wet = mix(wet, old > 0.5 ? 0.05 : 0.75, a.y * k);
          float dry = smoothstep(0.35, 0.65, a.z) * k; c = mix(c, vec3(0.30, 0.125, 0.034) * (0.7 + 0.6 * texture2D(uEarth, vP.xz * 1.7).z), dry); wet *= 1.0 - dry;
          vec3 o = shade(vP, n, c, wet) + (vTone < 1.5 ? vec3(1.25, 0.66, 0.17) : vec3(1.30, 0.10, 0.09)) * vGlow * (a.y * 1.15 + a.w * 0.42);
          gl_FragColor = vec4(air(o, vP), 1.0);${OUT}`,
    }), steps.length));
    steps.forEach((s, i) => prints.setMatrixAt(i, M.compose(at.set(s.x, 0.006, s.z), q.setFromAxisAngle(up, Math.atan2(-s.dz, s.dx)), one)));

    this.solids(add, r, gaps, more, pick);
    this.plants(add, r, low, end, free);
  }

  /** Lights up prints `from` to `from + count`, one after another; tone 1 = right, 2 = wrong. */
  light(from: number, count: number, tone: 1 | 2, start: number, gap: number, back: boolean): void {
    for (let i = 0; i < count; i++) { this.lit.setX(from + i, start + (back ? count - 1 - i : i) * gap); this.tone.setX(from + i, tone); }
    this.lit.needsUpdate = this.tone.needsUpdate = true;
  }

  /** The back yard of the school, the hut, and the stones between the tracks. */
  private solids(add: <T extends THREE.Object3D>(o: T) => T, r: () => number, gaps: THREE.Vector3[], more: Solid[], pick: (...c: string[]) => THREE.Color): void {
    const boxes: Solid[] = [], stones: Solid[] = [], wall = () => new THREE.Color('#d9bd8d'), red = () => new THREE.Color('#b9513a'), glow = (k: number) => new THREE.Color(1.9, 1.06, 0.40).multiplyScalar(k);
    for (const s of [-1, 1]) {
      boxes.push({ x: s * 10.4, z: 10, w: 4, h: 4.6, d: 14, c: wall() }, { x: s * 10.4, z: 10, y: 4.6, w: 4.5, h: 0.22, d: 14.5, c: red() }, { x: s * 8.36, z: 10, y: 0, w: 0.1, h: 0.7, d: 14, c: red() });
      for (const [i, z] of [4.6, 7.4, 10.2, 13].entries()) { const on = (i + (s > 0 ? 1 : 0)) % 2; boxes.push({ x: s * 8.38, z, y: 1.3, w: 0.08, h: 1.9, d: 1.5, c: new THREE.Color('#5a3018') }, { x: s * 8.35, z, y: 1.42, w: 0.08, h: 1.66, d: 1.26, c: on ? glow(0.75) : new THREE.Color('#1c3140') }, { x: s * 8.32, z, y: 1.42, w: 0.08, h: 1.66, d: 0.07, c: new THREE.Color('#5a3018') }); }
      boxes.push({ x: s * 5.6, z: 3, w: 5.6, h: 1.0, d: 0.3, c: wall() }, { x: s * 5.6, z: 3, y: 1, w: 5.7, h: 0.12, d: 0.42, c: red() }, { x: s * 2.6, z: 3, w: 0.6, h: 2.1, d: 0.6, c: wall() }, { x: s * 2.6, z: 3, y: 2.1, w: 0.8, h: 0.16, d: 0.8, c: red() }, { x: s * 2.6, z: 3, y: 2.26, w: 0.34, h: 0.42, d: 0.34, c: glow(1.5) });
    }
    gaps.forEach((g, n) => {
      const water = n === 1;
      for (let i = 0; i < (water ? 26 : 46); i++) {
        const a = r() * 6.28, k = Math.sqrt(r()), step = water && i < 9, x = step ? g.x + (i - 4) * 1.05 + (r() - 0.5) * 0.3 : g.x + Math.cos(a) * k * (water ? 11 : 6.4), side = r() > 0.5 ? 1 : -1;
        const z = step ? g.z + (r() - 0.5) * 1.6 : water ? g.z + side * (1.7 + r() * 0.5) : g.z + Math.sin(a) * k * 1.9, w = (step ? 0.9 : 0.35) + r() * (water ? 0.5 : 1.15);
        stones.push({ x, z, y: -0.05, w, h: step ? 0.34 : 0.16 + r() * w * 0.36, d: w * (0.65 + r() * 0.4), c: pick('#6f7a80', '#857f72', '#5d6a6c', '#8f8a80'), turn: r() * 3 });
      }
    });
    const mat = (rock: boolean) => new THREE.ShaderMaterial({
      uniforms: this.u, defines: rock ? { ROCK: 1 } : {},
      vertexShader: 'varying vec3 vP, vN, vC; void main() { mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vec3 s = vec3(length(m[0].xyz), length(m[1].xyz), length(m[2].xyz)); vP = w.xyz; vN = normalize(mat3(m) * (normal / (s * s))); vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${NIGHT} varying vec3 vP, vN, vC; void main() {
        vec3 n = normalize(vN), c = vC; vec4 a = texture2D(uEarth, (abs(n.y) > 0.6 ? vP.xz : vec2(vP.x + vP.z, vP.y)) * 0.55); float wet = 0.10;
        #ifdef ROCK
        n = normalize(n + vec3(a.x - 0.5, 0.0, a.y - 0.5) * 1.8); c *= 0.45 + 0.75 * a.z; c = mix(c, vec3(0.10, 0.17, 0.07), smoothstep(0.52, 0.70, a.z) * 0.6 * n.y); wet = 0.55;
        #else
        c *= 0.75 + 0.4 * a.z; c *= 0.6 + 0.4 * smoothstep(0.0, 0.8, vP.y);
        #endif
        gl_FragColor = vec4(air(max(vC.r, max(vC.g, vC.b)) > 1.0 ? vC : shade(vP, n, c, wet), vP), 1.0);${OUT}`,
    });
    const many = (g: THREE.BufferGeometry, m: THREE.Material, list: Solid[]) => { const I = add(new THREE.InstancedMesh(g, m, list.length)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); list.forEach((b, i) => { I.setMatrixAt(i, M.compose(new THREE.Vector3(b.x, b.y ?? 0, b.z), q.setFromAxisAngle(up, b.turn ?? 0), new THREE.Vector3(b.w, b.h, b.d))); I.setColorAt(i, b.c); }); return I; };
    many(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat(false), boxes); this.hut = many(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat(false), more); this.hut.visible = false; many(new THREE.IcosahedronGeometry(0.62, 2).translate(0, 0.25, 0), mat(true), stones);
  }

  private plants(add: <T extends THREE.Object3D>(o: T) => T, r: () => number, low: boolean, end: THREE.Vector3, free: (x: number, z: number) => number): void {
    const list: Plant[] = [], tree = (x: number, z: number, k: number, dim = 1) => list.push({ x, z, w: 8.7 * k, h: 12 * k, cell: Math.floor(r() * 4), flip: r() > 0.5, dim });
    // beside the way, and the forest: rows of it, with a dark gap where the prints go in
    for (let z = 1; z > end.z - 4; z -= low ? 4.6 : 3.1) for (const s of [-1, 1]) { const x = s * (15.5 + r() * 5); if (free(x, z) > 3.4) tree(x, z + r() * 2, 0.62 + r() * 0.42); tree(s * (23 + r() * 9), z + r() * 2, 0.8 + r() * 0.4); }
    for (let row = 0; row < (low ? 4 : 6); row++) for (let x = -36; x <= 36; x += low ? 5.2 : 3.9) { const at = x + (r() - 0.5) * 2.6, off = at - end.x - Math.sin(row * 1.3) * 0.8; if (Math.abs(off) > 3.4 - row * 0.25) tree(at, end.z - 8 - row * 4.4 - r() * 1.5, 0.66 + r() * 0.4 + row * 0.05, 0.75); }
    const small = (n: number, cell: number, w: number, far: number, gap: number) => { for (let i = 0, k = 0; i < n && k < n * 6; k++) { const x = (r() - 0.5) * 2 * far, z = 1.5 - r() * (3 - end.z + 14); if (free(x, z) < gap) continue; const s = w * (0.6 + r() * 0.7); list.push({ x, z, w: s, h: s * 0.62, cell: 4 + cell, flip: r() > 0.5, dim: 1 }); i++; } };
    small(low ? 130 : 300, 0, 1.25, 22, 1.0); small(low ? 26 : 60, 1, 2.1, 20, 1.9); small(low ? 20 : 44, 2, 2.6, 24, 2.6);
    for (let i = 0; i < (low ? 26 : 54); i++) { const x = (r() - 0.5) * 44, z = STREAM + Math.sin(x * 0.33) * 0.7 + (r() > 0.5 ? 1.9 : -1.9) + (r() - 0.5) * 0.5; if (free(x, z) > 1.7) { const s = 1.7 + r() * 0.9; list.push({ x, z, w: s, h: s * 0.62, cell: 7, flip: r() > 0.5, dim: 1 }); } }
    list.sort((a, b) => b.z - a.z); // the near ones first: they save the far ones the work
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), cell = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4), dim = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1); g.setAttribute('aCell', cell); g.setAttribute('aDim', dim);
    const I = add(new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 aCell; attribute float aDim; uniform float uTime; varying vec3 vP; varying vec2 v, vU; varying float vDim; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); w.x += position.y * position.y * instanceMatrix[1].y * 0.022 * sin(uTime * 1.1 + w.x * 0.7 + w.z); vP = w.xyz; vU = uv; v = aCell.xy + uv * aCell.zw; vDim = aDim; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${NIGHT} uniform sampler2D uPlants; varying vec3 vP; varying vec2 v, vU; varying float vDim; void main() {
        vec4 t = texture2D(uPlants, v); if (t.a < 0.5) discard;
        vec3 n = normalize(vec3((vU.x - 0.5) * 1.6, 0.35 + vU.y * 0.5, 0.55)), o = shade(vP, n, t.rgb, 0.0);
        // the moon stands behind the trees: thin leaves let some light through
        o += t.rgb * vec3(0.20, 0.42, 0.50) * vDim * (0.25 + 0.75 * vU.y) * pow(max(dot(normalize(vP - cameraPosition), MOON), 0.0), 2.0); o *= mix(0.55, 1.0, smoothstep(0.0, 0.35, vU.y));
        gl_FragColor = vec4(air(o, vP), 1.0);${OUT}`,
    }), list.length)), M = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach((p, i) => { const top = p.cell < 4, n = p.cell % 4; I.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, -0.04, p.z), q, new THREE.Vector3(p.w, p.h, 1))); dim.setX(i, p.dim); const u0 = (n * 512 + 5) / 2048, uw = 502 / 2048; cell.setXYZW(i, p.flip ? u0 + uw : u0, top ? 1 - 702 / 1024 : 3 / 1024, p.flip ? -uw : uw, top ? 696 / 1024 : 302 / 1024); });
  }

  dispose(): void { this.u.uEarth.value.dispose(); this.u.uPrint.value.dispose(); this.u.uPlants.value.dispose(); }
}
