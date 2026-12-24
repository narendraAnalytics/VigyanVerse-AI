// Cell Rescue: everything you see, built from code (no downloaded models or pictures). Shapes follow the NCERT figures:
// kidney-shaped guard cells round a pore (Fig. 5.3), chloroplasts with stacked discs, a xylem tube with spiral thickening.
import * as THREE from 'three';

/** Shared by every jelly shader: one time, one dawn (0 = night, 1 = full day), the probe's lamp. */
export const shared = {
  uTime: { value: 0 },
  uDawn: { value: 0 },
  uProbe: { value: new THREE.Vector3() },
  uFogNight: { value: new THREE.Color('#0d1033') },
  uFogDay: { value: new THREE.Color('#7fae5a') },
};

export const PORE_Z = -14;
export const CELL = { x: 17, z: 10 };
export const SUN_SPOT = new THREE.Vector3(-8.5, 0, 6);
export const CHLOROPLAST_HOME = new THREE.Vector3(8, 0, 4.5);

/* ------------------------------------------------------------------ jelly: soft, wet, lit from the rim */

const jellyVertex = /* glsl */ `
  uniform float uTime; uniform float uWobble;
  varying vec3 vN; varying vec3 vW;
  void main() {
    vec3 p = position;
    p += normal * uWobble * (sin(position.x * 1.7 + uTime * 1.3) + sin(position.y * 2.1 + uTime * 1.1) + sin(position.z * 1.9 + uTime * 0.9)) * 0.33;
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
      p += normal * uWobble * sin(uTime * 1.2 + instanceMatrix[3].x * 2.0) * 0.4;
    #endif
    vec4 w = m * vec4(p, 1.0);
    vW = w.xyz;
    vN = mat3(m) * normal;
    if (dot(vN, vN) < 1e-8) vN = vec3(0.0, 1.0, 0.0); // a zero normal would become NaN, and the glow spreads one NaN pixel over the whole screen
    vN = normalize(vN);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const jellyFragment = /* glsl */ `
  uniform vec3 uColor; uniform vec3 uRim; uniform float uAlpha; uniform float uPow; uniform float uGlow; uniform float uDawn;
  uniform vec3 uProbe;
  varying vec3 vN; varying vec3 vW;
  void main() {
    vec3 V = normalize(cameraPosition - vW);
    vec3 N = vN / max(length(vN), 1e-4);
    if (!gl_FrontFacing) N = -N;
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uPow);
    vec3 L = normalize(vec3(-0.45, 0.85, 0.35));
    float wrap = dot(N, L) * 0.5 + 0.5;
    vec3 sky = mix(vec3(0.42, 0.5, 0.95), vec3(1.12, 1.04, 0.78), uDawn);
    vec3 c = uColor * (0.3 + 0.8 * wrap) * sky;
    c += uRim * rim * mix(0.75, 0.68, uDawn);
    float lamp = exp(-dot(vW - uProbe, vW - uProbe) * 0.035);
    c += uColor * lamp * 0.55 * (1.0 - 0.6 * uDawn);
    c += uColor * uGlow;
    float spec = pow(clamp(dot(reflect(-L, N), V), 0.0, 1.0), 48.0);
    c += vec3(1.0, 0.97, 0.88) * spec * mix(0.35, 0.8, uDawn);
    gl_FragColor = vec4(c, clamp(mix(uAlpha, 1.0, rim * 0.8) + spec * 0.3, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export interface JellyOptions { color: string; rim: string; alpha?: number; pow?: number; wobble?: number; glow?: number; side?: THREE.Side; solid?: boolean }

export function jelly({ color, rim, alpha = 0.55, pow = 2.2, wobble = 0.06, glow = 0, side = THREE.FrontSide, solid = false }: JellyOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: jellyVertex, fragmentShader: jellyFragment, transparent: !solid, depthWrite: solid, side,
    uniforms: {
      uTime: shared.uTime, uDawn: shared.uDawn, uProbe: shared.uProbe,
      uColor: { value: new THREE.Color(color) }, uRim: { value: new THREE.Color(rim) },
      uAlpha: { value: solid ? 1 : alpha }, uPow: { value: pow }, uWobble: { value: wobble }, uGlow: { value: glow },
    },
  });
}

