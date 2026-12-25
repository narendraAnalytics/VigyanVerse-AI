// Superbug Survival: the living bacteria. A real simulation (they swim straight, turn, push each other aside, grow, pinch in two
// and pass their pumps on), drawn with ONE instanced draw: body, tails and pumps are one shape, bent and lit in the shader.
import * as THREE from 'three';
import { u } from './world';

/** Half the thickness of a bacterium, half the length of a newborn and of one that is ready to split. */
export const THICK = 0.4;
const YOUNG = 0.52, GROWN = 1.02;
const MAX = 900, CELL = 2.6;

/** A round part of the plate its bacteria cannot leave (job 4). */
export interface Home { x: number; z: number; r: number }
export interface Bug {
  home?: Home; /** it neither grows nor splits */ still?: boolean;
  x: number; z: number; /** where it swims to */ way: number;
  /** half the straight part of its body */ half: number;
  /** 0-1 while it pinches in two, else 0 */ pinch: number;
  strong: boolean; /** what it looks like without pumps: grains of stored food inside (they look a little like pumps) */ grains: boolean;
  speed: number; turn: number; run: number; pace: number; seed: number; y: number;
  /** 0 = alive; 0-1 while it bursts and fades */ dead: number; /** seconds until the medicine has worked */ fuse: number;
  /** the student's mark: 0 none, 1 = on (the colour follows softly) */ mark: number; tint: number; /** a wrong mark: it flashes and darts away */ fright: number;
  /** its pumps at work, 0-1 */ busy: number; /** 0 = free; 0-1 while the probe lifts it out of the dish (job 3) */ lift: number;
}

const { clamp, damp } = THREE.MathUtils;
const rnd = Math.random;

/* ------------------------------------------------------------------ the shape */

