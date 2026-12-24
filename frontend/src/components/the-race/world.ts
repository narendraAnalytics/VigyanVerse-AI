// The race (Cell Rescue, mission 3): the muscle cell, built from code (no downloaded models or pictures). It is cut open along
// its length like a textbook drawing: long striped protein fibres that really shorten, glowing mitochondria between them, flat
// nuclei against the skin, tendon cords at both ends, and a blood vessel beside it with red blood cells rushing past.
import * as THREE from 'three';
import { jelly } from '../cell-rescue/world';

/** Half the length, half the width and the depth of the cell. The probe swims at y = 0, just at the cut edge. */
export const CELL = { long: 25, wide: 10.4, deep: 5.4 };
export const BLOOD_Z = -14.6;
export const HERO = new THREE.Vector3(8.6, -0.2, 0.6);
/** How much shorter the cell gets in a full pull. */
export const SHORTER = 0.17;
const FOG = '#2a0714';

/** Shared by every shader here. `pull` 0 = resting, 1 = fully shortened. */
export const u = {
  uTime: { value: 0 }, uPull: { value: 0 }, uBeat: { value: 0 }, uFlow: { value: 0 },
  uProbe: { value: new THREE.Vector3() }, uFocus: { value: new THREE.Vector3() }, uFog: { value: new THREE.Color(FOG) },
  uNoise: { value: null as THREE.Texture | null },
};
export const FOG_COLOR = FOG;

/** Soft random clouds, made once: the shaders read them instead of working them out for every pixel (slow laptops). */
export function noiseTexture(): THREE.DataTexture {
  const n = 256, data = new Uint8Array(n * n * 4);
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n);
    for (const [cells, k] of [[8, 0.5], [16, 0.27], [32, 0.15], [64, 0.08]] as const) {
      const g = Float32Array.from({ length: cells * cells }, rnd);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = (x / n) * cells, fy = (y / n) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
        const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
        const at = (i: number, j: number) => g[((iy + j) % cells) * cells + ((ix + i) % cells)];
        sum[y * n + x] += k * ((at(0, 0) * (1 - sx) + at(1, 0) * sx) * (1 - sy) + (at(0, 1) * (1 - sx) + at(1, 1) * sx) * sy);
      }
    }
    for (let i = 0; i < n * n; i++) data[i * 4 + c] = Math.min(255, Math.max(0, (sum[i] - 0.5) * 1.9 + 0.5) * 255);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ light: wet, warm flesh */

const HEAD = /* glsl */ `
  uniform float uTime, uPull, uBeat, uFlow; uniform vec3 uProbe, uFocus, uFog; uniform sampler2D uNoise;
  varying vec3 vW; varying vec3 vN; varying vec4 vA;`;

const LIGHT = /* glsl */ `
  // base colour, normal, how wet it looks, how much light comes from inside
  vec3 flesh(vec3 base, vec3 N, float wet, vec3 inner) {
    vec3 V = normalize(cameraPosition - vW);
    const vec3 L = vec3(-0.438, 0.813, 0.383);
    float nl = dot(N, L), wrap = pow(nl * 0.5 + 0.5, 1.7), nv = clamp(dot(N, V), 0.0, 1.0);
    vec3 amb = mix(vec3(0.26, 0.10, 0.20), vec3(0.62, 0.40, 0.40), N.y * 0.5 + 0.5);
    float deep = mix(0.42, 1.0, smoothstep(-6.2, -0.6, vW.y));
    vec3 c = base * (amb + vec3(1.55, 1.20, 0.98) * wrap) * deep;
    // light that has travelled through the flesh is red
    c += base * vec3(0.75, 0.16, 0.10) * pow(1.0 - abs(nl), 3.0) * 0.55 * deep;
    c += vec3(1.0, 0.40, 0.32) * pow(1.0 - nv, 3.4) * 0.42 * (0.35 + 0.65 * deep);
    vec3 H = normalize(L + V); float nh = clamp(dot(N, H), 0.0, 1.0);
    c += vec3(1.0, 0.90, 0.80) * (pow(nh, 70.0) * 0.75 + pow(nh, 14.0) * 0.10) * wet * deep;
    vec3 d = vW - uProbe; c += base * vec3(1.0, 0.92, 0.72) * exp(-dot(d, d) * 0.040) * 0.75;
    c += inner;
    c = pow(max(c, 0.0) * 0.47, vec3(1.34)); // deep, rich colours: the light parts must not wash out
    float fog = smoothstep(19.0, 47.0, length((vW.xz - uFocus.xz) * vec2(0.86, 1.05)));
    return mix(c, uFog, fog);
  }`;