/* ------------------------------------------------------------------ the floor: neighbour cells below, sky beyond the leaf */

const FLOOR = { w: 220, d: 180 };

/** The cell pattern and the mist are costly to work out, so they are drawn ONCE into a texture (slow laptops, 2026-12-23). */
function bakePattern(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(2048, 1536, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
  rt.texture.anisotropy = 4;
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      vec2 hash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i).x, hash(i + vec2(1, 0)).x, f.x), mix(hash(i + vec2(0, 1)).x, hash(i + vec2(1, 1)).x, f.x), f.y);
      }
      float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
      // distance to the nearest cell wall + a number per cell
      vec3 cells(vec2 x) {
        vec2 n = floor(x), f = fract(x), mr, mg; float md = 8.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(i, j), o = 0.5 + 0.38 * sin(6.28 * hash(n + g)), r = g + o - f; float d = dot(r, r);
          if (d < md) { md = d; mr = r; mg = g; }
        }
        float wall = 8.0;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          vec2 g = mg + vec2(i, j), o = 0.5 + 0.38 * sin(6.28 * hash(n + g)), r = g + o - f;
          if (dot(mr - r, mr - r) > 0.0001) wall = min(wall, dot(0.5 * (mr + r), normalize(r - mr)));
        }
        return vec3(wall, hash(n + mg));
      }
      void main() {
        vec2 p = vec2((vUv.x - 0.5) * ${FLOOR.w.toFixed(1)}, (0.5 - vUv.y) * ${FLOOR.d.toFixed(1)});
        vec3 c = cells(p * 0.105 + 0.35 * vec2(fbm(p * 0.12), fbm(p * 0.12 + 9.0)));
        gl_FragColor = vec4(1.0 - smoothstep(0.0, 0.11, c.x), smoothstep(0.0, 0.5, c.x), c.y, fbm(p * 0.09));
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene();
  quad.frustumCulled = false;
  scene.add(quad);
  renderer.setRenderTarget(rt);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose(); mat.dispose();
  return rt;
}

export function makeFloor(renderer: THREE.WebGLRenderer): { mesh: THREE.Mesh; pattern: THREE.WebGLRenderTarget } {
  const pattern = bakePattern(renderer);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uPattern: { value: pattern.texture }, uSpot: { value: SUN_SPOT }, uSun: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uDawn; uniform vec3 uProbe; uniform vec3 uFogNight; uniform vec3 uFogDay; uniform vec3 uSpot; uniform float uSun; uniform sampler2D uPattern;
      varying vec3 vW;
      void main() {
        vec2 p = vW.xz;
        vec2 at = vec2(p.x / ${FLOOR.w.toFixed(1)} + 0.5, 0.5 - p.y / ${FLOOR.d.toFixed(1)});
        vec4 pat = texture2D(uPattern, at);
        vec3 c = vec3(0.0, pat.b, 0.0); float wall = pat.r, body = pat.g;
        vec3 nightLeaf = mix(vec3(0.012, 0.035, 0.075), vec3(0.025, 0.085, 0.11), body * (0.5 + c.y)) + wall * vec3(0.02, 0.10, 0.12);
        vec3 dayLeaf = mix(vec3(0.018, 0.085, 0.022), vec3(0.06, 0.21, 0.04), body * (0.5 + 0.7 * c.y)) + wall * vec3(0.07, 0.15, 0.03);
        vec3 leaf = mix(nightLeaf, dayLeaf, uDawn);
        // the air outside: night mist, then a dawn sky
        float mist = texture2D(uPattern, at + vec2(uTime * 0.0012, uTime * 0.0008)).a;
        float far = smoothstep(-14.0, -44.0, p.y);
        vec3 nightAir = mix(vec3(0.018, 0.022, 0.09), vec3(0.075, 0.055, 0.21), mist);
        vec3 dayAir = mix(mix(vec3(0.95, 0.42, 0.30), vec3(1.0, 0.66, 0.34), mist), vec3(1.0, 0.80, 0.52), far);
        vec3 air = mix(nightAir + far * vec3(0.05, 0.02, 0.09), dayAir * 0.62, uDawn);
        float outside = smoothstep(-13.2, -15.5, p.y + (mist - 0.5) * 1.2);
        vec3 col = mix(leaf, air, outside);
        // sunlight through water: moving bright lines
        vec2 q = p * 0.45; float t = uTime * 0.6;
        float ca = pow(1.0 - abs(sin(q.x * 1.3 + sin(q.y * 1.7 + t) + t * 0.4) * sin(q.y * 1.2 + sin(q.x * 1.5 - t * 0.8))), 7.0);
        col += ca * uDawn * (1.0 - outside) * vec3(0.075, 0.085, 0.018);
        float spot = 1.0 - smoothstep(2.2, 5.2, distance(p, uSpot.xz + vec2(-1.2, -2.4)));
        col += spot * uSun * vec3(0.62, 0.46, 0.10);
        float lamp = exp(-dot(p - uProbe.xz, p - uProbe.xz) * 0.018);
        col += lamp * mix(vec3(0.05, 0.11, 0.13), vec3(0.05, 0.05, 0.02), uDawn);
        float fog = smoothstep(26.0, 70.0, distance(p, uProbe.xz));
        col = mix(col, mix(uFogNight, mix(uFogDay * 0.45, vec3(0.75, 0.42, 0.25), outside), uDawn), fog);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR.w, FLOOR.d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = -6;
  m.renderOrder = -10;
  return { mesh: m, pattern };
}

/* ------------------------------------------------------------------ the leaf cell */

/** A rounded-box outline in the xz plane (superellipse). */
function outline(a: number, b: number, n = 4): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    pts.push(new THREE.Vector3(Math.sign(c) * Math.abs(c) ** (2 / n) * a, 0, Math.sign(s) * Math.abs(s) ** (2 / n) * b));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

export function makeCell(): THREE.Group {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.TubeGeometry(outline(CELL.x, CELL.z), 160, 0.75, 12, true), jelly({ color: '#5aa84a', rim: '#d8ff9a', alpha: 0.28, wobble: 0.05 }));
  wall.scale.y = 2.6;
  const inner = new THREE.Mesh(new THREE.TubeGeometry(outline(CELL.x - 1, CELL.z - 1), 160, 0.16, 8, true), jelly({ color: '#8fe0c0', rim: '#e6fff0', alpha: 0.5, wobble: 0.04 }));
  g.add(wall, inner);
  return g;
}

