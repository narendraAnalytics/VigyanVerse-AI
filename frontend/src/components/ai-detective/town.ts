// The AI Detective: the town at night, made in code. Every house, roof and tree is one of a few shapes drawn many times, so the
// whole town costs only a handful of drawing calls, and once more upside down for the wet streets. As the video spreads, the
// windows turn red, outwards from the group that sent it to the most phones.
import * as THREE from 'three';
import { glowTexture } from '../cell-rescue/world';
import { dice } from './leopard';

export const FOG = new THREE.Color(0.006, 0.016, 0.045);
export const SCHOOL = new THREE.Vector3(8.4, 0, -12.4);
/** The town tower at the main street (job 5). */
export const TOWER = new THREE.Vector3(0, 0, -16.5);
export interface Roof { x: number; z: number; w: number; d: number; h: number }
interface Box { x: number; y?: number; z: number; w: number; h: number; d: number; c: string }
/** A place that is built in the town instead of a house; its shapes are measured from its own middle. */
export interface Site { x: number; z: number; boxes: Box[]; cans?: Box[]; trees?: Box[] }

/** Shared by everything in the town. */
export const u = { uTime: { value: 0 }, uFog: { value: FOG }, /** how far the red has come from uHub */ uRed: { value: 0 }, uHub: { value: new THREE.Vector2() }, uHigh: { value: 768 }, uCalm: { value: 0 }, /** how far the calm has come from the school (job 3) */ uSafe: { value: 0 }, /** how far the message has come from the tower (job 5), and how much the red has left the sky: 0-1 */ uTold: { value: 0 }, uEase: { value: 0 } };

const HASH = 'float H(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); } float N(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + 1.0), f.x), f.y); }';
const HAZE = 'float haze(float d) { return 1.0 - exp(-pow(d * 0.0175, 2.0)); }';

/** Walls with lit windows, flat roofs with a low wall round them. PLAIN = tanks and trees: no windows. */
const house = (plain: boolean) => new THREE.ShaderMaterial({
  uniforms: u, defines: plain ? { PLAIN: 1 } : {},
  vertexShader: /* glsl */ `
    varying vec3 vW, vN, vL, vC, vS; varying float vId; varying vec2 vAt;
    void main() {
      mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(position, 1.0);
      vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vL = position * vS; vN = normalize(mat3(M) * (normal / vS)); vW = w.xyz; vAt = instanceMatrix[3].xz;
      vId = fract(sin(dot(vAt, vec2(12.9, 78.2))) * 43758.5); vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uFog; uniform float uRed, uTime, uSafe, uTold, uEase; uniform vec2 uHub; varying vec3 vW, vN, vL, vC, vS; varying float vId; varying vec2 vAt; ${HASH} ${HAZE}
    void main() {
      vec3 n = normalize(vN); float y = abs(vW.y), up = abs(n.y);
      const vec3 MOON = vec3(-0.51, 0.72, 0.36);
      float red = smoothstep(uRed, uRed - 8.0, distance(vAt, uHub) + vId * 11.0) * smoothstep(uSafe - 5.0, uSafe, distance(vAt, vec2(${SCHOOL.x.toFixed(1)}, ${SCHOOL.z.toFixed(1)})) + vId * 3.0) * smoothstep(uTold - 6.0, uTold, distance(vAt, vec2(${TOWER.x.toFixed(1)}, ${TOWER.z.toFixed(1)})) + vId * 4.0);
      vec3 col = vC * (0.014 + 0.115 * max(dot(vec3(n.x, up > 0.5 ? up : n.y, n.z), MOON), 0.0) * vec3(0.55, 0.80, 1.25) + 0.022 * up * vec3(0.4, 0.7, 1.1));
      // the street lamps, and the red that the phones throw up from the street
      col += vC * mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.10, 0.10), red * 0.75) * 0.25 * exp(-y * 1.05) * (1.0 - up);
      #ifndef PLAIN
      if (up < 0.5) {
        vec2 q = abs(n.x) > 0.5 ? vec2(vL.z, vL.y) : vec2(vL.x, vL.y), g = vec2(0.52, 0.62), id = floor(q / g), f = fract(q / g);
        float win = step(0.24, f.x) * step(f.x, 0.76) * step(0.30, f.y) * step(f.y, 0.80), h = H(id + vId * 91.0 + floor(n.xz * 3.0));
        bool on = h > 0.69 || (h < 0.10 + 0.24 * red && h < 0.34 * red); // frightened people wake up: more lights where it is red
        vec3 lit = h > 0.64 && h <= 0.69 ? vec3(0.06, 0.42, 0.60) : on ? mix(vec3(1.0, 0.40, 0.07), vec3(1.0, 0.60, 0.20), H(id * 3.0 + vId)) : vec3(0.004, 0.008, 0.02);
        if (on && H(id * 7.0 + vId) < red * 0.86) lit = vec3(1.0, 0.045, 0.06) * (0.75 + 0.25 * sin(uTime * 3.0 + h * 90.0));
        float bars = 1.0 - 0.45 * step(0.46, f.x) * step(f.x, 0.54), room = mix(0.62, 1.15, f.y) * (0.8 + 0.4 * H(floor(q * 9.0)));
        col = mix(col, lit * (on ? room : 1.0) * bars, win * step(id.y, 9.0) * step(0.62, vS.y));
        col += vC * 0.03 * win * step(f.y, 0.34); // the sill
        col *= 1.0 - 0.28 * step(0.93, f.y);
        // small shops at the street
        float shop = step(vL.y, 0.50) * step(0.55, vId) * step(0.62, vS.y); col = mix(col, vec3(1.0, 0.52, 0.17) * (0.35 + 0.5 * H(vec2(floor(q.x * 2.2), vId))) * (1.0 - red * 0.55), shop * step(0.08, fract(q.x * 1.1)));
      } else {
        // the roof: a low wall round it, its shadow, old plaster and rain marks
        vec2 e = vS.xz * 0.5 - abs(vL.xz); float edge = min(e.x, e.y), wall = 1.0 - smoothstep(0.055, 0.075, edge);
        float dark = smoothstep(0.32, 0.07, min(vS.x * 0.5 + vL.x, vS.z * 0.5 - vL.z)) * (1.0 - wall);
        float old = N(vW.xz * 2.4) * 0.6 + N(vW.xz * 9.0) * 0.4;
        col *= mix(0.55 + 0.75 * old, 1.75, wall) * (1.0 - 0.6 * dark);
        col += vec3(1.0, 0.06, 0.08) * red * 0.010 * (0.5 + old);
      }
      #else
      col *= 0.7 + 0.6 * N(vL.xz * 9.0 + vL.y * 7.0);
      #endif
      vec3 far = mix(uFog, vec3(0.012, 0.062, 0.095), exp(-y * 0.16) * 0.55); far = mix(far, vec3(0.085, 0.010, 0.022), clamp(uRed / 95.0, 0.0, 1.0) * (1.0 - uEase) * 0.45 * exp(-y * 0.12));
      gl_FragColor = vec4(mix(col, far, haze(length(vW - cameraPosition))), 1.0);
    }`,
});