/** One shape for all: `aPart` 0 = body, 1 = tail, 2 = pump. The shader puts every point in its place. */
function bugShape(low: boolean): THREE.InstancedBufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], extra: number[] = [], index: number[] = [];
  // the body: a rod along x with a radius of 1; x of the straight part runs from -1 to 1 and is stretched in the shader
  const round = low ? 10 : 16, cap = low ? 4 : 6, mid = low ? 6 : 10, rows: [number, number, number][] = []; // [straight x, cap x, radius]
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * (Math.PI / 2); rows.push([-1, -Math.cos(a), Math.sin(a)]); }
  for (let i = 1; i < mid; i++) rows.push([-1 + (2 * i) / mid, 0, 1]);
  for (let i = cap; i >= 0; i--) { const a = (i / cap) * (Math.PI / 2); rows.push([1, Math.cos(a), Math.sin(a)]); }
  rows.forEach(([sx, cx, r]) => {
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2, y = Math.cos(a), z = Math.sin(a);
      pos.push(sx, y * r, z * r); nor.push(cx, y * r, z * r); part.push(0); extra.push(cx, 0, 0);
    }
  });
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < round; j++) { const a = i * (round + 1) + j, b = a + round + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  // three thin tails at the back end, as flat ribbons
  const bits = low ? 7 : 12;
  for (let k = 0; k < 3; k++) {
    const from = pos.length / 3;
    for (let i = 0; i <= bits; i++) for (const s of [-1, 1]) { pos.push(i / bits, s, 0); nor.push(0, 1, 0); part.push(1); extra.push(i / bits, k - 1, s); }
    for (let i = 0; i < bits; i++) { const a = from + i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  // the pumps: small open gates that stand in the wall, most of them on the side we look at
  const gates = 11, sides = 7;
  for (let g = 0; g < gates; g++) {
    const at = -0.96 + (1.92 * g) / (gates - 1), around = (g % 3 - 1) * 0.86 + (g % 2 ? 0.22 : -0.16), from = pos.length / 3;
    for (const [r, h] of [[0.2, -0.05], [0.24, 0.3], [0.11, 0.33], [0.09, 0.1]]) for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      pos.push(Math.cos(a) * r, h, Math.sin(a) * r); nor.push(Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8); part.push(2); extra.push(at, around, h > 0.2 ? 1 : 0);
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < sides; j++) { const a = from + i * (sides + 1) + j, b = a + sides + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  geo.setAttribute('aExtra', new THREE.Float32BufferAttribute(extra, 3));
  return geo;
}

const VERT = /* glsl */ `
  attribute float aPart; attribute vec3 aExtra;
  attribute vec4 aPlace;  // x, y, z, way
  attribute vec4 aLife;   // half length, pinch, dead, seed
  attribute vec4 aKind;   // pumps, grains, tint, busy
  attribute vec3 aMood;   // speed, fright, lift
  uniform float uTime; uniform vec3 uProbe; uniform float uLampR;
  varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec4 vLife; varying vec4 vKind; varying float vPart; varying float vLamp; varying float vEnd; varying float vFright;
  float waist(float x, float pinch) { return 1.0 - 0.94 * pinch * exp(-x * x / 0.075); }
  float bend(float x) { return sin(x * 1.5 - uTime * (2.0 + aMood.x * 3.2) + aLife.w * 40.0) * (0.022 + 0.030 * min(aMood.x, 1.6)) * (1.0 - step(0.001, aLife.z)); }
  void main() {
    float h = aLife.x, dead = aLife.z, R = ${THICK.toFixed(2)}; vec3 p, n = normal; vEnd = 0.0;
    vLamp = 1.0 - smoothstep(uLampR * 0.52, uLampR * 1.04, distance(aPlace.xz, uProbe.xz));
    // the medicine: it swells, its wall gives way, the empty shell sinks and shrinks
    float swell = 1.0 + 0.42 * smoothstep(0.0, 0.10, dead) - 0.62 * smoothstep(0.13, 0.42, dead);
    float r = R * swell;
    if (aPart < 0.5) {
      float x = position.x * h, w = waist(x, aLife.y);
      p = vec3(x + aExtra.x * R, position.yz * r * w); vO = vec3(p.x, position.yz * w);
      n = normalize(vec3(normal.x - (x * 12.0) * aLife.y * exp(-x * x / 0.075) * -0.34, normal.yz));
      p.y *= 1.0 - 0.45 * smoothstep(0.14, 0.5, dead);
      p.z += bend(p.x);
    } else if (aPart < 1.5) {
      float t = aExtra.x, live = 1.0 - smoothstep(0.02, 0.12, dead); vEnd = t;
      float wave = sin(t * 8.5 - uTime * (4.0 + aMood.x * 9.0) + aExtra.y * 2.2 + aLife.w * 30.0) * 0.17 * smoothstep(0.0, 0.35, t);
      p = vec3(-h - R * 0.86 - t * (1.7 + 0.5 * fract(aLife.w * 7.0 + aExtra.y * 0.37)) * live, 0.02 - t * 0.12, aExtra.y * (0.10 + 0.40 * t) + wave + bend(-h));
      p.z += aExtra.z * 0.026 * (1.0 - 0.55 * t) * live; n = vec3(0.0, 1.0, 0.0); vO = p;
    } else {
      // only near the lamp can the pumps be seen; once the bacterium is marked they stay in sight
      float show = aKind.x * max(vLamp, aKind.z * 0.85) * (1.0 - smoothstep(0.02, 0.1, dead));
      float a = aExtra.y, x = aExtra.x * h, w = waist(x, aLife.y), beat = 1.0 + (0.10 + 0.16 * aKind.w) * sin(uTime * (5.0 + 9.0 * aKind.w) + aExtra.x * 17.0 + aLife.w * 20.0);
      vec3 up = vec3(0.0, cos(a), sin(a)), side = vec3(0.0, -sin(a), cos(a)), q = position * show * R * 1.4; q.y *= beat;
      p = vec3(x, 0.0, 0.0) + up * r * w * 0.97 + vec3(1.0, 0.0, 0.0) * q.x + side * q.z + up * q.y;
      p.z += bend(x); n = normalize(vec3(normal.x, 0.0, 0.0) + side * normal.z + up * normal.y); vEnd = aExtra.z; vO = p;
    }
    p *= 1.0 - 0.9 * aMood.z * aMood.z;
    float c = cos(aPlace.w), s = sin(aPlace.w);
    vec3 w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + aPlace.xyz; w.y -= 0.35 * smoothstep(0.12, 0.7, dead);
    vN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c); vW = w; vLife = aLife; vKind = aKind; vPart = aPart; vFright = aMood.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`;

const FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uProbe; uniform vec3 uFocus; uniform vec3 uFog; uniform float uWide; uniform float uWave; uniform float uMist; uniform float uReach; uniform vec2 uWaveAt; uniform sampler2D uNoise;
  varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec4 vLife; varying vec4 vKind; varying float vPart; varying float vLamp; varying float vEnd; varying float vFright;
  void main() {
    vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float face = clamp(dot(N, V), 0.0, 1.0), dead = vLife.z;
    float amber = vKind.z, lamp = vLamp, far = smoothstep(17.0, 34.0, distance(vW.xz, uFocus.xz)) * (1.0 - uWide);
    // aqua for all of them; amber only for the ones that carry a mark
    vec3 edge = mix(vec3(0.22, 1.00, 0.88), vec3(1.00, 0.62, 0.16), amber), deep = mix(vec3(0.010, 0.120, 0.135), vec3(0.200, 0.075, 0.012), amber);
    float glow = mix(0.40, 1.08, lamp) + 0.42 * amber + 0.35 * uWide; vec3 c; float a = 1.0;
    if (vPart < 0.5) {
      float rim = pow(1.0 - face, 1.75), n1 = texture2D(uNoise, vO.xz * vec2(0.26, 0.42) + vLife.w * 7.0).r, n2 = texture2D(uNoise, vO.xz * 1.15 + vLife.w * 3.0).g;
      // inside: the coiled DNA as a brighter cloud along the middle, in two parts when it is about to split
      float len = max(vLife.x, 0.2), two = smoothstep(0.72, 0.98, vLife.x), along = abs(vO.x) / len, coil = mix(1.0 - smoothstep(0.35, 1.0, along), smoothstep(0.0, 0.3, along) * (1.0 - smoothstep(0.62, 1.12, along)), two);
      c = deep * (0.75 + 0.9 * n1) + edge * rim * 1.12 + edge * 0.30 * coil * face * smoothstep(0.25, 0.90, n2) * (0.45 + lamp);
      // grains of stored food: soft, pale, deep inside
      float g = 0.0; for (int i = 0; i < 4; i++) { float k = float(i); vec2 at = vec2((k - 1.5) * 0.52 * len, sin(k * 2.4 + vLife.w * 9.0) * 0.36); g += 1.0 - smoothstep(0.09, 0.17, length(vec2(vO.x, vO.z) - at)); }
      c += vec3(1.0, 0.86, 0.52) * g * vKind.y * lamp * face * 0.55;
      // the ring light of the microscope
      vec3 L = normalize(vec3(-0.45, 0.85, -0.30)); c += (vec3(0.85, 1.0, 0.96)) * pow(max(dot(reflect(-L, N), V), 0.0), 26.0) * (0.24 + 0.5 * lamp);
      c *= glow;
      c += vec3(1.0, 0.16, 0.06) * vFright * (0.35 + rim);
      if (dead > 0.0) {
        // violet light runs through it, holes open in the wall, a pale shell is left
        float hole = texture2D(uNoise, vO.xz * 0.72 + vO.y * 0.4 + vLife.w * 5.0).b, open = smoothstep(0.08, 1.0, dead) * 1.12 - 0.06, d = hole - open * 0.92;
        if (d < 0.0) discard;
        float burn = (1.0 - smoothstep(0.0, 0.10, d)) * (1.0 - smoothstep(0.35, 0.9, dead)), hot = smoothstep(0.0, 0.06, dead) * (1.0 - smoothstep(0.08, 0.34, dead));
        vec3 shell = vec3(0.115, 0.130, 0.210) * (0.4 + 1.5 * rim); c = mix(c, shell, smoothstep(0.05, 0.26, dead)) + vec3(0.72, 0.56, 1.30) * (burn * 1.25 + hot * (0.55 + rim)); c *= 1.0 - smoothstep(0.55, 1.0, dead) * 0.75;
      }
    } else if (vPart < 1.5) { c = edge * glow * 0.62; a = (1.0 - vEnd) * mix(0.30, 0.72, lamp) * (1.0 - far); }
    else { c = mix(vec3(0.30, 0.105, 0.012), vec3(0.95, 0.47, 0.09), vEnd) * (0.35 + 0.75 * face) * (0.9 + 0.9 * vKind.w); }
    // the light of the medicine as it passes
    float q = distance(vW.xz, uWaveAt), ring = exp(-pow((q - uWave) * 0.55, 2.0)) * step(0.01, uWave) * step(q, uReach) * uMist; c += vec3(0.34, 0.27, 0.72) * ring;
    c = mix(c, uFog, far);
    gl_FragColor = vec4(c, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/* ------------------------------------------------------------------ the colony */

export class Colony {
  readonly bugs: Bug[] = [];
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** how fast they grow (0 = not at all) and how many the dish can feed */
  growth = 1;
  /** the ones with pumps wait with splitting until the dish is theirs (job 3): so the three marked ones are the same three all the time */
  strongGrow = false;
  /** job 3: time runs faster (growing and splitting), and they swim more */
  haste = 1; lively = 1;
  /** the ones born in this frame */
  fresh: readonly Bug[] = [];
  room: number;
  private readonly radius: number;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly life: THREE.InstancedBufferAttribute;
  private readonly kind: THREE.InstancedBufferAttribute;
  private readonly mood: THREE.InstancedBufferAttribute;
  private readonly grid = new Map<number, number[]>();

  constructor(radius: number, count: number, odd: number, low: boolean) {
    this.radius = radius; this.room = Math.round(count * 1.16);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt((i + 0.6) / count) * (radius - 1.6), a = i * golden + rnd() * 0.5;
      this.bugs.push(this.born(Math.cos(a) * r, Math.sin(a) * r, false));
    }
    // the odd ones: anywhere, but not where the probe starts and not side by side
    const from = rnd() * Math.PI * 2;
    for (let i = 0; i < odd; i++) {
      const a = from + (i * Math.PI * 2) / odd + (rnd() - 0.5) * 1.1, r = radius * (0.42 + rnd() * 0.42), x = Math.cos(a) * r, z = Math.sin(a) * r;
      let best = this.bugs[0], d = 1e9;
      for (const b of this.bugs) { const k = Math.hypot(b.x - x, b.z - z); if (!b.strong && k < d) { d = k; best = b; } }
      best.strong = true; best.grains = false; best.pinch = 0; best.half = 0.86;
    }
    const geo = bugShape(low), attr = (name: string, size: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    this.place = attr('aPlace', 4); this.life = attr('aLife', 4); this.kind = attr('aKind', 4); this.mood = attr('aMood', 3);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    for (let i = 0; i < 40; i++) this.push(); // no two lie on top of each other when the game opens
    this.draw();
  }

  private born(x: number, z: number, strong: boolean): Bug {
    return { x, z, way: rnd() * Math.PI * 2, half: YOUNG + rnd() * (GROWN - YOUNG) * 0.9, pinch: 0, strong, grains: !strong && rnd() < 0.07, speed: 0, turn: 0, run: rnd() * 2, pace: 0.7 + rnd() * 0.7, seed: rnd(), y: (rnd() - 0.5) * 0.26, dead: 0, fuse: -1, mark: 0, tint: 0, fright: 0, busy: 0, lift: 0 };
  }

  /** Job 4: a new plate. The old ones are gone; each sample gets its own bacteria. */
  plate(samples: { home: Home; ordinary: number; strong: number }[]): void {
    this.bugs.length = 0; this.growth = 0; this.haste = this.lively = 1; this.strongGrow = false;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (const { home, ordinary, strong } of samples) for (let i = 0, n = ordinary + strong; i < n; i++) {
      const r = Math.sqrt((i + 0.5) / n) * (home.r - 0.9), a = i * golden, b = this.born(home.x + Math.cos(a) * r, home.z + Math.sin(a) * r, i % Math.floor(n / strong) === 1 && i < Math.floor(n / strong) * strong);
      b.home = home; b.still = true; this.bugs.push(b);
    }
    for (let i = 0; i < 40; i++) this.push();
    this.draw();
  }

  get ordinary(): number { let n = 0; for (const b of this.bugs) if (!b.strong && !b.dead && !b.lift) n++; return n; }
  get strong(): number { let n = 0; for (const b of this.bugs) if (b.strong && !b.dead && !b.lift) n++; return n; }

  /** The living bacterium nearest to a place, within `reach`. */
  near(x: number, z: number, reach: number): Bug | null {
    let best: Bug | null = null, d = reach;
    for (const b of this.bugs) { if (b.dead || b.mark) continue; const k = Math.hypot(b.x - x, b.z - z); if (k < d) { d = k; best = b; } }
    return best;
  }

  /** The nearest one with pumps, marked or not; the one that has the ring keeps it while it is about as near. */
  nearStrong(x: number, z: number, reach: number, old: Bug | null): Bug | null {
    let best: Bug | null = null, d = reach;
    for (const b of this.bugs) { if (b.dead || b.lift || !b.strong) continue; const k = Math.hypot(b.x - x, b.z - z) - (b === old ? 0.5 : 0); if (k < d) { d = k; best = b; } }
    return best;
  }

  /** Job 3: of a few directions, the one with the most free space (and food) ahead. */
  private wayOut(b: Bug): number {
    let best = b.way, least = 1e9;
    for (let i = 0; i < 5; i++) {
      const way = b.way + (rnd() - 0.5) * 5, x = b.x + Math.cos(way) * 7, z = b.z - Math.sin(way) * 7;
      let n = Math.hypot(x, z) > this.radius - 1.5 ? 50 : rnd(); for (const o of this.bugs) if (!o.dead && Math.abs(o.x - x) < 4.5 && Math.abs(o.z - z) < 4.5) n++;
      if (n < least) { least = n; best = way; }
    }
    return best;
  }

  update(dt: number, probe: THREE.Vector3): void {
    const { bugs, radius } = this, born: Bug[] = [];
    let alive = 0; for (const b of bugs) if (!b.dead && !b.lift) alive++;
    const free = clamp(1 - alive / this.room, 0, 1);
    for (let i = bugs.length - 1; i >= 0; i--) {
      const b = bugs[i];
      if (b.fuse >= 0 && !b.dead) { b.fuse -= dt; if (b.fuse < 0) b.dead = 0.001; }
      if (b.dead) { b.dead += dt / 5.2; b.speed *= Math.exp(-3 * dt); b.x += Math.cos(b.way) * b.speed * dt; b.z -= Math.sin(b.way) * b.speed * dt; if (b.dead >= 1) bugs.splice(i, 1); continue; }
      if (b.lift) { if (b.lift >= 1) bugs.splice(i, 1); continue; } // empty.ts moves it
      // bacteria run straight for a while, then tumble and run another way
      b.run -= dt;
      if (b.run < -0.32) { b.run = 0.7 + rnd() * 2.4; b.turn = 0; if (this.lively > 1) b.way = this.wayOut(b); } else if (b.run < 0 && !b.turn) b.turn = (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 5);
      const lamp = 1 - clamp((Math.hypot(b.x - probe.x, b.z - probe.z) - 2) / 4, 0, 1); // they rest in the light, so that one can look at them
      const want = (b.run < 0 ? 0.25 : b.pace * this.lively) * (1 - 0.72 * lamp) * (b.pinch ? 0.15 : 1) + b.fright * 6;
      b.speed = damp(b.speed, want, 4, dt); b.way += b.turn * dt * (b.run < 0 ? 1 : 0) + Math.sin(b.seed * 90 + b.run * 2) * 0.16 * dt;
      b.x += Math.cos(b.way) * b.speed * dt; b.z -= Math.sin(b.way) * b.speed * dt;
      b.fright = Math.max(0, b.fright - dt * 0.9); b.tint = damp(b.tint, b.mark, 3.2, dt);
      // near the rim they turn back
      const hx = b.home?.x ?? 0, hz = b.home?.z ?? 0, hr = b.home?.r ?? radius, bx = b.x - hx, bz = b.z - hz, r = Math.hypot(bx, bz);
      if (r > hr - 1.4) { const home = Math.atan2(bz, -bx), t = Math.atan2(Math.sin(home - b.way), Math.cos(home - b.way)); b.way += t * Math.min(1, dt * 1.6); const over = r - (hr - 1.2); if (over > 0) { b.x -= (bx / r) * over; b.z -= (bz / r) * over; } }
      // grow, pinch, split: each half gets everything its parent had, pumps too
      if (b.pinch) {
        b.pinch += (dt / 1.5) * this.haste;
        if (b.pinch >= 1 && bugs.length + born.length < MAX) {
          const c: Bug = { ...b, seed: rnd(), run: rnd(), pace: 0.7 + rnd() * 0.7 }, off = (b.half + THICK) / 2 + 0.06, dx = Math.cos(b.way) * off, dz = -Math.sin(b.way) * off;
          b.half = c.half = YOUNG; b.pinch = c.pinch = 0; c.x = b.x - dx; c.z = b.z - dz; b.x += dx; b.z += dz; b.way += (rnd() - 0.5) * 0.5; c.way += Math.PI + (rnd() - 0.5) * 0.5; born.push(c);
        }
      } else {
        b.half += dt * this.haste * this.growth * (b.still || (b.strong && !this.strongGrow) ? 0 : 1) * free * 0.11 * (0.7 + 0.6 * b.seed);
        if (b.half >= GROWN) { b.half = GROWN; if (this.growth * free > 0.01 && !b.still && (!b.strong || this.strongGrow)) b.pinch = 0.001; }
      }
    }
    bugs.push(...born); this.fresh = born;
    this.push(probe);
    this.draw();
  }

  /** Each rod is two circles; rods that touch slide and turn aside, and so does the probe's path. */
  private push(probe?: THREE.Vector3): void {
    const { bugs, grid } = this;
    grid.clear();
    const key = (x: number, z: number) => (Math.floor(x / CELL) + 64) * 128 + Math.floor(z / CELL) + 64;
    bugs.forEach((b, i) => { if (b.dead > 0.2 || b.lift) return; const k = key(b.x, b.z), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
    const give = (b: Bug, s: number, nx: number, nz: number) => {
      const c = Math.cos(b.way), n = -Math.sin(b.way);
      b.x += nx; b.z += nz; b.way -= (c * nz - n * nx) * s * 1.1;
    };
    for (let i = 0; i < bugs.length; i++) {
      const a = bugs[i]; if (a.dead > 0.2 || a.lift) continue;
      const gx = Math.floor(a.x / CELL), gz = Math.floor(a.z / CELL);
      for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
        const l = grid.get((gx + p + 64) * 128 + gz + q + 64); if (!l) continue;
        for (const j of l) {
          if (j <= i) continue;
          const b = bugs[j], reach = a.half + b.half + THICK * 2.3; if (Math.abs(a.x - b.x) > reach || Math.abs(a.z - b.z) > reach) continue;
          const ac = Math.cos(a.way) * a.half * 0.62, an = -Math.sin(a.way) * a.half * 0.62, bc = Math.cos(b.way) * b.half * 0.62, bn = -Math.sin(b.way) * b.half * 0.62;
          for (let s = -1; s <= 1; s += 2) for (let t = -1; t <= 1; t += 2) {
            const dx = a.x + ac * s - b.x - bc * t, dz = a.z + an * s - b.z - bn * t, d2 = dx * dx + dz * dz, min = THICK * 2.2;
            if (d2 >= min * min || d2 < 1e-6) continue;
            const d = Math.sqrt(d2), k = ((min - d) * 0.22) / d; give(a, s, dx * k, dz * k); give(b, t, -dx * k, -dz * k);
          }
        }
      }
      if (probe) { const dx = a.x - probe.x, dz = a.z - probe.z, d = Math.hypot(dx, dz); if (d < 0.95 && d > 0.01) { const k = ((0.95 - d) * 0.1) / d; a.x += dx * k; a.z += dz * k; } }
    }
  }

  draw(): void {
    const { bugs, place, life, kind, mood } = this, n = Math.min(MAX, bugs.length);
    for (let i = 0; i < n; i++) {
      const b = bugs[i];
      place.setXYZW(i, b.x, b.y, b.z, b.way); life.setXYZW(i, b.half, b.pinch, b.dead, b.seed);
      kind.setXYZW(i, b.strong ? 1 : 0, b.grains ? 1 : 0, b.tint, b.busy); mood.setXYZ(i, b.speed, b.fright, b.lift);
    }
    this.mesh.geometry.instanceCount = n;
    for (const a of [place, life, kind, mood]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}