/** A flat, soft ball with a darker core: the nucleus. */
export function makeNucleus(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 18), jelly({ color: '#7a3b9c', rim: '#f0b0ff', alpha: 0.95, glow: 0.25 })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(2.6, 40, 28), jelly({ color: '#8d62c9', rim: '#e8c8ff', alpha: 0.34, wobble: 0.1 })));
  g.children[0].position.set(0.5, 0.4, 0.3);
  // pores of the nuclear envelope
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), jelly({ color: '#c9a0ff', rim: '#ffffff', alpha: 0.8 }), 60);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 60; i++) {
    const y = 1 - (i / 59) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    dots.setMatrixAt(i, m.makeTranslation(Math.cos(a) * r * 2.62, y * 2.62, Math.sin(a) * r * 2.62));
  }
  g.add(dots);
  return g;
}

export function makeVacuole(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(4.2, 56, 40), jelly({ color: '#3f8fb8', rim: '#bdf0ff', alpha: 0.2, wobble: 0.22, pow: 2.6 }));
  m.scale.set(1.12, 0.62, 0.86);
  return m;
}

export interface Chloroplast { group: THREE.Group; shell: THREE.ShaderMaterial; discs: THREE.ShaderMaterial }

/** An oval green body with stacks of discs inside. */
export function makeChloroplast(size: number, detail = true): Chloroplast {
  const group = new THREE.Group();
  const shell = jelly({ color: '#3fae35', rim: '#c8ff7a', alpha: 0.32, wobble: 0.05 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, detail ? 48 : 24, detail ? 32 : 16), shell);
  body.scale.set(size, size * 0.52, size * 0.64);
  const discs = jelly({ color: '#1f8a2c', rim: '#a8ff66', alpha: 0.95, wobble: 0, glow: 0.12 });
  const stacks = detail ? 9 : 5, high = detail ? 6 : 4;
  const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17 * size, 0.17 * size, 0.055 * size, detail ? 20 : 12), discs, stacks * high);
  const m = new THREE.Matrix4();
  for (let i = 0; i < stacks; i++) {
    const a = i * 2.4, r = i === 0 ? 0 : 0.3 + (i % 3) * 0.13;
    for (let k = 0; k < high; k++) inst.setMatrixAt(i * high + k, m.makeTranslation(Math.cos(a) * r * size * 1.35, (k - (high - 1) / 2) * 0.085 * size, Math.sin(a) * r * size * 0.75));
  }
  group.add(inst, body);
  return { group, shell, discs };
}

