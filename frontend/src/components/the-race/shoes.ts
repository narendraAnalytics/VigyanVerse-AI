// The race, the opening shot: a pair of running shoes on the start line of a red track, at sunset. The legs are clear as glass,
// like a teaching model, so the calf muscle can be seen at work (no person is shown). The heel lifts, the muscle pulls, and the
// camera goes down into it: bundles, then single striped fibres, then into one of them. All made in code.
import * as THREE from 'three';

/** Seconds: the shoes with the mission's name, the push off, then the way in. */
const HOLD = 2.6;
const PUSH = 1.3;
const DIVE = 3.1;
export const SHOES_SECONDS = HOLD + PUSH + DIVE;

const DARK = '#2a0714';
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Where the shoe bends, and the ankle (before the heel lifts). */
const BALL = { x: 0.86, y: 0.16 };
const ANKLE = new THREE.Vector3(-0.72, 1.0, 0);

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }`;

/** Sunset: the low sun stands behind the shoes, to the right; the stadium's lamps shine from the front. */
const SKY = /* glsl */ `
  const vec3 SUN = vec3(0.500, 0.300, -0.812);
  const vec3 LAMP = vec3(-0.420, 0.690, 0.590);
  vec3 sky(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0), to = pow(clamp(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(SUN.x, 0.0, SUN.z))) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    vec3 low = mix(vec3(0.36, 0.20, 0.34), vec3(1.55, 0.74, 0.34), to), mid = mix(vec3(0.20, 0.15, 0.38), vec3(0.78, 0.36, 0.42), to);
    vec3 c = mix(mix(low, mid, smoothstep(0.0, 0.34, up)), vec3(0.13, 0.13, 0.36), smoothstep(0.26, 0.95, up));
    return mix(vec3(0.30, 0.09, 0.07), c, smoothstep(-0.10, 0.02, d.y));
  }`;

const VERT = /* glsl */ `
  uniform float uBend; varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vO;
  void main() {
    vec3 p = position, n = normal; vUv = uv; vO = position;
    // the heel comes up, the toes stay on the ground
    float k = uBend * smoothstep(${(BALL.x + 0.34).toFixed(2)}, ${(BALL.x - 0.42).toFixed(2)}, p.x), c = cos(k), s = sin(k);
    vec2 q = p.xy - vec2(${BALL.x.toFixed(2)}, ${BALL.y.toFixed(2)});
    p.xy = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) + vec2(${BALL.x.toFixed(2)}, ${BALL.y.toFixed(2)});
    n.xy = vec2(n.x * c + n.y * s, -n.x * s + n.y * c);
    vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * n + vec3(0.0, 1e-5, 0.0));
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const SHADE = /* glsl */ `
  vec3 lit(vec3 base, vec3 N, float gloss, float tight) {
    vec3 V = normalize(cameraPosition - vW);
    float nv = clamp(dot(N, V), 0.0, 1.0), sun = max(dot(N, SUN), 0.0), lamp = max(dot(N, LAMP) * 0.8 + 0.2, 0.0);
    float low = mix(0.45, 1.0, smoothstep(0.0, 0.9, vW.y));
    vec3 c = base * (mix(vec3(0.30, 0.12, 0.10), vec3(0.34, 0.32, 0.52), N.y * 0.5 + 0.5) * low + vec3(0.98, 0.90, 0.86) * lamp * low + vec3(2.3, 1.15, 0.55) * sun);
    c += sky(reflect(-V, N)) * (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * gloss * low;
    vec3 H1 = normalize(LAMP + V), H2 = normalize(SUN + V);
    c += vec3(1.0, 0.95, 0.88) * pow(max(dot(N, H1), 0.0), tight) * gloss * 0.7 + vec3(1.4, 0.75, 0.40) * pow(max(dot(N, H2), 0.0), tight * 0.6) * gloss;
    return c;
  }`;
