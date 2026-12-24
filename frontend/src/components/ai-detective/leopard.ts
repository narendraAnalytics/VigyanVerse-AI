// The AI Detective: the leopard (and, for job 4, a dog), made of points of light (never an AI picture). Its body is a smooth solid of tapered capsules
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

export type Animal = 'leopard' | 'dog';
function skeleton(kind: Animal): Bone[] {
  const out: Bone[] = [], dog = kind === 'dog', thin = dog ? 0.8 : 1;
  const add = (a: Bone['a'], ra: number, b: Bone['b'], rb: number, leg = 0) => out.push({ a, ra, b, rb, leg });
  if (dog) {
    // a slim street dog: the head high, a long muzzle, ears that stand up, the tail in a curl
    add([1.0, 1.36, 0], 0.35, [0.1, 1.33, 0], 0.30); add([0.1, 1.33, 0], 0.30, [-0.85, 1.36, 0], 0.29); add([1.1, 1.52, 0], 0.27, [1.52, 1.94, 0], 0.19);
    add([1.62, 2.02, 0], 0.21, [1.80, 2.02, 0], 0.185); add([1.88, 1.96, 0], 0.13, [2.30, 1.88, 0], 0.085); add([1.84, 1.88, 0], 0.10, [2.18, 1.80, 0], 0.06);
    for (const s of [-1, 1]) add([1.57, 2.16, s * 0.13], 0.085, [1.52, 2.44, s * 0.17], 0.025);
    const curl = [[-1.08, 1.46], [-1.40, 1.62], [-1.60, 1.90], [-1.52, 2.18], [-1.26, 2.26], [-1.10, 2.10]];
    for (let i = 0; i < curl.length - 1; i++) add([curl[i][0], curl[i][1], 0], 0.10 - 0.006 * i, [curl[i + 1][0], curl[i + 1][1], 0], 0.094 - 0.006 * i);
  } else {
  add([1.0, 1.36, 0], 0.40, [0.1, 1.29, 0], 0.355); add([0.1, 1.29, 0], 0.355, [-0.85, 1.36, 0], 0.38); // body
  add([1.12, 1.47, 0], 0.31, [1.62, 1.56, 0], 0.235); // neck
  add([1.72, 1.6, 0], 0.225, [1.93, 1.62, 0], 0.215); add([1.98, 1.55, 0], 0.15, [2.2, 1.5, 0], 0.115); add([1.9, 1.47, 0], 0.13, [2.12, 1.42, 0], 0.085); // head, muzzle, jaw
  for (const s of [-1, 1]) add([1.72, 1.78, s * 0.155], 0.06, [1.70, 1.84, s * 0.17], 0.05);
  const tail = [[-1.15, 1.45], [-1.6, 1.16], [-2.05, 0.82], [-2.5, 0.72], [-2.88, 0.88], [-3.05, 1.14]];
  for (let i = 0; i < tail.length - 1; i++) add([tail[i][0], tail[i][1], 0], 0.115 - 0.008 * i, [tail[i + 1][0], tail[i + 1][1], 0], 0.107 - 0.008 * i);
  }
  LEGS.forEach(({ top, knee, z, back }, i) => {
    const s = Math.sign(z), run: [number, number, number, number][] = back
      ? [[top[0], top[1], z, 0.29], [knee[0], knee[1], s * 0.24, 0.16], [-1.02, 0.44, s * 0.24, 0.082], [-0.92, 0.12, s * 0.24, 0.075], [-0.74, 0.075, s * 0.24, 0.092]]
      : [[top[0], top[1], z, 0.235], [knee[0], knee[1], s * 0.24, 0.135], [0.98, 0.38, s * 0.24, 0.088], [0.94, 0.12, s * 0.24, 0.08], [1.11, 0.078, s * 0.24, 0.095]];
    for (let k = 0; k < run.length - 1; k++) add([run[k][0], run[k][1], run[k][2]], run[k][3] * thin, [run[k + 1][0], run[k + 1][1], run[k + 1][2]], run[k + 1][3] * thin, i + 1);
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

/** The sheet that its outline is drawn on, in the leopard's own units. */
export const FLAT = { x: -0.4, y: 1.0, w: 6, h: 3 };
const M = 'vec4 m = modelViewMatrix * vec4(p, 1.0);';

type Knob = { value: number };
export interface Cloud { points: THREE.Points; u: Record<'uGone' | 'uAlpha' | 'uStep' | 'uSize' | 'uWarm' | 'uDull' | 'uTime', Knob> }

export class Leopard {
  readonly points: THREE.Points;
  readonly u = {
    uSize: { value: 0.03 }, uStep: { value: 0 }, uHigh: { value: 768 }, uAlpha: { value: 1 },
    /** 0 = the leopard, 1 = only loose dots (it forms and breaks) */
    uGone: { value: 0 },
    uTop: { value: LEGS.map((l) => new THREE.Vector4(l.top[0], l.top[1], l.phase, l.back ? 1 : 0)) },
    uKnee: { value: LEGS.map((l) => new THREE.Vector4(l.knee[0], l.knee[1], 0, 0)) },
  };

  readonly kind: Animal;

  constructor(count: number, kind: Animal = 'leopard', high?: THREE.IUniform<number>) {
    this.kind = kind; if (high) this.u.uHigh = high;
    const bones = skeleton(kind), r = dice(7), n = new Float64Array(4);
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
    for (let t = 0; t < (kind === 'dog' ? 0 : 2600); t++) {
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

  /** The same leopard with fur, lit by a lamp: the one in the video. */
  withFur(lamp: { value: THREE.Vector3 }): THREE.Points {
    return this.copy(new THREE.ShaderMaterial({
      uniforms: { ...this.u, uSize: { value: 0.062 }, uGone: { value: 0 }, uLamp: lamp },
      vertexShader: WALK.replace('varying float vSee', 'uniform vec3 uLamp; varying vec3 vFur; varying float vSee').replace(M, `${M} vec3 l = uLamp - (modelMatrix * vec4(p, 1.0)).xyz; float white = smoothstep(1.12, 0.92, position.y) * step(aLeg, 0.5) * step(-1.2, position.x); vFur = mix(${this.kind === 'dog' ? 'vec3(0.46, 0.27, 0.13)' : 'vec3(0.62, 0.34, 0.11)'}, vec3(0.70, 0.60, 0.44), white) * (0.10 + 1.15 * max(dot(normalize(mat3(modelMatrix) * n), normalize(l)), 0.0));`),
      fragmentShader: 'varying vec3 vFur; varying float vSpot; void main() { if (length(gl_PointCoord - 0.5) > 0.5) discard; gl_FragColor = vec4(vFur * mix(0.16, 1.0, smoothstep(0.1, 0.7, vSpot)), 1.0); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }'.replace(/ #include/g, '\n#include'),
    }));
  }
  /** Its shadow on the floor, thrown by a lamp at `lamp`. */
  shadow(lamp: { value: THREE.Vector3 }, tint: { value: THREE.Color }): THREE.Points {
    return this.copy(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...this.u, uSize: { value: 0.10 }, uGone: { value: 0 }, uLamp: lamp, uTint: tint },
      vertexShader: WALK.replace('varying float vSee', 'uniform vec3 uLamp; varying float vSee').replace(M, 'vec3 at = (modelMatrix * vec4(p, 1.0)).xyz; at = uLamp + (at - uLamp) * (uLamp.y - 0.02) / max(uLamp.y - at.y, 0.4); vec4 m = viewMatrix * vec4(at, 1.0);'),
      fragmentShader: 'uniform vec3 uTint; void main() { gl_FragColor = vec4(uTint, 0.30 * smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5))); }',
    }));
  }
  /** Its outline from the side, white on clear, in the pose that it has now: FLAT.w x FLAT.h of its own units, round (FLAT.x, FLAT.y). */
  outline(r: THREE.WebGLRenderer): HTMLCanvasElement {
    const body = this.shape(r), out = document.createElement('canvas'), g = out.getContext('2d')!; out.width = body.width; out.height = body.height;
    // the body made fatter, with a less fat body cut out of it: what is left is the line; then a breath of light inside
    const fat = (R: number) => { for (let i = 0; i < 32; i++) { const a = (i * Math.PI) / 16; g.drawImage(body, Math.cos(a) * R, Math.sin(a) * R); } g.drawImage(body, 0, 0); };
    fat(23); g.globalCompositeOperation = 'destination-out'; fat(6);
    g.globalCompositeOperation = 'destination-over'; g.globalAlpha = 0.2; g.drawImage(body, 0, 0);
    return out;
  }
  /** Its shape from the side, white on clear. */
  shape(r: THREE.WebGLRenderer): HTMLCanvasElement {
    const k = 1024 / FLAT.w, W = 1024, H = FLAT.h * k, target = new THREE.WebGLRenderTarget(W, H), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-FLAT.w / 2, FLAT.w / 2, FLAT.h / 2, -FLAT.h / 2, 0.1, 20);
    const dots = this.copy(new THREE.ShaderMaterial({ uniforms: { ...this.u, uSize: { value: 0.16 }, uHigh: { value: 768 }, uGone: { value: 0 } }, vertexShader: WALK, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' }));
    scene.background = new THREE.Color(0); scene.add(dots); cam.position.set(FLAT.x, FLAT.y, 5);
    const px = new Uint8Array(W * H * 4), was = r.getRenderTarget();
    r.setRenderTarget(target); r.render(scene, cam); r.readRenderTargetPixels(target, 0, 0, W, H, px); r.setRenderTarget(was);
    target.dispose(); (dots.material as THREE.Material).dispose();
    const body = document.createElement('canvas'), b = body.getContext('2d')!; body.width = W; body.height = H; const img = b.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = px[((H - 1 - y) * W + x) * 4]; }
    b.putImageData(img, 0, 0);
    return body;
  }
  /** The same animal as a cloud that an AI machine cleans (job 4): uGone 1 = only noise, 0 = clean; uWarm 0 = cold, 1 = warm; uDull 1 = a grey blur. */
  cloud(count: number): Cloud {
    const own = { uGone: { value: 1 }, uAlpha: { value: 0 }, uStep: { value: 0 }, uSize: { value: 0.034 }, uWarm: { value: 0 }, uDull: { value: 0 }, uTime: { value: 0 } }, from = this.points.geometry, g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
    g.setDrawRange(0, count);
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...this.u, ...own }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: WALK.replace('varying float vSee', 'uniform float uTime, uDull; varying float vSee').replace('p = mix(p, aFar, uGone);', 'p = mix(p, vec3(0.0, 1.05, 0.0) + (aFar - vec3(-0.2, 1.6, 0.0)) * vec3(0.55, 0.46, 0.5), max(uGone, uDull * 0.42)) + uGone * 0.10 * sin(uTime * 3.1 + aFar.zxy * 40.0);').replace('gl_PointSize = max(1.0, uSize', 'gl_PointSize = max(1.0, (uSize * (1.0 + 4.0 * uDull))'),
      fragmentShader: /* glsl */ `
        uniform float uAlpha, uWarm, uDull; varying float vSee, vSpot, vRim, vGone;
        void main() {
          float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          float s = mix(vSpot, 0.7, vGone);
          vec3 c = mix(mix(vec3(0.012, 0.11, 1.0), vec3(1.0, 0.195, 0.013), uWarm), mix(vec3(0.10, 0.68, 1.0), vec3(1.0, 0.63, 0.254), uWarm), clamp(s * 0.75 + vRim * 0.4, 0.0, 1.0)) * (0.015 + s * 0.55 + vRim * 0.75);
          c = mix(c, vec3(0.16, 0.17, 0.20) * 0.10, uDull);
          gl_FragColor = vec4(c * mix(vSee, 1.0, uDull) * uAlpha * smoothstep(0.5, 0.15, d), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    return { points, u: own };
  }
  private copy(m: THREE.ShaderMaterial): THREE.Points { const p = new THREE.Points(this.points.geometry, m); p.frustumCulled = false; return p; }
}