/** Soft round lights of any size and colour in one drawing call. */
export function lights(list: { x: number; y: number; z: number; size: number; c: THREE.Color }[], map: THREE.Texture): THREE.Points {
  const g = new THREE.BufferGeometry(), col = (l: { c: THREE.Color }) => [l.c.r, l.c.g, l.c.b];
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((l) => [l.x, l.y, l.z]), 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(list.flatMap(col), 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(list.map((l) => l.size), 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...u, uMap: { value: map }, /** how bright all of them are */ uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uHigh, uK; varying vec3 vC; ${HAZE}
      void main() { vec4 m = modelViewMatrix * vec4(position, 1.0); vC = aColor * uK * (1.0 - haze(-m.z) * 0.85); gl_Position = projectionMatrix * m; gl_PointSize = aSize * uHigh * projectionMatrix[1][1] * 0.5 / -m.z; }`,
    fragmentShader: 'uniform sampler2D uMap; varying vec3 vC; void main() { gl_FragColor = vec4(vC * texture2D(uMap, gl_PointCoord).a, 1.0); }',
  }));
  p.frustumCulled = false;
  return p;
}

const WALLS = ['#c9b79a', '#8fb0b8', '#d0a07a', '#a9a6c4', '#b7c2a0', '#c98f86'];

export class Town {
  readonly group = new THREE.Group();
  /** the roofs the phones stand on, in the order asked for */
  readonly phones: Roof[] = [];
  /** other roofs, for the phones far away */
  readonly roofs: Roof[] = [];
  readonly glow = glowTexture();
  /** how bright the street lamps are */
  readonly lampK: THREE.IUniform<number>;
  private readonly sky: THREE.Mesh;
  private readonly stars: THREE.Points;

  constructor(low: boolean, wanted: { x: number; z: number }[], sites: Site[] = []) {
    const r = dice(21), houses: (Roof & { c: string })[] = [];
    for (let i = -13; i <= 13; i++) for (let j = -21; j <= 4; j++) {
      const x = i * 4.1 + (Math.abs(j) % 2) * 0.6, z = j * 4.2;
      if (Math.abs(x) < 2 || (x > 1.8 && x < 15.4 && z > -17 && z < -6.5) || Math.abs(x) > 30 - z * 0.42) continue;
      const n = r() > 0.5 ? 2 : 1;
      for (let k = 0; k < n; k++) houses.push({
        x: x + (n === 2 ? (k - 0.5) * 1.9 : 0) + (r() - 0.5) * 0.3, z: z + (r() - 0.5) * 0.8, w: 1.5 + r() * 1.3, d: 1.7 + r() * 1.2,
        h: 0.62 * Math.ceil(2 + r() * 3.4 + (j < -14 ? 1 + r() * 5 : 0)), c: WALLS[Math.floor(r() * 6)],
      });
    }
    const gone = new Set(houses.filter((h) => sites.some((s) => Math.abs(h.x - s.x) < 2.1 && Math.abs(h.z - s.z) < 1.9)));
    for (const p of wanted) {
      const free = houses.filter((h) => !this.phones.includes(h) && !gone.has(h));
      const h = free.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
      h.h = Math.max(h.h, 0.62 * 4); h.w = Math.max(h.w, 2); this.phones.push(h);
    }
    // nothing may stand between a phone and the eye
    for (const h of houses) if (!this.phones.includes(h)) for (const p of this.phones) { const dz = h.z - p.z; if (Math.abs(h.x - p.x) < 2.6 && dz > 0 && dz < 7) h.h = Math.min(h.h, Math.max(1.24, 0.62 * Math.floor((p.h - 0.62) / 0.62))); }

    for (const h of houses) if (!this.phones.includes(h)) for (const s of sites) { const dz = h.z - s.z; if (Math.abs(h.x - s.x) < 2.8 && dz > 0 && dz < 7) h.h = Math.min(h.h, 1.24); }

    const boxes: Box[] = [], tanks: Box[] = [], trees: Box[] = [];
    for (const s of sites) for (const [list, own] of [[boxes, s.boxes], [tanks, s.cans], [trees, s.trees]] as const) for (const b of own ?? []) list.push({ ...b, x: b.x + s.x, z: b.z + s.z });
    for (const h of houses) {
      if (gone.has(h)) continue;
      const phone = this.phones.includes(h);
      boxes.push(h, { x: h.x, z: h.z, y: h.h - 0.02, w: h.w + 0.1, d: h.d + 0.1, h: 0.13, c: h.c });
      if (r() > 0.45) boxes.push({ x: h.x - h.w * 0.26, z: h.z - h.d * 0.26, y: h.h + 0.1, w: h.w * 0.36, d: h.d * 0.36, h: 0.55, c: h.c });
      if (r() > 0.25) tanks.push({ x: h.x + h.w * 0.29, z: h.z - h.d * (phone ? 0.3 : -0.25), y: h.h + 0.11, w: 0.46, d: 0.46, h: 0.44, c: '#2b3444' });
      if (!phone && r() > 0.72) boxes.push({ x: h.x + h.w * 0.05, z: h.z + h.d * 0.2, y: h.h + 0.16, w: 0.62, d: 0.4, h: 0.05, c: '#3f63b8' }); // solar panel
      if (!phone && r() > 0.5) this.roofs.push(h);
      if (r() > 0.55) { const s = 0.5 + r() * 0.5, tx = h.x + h.w * 0.5 + 0.55; if (Math.abs(tx) > 2.1) for (let k = 0; k < 3; k++) trees.push({ x: tx + (r() - 0.5) * 0.5, z: h.z + (r() - 0.2) * 1.2, y: 0.6 + r() * 0.45, w: s, h: s * 0.95, d: s, c: r() > 0.5 ? '#3f8a5a' : '#6f9a4a' }); }
    }
    const S = SCHOOL, wall = '#e8cf9f', red = '#d2603f';
    boxes.push({ x: S.x, z: S.z, w: 10.6, d: 3, h: 3.1, c: wall }, { x: S.x, z: S.z, y: 3.1, w: 10.9, d: 3.2, h: 0.16, c: red }, { x: S.x, z: S.z + 1.5, w: 2.6, d: 1.1, h: 4.1, c: wall }, { x: S.x, z: S.z + 1.5, y: 4.1, w: 2.9, d: 1.3, h: 0.16, c: red });
    for (const s of [-1, 1]) boxes.push({ x: S.x + s * 3.9, z: S.z + 5.3, w: 5, d: 0.12, h: 0.6, c: wall }, { x: S.x + s * 1.3, z: S.z + 5.3, w: 0.24, d: 0.24, h: 1.15, c: red }, { x: S.x + s * 6.4, z: S.z + 2.2, w: 0.12, d: 6.2, h: 0.6, c: wall });

    const lamps: { x: number; y: number; z: number; size: number; c: THREE.Color }[] = [], c = (s: string, k: number) => new THREE.Color(s).multiplyScalar(k);
    const lamp = (x: number, y: number, z: number, size: number, col: THREE.Color) => { lamps.push({ x, y, z, size, c: col }, { x, y: -y, z, size, c: col.clone().multiplyScalar(0.4) }); };
    for (let z = 9; z > -62; z -= 4.6) for (const x of [-1.75, 1.75]) { boxes.push({ x, z, w: 0.05, d: 0.05, h: 1.9, c: '#56657c' }); lamp(x * 0.86, 1.9, z, 0.4, c('#ffe0a8', 1.5)); lamp(x * 0.86, 1.8, z, 2.6, c('#ff9a3c', 0.36)); }
    for (let z = 1; z > -48; z -= 7) for (let i = 0; i <= 16; i++) lamp(-2 + i / 4, 2.75 - Math.sin((i / 16) * Math.PI) * 0.5, z, 0.2, c(['#ffd27a', '#ff6b5e', '#7fe3d2'][i % 3], 1.3)); // festival lights
    for (const x of [-4.2, -2.4, 2.4, 4.2]) lamp(S.x + x, 2.2, S.z + 1.7, 0.9, c('#ffc070', 0.5));
    for (const s of [-1, 1]) lamp(S.x + s * 1.3, 1.3, S.z + 5.4, 1.3, c('#ffd9a0', 0.8));

    const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), can = new THREE.CylinderGeometry(0.5, 0.5, 1, 12).translate(0, 0.5, 0), leaf = new THREE.IcosahedronGeometry(0.62, 1);
    const plain = house(true), many = (g: THREE.BufferGeometry, m: THREE.Material, list: Box[]) => {
      const I = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion();
      list.forEach((b, i) => { I.setMatrixAt(i, M.compose(new THREE.Vector3(b.x, b.y ?? 0, b.z), q, new THREE.Vector3(b.w, b.h, b.d))); I.setColorAt(i, new THREE.Color(b.c)); });
      I.frustumCulled = false;
      return I;
    };
    const solid = [many(cube, house(false), boxes), many(can, plain, tanks), many(leaf, plain, trees)];
    const street = lights(lamps, this.glow); this.lampK = (street.material as THREE.ShaderMaterial).uniforms.uK as THREE.IUniform<number>;
    this.group.add(...solid, street);

    // wet streets: the same town once more, upside down, under a dark, half clear ground
    if (!low) for (const m of [solid[0], solid[2]]) { const k = new THREE.InstancedMesh(m.geometry, m.material, m.count); k.instanceMatrix = m.instanceMatrix; k.instanceColor = m.instanceColor; k.frustumCulled = false; k.scale.y = -1; this.group.add(k); }
    const wet = new THREE.Mesh(new THREE.PlaneGeometry(320, 320).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, uniforms: u, vertexShader: 'varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
      fragmentShader: `uniform vec3 uFog; varying vec3 w; ${HASH} ${HAZE} void main() { float n = N(w.xz * 0.9) * 0.6 + N(w.xz * 3.1) * 0.3 + N(w.xz * 11.0) * 0.1, a = haze(length(w - cameraPosition)); gl_FragColor = vec4(mix(vec3(0.003, 0.006, 0.014), uFog + vec3(0.004, 0.03, 0.045), a), mix(${low ? '1.0' : '0.42 + 0.45 * smoothstep(0.35, 0.62, n)'}, 1.0, a * 0.85)); }`,
    }));
    wet.position.set(0, 0.004, -40); wet.renderOrder = -1;
    this.group.add(wet);

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uRed, uEase; varying vec3 p; void main() { vec3 d = normalize(p); float h = max(d.y, 0.0), r = clamp(uRed / 95.0, 0.0, 1.0) * (1.0 - uEase);
        vec3 c = mix(mix(vec3(0.014, 0.085, 0.125), vec3(0.16, 0.020, 0.040), r * 0.75), vec3(0.007, 0.022, 0.06), smoothstep(0.0, 0.2, h)); c = mix(c, vec3(0.002, 0.004, 0.016), smoothstep(0.15, 0.6, h)); gl_FragColor = vec4(c, 1.0); }`,
    }));
    this.sky.renderOrder = -3;
    const star = Array.from({ length: low ? 300 : 800 }, () => { const a = (r() - 0.5) * 3.6, e = 0.10 + r() ** 1.4 * 1.1; return { x: Math.sin(a) * Math.cos(e) * 60, y: Math.sin(e) * 60, z: -Math.cos(a) * Math.cos(e) * 60, size: 0.16 + r() * 0.3, c: c('#a9c8ff', 0.5 + r() * 1.6) }; });
    this.stars = lights(star, this.glow); this.stars.renderOrder = -2;
    this.group.add(this.sky, this.stars);
  }

  update(eye: THREE.Vector3): void { this.sky.position.copy(eye); this.stars.position.copy(eye); }
}