export function makeMitochondrion(): THREE.Group {
  const g = new THREE.Group();
  const folds: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) folds.push(new THREE.Vector3((i / 40 - 0.5) * 2.1, 0, Math.sin(i * 1.25) * 0.34));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(folds), 90, 0.07, 6), jelly({ color: '#ff9a4a', rim: '#ffe0b0', alpha: 0.95, wobble: 0, glow: 0.2 })));
  const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 1.6, 10, 24), jelly({ color: '#d8622f', rim: '#ffc890', alpha: 0.34 }));
  shell.rotation.z = Math.PI / 2;
  g.add(shell);
  return g;
}

/* ------------------------------------------------------------------ the pore: two guard cells that swell with water */

export class GuardCell {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private readonly side: -1 | 1;
  private shown = -1;
  private readonly rows = 44;
  private readonly ring = 18;

  constructor(side: -1 | 1) {
    this.side = side;
    this.mat = jelly({ color: '#3f9a55', rim: '#d4ffb0', alpha: 0.5, wobble: 0.05 });
    const geo = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 1, 0)), this.rows, 1, this.ring, false);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.z = PORE_Z;
    this.shape(0);
    // small chloroplasts, as in the textbook figure
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), jelly({ color: '#2c9a30', rim: '#b8ff70', alpha: 0.95, glow: 0.1 }));
      c.scale.set(1, 0.7, 0.7);
      c.userData.k = (i - 1.5) / 2.2;
      this.mesh.add(c);
    }
  }

  /** Half the width of the pore at the probe's height. */
  static gap(turgor: number): number { return 0.05 + turgor * 1.85; }
  static radius(turgor: number): number { return 1.0 + turgor * 0.32; }

  /** Limp: straight, the two cells touch. Full of water: swollen and bowed, the pore opens. */
  shape(turgor: number): void {
    if (Math.abs(turgor - this.shown) < 0.002) return;
    this.shown = turgor;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const half = 3.3, r0 = GuardCell.radius(turgor), mid = GuardCell.gap(turgor) + r0;
    for (let i = 0; i <= this.rows; i++) {
      const k = (i / this.rows) * 2 - 1; // -1 bottom, 1 top
      const bow = Math.cos((k * Math.PI) / 2);
      const x = r0 * 0.78 + (mid - r0 * 0.78) * bow;
      const y = k * half * (1 - 0.06 * turgor);
      const r = Math.max(0.03, r0 * Math.sqrt(Math.max(0, 1 - Math.abs(k) ** 5))); // never 0: the tip needs a real normal
      for (let j = 0; j <= this.ring; j++) {
        const a = (j / this.ring) * Math.PI * 2;
        pos.setXYZ(i * (this.ring + 1) + j, this.side * (x + Math.cos(a) * r), y, Math.sin(a) * r * 0.95 * -this.side);
      }
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
    for (const c of this.mesh.children) {
      const k = c.userData.k as number;
      c.position.set(this.side * (r0 * 0.78 + (mid - r0 * 0.78) * Math.cos((k * Math.PI) / 2)), k * half, 0.15);
    }
  }
}

/** The leaf's skin on both sides of the pore: a row of plump cells. */
export function makeSkin(): THREE.InstancedMesh {
  const spots: [number, number, number, number][] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    const x = s * (6.1 + i * 3.5);
    spots.push([x, 1.5 + Math.sin(i * 2.3 + s) * 0.3, PORE_Z + Math.sin(i * 1.7) * 0.35, 1]);
    spots.push([x + s * 1.5, -1.7, PORE_Z + 0.25 + Math.cos(i * 1.3) * 0.35, 1.06]);
  }
  const geo = new THREE.SphereGeometry(1, 28, 20);
  const p = geo.attributes.position as THREE.BufferAttribute; // a rounded brick, not a ball
  for (let i = 0; i < p.count; i++) {
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.62;
    p.setXYZ(i, f(p.getX(i)), f(p.getY(i)), f(p.getZ(i)));
  }
  geo.computeVertexNormals();
  const m = new THREE.InstancedMesh(geo, jelly({ color: '#4f9c74', rim: '#c8ffe0', alpha: 0.26, wobble: 0.05 }), spots.length);
  const mat = new THREE.Matrix4();
  spots.forEach(([x, y, z, s], i) => m.setMatrixAt(i, mat.makeScale(1.78 * s, 1.62 * s, 1.35 * s).setPosition(x, y, z)));
  m.frustumCulled = false;
  return m;
}