const OUT = `
    gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0) * 0.70, vec3(1.22)); // a deep, warm evening
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/* ------------------------------------------------------------------ the shoe's shape */

/** Along the shoe: 0 = heel, 1 = toe. */
const X = (t: number) => -1.36 + t * 3.02;
const mix3 = (t: number, stops: [number, number][]) => {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return lerp(stops[i - 1][1], stops[i][1], ease((t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])));
  return stops[stops.length - 1][1];
};
const roundEnds = (t: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, (0.16 - t) / 0.16) ** 2.4)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.74) / 0.26) ** 2.3));
const halfWide = (t: number) => mix3(t, [[0, 0.40], [0.22, 0.42], [0.42, 0.385], [0.70, 0.56], [1, 0.52]]) * roundEnds(t);
/** The foot is not straight: it curves a little to the inside. */
const middle = (t: number) => mix3(t, [[0, 0.02], [0.45, 0.05], [0.8, -0.03], [1, -0.12]]);
const ground = (t: number) => 0.10 * Math.max(0, (0.12 - t) / 0.12) ** 2 + 0.20 * Math.max(0, (t - 0.76) / 0.24) ** 2;
const soleTop = (t: number) => mix3(t, [[0, 0.56], [0.25, 0.47], [0.62, 0.33], [1, 0.36]]);
const ridge = (t: number) => mix3(t, [[0, 0.86], [0.07, 1.24], [0.20, 1.10], [0.34, 1.26], [0.40, 1.24], [0.62, 0.84], [0.80, 0.69], [0.92, 0.62], [1, 0.42]]);

function skin(nu: number, nv: number, at: (t: number, k: number) => [number, number, number], endsPacked = true): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = endsPacked ? 0.5 - 0.5 * Math.cos(s * Math.PI) : s;
    for (let j = 0; j <= nv; j++) { pos.push(...at(t, j / nv)); uv.push(t, j / nv); }
  }
  const row = nv + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * row + j; index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** The cloth part: k = 0 at one side of the sole, 0.5 on top, 1 at the other side. */
function upperAt(t: number, k: number, out = 0): [number, number, number] {
  const a = (1 - k) * Math.PI, c = Math.cos(a), s = Math.sin(a), base = soleTop(t) - 0.10, cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.84) / 0.16) ** 2)), h = Math.max(0.04, ridge(t) - base) * lerp(0.12, 1, cap) + out, w = halfWide(t) * 0.94 + out;
  const slim = 1 - mix3(t, [[0, 0.26], [0.4, 0.30], [0.75, 0.05], [1, 0]]) * s * s;
  return [X(t) + (t > 0.9 ? -0.05 : 0) * s, base + h * Math.abs(s) ** 0.74, middle(t) + Math.sign(c) * Math.abs(c) ** 0.80 * w * slim];
}

function soleGeometry(from: (t: number) => number, to: (t: number) => number, wide: number): THREE.BufferGeometry {
  return skin(70, 28, (t, k) => {
    const a = k * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), lo = from(t), hi = to(t), sq = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
    const bulge = wide + 0.05 * (1 - Math.abs(s));
    return [X(t) + (t < 0.5 ? -0.05 : 0.04) * Math.abs(c), (lo + hi) / 2 - sq(s, 0.42) * ((hi - lo) / 2), middle(t) + sq(c, 0.5) * (halfWide(t) + bulge * roundEnds(t))];
  });
}

const curve = (pts: THREE.Vector3[], r: number, n = 24, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), n, r, 8, closed);

/** The drawing on the cloth: panels, seams, eyelets, one curved gold band. Drawn on a canvas, wrapped round the shoe. */
function clothTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const x = c.getContext('2d')!, X1 = (t: number) => t * 1024, Y = (k: number) => k * 1024;
  x.fillStyle = '#f6ead2'; x.fillRect(0, 0, 1024, 1024);
  // knitted cloth
  for (let i = 0; i < 128; i++) for (let j = 0; j < 128; j++) { x.fillStyle = (i + j) % 2 ? 'rgba(120,90,60,.10)' : 'rgba(255,255,255,.22)'; x.fillRect(i * 8, j * 8, 5, 8); }
  const panel = (color: string, draw: (y: (k: number) => number) => void) => { for (const flip of [false, true]) { x.beginPath(); draw((k) => Y(flip ? 1 - k : k)); x.closePath(); x.fillStyle = color; x.fill(); } };
  const seam = (draw: (y: (k: number) => number) => void) => { x.setLineDash([9, 7]); x.lineWidth = 3; x.strokeStyle = 'rgba(255,246,224,.85)'; for (const flip of [false, true]) { x.beginPath(); draw((k) => Y(flip ? 1 - k : k)); x.stroke(); } x.setLineDash([]); };
  // heel, toe and lace panels in deep teal
  const heel = (y: (k: number) => number) => { x.moveTo(0, y(0)); x.lineTo(X1(0.27), y(0)); x.bezierCurveTo(X1(0.25), y(0.14), X1(0.16), y(0.22), X1(0.15), y(0.5)); x.lineTo(0, y(0.5)); };
  const toe = (y: (k: number) => number) => { x.moveTo(X1(1), y(0)); x.lineTo(X1(0.70), y(0)); x.bezierCurveTo(X1(0.78), y(0.10), X1(0.90), y(0.18), X1(0.915), y(0.5)); x.lineTo(X1(1), y(0.5)); };
  const lace = (y: (k: number) => number) => { x.moveTo(X1(0.33), y(0.27)); x.lineTo(X1(0.68), y(0.36)); x.bezierCurveTo(X1(0.72), y(0.42), X1(0.72), y(0.46), X1(0.70), y(0.5)); x.lineTo(X1(0.33), y(0.5)); };
  panel('#12766f', heel); panel('#12766f', toe); panel('#17655f', lace); seam(heel); seam(toe); seam(lace);
  // the tongue
  x.fillStyle = '#ffd9b0'; x.beginPath(); x.moveTo(X1(0.30), Y(0.40)); x.lineTo(X1(0.66), Y(0.445)); x.quadraticCurveTo(X1(0.69), Y(0.5), X1(0.66), Y(0.555)); x.lineTo(X1(0.30), Y(0.60)); x.fill();
  // the band, like a bent bow
  for (const s of [1, -1]) {
    const y = (k: number) => Y(s > 0 ? k : 1 - k);
    x.beginPath(); x.moveTo(X1(0.24), y(0.20)); x.bezierCurveTo(X1(0.36), y(0.02), X1(0.50), y(0.05), X1(0.63), y(0.31)); x.bezierCurveTo(X1(0.52), y(0.14), X1(0.38), y(0.12), X1(0.24), y(0.20)); x.fillStyle = '#ef8a2c'; x.fill();
  }
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { x.beginPath(); x.arc(X1(0.375 + i * 0.054), Y(0.5 + s * (0.135 - i * 0.008)), 10, 0, 7); x.fillStyle = '#e9b44c'; x.fill(); x.beginPath(); x.arc(X1(0.375 + i * 0.054), Y(0.5 + s * (0.135 - i * 0.008)), 5, 0, 7); x.fillStyle = '#26332f'; x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The painted lane number. */
function numberTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#fff'; x.font = '700 118px "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('3', 64, 70);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

/* ------------------------------------------------------------------ the shot */

interface Leg { root: THREE.Group; shin: THREE.Group; bend: { value: number }; pull: { value: number } }

export class ShoesOpening {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
  private readonly cloth = clothTexture();
  private readonly number = numberTexture();
  private readonly u = {
    uTime: { value: 0 }, uAspect: { value: 1.8 }, uNear: { value: 0 }, uDark: { value: 0 }, uDarkColor: { value: new THREE.Color(DARK) },
    uAim: { value: new THREE.Vector3() }, uCloth: { value: this.cloth }, uNumber: { value: this.number }, uLift: { value: 0 },
  };
  private readonly legs: [Leg, Leg];
  private readonly dust: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = [];
  private readonly dustPts: THREE.Points;
  private puffed = false;
  private last = 0;

  constructor(private readonly low: boolean) {
    this.legs = [this.makeLeg(1), this.makeLeg(-1)];
    // the near shoe stands behind, ready to push; the other one is a step ahead
    this.legs[0].root.position.set(-0.55, 0, 1.02);
    this.legs[1].root.position.set(1.55, 0, -0.78);
    this.legs[0].root.rotation.y = 0.05; this.legs[1].root.rotation.y = -0.04;
    this.scene.add(this.makeSky(), this.makeTrack(), this.legs[0].root, this.legs[1].root);
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3), 3)).setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(90), 1));
    this.dustPts = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute float aLife; varying float vL; void main() { vL = aLife; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (aLife > 0.0 ? 420.0 : 0.0) * (1.3 - aLife) / -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying float vL; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.52, 0.32), (1.0 - smoothstep(0.0, 1.0, d)) * vL * 0.22); }',
    }));
    this.dustPts.frustumCulled = false; this.scene.add(this.dustPts);
  }

  private material(body: string, extra: Record<string, THREE.IUniform> = {}, head = ''): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { ...this.u, uBend: { value: 0 }, ...extra }, side: THREE.DoubleSide, vertexShader: VERT,
      fragmentShader: `uniform sampler2D uCloth; uniform float uTime, uNear, uDark; uniform vec3 uAim, uDarkColor; ${head} varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vO; ${NOISE} ${SKY} ${SHADE}
        void main() { vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; ${body} ${OUT}`,
    });
  }

  private makeLeg(side: 1 | -1): Leg {
    const root = new THREE.Group(), shoe = new THREE.Group(), shin = new THREE.Group(), bend = { value: 0 }, pull = { value: 0 }, b = { uBend: bend };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Group = shoe) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; to.add(x); return x; };

    // sole: a dark grip below, soft foam above with cut lines
    const rubber = this.material('gl_FragColor = vec4(lit(vec3(0.035, 0.12, 0.115), N, 0.35, 30.0), 1.0);', b);
    const foam = this.material(/* glsl */ `
      float cut = smoothstep(0.02, 0.0, abs(fract(vO.x * 3.2 + vO.y * 1.5) - 0.5) - 0.02) * smoothstep(0.05, 0.12, vO.y) * smoothstep(0.42, 0.3, vO.y) * step(vO.x, 0.2);
      vec3 base = mix(vec3(0.95, 0.90, 0.80), vec3(0.93, 0.42, 0.10), smoothstep(0.015, 0.0, abs(vO.y - 0.245 - 0.03 * sin(vO.x * 2.0)) - 0.022));
      base *= 1.0 - 0.45 * cut; gl_FragColor = vec4(lit(base, N, 0.22, 24.0), 1.0);`, b);
    add(soleGeometry((t) => ground(t), (t) => ground(t) + 0.10, 0.045), rubber);
    add(soleGeometry((t) => ground(t) + 0.075, (t) => soleTop(t), 0.05), foam);

    // cloth
    add(skin(84, 40, (t, k) => upperAt(t, k)), this.material(/* glsl */ `
      vec3 base = texture2D(uCloth, vUv).rgb; vec2 q = vUv * 1024.0 / 8.0;
      N = normalize(N + vec3(sin(q.x * 6.283), 0.0, sin(q.y * 6.283)) * 0.10);
      float leather = smoothstep(0.30, 0.12, base.r);
      gl_FragColor = vec4(lit(base, N, mix(0.10, 0.55, leather), 36.0), 1.0);`, b));
    // the soft collar round the ankle, and the pull tab at the heel
    const collar: THREE.Vector3[] = [];
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); collar.push(new THREE.Vector3(-0.66 + c * 0.50, 1.15 + (c > 0 ? 0.16 * c * c : 0.12 * c * c) - 0.08 * s * s, 0.03 + s * 0.375)); }
    const pad = this.material('gl_FragColor = vec4(lit(vec3(0.045, 0.30, 0.28), N, 0.10, 14.0), 1.0);', b);
    add(curve(collar, 0.095, 60, true), pad);
    const tab = curve([[-1.17, 1.20, 0.03], [-1.27, 1.36, 0.03], [-1.21, 1.46, 0.03], [-1.13, 1.30, 0.03]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), 0.035);
    tab.scale(1, 1, 2.4); tab.translate(0, 0, -0.045); add(tab, this.material('gl_FragColor = vec4(lit(vec3(0.95, 0.42, 0.09), N, 0.2, 20.0), 1.0);', b));

    // laces: rows across the tongue, then a bow
    const lace = this.material('float w = 0.82 + 0.18 * sin(vUv.x * 160.0 + vUv.y * 12.0); gl_FragColor = vec4(lit(vec3(1.0, 0.93, 0.82) * w, N, 0.12, 18.0), 1.0);', b);
    const on = (t: number, k: number, up: number) => new THREE.Vector3(...upperAt(t, k, up));
    for (let i = 0; i < 6; i++) {
      const t = 0.375 + i * 0.054, w = 0.135 - i * 0.008, t2 = t + 0.018;
      add(curve([on(t, 0.5 - w, -0.01), on(t, 0.5 - w * 0.75, 0.035), on(t2, 0.5, 0.045), on(t, 0.5 + w * 0.75, 0.035), on(t, 0.5 + w, -0.01)], 0.032, 20), lace);
    }
    const knot = on(0.372, 0.5, 0.07);
    for (const s of [-1, 1]) {
      const p = (x: number, y: number, z: number) => knot.clone().add(new THREE.Vector3(x, y, z * s));
      add(curve([p(0, 0, 0), p(0.05, 0.10, 0.16), p(0.16, 0.03, 0.36), p(0.20, -0.10, 0.34), p(0.09, 0.0, 0.12), p(0, 0, 0)], 0.028, 40), lace);
      add(curve([p(0, 0, 0), p(0.10, 0.05, 0.10), p(0.24, -0.08, 0.22), p(0.36, -0.26, 0.30)], 0.026, 24), lace);
    }
    add(new THREE.SphereGeometry(0.06, 14, 10).translate(knot.x, knot.y, knot.z), lace);

    // everything above the ankle turns round the ankle
    this.makeShin(shin, side, pull);
    root.add(shoe, shin);
    return { root, shin, bend, pull };
  }

  /** Sock, bones, tendon and muscles inside a clear leg. Origin = the ankle. */
  private makeShin(shin: THREE.Group, side: 1 | -1, pull: { value: number }): void {
    const loft = (n: number, at: (t: number) => { x: number; y: number; z: number; a: number; b: number }, round = 26) => skin(n, round, (t, k) => {
      const c = at(t), w = k * Math.PI * 2; return [c.x + Math.cos(w) * c.a, c.y, c.z + Math.sin(w) * c.b];
    }, false);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => { const x = new THREE.Mesh(g, m); x.renderOrder = order; x.frustumCulled = false; shin.add(x); };
    /** the outline of the leg: narrow at the ankle, full at the calf */
    const back = (t: number) => mix3(t, [[0, 0.36], [0.10, 0.31], [0.30, 0.42], [0.56, 0.72], [0.80, 0.54], [1, 0.52]]), front = (t: number) => mix3(t, [[0, 0.36], [0.12, 0.30], [0.5, 0.40], [1, 0.46]]);
    const wide = (t: number) => mix3(t, [[0, 0.33], [0.10, 0.29], [0.34, 0.40], [0.58, 0.56], [0.85, 0.46], [1, 0.50]]);
    const LONG = 4.7;

    add(loft(20, (t) => ({ x: 0.0, y: -0.25 + t * 1.12, z: 0.02, a: 0.355 - 0.03 * Math.sin(t * Math.PI), b: 0.315 })), this.material(/* glsl */ `
      float rib = sin(vUv.y * 6.283 * 34.0), band = step(0.70, vUv.x) * step(vUv.x, 0.79) + step(0.85, vUv.x) * step(vUv.x, 0.90);
      vec3 base = mix(vec3(0.95, 0.91, 0.84), vec3(0.93, 0.42, 0.10), band) * (0.84 + 0.16 * rib);
      gl_FragColor = vec4(lit(base, N, 0.05, 12.0), 1.0);`));
    add(new THREE.TorusGeometry(0.325, 0.035, 8, 40).rotateX(Math.PI / 2).scale(1, 1, 0.92).translate(0, 0.87, 0.02), this.material('gl_FragColor = vec4(lit(vec3(0.95, 0.91, 0.84), N, 0.05, 12.0), 1.0);'));

    const bone = this.material('gl_FragColor = vec4(lit(vec3(0.95, 0.86, 0.70) * (0.86 + 0.14 * noise(vO.yz * vec2(3.0, 20.0))), N, 0.35, 26.0), 1.0);');
    add(loft(24, (t) => ({ x: 0.10 + 0.05 * t, y: 0.55 + t * (LONG - 0.4), z: -0.06 * side, a: mix3(t, [[0, 0.12], [0.3, 0.095], [0.75, 0.12], [1, 0.27]]), b: mix3(t, [[0, 0.13], [0.3, 0.10], [0.75, 0.13], [1, 0.33]]) }), 16), bone);
    add(loft(20, (t) => ({ x: -0.06, y: 0.55 + t * (LONG - 0.9), z: 0.20 * side, a: 0.055, b: 0.055 }), 10), bone);
    add(loft(24, (t) => ({ x: lerp(-0.30, -0.42, t), y: 0.30 + t * 1.75, z: 0.01, a: lerp(0.06, 0.10, t * t), b: lerp(0.09, 0.26, t * t) }), 16), this.material('gl_FragColor = vec4(lit(vec3(0.98, 0.88, 0.76) * (0.84 + 0.16 * sin(vUv.y * 90.0)), N, 0.6, 40.0), 1.0);'));

    // muscles: long bundles; close up, each bundle turns out to be made of striped fibres
    const muscle = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uPull: pull }, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uPull; varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vO;
        void main() { vUv = uv; vec3 p = position + normal * uPull * 0.13 * sin(3.1416 * smoothstep(0.05, 0.95, uv.x)); vO = p;
          vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal + vec3(0.0, 1e-5, 0.0)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uNear, uDark, uPull; uniform vec3 uAim, uDarkColor; varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vO; ${NOISE} ${SKY} ${SHADE}
        void main() {
          vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
          vec3 T = normalize(cross(N, vec3(0.0, 1.0, 0.0)));
          float along = vUv.x * 3.0, round = vUv.y * 6.283;
          // bundles first
          float b1 = round * 11.0 + sin(along * 2.2) * 0.6, ridge = sin(b1), fine = sin(b1 * 5.0 + noise(vec2(along * 3.0, round * 4.0)) * 4.0);
          vec3 base = mix(vec3(0.40, 0.030, 0.040), vec3(0.86, 0.135, 0.105), smoothstep(-1.0, 1.0, ridge) * 0.75 + 0.25 * noise(vec2(along * 8.0, round * 30.0)));
          float ends = smoothstep(0.17, 0.0, vUv.x) + smoothstep(0.90, 1.0, vUv.x); base = mix(base, vec3(0.98, 0.84, 0.70), clamp(ends, 0.0, 1.0) * 0.85);
          N = normalize(N + T * (cos(b1) * 0.34 + cos(b1 * 5.0) * 0.12));
          vec3 c = lit(base, N, 0.75, 46.0) + vec3(1.0, 0.24, 0.10) * uPull * 0.16 * (0.5 + 0.5 * ridge);
          if (uNear > 0.001) {
            // close up: single round fibres with their stripes, measured from the spot the camera goes to
            vec3 d = vW - uAim; float across = dot(d, normalize(cross(normalize(vN), vec3(0.0, 1.0, 0.0)))) * 17.0, up = d.y * 17.0;
            across += 0.10 * sin(up * 0.55); float id = floor(across + 0.5), f = (across - id) * 2.0, dome = sqrt(max(1.0 - f * f * 0.98, 0.0));
            float x = up * 5.2 + hash(vec2(id, 3.0)) * 0.5, s = abs(fract(x) - 0.5) * 2.0, w = fwidth(x) * 2.0 + 0.03, fade = 1.0 - smoothstep(0.35, 0.9, fwidth(x));
            float dark = mix(0.5, 1.0 - smoothstep(0.55 - w, 0.55 + w, s), fade), line = smoothstep(0.92 - w, 0.97, s) * fade;
            vec3 fb = mix(vec3(0.96, 0.44, 0.35), vec3(0.44, 0.035, 0.075), dark); fb = mix(fb, vec3(1.0, 0.80, 0.62), line * 0.7);
            fb *= (0.80 + 0.35 * hash(vec2(id, 8.0))) * (0.75 + 0.35 * noise(vec2(across * 9.0, up * 0.8)));
            vec3 fn = normalize(normalize(vN) + T * f * 0.95);
            vec3 near = lit(fb, fn, 0.8, 60.0) * mix(0.18, 1.0, smoothstep(0.0, 0.55, dome));
            c = mix(c, near, uNear);
            // slipping in: the dark opens inside one fibre
            float r = length(vec2(f * 0.5, up * 0.30));
            c = mix(c, uDarkColor, smoothstep(0.0, 0.5, uDark * 1.7 - r * 0.9) * step(0.001, uDark));
          }
          gl_FragColor = vec4(c, 1.0); ${OUT}`,
    });
    // the calf: two heads side by side at the back, a flat one below them, a thin one in front
    for (const s of [-1, 1]) add(loft(44, (t) => { const f = Math.sin(Math.PI * t ** 0.86) ** 0.72; return { x: lerp(-0.42, -0.10, t ** 1.6) - 0.10 * f, y: 1.86 + t * 2.75 - (s === side ? 0 : 0.14), z: 0.01 + s * (0.06 + 0.17 * f), a: 0.03 + 0.225 * f, b: 0.03 + 0.205 * f }; }, 30), muscle);
    add(loft(30, (t) => { const f = Math.sin(Math.PI * t ** 0.8) ** 0.7; return { x: -0.20, y: 1.0 + t * 2.6, z: 0.01, a: 0.03 + 0.14 * f, b: 0.03 + 0.30 * f }; }), muscle);
    add(loft(30, (t) => { const f = Math.sin(Math.PI * t ** 1.2) ** 0.7; return { x: 0.24, y: 0.85 + t * 3.3, z: 0.13 * side, a: 0.025 + 0.10 * f, b: 0.025 + 0.16 * f }; }), muscle);

    // the clear skin
    const glass = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.FrontSide,
      vertexShader: 'varying vec3 vW; varying vec3 vN; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal + vec3(0.0, 1e-5, 0.0)); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `uniform float uNear; varying vec3 vW; varying vec3 vN; varying vec2 vUv; ${SKY}
        void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N; float nv = clamp(dot(N, V), 0.0, 1.0), rim = pow(1.0 - nv, 2.3);
          float hot = pow(max(dot(N, normalize(LAMP + V)), 0.0), 90.0), sun = pow(max(dot(N, normalize(SUN + V)), 0.0), 24.0);
          vec3 c = mix(vec3(0.72, 0.90, 1.0), sky(reflect(-V, N)) * 1.25, 0.55) * rim + vec3(1.0, 0.97, 0.92) * hot * 0.9 + vec3(1.7, 0.85, 0.42) * sun * 0.7;
          gl_FragColor = vec4(c + vec3(0.55, 0.72, 0.86) * 0.12, clamp(0.09 + rim * 0.95 + hot * 0.8 + sun * 0.5, 0.0, 0.94) * (1.0 - uNear) * smoothstep(0.0, 0.05, vUv.x)); ${OUT}`,
    });
    add(loft(60, (t) => ({ x: (front(t) - back(t)) / 2, y: 0.80 + t * LONG, z: 0.01, a: (front(t) + back(t)) / 2, b: wide(t) }), 44), glass, 5);
  }

  /** The red track with its white lanes, the start line and the shoes' shadows. */
  private makeTrack(): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 260), new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uNumber; uniform float uLift; varying vec3 vW; ${NOISE} ${SKY}
        // the soft shadow of one shoe
        float under(vec2 p, vec2 at, float up) {
          vec2 q = p - at; q.x = clamp(q.x, -1.0, 1.25) - q.x; // distance to the shoe's middle line
          float w = 0.44 + 0.10 * smoothstep(-0.4, 0.8, p.x - at.x), lift = up * smoothstep(0.9, -1.2, p.x - at.x);
          return (1.0 - smoothstep(w * 0.55, w + 0.12 + lift * 0.9, length(q))) * (1.0 - lift * 0.62);
        }
        void main() {
          vec2 p = vW.xz; vec3 V = normalize(cameraPosition - vW); float far = length(cameraPosition - vW);
          float grain = noise(p * 46.0) * 0.6 + noise(p * 19.0) * 0.4, soft = fbm(p * 0.55), sharp = exp(-far * 0.055);
          vec3 base = mix(vec3(0.40, 0.070, 0.045), vec3(0.62, 0.135, 0.080), soft) * mix(1.0, 0.58 + 0.84 * grain, sharp);
          // lanes run along x, 3.7 wide; ours lies in the middle
          float lane = abs(fract((p.y - 0.15) / 3.7) - 0.5) * 3.7, fw = fwidth(p.y) + 0.004, line = 1.0 - smoothstep(0.085, 0.085 + fw, abs(lane - 1.85) );
          float start = 1.0 - smoothstep(0.10, 0.10 + fwidth(p.x) + 0.004, abs(p.x - 3.72));
          vec2 q = vec2(-(p.y - 0.15), p.x - 6.1) / 1.9 + 0.5; float digit = (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) ? texture2D(uNumber, vec2(1.0 - q.x, q.y)).r : 0.0;
          float paint = max(max(line, start), digit) * (0.86 + 0.14 * grain);
          base = mix(base, vec3(0.93, 0.88, 0.80), paint);
          // the grass begins behind the outer lane
          float grass = smoothstep(-13.6, -13.75, p.y); base = mix(base, mix(vec3(0.045, 0.13, 0.05), vec3(0.09, 0.21, 0.06), noise(p * 1.4)), grass);
          vec3 N = normalize(vec3((noise(p * 46.0 + 9.0) - 0.5) * 0.7 * sharp, 1.0, (noise(p * 46.0 + 3.0) - 0.5) * 0.7 * sharp));
          float shade = max(under(p, vec2(-0.55, 1.02), uLift), under(p, vec2(1.55, -0.78), 0.0));
          // the low sun throws long shadows towards us, to the left
          vec2 dir = normalize(-SUN.xz); float thrown = 0.0;
          for (int i = 0; i < 2; i++) { vec2 a = i == 0 ? vec2(-1.1, 1.0) : vec2(1.0, -0.78), d = p - a; float l = clamp(dot(d, dir), 0.0, 14.0); thrown = max(thrown, (1.0 - smoothstep(0.30, 0.62 + l * 0.07, length(d - dir * l))) * step(0.0, dot(d, dir))); }
          vec3 c = base * (vec3(0.24, 0.20, 0.32) + vec3(0.72, 0.66, 0.62) * (1.0 - 0.42 * shade) + vec3(1.9, 0.92, 0.42) * max(dot(N, SUN), 0.0) * (1.0 - 0.72 * thrown)) * (1.0 - 0.80 * shade);
          // the sun's shine lies on the ground, as on real tracks in the evening
          vec3 H = normalize(SUN + V); c += vec3(1.5, 0.72, 0.32) * pow(max(dot(N, H), 0.0), 26.0) * 0.42 * (1.0 - thrown * 0.7) * (1.0 - shade) * (1.0 - grass);
          vec3 haze = mix(vec3(0.52, 0.22, 0.26), vec3(1.25, 0.60, 0.32), pow(clamp(dot(-V, SUN), 0.0, 1.0), 3.0));
          c = mix(c, haze * 0.62, 1.0 - exp(-far * 0.013));
          gl_FragColor = vec4(c, 1.0); ${OUT}`,
    }));
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  /** The stadium far behind, out of focus: stands full of small lights, lamp towers, the evening sky. */
  private makeSky(): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.u,
      vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 w = viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = projectionMatrix * w; }',
      fragmentShader: /* glsl */ `uniform float uTime; varying vec3 vD; ${NOISE} ${SKY}
        void main() {
          vec3 d = normalize(vD); float a = atan(d.x, -d.z), up = d.y;
          vec3 c = sky(d);
          c = mix(c, c * 1.35 + vec3(0.14, 0.03, 0.04), smoothstep(0.52, 0.80, fbm(vec2(a * 3.2, up * 17.0) + 3.0)) * 0.55);
          vec2 s = vec2(a - atan(SUN.x, -SUN.z), up - SUN.y * 0.46); c += vec3(1.9, 0.86, 0.34) * exp(-dot(s, s) * 46.0) + vec3(0.8, 0.34, 0.14) * exp(-dot(s, s) * 7.0);
          // the stands: a long dark ring with a roof
          float top = 0.118 + 0.014 * cos(a * 3.0), stand = smoothstep(top + 0.006, top - 0.006, up);
          vec3 st = mix(vec3(0.10, 0.045, 0.085), vec3(0.24, 0.085, 0.10), smoothstep(0.0, 0.10, up));
          st *= 0.75 + 0.25 * smoothstep(0.3, 0.7, abs(fract(up * 60.0) - 0.5) * 2.0);
          vec2 g = vec2(a * 62.0, up * 150.0), id = floor(g), f = fract(g) - 0.5; float h = hash(id);
          vec3 dot3 = mix(vec3(1.0, 0.55, 0.30), mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.85, 0.62), step(0.5, hash(id + 7.0))), step(0.35, h));
          st += dot3 * (1.0 - smoothstep(0.22, 0.46, length(f + (vec2(hash(id + 2.0), hash(id + 5.0)) - 0.5) * 0.3))) * step(0.46, h) * (0.10 + 0.34 * h * (0.7 + 0.3 * sin(uTime * 3.0 + h * 60.0))) * smoothstep(top - 0.012, top - 0.026, up) * smoothstep(0.004, 0.02, up);
          c = mix(c, st, stand);
          // lamp towers: round, soft, a little ring at the edge like in a photo
          for (int i = 0; i < 9; i++) {
            float k = float(i); vec2 at = vec2(-1.55 + k * 0.385 + 0.05 * sin(k * 5.0), 0.205 + 0.035 * sin(k * 2.4)); vec2 q = vec2((a - at.x), up - at.y); float r = 0.026 + 0.010 * sin(k * 3.7);
            float dd = length(q); c += vec3(1.0, 0.86, 0.66) * ((1.0 - smoothstep(r * 0.86, r, dd)) * (0.26 + 0.22 * smoothstep(r * 0.5, r, dd)) + exp(-dd * dd * 260.0) * 0.20);
          }
          gl_FragColor = vec4(c, 1.0); ${OUT}`,
    }));
    m.renderOrder = -10; m.frustumCulled = false;
    return m;
  }

  /** `t` = seconds since the start. Returns the part on screen: 0 the shoes, 1 the push and the way down, 2 slipping in. */
  update(t: number): 0 | 1 | 2 {
    const dt = Math.min(0.05, Math.max(0, t - this.last)); this.last = t;
    this.u.uTime.value = t;
    // a small sway while waiting, then the heel comes up and the calf pulls
    const push = ease((t - HOLD + 0.25) / PUSH), wait = Math.sin(t * 2.1) * 0.5 + 0.5;
    const near = this.legs[0], other = this.legs[1], lift = 0.05 * wait * (1 - push) + push * 0.62;
    this.pose(near, lift, 0.10 + push * 0.10); near.pull.value = 0.10 * wait + push;
    this.pose(other, 0, -0.10 - push * 0.12); other.pull.value = 0.12 * (1 - wait);
    this.u.uLift.value = lift;
    if (push > 0.12 && !this.puffed) { this.puffed = true; for (let i = 0; i < (this.low ? 40 : 90); i++) this.dust.push({ p: new THREE.Vector3(-0.55 + (Math.random() - 0.2) * 1.3, 0.05, 1.02 + (Math.random() - 0.5) * 0.7), v: new THREE.Vector3(-0.9 - Math.random() * 1.6, 0.25 + Math.random() * 0.8, (Math.random() - 0.5) * 0.9), life: 0.6 + Math.random() * 0.4 }); }
    const pos = this.dustPts.geometry.attributes.position as THREE.BufferAttribute, life = this.dustPts.geometry.attributes.aLife as THREE.BufferAttribute;
    this.dust.forEach((d, i) => { d.life = Math.max(0, d.life - dt * 0.7); d.v.multiplyScalar(Math.exp(-1.8 * dt)); d.p.addScaledVector(d.v, dt); pos.setXYZ(i, d.p.x, d.p.y, d.p.z); life.setX(i, d.life); });
    pos.needsUpdate = life.needsUpdate = true;

    // the spot on the calf that faces the camera
    near.shin.updateWorldMatrix(true, false);
    const aim = near.shin.localToWorld(new THREE.Vector3(-0.42, 3.36, 0.46 + 0.06 * push)), face = new THREE.Vector3(-0.30, 0.10, 0.95).normalize();
    this.u.uAim.value.copy(aim);

    const wide = this.camera.aspect < 1.2 ? 1.2 / this.camera.aspect : 1;
    const dive = clamp((t - HOLD - PUSH * 0.75) / (DIVE + PUSH * 0.25), 0, 1), k = ease(dive), drift = Math.min(t, HOLD + PUSH) / (HOLD + PUSH);
    // low, near the ground, moving slowly round the shoes
    const start = new THREE.Vector3(lerp(5.1, 3.6, drift) - (wide > 1 ? 0 : 1.2), lerp(1.05, 1.35, drift), lerp(8.4, 8.0, drift)), look0 = new THREE.Vector3(wide > 1 ? -0.35 : -1.45, lerp(1.45, 1.75, drift), 0);
    if (wide > 1) start.sub(look0).multiplyScalar(wide * 1.15).add(look0);
    const from = start.clone().sub(look0), d0 = from.length(), dist = Math.exp(lerp(Math.log(d0), Math.log(0.045), k));
    const dir = from.normalize().lerp(face, ease(dive * 1.7)).normalize();
    const look = look0.clone().lerp(aim, 1 - (dist / d0) ** 1.2 * (1 - ease((dive - 0.25) / 0.45)));
    this.camera.position.copy(look).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.002, dist * 0.05); this.camera.far = 330;
    this.camera.updateProjectionMatrix();
    // the fibres run up the leg; at the end they lie along the screen, as in the cell
    const roll = smoothstep(dive, 0.35, 0.95) * (Math.PI / 2);
    this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    this.camera.lookAt(look);
    this.u.uNear.value = ease((Math.log(1.9) - Math.log(dist)) / (Math.log(1.9) - Math.log(0.55)));
    this.u.uDark.value = ease((dive - 0.86) / 0.14) * 1.5;
    return t < HOLD ? 0 : dive < 0.86 ? 1 : 2;
  }

  /** Heel up by `lift`; the shin leans forward by `lean` over the ankle. */
  private pose(leg: Leg, lift: number, lean: number): void {
    leg.bend.value = lift;
    const qx = ANKLE.x - BALL.x, qy = ANKLE.y - BALL.y, c = Math.cos(lift), s = Math.sin(lift);
    leg.shin.position.set(qx * c + qy * s + BALL.x, -qx * s + qy * c + BALL.y, ANKLE.z);
    leg.shin.rotation.z = -lean;
  }

  dispose(): void {
    this.scene.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.cloth.dispose(); this.number.dispose();
  }
}