const END = /* glsl */ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

interface FleshOptions { vertex: string; fragment: string; extra?: string; head?: string; uniforms?: Record<string, THREE.IUniform>; side?: THREE.Side }
/** `vertex` changes p (position), n (normal) and sets a (four free numbers); `fragment` must set gl_FragColor. */
function flesh({ vertex, fragment, extra = '', head = '', uniforms = {}, side = THREE.FrontSide }: FleshOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side, uniforms: { ...u, ...uniforms },
    vertexShader: `${HEAD} ${head}
      void main() {
        vec3 p = position, n = normal; vec4 a = vec4(uv, 0.0, 0.0);
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        ${vertex}
        vec4 w = m * vec4(p, 1.0); vW = w.xyz; vA = a;
        vN = mat3(m) * n; if (dot(vN, vN) < 1e-8) vN = vec3(0.0, 1.0, 0.0); // a zero normal becomes NaN, and the glow spreads it
        vN = normalize(vN);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `${HEAD} ${extra} ${LIGHT}
      void main() { vec3 N = vN / max(length(vN), 1e-4); if (!gl_FrontFacing) N = -N; ${fragment} ${END}`,
  });
}

/** The whole cell gets shorter and thicker. */
const SQUEEZE = `p.x *= 1.0 - ${SHORTER.toFixed(3)} * uPull; p.z *= 1.0 + 0.055 * uPull; p.y *= 1.0 + 0.05 * uPull;`;

/* ------------------------------------------------------------------ shapes */

/** How wide the cell is along its length (0-1): long and even, closing towards the tendons. */
export function profile(t: number): number { return Math.max(0.17, (1 - Math.min(1, Math.abs(t)) ** 3.4) ** 0.62); }

/** Half a pipe, open at the top. */
function trough(long: number, wide: number, deep: number, shape: (t: number) => number, nx: number, na: number, over = 0): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= nx; i++) {
    const s = (i / nx) * 2 - 1, t = Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.5), f = shape(t);
    for (let j = 0; j <= na; j++) {
      const a = -Math.PI - over + (j / na) * (Math.PI + 2 * over);
      pos.push(t * long, Math.sin(a) * deep * f, Math.cos(a) * wide * f); uv.push(t * long, j / na);
    }
  }
  const row = na + 1;
  for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) { const a = i * row + j; index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

function edge(long: number, wide: number, shape: (t: number) => number, r: number, y = 0): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [], n = 60;
  for (const side of [1, -1]) for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) / n) * 2 - 1, t = Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.7) * side;
    pts.push(new THREE.Vector3(t * long, y, side * wide * shape(t)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 420, r, 14, true);
}

/* ------------------------------------------------------------------ the cell */

export function makeCell(): THREE.Group {
  const g = new THREE.Group();
  const bed = new THREE.Mesh(trough(CELL.long, CELL.wide, CELL.deep, profile, 110, 40), flesh({
    side: THREE.DoubleSide, vertex: `a.zw = p.xz; ${SQUEEZE}`,
    fragment: /* glsl */ `
      vec4 k = texture2D(uNoise, vec2(vA.z * 0.011, vA.y * 0.8)), f = texture2D(uNoise, vec2(vA.z * 0.05 + 0.3, vA.y * 3.0));
      N = normalize(N + vec3(0.0, f.g - 0.5, (k.b - 0.5)) * 0.35);
      vec3 base = mix(vec3(0.34, 0.045, 0.085), vec3(0.66, 0.155, 0.150), k.r * 0.7 + f.r * 0.45);
      base = mix(base, vec3(0.90, 0.36, 0.30), smoothstep(0.80, 1.0, abs(vA.y * 2.0 - 1.0)) * 0.6);
      gl_FragColor = vec4(flesh(base, N, 0.55, vec3(0.0)), 1.0);`,
  }));
  // the cut edge of the cell's skin: a thick soft lip and a thin inner line
  const lip = (r: number, inset: number, y: number, inner: string, outer: string) => new THREE.Mesh(edge(CELL.long + 0.35 - inset, CELL.wide + 0.25 - inset, profile, r, y), flesh({
    vertex: `a.zw = p.xz; ${SQUEEZE} p.y += 0.07 * sin(position.x * 0.8 + uTime * 1.2);`,
    fragment: /* glsl */ `
      float k = texture2D(uNoise, vA.zw * 0.045).r;
      vec3 base = mix(${inner}, ${outer}, k);
      gl_FragColor = vec4(flesh(base, N, 1.0, base * 0.08), 1.0);`,
  }));
  g.add(bed, lip(0.46, 0, 0.06, 'vec3(0.80, 0.27, 0.25)', 'vec3(0.98, 0.56, 0.44)'), lip(0.13, 0.95, -0.12, 'vec3(1.0, 0.72, 0.55)', 'vec3(1.0, 0.86, 0.70)'));
  return g;
}

/* ------------------------------------------------------------------ the protein fibres */

const ROW = 2.18;
/** [z, y, radius] of each long fibre: they fill the bed of the cell, side by side. */
export const RODS: [number, number, number][] = Array.from({ length: 9 }, (_, i) => {
  const z = (i - 4) * ROW, r = 1.02 - Math.abs(i - 4) * 0.035;
  return [z, -CELL.deep * Math.sqrt(1 - (z / CELL.wide) ** 2) + r + 0.12, r];
});
/** Where a fibre at this z ends. */
const reach = (z: number) => CELL.long * (1 - Math.min(0.98, (Math.abs(z) + 0.6) / CELL.wide) ** (1 / 0.62)) ** (1 / 3.4);

const STRIPES = /* glsl */ `
  // the stripes: x = distance along the fibre at rest. The dark bands keep their length, only the light ones get shorter.
  vec3 stripes(float x, float streak, float pull, out float dark) {
    float f = abs(fract(x) - 0.5) * 2.0, w = fwidth(x) * 2.0 + 0.02;
    float A = min(0.84, 0.58 / (1.0 - 0.31 * pull));
    dark = 1.0 - smoothstep(A - w, A + w, f);
    float line = smoothstep(0.93 - w, 0.965, f), mid = 1.0 - smoothstep(0.05, 0.13 + w, f);
    vec3 c = mix(vec3(0.90, 0.33, 0.24), vec3(0.40, 0.030, 0.075), dark);
    c = mix(c, vec3(0.62, 0.10, 0.13), mid * 0.75);
    c = mix(c, vec3(1.0, 0.80, 0.60), line * 0.85);
    return c * (0.72 + 0.56 * streak);
  }`;

export function makeFibres(): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(1, 1, 2, 22, 72, true);
  geo.rotateZ(Math.PI / 2); // lies along x, from -1 to 1
  const rod = new Float32Array(RODS.length * 4);
  RODS.forEach(([z, y, r], i) => rod.set([reach(z), r, (i * 0.37) % 1, y], i * 4));
  geo.setAttribute('aRod', new THREE.InstancedBufferAttribute(rod, 4));
  const mat = flesh({
    head: 'attribute vec4 aRod;',
    vertex: /* glsl */ `
      float t = p.x, end = sqrt(max(1.0 - pow(abs(t), 9.0), 0.0)) * 0.94 + 0.06;
      a = vec4(t * aRod.x / 1.62 + (aRod.z - 0.5) * 0.16, uv.x * 6.28318, aRod.z, t);
      // a small wave runs through the fibre, and it swells while it is short
      float swell = 1.0 + 0.10 * uPull + 0.018 * sin(t * 14.0 + uTime * 1.3 + aRod.z * 20.0);
      p.yz *= aRod.y * end * swell; p.x = t * aRod.x * (1.0 - ${SHORTER.toFixed(3)} * uPull);`,
    extra: STRIPES,
    fragment: /* glsl */ `
      vec4 k = texture2D(uNoise, vec2(vA.x * 0.018 + vA.z, vA.y * 0.95493)), f = texture2D(uNoise, vec2(vA.x * 0.006 + vA.z * 3.0, vA.y * 3.02394));
      float streak = f.r * 0.65 + k.g * 0.35, dark;
      vec3 base = stripes(vA.x, streak, uPull, dark);
      // bundles of thin threads: they catch the light one by one
      N = normalize(N + vec3(0.0, sin(vA.y * 26.0 + k.r * 5.0), cos(vA.y * 26.0 + k.r * 5.0)) * 0.13 + vec3((dark - 0.5) * 0.10, 0.0, 0.0));
      float glow = uPull * (0.10 + 0.34 * exp(-pow((abs(vA.w) - 1.1 * (1.0 - uPull)) * 5.0, 2.0)));
      gl_FragColor = vec4(flesh(base, N, 0.85, vec3(1.0, 0.36, 0.16) * glow * (0.4 + dark)), 1.0);`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, RODS.length), m = new THREE.Matrix4();
  RODS.forEach(([z, y], i) => mesh.setMatrixAt(i, m.makeTranslation(0, y, z)));
  mesh.frustumCulled = false;
  return mesh;
}

/** The cords that tie the muscle to the bone: they are pulled in when the cell gets shorter. */
export function makeTendons(): THREE.Group {
  const g = new THREE.Group();
  const mat = flesh({
    vertex: '', fragment: /* glsl */ `
      float k = texture2D(uNoise, vec2(vA.x * 0.5, vA.y * 2.0)).r;
      gl_FragColor = vec4(flesh(mix(vec3(0.62, 0.40, 0.34), vec3(0.98, 0.86, 0.72), k), N, 0.7, vec3(0.0)), 1.0);`,
  });
  for (const s of [-1, 1]) {
    const side = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, r = i ? 1.15 : 0, y = Math.sin(a) * r * 0.75 - 0.8, z = Math.cos(a) * r;
      const pts = [-2.2, 0, 4, 10, 20, 34].map((x, k) => new THREE.Vector3(s * x, y * (1 + k * 0.10) + Math.sin(k * 1.4 + i) * 0.12 - k * 0.12, z * (1 + k * 0.30) + Math.sin(k + i * 2) * 0.2));
      side.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 0.46, 10), mat));
    }
    side.userData.side = s;
    g.add(side);
  }
  return g;
}

/** Soft tissue far below: no empty corner beside the cell. */
export function makeGround(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(190, 130), flesh({ vertex: '', fragment: `
    float a = texture2D(uNoise, vW.xz * vec2(0.010, 0.034)).r, b = texture2D(uNoise, vW.xz * vec2(0.022, 0.12) + 0.4).g;
    gl_FragColor = vec4(flesh(mix(vec3(0.24, 0.035, 0.075), vec3(0.74, 0.17, 0.16), a * 0.7 + b * 0.4), N, 0.2, vec3(0.03, 0.0, 0.006)), 1.0);` }));
  m.rotation.x = -Math.PI / 2; m.position.y = -8.5;
  return m;
}

/** The next muscle cells: dim, whole, out of the way. */
export function makeNeighbours(): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(1, 1, 130, 36, 1, true);
  geo.rotateZ(Math.PI / 2);
  const spots: [number, number, number][] = [[-26.5, -4.5, 8.2], [-43, -7, 8.6], [19.8, -6.2, 8.2], [36, -9, 8.6]];
  const mesh = new THREE.InstancedMesh(geo, flesh({
    vertex: 'a.zw = vec2((m * vec4(p, 1.0)).x, uv.x * 6.28318); p.yz *= 1.0 + 0.03 * uPull;', extra: STRIPES,
    fragment: /* glsl */ `
      float x = vA.z * (1.0 + 0.10 * uPull), dark; vec4 k = texture2D(uNoise, vec2(vA.z * 0.010, vA.w * 0.63662)), f = texture2D(uNoise, vec2(vA.z * 0.004, vA.w * 4.93380));
      vec3 base = stripes(x / 1.62, f.r, uPull, dark);
      base = mix(vec3(0.42, 0.055, 0.095), base, 0.36) * (0.55 + 0.6 * k.r);
      N = normalize(N + vec3(0.0, sin(vA.w * 60.0), cos(vA.w * 60.0)) * 0.10);
      gl_FragColor = vec4(flesh(base * 0.66, N, 0.45, vec3(0.0)), 1.0);`,
  }), spots.length), m = new THREE.Matrix4();
  spots.forEach(([z, y, r], i) => mesh.setMatrixAt(i, m.makeScale(1, r, r).setPosition(0, y, z)));
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ mitochondria */

/** The many small ones: they sit in rows between the fibres. */
export function makeMitochondria(low: boolean): { mesh: THREE.InstancedMesh; spots: THREE.Vector3[] } {
  const geo = new THREE.CapsuleGeometry(0.46, 1.15, 8, 20, 12);
  geo.rotateZ(Math.PI / 2);
  const spots: THREE.Vector3[] = [], turns: number[] = [];
  let seed = 5;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 8; i++) {
    const z = (i - 3.5) * ROW, top = Math.max(RODS[i][1] + RODS[i][2] * 0.5, RODS[i + 1][1] + RODS[i + 1][2] * 0.5), end = reach(z) - 2.4;
    const n = low ? 3 : 5;
    for (let k = 0; k < n; k++) {
      const x = -end + ((k + 0.25 + rnd() * 0.5) / n) * 2 * end;
      if (Math.hypot(x - HERO.x, z - HERO.z) < 4.2) continue;
      spots.push(new THREE.Vector3(x, top + 0.22, z)); turns.push((rnd() - 0.5) * 0.36);
    }
  }
  const mesh = new THREE.InstancedMesh(geo, flesh({
    vertex: /* glsl */ `
      float id = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;
      a = vec4(p, fract(id * 0.37)); p.z += 0.10 * sin(p.x * 2.0 + id); p += n * 0.03 * sin(uTime * 2.0 + id + p.x * 3.0);
      m[3].x *= 1.0 - ${SHORTER.toFixed(3)} * uPull;`,
    fragment: /* glsl */ `
      // the folded inner skin shines through
      float fold = sin(vA.x * 17.0 + sin(vA.z * 9.0 + vA.w * 9.0) * 1.1), line = smoothstep(-0.1, 0.9, fold);
      vec3 V = normalize(cameraPosition - vW); float nv = clamp(dot(N, V), 0.0, 1.0), breath = 0.75 + 0.25 * sin(uTime * 2.2 + vA.w * 30.0);
      vec3 base = mix(vec3(0.80, 0.20, 0.045), vec3(1.0, 0.50, 0.12), line);
      vec3 inner = mix(vec3(0.42, 0.10, 0.01), vec3(1.30, 0.62, 0.14), line) * nv * nv * (0.50 + 0.35 * uPull) * breath;
      gl_FragColor = vec4(flesh(base, N, 1.0, inner + vec3(1.0, 0.62, 0.30) * pow(1.0 - nv, 2.6) * 0.42), 1.0);`,
  }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => { const s = 0.84 + ((i * 7) % 5) * 0.07; mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(up, turns[i]), new THREE.Vector3(s, s, s))); });
  mesh.frustumCulled = false;
  return { mesh, spots };
}

export interface Hero { group: THREE.Group; glow: { value: number } }

/** The big one, cut open like the textbook figure: a smooth outer skin, and an inner skin with deep folds. */
export function makeHero(): Hero {
  const group = new THREE.Group(), glow = { value: 0 }, L = 3.5, W = 1.95, D = 1.55;
  const round = (t: number) => Math.max(0.02, (1 - Math.abs(t) ** 2.7) ** 0.5);
  const shell = new THREE.Mesh(trough(L, W, D, round, 48, 30, 0.16), flesh({
    side: THREE.DoubleSide, uniforms: { uGlow: glow }, extra: 'uniform float uGlow;', vertex: 'a.z = p.y;',
    fragment: /* glsl */ `
      float k = texture2D(uNoise, vA.xy * vec2(0.12, 0.9)).r, inside = gl_FrontFacing ? 1.0 : 0.0;
      vec3 V = normalize(cameraPosition - vW); float nv = clamp(dot(N, V), 0.0, 1.0);
      vec3 base = mix(vec3(0.82, 0.22, 0.07), vec3(1.0, 0.46, 0.17), k * 0.7 + 0.2);
      gl_FragColor = vec4(flesh(base, N, 1.0, mix(vec3(1.0, 0.55, 0.26) * pow(1.0 - nv, 2.4) * 0.35, vec3(0.62, 0.17, 0.02) * (0.65 + uGlow), inside)), 1.0);`,
  }));
  const rim = new THREE.Mesh(edge(L + 0.02, W + 0.02, round, 0.17, D * 0.16), flesh({
    vertex: '', fragment: 'gl_FragColor = vec4(flesh(vec3(1.0, 0.62, 0.36), N, 1.0, vec3(0.16, 0.07, 0.02)), 1.0);',
  }));
  // the inner skin: one closed line that runs in and out, drawn as a wall
  const path: THREE.Vector3[] = [], folds = 6, l = L * 0.84;
  const side = (s: 1 | -1, shift: number) => {
    for (let i = 0; i < folds; i++) {
      const x = ((i + shift) / folds) * 2 - 1, d = 0.30 / folds, w = (t: number) => W * 0.80 * round(t * 0.98);
      const inn = -s * W * (0.30 + 0.10 * Math.sin(i * 2.1)) * round(x) ;
      for (const [dx, z] of [[-d * 2.1, s * w(x - d * 2.1)], [-d, s * w(x) * 0.72], [-d * 0.62, inn], [d * 0.62, inn], [d, s * w(x) * 0.72], [d * 2.1, s * w(x + d * 2.1)]] as const) path.push(new THREE.Vector3((x + dx) * l * s, 0, z));
    }
  };
  side(1, 0.32); side(-1, 0.32);
  const wall = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path, true, 'catmullrom', 0.4), 520, 0.105, 8, true);
  wall.scale(1, 5.6, 1); wall.computeVertexNormals();
  const inner = new THREE.Mesh(wall, flesh({
    uniforms: { uGlow: glow }, extra: 'uniform float uGlow;', vertex: 'a.z = p.y;',
    fragment: /* glsl */ `
      float top = smoothstep(-0.25, 0.58, vA.z), run = 0.5 + 0.5 * sin(vA.x * 90.0 - uTime * 3.0);
      vec3 base = mix(vec3(0.86, 0.24, 0.04), vec3(1.0, 0.66, 0.22), top);
      gl_FragColor = vec4(flesh(base, N, 0.8, mix(vec3(0.30, 0.06, 0.0), vec3(1.05, 0.50, 0.10), top * top) * (0.42 + 0.22 * run * run + uGlow)), 1.0);`,
  }));
  inner.position.y = -0.34;
  // the upper half, clear as glass, so it still reads as a whole body
  const lid = new THREE.Mesh(trough(L, W, D, round, 40, 24), jelly({ color: '#ff9a55', rim: '#ffe3bd', alpha: 0.05, pow: 2.6, wobble: 0.02 }));
  lid.scale.y = -0.92; (lid.material as THREE.ShaderMaterial).side = THREE.DoubleSide; lid.position.y = D * 0.16; lid.renderOrder = 4;
  group.add(shell, rim, inner, lid);
  group.position.copy(HERO); group.rotation.y = -0.32;
  return { group, glow };
}

/* ------------------------------------------------------------------ nuclei: a muscle cell has many, flat against its skin */

export const NUCLEI: [number, number, number, number][] = [[-9.6, -1.1, -8.7, 0.06], [4.6, -1.0, -8.9, -0.04], [-15.6, -1.3, 7.4, 0.25], [13.4, -1.2, 8.1, -0.18]];
export function makeNuclei(): THREE.Group {
  const g = new THREE.Group();
  for (const [x, y, z, turn] of NUCLEI) {
    const n = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), jelly({ color: '#7a45b8', rim: '#f2c4ff', alpha: 0.62, wobble: 0.03, pow: 1.9 }));
    shell.scale.set(2.5, 0.95, 1.12);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), jelly({ color: '#4a1f86', rim: '#e6a6ff', alpha: 0.95, glow: 0.25, wobble: 0 }));
    core.position.set(0.5, 0.1, 0.1); core.renderOrder = -1;
    n.add(core, shell); n.position.set(x, y, z); n.rotation.set(z < 0 ? 0.5 : -0.5, turn, 0); n.userData.x = x;
    g.add(n);
  }
  return g;
}

/* ------------------------------------------------------------------ the blood vessel */

export const VESSEL = { r: 3.5, half: 48 };
interface Red { x: number; y: number; z: number; v: number; a: THREE.Vector3; spin: THREE.Vector3; at: THREE.Vector3 }
/** The first few red cells swim at the top, slower and flat: they show the oxygen they carry (blood.ts puts it on them). */
export const CARRIERS = 11;

export class Blood {
  readonly group = new THREE.Group();
  private readonly cells: THREE.InstancedMesh;
  private readonly reds: Red[] = [];
  /** 1 = the cell carries oxygen (bright red), 0 = it gave it away (dark red) */
  private readonly full: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly at = new THREE.Vector3();
  private readonly one = new THREE.Vector3();

  constructor(low: boolean) {
    const { r, half } = VESSEL, even = () => 1;
    const wall = new THREE.Mesh(trough(half, r, r * 0.92, even, 60, 26), flesh({
      side: THREE.DoubleSide, vertex: 'p.yz *= 1.0 + 0.035 * uBeat;',
      fragment: /* glsl */ `
        // thin flat cells, one beside the other, make the wall
        vec2 c = vec2(vA.x * 0.17 + floor(vA.y * 4.0) * 0.5, vA.y * 4.0), f = abs(fract(c) - 0.5);
        float seam = smoothstep(0.44, 0.50, max(f.x, f.y)), k = texture2D(uNoise, vA.xy * vec2(0.02, 0.6)).r;
        vec3 base = mix(vec3(0.50, 0.03, 0.055), vec3(0.78, 0.115, 0.11), k); base = mix(base, vec3(0.98, 0.42, 0.34), seam * 0.35);
        gl_FragColor = vec4(flesh(base, N, 0.8, vec3(0.09, 0.0, 0.004) * (1.0 + uBeat)), 1.0);`,
    }));
    const lipMat = flesh({ vertex: '', fragment: 'float k = texture2D(uNoise, vA.xy * vec2(3.0, 0.3)).r; gl_FragColor = vec4(flesh(mix(vec3(0.86, 0.22, 0.20), vec3(1.0, 0.50, 0.42), k), N, 1.0, vec3(0.05, 0.0, 0.0)), 1.0);' });
    for (const s of [-1, 1]) {
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, half * 2, 12, 1, true), lipMat);
      lip.rotation.z = Math.PI / 2; lip.position.set(0, 0.04, s * (r + 0.1)); this.group.add(lip);
    }
    // the clear yellow liquid that carries everything
    const plasma = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, r * 2, 1, 1), new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: `${HEAD} void main() { vA = vec4(uv, position.xy); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = vec3(0.0, 1.0, 0.0); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${HEAD} void main() {
        float a = texture2D(uNoise, vec2(vA.z * 0.012 - uFlow * 0.012, vA.y * 0.9)).r, b = texture2D(uNoise, vec2(vA.z * 0.03 - uFlow * 0.036, vA.y * 1.7 + 0.4)).g;
        float line = smoothstep(0.52, 0.86, a * 0.6 + b * 0.5), fog = smoothstep(19.0, 47.0, length((vW.xz - uFocus.xz) * vec2(0.86, 1.05)));
        gl_FragColor = vec4(mix(vec3(0.70, 0.16, 0.08), vec3(1.0, 0.52, 0.30), line), (0.05 + 0.15 * line) * (1.0 - fog)); ${END}`,
    }));
    plasma.rotation.x = -Math.PI / 2; plasma.position.y = 0.1; plasma.renderOrder = 3;

    // red blood cells: round, flat, hollowed on both sides
    const line: THREE.Vector2[] = [], n = 14, h = (k: number) => 0.40 * Math.sqrt(Math.max(0, 1 - k * k)) * (0.42 + 2.1 * k * k - 1.35 * k ** 4);
    for (let i = 0; i <= n; i++) line.push(new THREE.Vector2(Math.max(0.0001, Math.sin((i / n) * Math.PI / 2)), -h(Math.sin((i / n) * Math.PI / 2))));
    for (let i = n - 1; i >= 0; i--) line.push(new THREE.Vector2(Math.max(0.0001, Math.sin((i / n) * Math.PI / 2)), h(Math.sin((i / n) * Math.PI / 2))));
    const count = low ? 34 : 62;
    const disc = new THREE.LatheGeometry(line, 26);
    this.full = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
    disc.setAttribute('aFull', this.full);
    this.cells = new THREE.InstancedMesh(disc, flesh({
      side: THREE.DoubleSide, head: 'attribute float aFull;', vertex: 'a.xy = vec2(length(p.xz), aFull);',
      fragment: 'vec3 base = mix(vec3(0.52, 0.012, 0.022), vec3(0.92, 0.075, 0.060), smoothstep(0.15, 0.8, vA.x)); base = mix(base * vec3(0.46, 0.30, 0.9) + vec3(0.01, 0.0, 0.03), base, vA.y); gl_FragColor = vec4(flesh(base, N, 1.15, vec3(0.12, 0.004, 0.0) * vA.y), 1.0);',
    }), count);
    this.cells.frustumCulled = false;
    for (let i = 0; i < CARRIERS; i++) {
      this.reds.push({
        x: -half + ((i + 0.5) / CARRIERS) * 2 * half, y: -0.42, z: [-1.7, 1.2, -0.2, 2.0, -1.0][i % 5], v: 0.56,
        a: new THREE.Vector3(0.24, i, 0.1), spin: new THREE.Vector3(0, 0.5, 0), at: new THREE.Vector3(),
      });
    }
    for (let i = CARRIERS; i < count; i++) {
      const a = Math.random() * Math.PI, k = Math.sqrt(Math.random()) * (r - 1.15);
      this.reds.push({
        x: -half + ((i + Math.random()) / count) * 2 * half, y: -Math.sin(a) * k * 0.85 - 0.45, z: Math.cos(a) * k, v: 1.15 - 0.5 * (k / r) ** 2 + Math.random() * 0.12,
        a: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin: new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.2, -0.6 - Math.random()), at: new THREE.Vector3(),
      });
    }
    this.group.add(wall, plasma, this.cells);
    this.group.position.set(0, -0.35, BLOOD_Z);
  }

  /** Where the oxygen sits on carrier `i`, in the world. */
  seat(i: number, out: THREE.Vector3): THREE.Vector3 { return out.copy(this.reds[i].at).add(this.group.position).setY(this.reds[i].at.y + this.group.position.y + 0.5); }
  isFull(i: number): boolean { return this.full.getX(i) > 0.5; }
  empty(i: number): void { this.full.setX(i, 0); this.full.needsUpdate = true; }

  update(dt: number, time: number, speed: number): void {
    this.reds.forEach((c, i) => {
      c.x += c.v * speed * dt;
      if (c.x > VESSEL.half) { c.x -= VESSEL.half * 2; if (this.full.getX(i) < 1) { this.full.setX(i, 1); this.full.needsUpdate = true; } } // a new cell from the lungs
      c.a.addScaledVector(c.spin, dt * (0.35 + speed * 0.05));
      this.at.set(c.x, c.y + Math.sin(time * 1.6 + i) * 0.12, c.z + Math.sin(time * 0.9 + i * 2) * 0.18);
      c.at.copy(this.at);
      if (i < CARRIERS) this.e.set(c.a.x + Math.sin(time * 1.1 + i) * 0.1, c.a.y, c.a.z + Math.cos(time * 0.9 + i) * 0.1); else this.e.set(c.a.x, c.a.y, c.a.z);
      // the stream pulls the soft cells a little longer
      this.cells.setMatrixAt(i, this.m.compose(this.at, this.q.setFromEuler(this.e), this.one.setScalar(i < CARRIERS ? 1.32 : 1.02 + 0.06 * Math.sin(i))));
    });
    this.cells.instanceMatrix.needsUpdate = true;
  }
}