/* ------------------------------------------------------------------ xylem: a tube with spiral thickening */

export function makeXylem(): THREE.Group {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 60, 36, 1, true), jelly({ color: '#2f7fc0', rim: '#a8e4ff', alpha: 0.2, side: THREE.DoubleSide }));
  tube.rotation.x = Math.PI / 2;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 700; i++) { const a = i * 0.24; pts.push(new THREE.Vector3(Math.cos(a) * 2.45, Math.sin(a) * 2.45, (i / 700 - 0.5) * 60)); }
  const spiral = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 1100, 0.16, 6), jelly({ color: '#c98a4a', rim: '#ffe2b0', alpha: 0.85, wobble: 0 }));
  g.add(tube, spiral);
  g.position.set(-22.5, -0.6, 0);
  return g;
}

/* ------------------------------------------------------------------ molecules (ball and stick, the usual colours) */

export type Kind = 'co2' | 'water' | 'o2';
const ball = new THREE.SphereGeometry(1, 20, 16);
const stick = new THREE.CylinderGeometry(0.085, 0.085, 1, 8);
const atom = (color: string, glow: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.32, emissive: color, emissiveIntensity: glow });
const ATOMS = { C: atom('#3b4252', 0.35), O: atom('#f0443a', 0.42), H: atom('#f7f3ea', 0.32), N: atom('#3f6df0', 0.42), P: atom('#ff9a1f', 0.5) };
const stickMat = new THREE.MeshStandardMaterial({ color: '#d9d4c4', roughness: 0.5, emissive: '#d9d4c4', emissiveIntensity: 0.15 });
/** Shared shapes: never disposed with one game (they are tiny and used again on "Play again"). */
export const KEEP = new Set<unknown>([ball, stick, stickMat, ...Object.values(ATOMS)]);

function put(g: THREE.Group, a: keyof typeof ATOMS, r: number, x: number, y: number, z = 0): THREE.Vector3 {
  const m = new THREE.Mesh(ball, ATOMS[a]);
  m.scale.setScalar(r);
  m.position.set(x, y, z);
  g.add(m);
  return m.position;
}
function bond(g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, off = 0): void {
  const m = new THREE.Mesh(stick, stickMat);
  m.position.lerpVectors(a, b, 0.5);
  m.position.y += off;
  m.scale.y = a.distanceTo(b);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.add(m);
}

export function makeMolecule(kind: Kind): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'co2') {
    const c = put(g, 'C', 0.36, 0, 0), l = put(g, 'O', 0.32, -0.78, 0), r = put(g, 'O', 0.32, 0.78, 0);
    for (const o of [-0.1, 0.1]) { bond(g, c, l, o); bond(g, c, r, o); }
  } else if (kind === 'o2') {
    const l = put(g, 'O', 0.34, -0.38, 0), r = put(g, 'O', 0.34, 0.38, 0);
    for (const o of [-0.1, 0.1]) bond(g, l, r, o);
  } else {
    // the game carries water two molecules at a time (6 pairs = the 12 H2O of the equation)
    for (const [x, y, z] of [[-0.42, 0.16, 0], [0.46, -0.2, 0.25]]) {
      const o = put(g, 'O', 0.31, x, y, z), a = put(g, 'H', 0.19, x - 0.33, y - 0.29, z), b = put(g, 'H', 0.19, x + 0.33, y - 0.29, z);
      bond(g, o, a); bond(g, o, b);
    }
  }
  return g;
}

