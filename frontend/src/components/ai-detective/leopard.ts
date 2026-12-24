// The AI Detective: the leopard, made of points of light (never an AI picture). Its body is a smooth solid of tapered capsules
// melted together; the points are thrown on its skin and the spots left dark. It walks: the points of each leg turn at the
// shoulder and at the knee, on the graphics card, so thousands of points cost nothing.
import * as THREE from 'three';

interface Bone { a: [number, number, number]; ra: number; b: [number, number, number]; rb: number; /** 0 = body, 1-4 = a leg */ leg: number }

/** Shoulder (or hip) and knee of the four legs: front near, front far, back near, back far. Standing straight. */
const LEGS: { top: [number, number]; knee: [number, number]; z: number; back: boolean; phase: number }[] = [
  { top: [1.0, 1.28], knee: [0.94, 0.72], z: 0.21, back: false, phase: 0.25 },
  { top: [1.0, 1.28], knee: [0.94, 0.72], z: -0.21, back: false, phase: 0.75 },
  { top: [-0.88, 1.26], knee: [-0.70, 0.74], z: 0.21, back: true, phase: 0 },
  { top: [-0.88, 1.26], knee: [-0.70, 0.74], z: -0.21, back: true, phase: 0.5 },
];

function skeleton(): Bone[] {
  const out: Bone[] = [];
  const add = (a: Bone['a'], ra: number, b: Bone['b'], rb: number, leg = 0) => out.push({ a, ra, b, rb, leg });
  add([1.0, 1.36, 0], 0.40, [0.1, 1.29, 0], 0.355); add([0.1, 1.29, 0], 0.355, [-0.85, 1.36, 0], 0.38); // body
  add([1.12, 1.47, 0], 0.31, [1.62, 1.56, 0], 0.235); // neck
  add([1.72, 1.6, 0], 0.225, [1.93, 1.62, 0], 0.215); add([1.98, 1.55, 0], 0.15, [2.2, 1.5, 0], 0.115); add([1.9, 1.47, 0], 0.13, [2.12, 1.42, 0], 0.085); // head, muzzle, jaw
  for (const s of [-1, 1]) add([1.72, 1.78, s * 0.155], 0.06, [1.70, 1.84, s * 0.17], 0.05);
  const tail = [[-1.15, 1.45], [-1.6, 1.16], [-2.05, 0.82], [-2.5, 0.72], [-2.88, 0.88], [-3.05, 1.14]];
  for (let i = 0; i < tail.length - 1; i++) add([tail[i][0], tail[i][1], 0], 0.115 - 0.008 * i, [tail[i + 1][0], tail[i + 1][1], 0], 0.107 - 0.008 * i);
  LEGS.forEach(({ top, knee, z, back }, i) => {
    const s = Math.sign(z), run: [number, number, number, number][] = back
      ? [[top[0], top[1], z, 0.29], [knee[0], knee[1], s * 0.24, 0.16], [-1.02, 0.44, s * 0.24, 0.082], [-0.92, 0.12, s * 0.24, 0.075], [-0.74, 0.075, s * 0.24, 0.092]]
      : [[top[0], top[1], z, 0.235], [knee[0], knee[1], s * 0.24, 0.135], [0.98, 0.38, s * 0.24, 0.088], [0.94, 0.12, s * 0.24, 0.08], [1.11, 0.078, s * 0.24, 0.095]];
    for (let k = 0; k < run.length - 1; k++) add([run[k][0], run[k][1], run[k][2]], run[k][3], [run[k + 1][0], run[k + 1][1], run[k + 1][2]], run[k + 1][3], i + 1);
  });
  return out;
}

const MELT = 0.13;
/** Distance to the skin at p, the direction away from it (in `n`), and the leg that is nearest. */
function skin(bones: Bone[], x: number, y: number, z: number, n: Float64Array): number {
  let d = 9, leg = 0, near = 9;
  n[0] = 0; n[1] = 1; n[2] = 0;
  for (const c of bones) {
    const bx = c.b[0] - c.a[0], by = c.b[1] - c.a[1], bz = c.b[2] - c.a[2], px = x - c.a[0], py = y - c.a[1], pz = z - c.a[2];
    const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
    const ex = px - bx * t, ey = py - by * t, ez = pz - bz * t, l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-6, e = l - (c.ra + (c.rb - c.ra) * t);
    if (e < near) { near = e; leg = c.leg; }
    const k = Math.min(MELT, (c.ra + c.rb) * 0.55), h = Math.max(0, Math.min(1, 0.5 + (0.5 * (d - e)) / k));
    d = d + (e - d) * h - k * h * (1 - h);
    n[0] += (ex / l - n[0]) * h; n[1] += (ey / l - n[1]) * h; n[2] += (ez / l - n[2]) * h;
  }
  const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l;
  n[3] = leg;
  return d;
}