/** One water molecule (mission 3: the breakdown of pyruvate). */
export function makeWater(): THREE.Group {
  const g = new THREE.Group(), o = put(g, 'O', 0.36, 0, 0.12);
  for (const s of [-1, 1]) bond(g, o, put(g, 'H', 0.22, s * 0.42, -0.24));
  return g;
}

/** One phosphate group at x: the orange ball, and its small oxygen arms. */
function phosphateAt(g: THREE.Group, x: number): THREE.Vector3 {
  const p = put(g, 'P', 0.42, x, 0);
  for (const s of [-1, 1]) bond(g, p, put(g, 'O', 0.21, x, 0.12 * s, 0.68 * s));
  return p;
}
export function makePhosphate(): THREE.Group {
  const g = new THREE.Group(), p = phosphateAt(g, 0);
  for (const s of [-1, 1]) bond(g, p, put(g, 'O', 0.21, 0.66 * s, 0.1, 0));
  return g;
}
/** Where the third phosphate of ATP sits (makeAdenosine). */
export const ATP_END = 2.05;
/** ADP (2 phosphates) or ATP (3), simplified (mission 3): a double ring, the sugar ring, then the phosphates in a row. */
export function makeAdenosine(phosphates: 2 | 3): THREE.Group {
  const g = new THREE.Group();
  const ring = (cx: number, r: number, n: number, turn: number, atoms: ('C' | 'N' | 'O')[]) => {
    const at = atoms.map((a, i) => { const k = turn + (i / n) * Math.PI * 2; return put(g, a, 0.23, cx + Math.cos(k) * r, 0, Math.sin(k) * r); });
    at.forEach((p, i) => bond(g, p, at[(i + 1) % n]));
    return at;
  };
  const base = ring(-2.35, 0.56, 6, 0, ['C', 'N', 'C', 'N', 'C', 'C']), sugar = ring(-1.15, 0.44, 5, Math.PI, ['C', 'C', 'C', 'C', 'O']);
  bond(g, base[0], sugar[0]);
  let from = sugar[2];
  for (let i = 0; i < phosphates; i++) { const p = phosphateAt(g, ATP_END - (2 - i) * 1.05); bond(g, from, p); from = p; }
  return g;
}

/** Urea, CO(NH2)2: a waste the blood carries (mission 3). */
export function makeUrea(): THREE.Group {
  const g = new THREE.Group(), c = put(g, 'C', 0.36, 0, 0), o = put(g, 'O', 0.32, 0, 0, -0.8);
  for (const y of [-0.1, 0.1]) bond(g, c, o, y);
  for (const s of [-1, 1]) {
    const n = put(g, 'N', 0.33, s * 0.72, 0, 0.42);
    bond(g, c, n);
    for (const [x, z] of [[1.16, 0.2], [0.74, 0.92]]) bond(g, n, put(g, 'H', 0.19, s * x, 0, z));
  }
  return g;
}

/** Pyruvate, CH3-CO-COOH: half of a glucose, three carbons (mission 3). */
export function makePyruvate(): THREE.Group {
  const g = new THREE.Group(), a = put(g, 'C', 0.4, -1.15, -0.1), b = put(g, 'C', 0.4, 0, 0.12), c = put(g, 'C', 0.4, 1.15, -0.1);
  bond(g, a, b); bond(g, b, c);
  for (const [y, z] of [[0.5, 0.45], [0.35, -0.55], [-0.65, 0.05]]) bond(g, a, put(g, 'H', 0.19, -1.6, y, z));
  const o = put(g, 'O', 0.33, 0, 0.12, -0.95), p = put(g, 'O', 0.33, 1.65, -0.1, -0.8), q = put(g, 'O', 0.33, 1.75, -0.1, 0.66);
  for (const y of [-0.1, 0.1]) { bond(g, b, o, y); bond(g, c, p, y); }
  bond(g, c, q); bond(g, q, put(g, 'H', 0.19, 2.2, -0.1, 0.9));
  return g;
}

/** Glucose: a ring of five carbons and one oxygen with its OH arms (the C-H bonds are left out). */
export function makeGlucose(): THREE.Group {
  const g = new THREE.Group();
  const ring: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    ring.push(put(g, i === 0 ? 'O' : 'C', 0.34, Math.cos(a) * 1.15, i % 2 ? 0.16 : -0.16, Math.sin(a) * 1.15));
  }
  ring.forEach((p, i) => bond(g, p, ring[(i + 1) % 6]));
  for (let i = 1; i <= 5; i++) {
    const out = new THREE.Vector3(ring[i].x, 0, ring[i].z).normalize(), up = i % 2 ? 0.5 : -0.5;
    let from = ring[i], base = ring[i].clone().addScaledVector(out, 0.75).setY(up);
    if (i === 5) { const c = put(g, 'C', 0.32, base.x, base.y, base.z); bond(g, from, c); from = c; base = c.clone().addScaledVector(out, 0.7).setY(up + 0.45); }
    const o = put(g, 'O', 0.29, base.x, base.y, base.z), h = base.clone().addScaledVector(out, 0.42).setY(base.y + Math.sign(up) * 0.18);
    bond(g, from, o); put(g, 'H', 0.18, h.x, h.y, h.z);
  }
  return g;
}

/* ------------------------------------------------------------------ pictures drawn on a canvas: glow, name tags */

export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(0.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function nameTag(text: string, paper: string, ink: string, height: number): THREE.Sprite {
  const c = document.createElement('canvas');
  const x = c.getContext('2d')!;
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-literata').trim() || 'Georgia';
  const font = `600 56px ${family}, Georgia, serif`;
  x.font = font;
  c.width = Math.ceil(x.measureText(text).width) + 56; c.height = 92;
  x.font = font; // a canvas forgets its font when resized
  x.fillStyle = paper; x.beginPath(); x.roundRect(3, 3, c.width - 6, c.height - 6, 40); x.fill();
  x.fillStyle = ink; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  s.scale.set((height * c.width) / c.height, height, 1);
  s.renderOrder = 20;
  return s;
}

/* ------------------------------------------------------------------ the probe: a small brass submarine */

export interface Probe { group: THREE.Group; hull: THREE.Group; flame: THREE.Mesh; prop: THREE.Object3D }

export function makeProbe(): Probe {
  const group = new THREE.Group(), hull = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: '#e8b04a', roughness: 0.32, metalness: 0.55, emissive: '#a8641a', emissiveIntensity: 0.35 });
  const cream = new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: 0.45, emissive: '#8a7a58', emissiveIntensity: 0.35 });
  const green = new THREE.MeshStandardMaterial({ color: '#1f7f78', roughness: 0.4, emissive: '#0f4f4a', emissiveIntensity: 0.6 });
  // nose points to +z in the hull's own space
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 0.72, 12, 28), cream);
  body.rotation.x = Math.PI / 2;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.535, 0.075, 10, 36), brass);
  const band2 = band.clone(); band2.position.z = -0.42; band2.scale.setScalar(0.98);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 20), new THREE.MeshPhysicalMaterial({ color: '#8ff5e4', roughness: 0.05, transparent: true, opacity: 0.72, emissive: '#2fd6bd', emissiveIntensity: 0.55, clearcoat: 1 }));
  dome.position.set(0, 0.42, 0.18); dome.scale.set(1, 0.82, 1.15);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 8, 30), brass);
  collar.rotation.x = Math.PI / 2; collar.position.set(0, 0.42, 0.18); collar.scale.y = 1.12;
  hull.add(body, band, band2, dome, collar);
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 10), green);
    fin.scale.set(1.25, 0.18, 0.62); fin.position.set(s * 0.68, -0.05, -0.32); fin.rotation.y = s * 0.45;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.1, 1.4) }));
    lamp.position.set(s * 0.24, -0.06, 0.84);
    hull.add(fin, lamp);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 10), green);
  tail.scale.set(0.16, 1.05, 0.62); tail.position.set(0, 0.36, -0.62);
  const prop = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), brass);
    blade.scale.set(0.42, 1.25, 0.14);
    blade.position.set(Math.sin((i * Math.PI * 2) / 3) * 0.22, Math.cos((i * Math.PI * 2) / 3) * 0.22, 0);
    blade.rotation.z = (-i * Math.PI * 2) / 3;
    prop.add(blade);
  }
  prop.position.z = -1.0;
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.3, 18, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 1.5), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.rotation.x = -Math.PI / 2; flame.position.z = -1.6;
  hull.add(tail, prop, flame);
  group.add(hull);
  return { group, hull, flame, prop };
}