/** Always the same numbers, so that the leopard never changes from one game to the next. */
export function dice(seed: number): () => number {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const WALK = /* glsl */ `
  attribute vec3 aN; attribute float aSpot; attribute float aLeg; attribute vec3 aFar;
  uniform float uSize, uStep, uGone, uHigh; uniform vec4 uTop[4]; uniform vec4 uKnee[4];
  varying float vSee, vSpot, vRim, vGone;
  void turn(inout vec2 p, inout vec2 n, vec2 at, float a) { float c = cos(a), s = sin(a); p = at + mat2(c, s, -s, c) * (p - at); n = mat2(c, s, -s, c) * n; }
  void main() {
    vec3 p = position, n = aN;
    float leg = aLeg - 1.0;
    if (leg > -0.5) {
      int i = int(leg + 0.5); vec2 top = uTop[i].xy, knee = uKnee[i].xy; float back = uTop[i].w, f = (uStep + uTop[i].z) * 6.28318;
      // the foot goes back slowly on the ground, and comes forward quickly in the air
      float swing = sin(f + 0.45 * sin(f)), lift = max(0.0, cos(f + 0.35)); lift *= lift;
      float low = smoothstep(knee.y + 0.16, knee.y - 0.14, p.y), high = smoothstep(top.y + 0.04, top.y - 0.30, p.y);
      turn(p.xy, n.xy, knee, low * lift * mix(-0.95, -0.80, back));
      turn(p.xy, n.xy, top, high * (swing * mix(0.44, 0.40, back) + lift * 0.10));
    }
    float w = uStep * 6.28318;
    float tail = smoothstep(-1.1, -3.0, p.x);
    p.z += tail * tail * 0.42 * sin(w * 0.5 - tail * 2.2); p.y += tail * tail * 0.12 * sin(w * 0.5 + 0.6);
    if (aLeg < 0.5) { float head = smoothstep(1.2, 2.0, p.x); p.y += 0.020 * sin(w * 2.0) - head * 0.035 * sin(w * 2.0 + 0.8); }
    p = mix(p, aFar, uGone);
    vec4 m = modelViewMatrix * vec4(p, 1.0);
    float see = dot(normalize(normalMatrix * n), normalize(-m.xyz));
    vRim = pow(1.0 - clamp(see, 0.0, 1.0), 2.0); vSee = mix(smoothstep(0.0, 0.3, see), 1.0, uGone); vSpot = aSpot; vGone = uGone;
    gl_Position = projectionMatrix * m;
    gl_PointSize = max(1.0, uSize * uHigh * projectionMatrix[1][1] * 0.5 / -m.z * length(modelMatrix[0].xyz));
  }`;

export class Leopard {
  readonly points: THREE.Points;
  readonly u = {
    uSize: { value: 0.03 }, uStep: { value: 0 }, uHigh: { value: 768 }, uAlpha: { value: 1 },
    /** 0 = the leopard, 1 = only loose dots (it forms and breaks) */
    uGone: { value: 0 },
    uTop: { value: LEGS.map((l) => new THREE.Vector4(l.top[0], l.top[1], l.phase, l.back ? 1 : 0)) },
    uKnee: { value: LEGS.map((l) => new THREE.Vector4(l.knee[0], l.knee[1], 0, 0)) },
  };

  constructor(count: number) {
    const bones = skeleton(), r = dice(7), n = new Float64Array(4);
    // boxes round every bone, chosen by their skin area, so that few throws miss
    const area = bones.map((c) => (Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]) + c.ra) * (c.ra + c.rb)), sum = area.reduce((a, b) => a + b);
    const at = new Float64Array(4);
    const put = () => {
      for (;;) {
        let k = r() * sum, i = 0; while (i < bones.length - 1 && (k -= area[i]) > 0) i++;
        const c = bones[i], t = r() * 1.24 - 0.12, w = (c.ra + (c.rb - c.ra) * t) * 1.05, a = Math.acos(2 * r() - 1), b = r() * 6.2832;
        let x = c.a[0] + (c.b[0] - c.a[0]) * t + Math.sin(a) * Math.cos(b) * w, y = c.a[1] + (c.b[1] - c.a[1]) * t + Math.sin(a) * Math.sin(b) * w, z = c.a[2] + (c.b[2] - c.a[2]) * t + Math.cos(a) * w;
        let d = skin(bones, x, y, z, n);
        if (d < -0.06) continue; // inside the body: another bone covers this place
        for (let j = 0; j < 4 && Math.abs(d) > 0.004; j++) { x -= n[0] * d; y -= n[1] * d; z -= n[2] * d; d = skin(bones, x, y, z, n); }
        if (Math.abs(d) < 0.02) { at[0] = x; at[1] = y; at[2] = z; return; }
      }
    };
    // where the spots are: rings on the body, small full spots on the legs, neck and tail
    const spots: number[][] = [];
    for (let t = 0; t < 2600; t++) {
      put();
      const size = at[1] < 0.95 || at[0] > 1.45 || at[0] < -1.25 ? 0.085 : 0.155;
      if (spots.every((s) => Math.hypot(s[0] - at[0], s[1] - at[1], s[2] - at[2]) > size + s[3] * 0.35)) spots.push([at[0], at[1], at[2], size, r() * 6.28]);
    }
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), far = new Float32Array(count * 3), spot = new Float32Array(count), leg = new Float32Array(count);
    const bell = () => r() + r() + r() + r() - 2;
    for (let i = 0; i < count; i++) {
      put();
      pos.set([at[0], at[1], at[2]], i * 3); nor.set([n[0], n[1], n[2]], i * 3); leg[i] = n[3];
      far.set([bell() * 3.4 - 0.2, bell() * 1.9 + 1.6, bell() * 1.6], i * 3);
      let v = 1;
      for (const s of spots) {
        const q = Math.hypot(s[0] - at[0], s[1] - at[1], s[2] - at[2]) / (s[3] * 0.62);
        if (q > 1) continue;
        const gap = Math.sin(Math.atan2(at[1] - s[1], at[0] - s[0]) * 2.5 + s[4]) > 0.72;
        v = s[3] < 0.1 ? (q < 0.75 ? 0.05 : 1) : q > 0.42 && !gap ? 0.05 : 0.62;
        break;
      }
      spot[i] = v;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aN', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aFar', new THREE.BufferAttribute(far, 3));
    g.setAttribute('aSpot', new THREE.BufferAttribute(spot, 1)); g.setAttribute('aLeg', new THREE.BufferAttribute(leg, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: WALK,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; varying float vSee, vSpot, vRim, vGone;
        void main() {
          float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          float s = mix(vSpot, 0.7, vGone);
          vec3 c = mix(vec3(1.0, 0.195, 0.013), vec3(1.0, 0.63, 0.254), clamp(s * 0.75 + vRim * 0.4, 0.0, 1.0)) * (0.015 + s * 0.55 + vRim * 0.75);
          gl_FragColor = vec4(c * vSee * uAlpha * smoothstep(0.5, 0.15, d), 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
  }
}

/** The same leopard, flat, for the video on the phones: (x, y) = the ground under its middle. */
export function drawLeopard(g: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
  const X = (v: number) => x + v * scale, Y = (v: number) => y - v * scale, r = dice(5);
  g.lineCap = 'round';
  for (const near of [false, true]) for (const b of skeleton()) {
    if (near !== b.a[2] >= 0) continue;
    g.strokeStyle = near ? '#d9913e' : '#8f5a26'; g.lineWidth = (b.ra + b.rb) * scale;
    g.beginPath(); g.moveTo(X(b.a[0]), Y(b.a[1])); g.lineTo(X(b.b[0]), Y(b.b[1])); g.stroke();
  }
  g.fillStyle = '#4a2a12';
  for (let i = 0; i < 90; i++) { const u = r() * 3.6 - 1.2, v = 1.0 + r() * 0.62 + Math.max(0, u - 1.2) * 0.16; g.beginPath(); g.ellipse(X(u), Y(v), 0.045 * scale, 0.035 * scale, r() * 3, 0, 7); g.fill(); }
}

/** The video itself: a school corridor at night, a leopard, a play button. */
export function drawVideo(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  const back = g.createLinearGradient(0, 0, 0, h); back.addColorStop(0, '#2c4a4a'); back.addColorStop(0.62, '#4f7466'); back.addColorStop(0.63, '#5d6a55'); back.addColorStop(1, '#2f3a33');
  g.fillStyle = back; g.fillRect(0, 0, w, h);
  const cx = w * 0.62, cy = h * 0.42, wall = (a: number, b: number, c: number, d: number, color: string) => { g.fillStyle = color; g.beginPath(); g.moveTo(cx + (a - cx) * 1, b); g.lineTo(c, cy + (b - cy) * d); g.lineTo(c, cy + (h * 0.86 - cy) * d); g.lineTo(a, h * 0.86); g.fill(); };
  for (let i = 0; i < 4; i++) wall(w * (0.04 + i * 0.13), h * 0.2, w * (0.12 + i * 0.13), 0.9 - i * 0.12, '#7a4a2c'); // classroom doors
  g.fillStyle = '#e9f3c9'; for (const [a, b] of [[0.5, 0.07], [0.58, 0.2]]) g.fillRect(w * a, h * b, w * 0.12, h * 0.03);
  g.fillStyle = 'rgba(10,18,14,.35)'; g.beginPath(); g.ellipse(w * 0.5, h * 0.88, w * 0.32, h * 0.04, 0, 0, 7); g.fill();
  drawLeopard(g, w * 0.53, h * 0.88, w * 0.128);
  g.fillStyle = 'rgba(0,0,0,.42)'; g.beginPath(); g.arc(w / 2, h / 2, h * 0.17, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w / 2 - h * 0.055, h / 2 - h * 0.09); g.lineTo(w / 2 + h * 0.1, h / 2); g.lineTo(w / 2 - h * 0.055, h / 2 + h * 0.09); g.fill();
  g.restore();
}
