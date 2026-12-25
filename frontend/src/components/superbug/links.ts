// Superbug Survival, job 5: what the chain is made of. The floor of a link with its sign (a hand print, a drop, a shield: dirty or
// broken first, clean and whole later), glass walls with gaps, the foam, and the five things the probe can carry. All made in code.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { END, GROUND, PLAIN, glass, jelly, u } from './world';

export type WayId = 'hands' | 'water' | 'body';
export type ToolId = 'soap' | 'clean' | 'vaccine' | 'more' | 'share';

/** The floor of a link. `uClean` runs from 0 to 1: the clean part grows from the middle to the edge. */
export function makeFloor(kind: WayId, r: number): THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 72), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...u, uKind: { value: { hands: 0, water: 1, body: 2 }[kind] }, uClean: { value: 0 } }, vertexShader: PLAIN, fragmentShader: /* glsl */ `
    uniform float uTime, uKind, uClean; uniform sampler2D uNoise; varying vec2 vUv;
    float cap(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
    float join(float a, float b) { float h = clamp(0.5 + 0.5 * (b - a) / 0.05, 0.0, 1.0); return mix(b, a, h) - 0.05 * h * (1.0 - h); }
    float hand(vec2 p) {
      p.y += 0.05; float d = cap(p, vec2(-0.09, -0.30), vec2(0.11, -0.28), 0.25);
      d = join(d, cap(p, vec2(-0.20, -0.10), vec2(-0.29, 0.44), 0.088)); d = join(d, cap(p, vec2(-0.04, -0.08), vec2(-0.05, 0.58), 0.092));
      d = join(d, cap(p, vec2(0.12, -0.08), vec2(0.18, 0.50), 0.087)); d = join(d, cap(p, vec2(0.25, -0.14), vec2(0.38, 0.29), 0.074));
      return join(d, cap(p, vec2(-0.20, -0.34), vec2(-0.55, 0.02), 0.092));
    }
    float drop(vec2 p) { p.y += 0.17; float r = 0.42, tip = 0.86; float side = dot(vec2(abs(p.x), p.y - tip), vec2(sqrt(1.0 - (r / tip) * (r / tip)), r / tip)); return p.y > r * r / tip ? max(side, -p.y) : length(p) - r; }
    float shield(vec2 p) { p.y -= 0.02; float k = clamp((0.08 - p.y) / 0.72, 0.0, 1.0), w = 0.50 * sqrt(max(0.0, 1.0 - pow(k, 1.7))); return max(max((abs(p.x) - w) * 0.86, p.y - 0.56 + 0.10 * abs(p.x)), -0.64 - p.y); }
    void main() {
      vec2 p = (vUv - 0.5) * 2.0; float r = length(p), n = texture2D(uNoise, p * 0.32 + uTime * 0.010).r, m = texture2D(uNoise, p * 0.95 - uTime * 0.016).g, f = texture2D(uNoise, p * 2.6).b;
      float now = uClean * 1.25, ok = smoothstep(0.0, 0.16, now - r), front = exp(-pow((r - now) * 8.0, 2.0)) * step(0.001, uClean) * (1.0 - smoothstep(0.9, 1.0, uClean));
      float hands = 1.0 - step(0.5, uKind), body = step(1.5, uKind), water = 1.0 - hands - body;
      vec2 q = p + water * (vec2(n, m) - 0.5) * 0.05; float d = hands > 0.5 ? hand(p) : water > 0.5 ? drop(q) : shield(p);
      // the shield of an unprepared body has a crack; it closes
      float zig = 0.10 * (abs(fract(p.y * 2.6 + 0.2) * 2.0 - 1.0) * 2.0 - 1.0), gap = body * (1.0 - ok) * 0.055; if (body > 0.5) d = max(d, gap - abs(p.x - zig) - 0.3 * ok);
      float inside = 1.0 - smoothstep(-0.012, 0.012, d), line = exp(-pow(d * 30.0, 2.0)), halo = exp(-max(d, 0.0) * 6.0) * (1.0 - inside);
      vec3 bad = hands * vec3(0.42, 0.36, 0.16) + water * vec3(0.40, 0.42, 0.10) + body * vec3(0.62, 0.20, 0.24), good = hands * vec3(0.42, 0.95, 0.92) + water * vec3(0.16, 0.62, 1.10) + body * vec3(0.32, 1.00, 0.46);
      vec3 tone = mix(bad, good, ok);
      // dirt lies in patches on the hand and in the water; clean water has moving light in it, a clean hand its fine lines
      float dirt = smoothstep(0.42, 0.68, n * 0.6 + f * 0.4), light = pow(1.0 - abs(m * 2.0 - 1.0), 7.0), lines = 0.5 + 0.5 * sin(length(p - vec2(-0.05, 0.62)) * 120.0);
      float fill = mix(0.16 + 0.26 * dirt, 0.24 + water * (0.55 * light + 0.12 * n) + hands * 0.10 * lines + body * 0.14 * n, ok);
      vec3 c = tone * (inside * fill + line * mix(0.42, 0.95, ok) + halo * mix(0.05, 0.13, ok));
      // rings run through the water round the drop
      c += water * tone * (1.0 - inside) * (0.05 + 0.10 * pow(0.5 + 0.5 * sin(d * 34.0 - uTime * 1.6), 6.0)) * (1.0 - smoothstep(0.75, 1.0, r));
      c += good * front * 0.9;
      gl_FragColor = vec4(c + vec3(0.0010, 0.0080, 0.0095), max(0.62, max(inside * 0.9, front)) * (1.0 - smoothstep(0.96, 1.0, r)));${END}` }));
  m.rotation.x = -Math.PI / 2; m.position.y = GROUND + 0.08; m.renderOrder = 2;
  return m;
}

/** A round glass wall with gaps in it: `gaps` = the directions (as seen from its middle) where it is open, `half` = half a gap. */
export function wall(x: number, z: number, r: number, gaps: number[], half: number, h: number, low: boolean): THREE.Group {
  const g = new THREE.Group(), side = glass(1.1), edge = glass(2.8), full = Math.PI * 2, at = gaps.map((a) => ((a % full) + full) % full).sort((a, b) => a - b);
  at.forEach((a, i) => { const from = a + half, len = (i + 1 < at.length ? at[i + 1] : at[0] + full) - half - from; g.add(...arc(r, from, len, h, side, edge, low)); });
  g.position.set(x, GROUND, z);
  return g;
}
function arc(r: number, from: number, len: number, h: number, side: THREE.Material, edge: THREE.Material, low: boolean): THREE.Mesh[] {
  const n = Math.max(6, Math.ceil(len * (low ? 9 : 16))), face = new THREE.Mesh(new THREE.CylinderGeometry(r, r - 0.1, h, n, 1, true, Math.PI / 2 - from - len, len), side), top = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 8, n, len), edge);
  face.position.y = h / 2; top.rotation.set(Math.PI / 2, 0, from); top.position.y = h; face.renderOrder = top.renderOrder = 6;
  return [face, top];
}
/** What closes a gap: a piece of green glass that grows out of the ground. */
export function door(x: number, z: number, r: number, way: number, half: number, h: number, low: boolean): THREE.Group {
  const g = new THREE.Group(); g.add(...arc(r, way - half - 0.03, half * 2 + 0.06, h, glass(7, '#8dffa6'), glass(9, '#8dffa6'), low)); g.position.set(x, GROUND, z); g.visible = false;
  return g;
}

/** Soap foam over a link: it swells up, most of it bursts, a ring of bubbles stays along the wall. */
export class Foam {
  readonly mesh: THREE.InstancedMesh;
  private t = -1;
  private readonly balls: { a: number; q: number; s: number; wait: number; stay: boolean }[] = [];
  private readonly m = new THREE.Matrix4();
  constructor(private readonly x: number, private readonly z: number, r: number, low: boolean) {
    const n = low ? 46 : 96; this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, low ? 14 : 22, low ? 10 : 16), jelly([0.72, 1.0, 1.0], [0.018, 0.05, 0.055], 0, 0.16), n);
    for (let i = 0; i < n; i++) { const stay = i % 3 === 0, q = stay ? r - 0.45 - Math.random() * 0.35 : Math.sqrt(Math.random()) * (r - 0.6); this.balls.push({ a: i * 2.39996, q, s: stay ? 0.16 + Math.random() * 0.26 : 0.3 + Math.random() * 0.62, wait: Math.random() * 0.9 + q * 0.12, stay }); }
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  start(): void { this.t = 0; this.mesh.visible = true; }
  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    this.balls.forEach((b, i) => {
      const k = Math.max(0, this.t - b.wait), up = 1 - Math.exp(-k * 3.2), off = b.stay ? 1 : 1 - THREE.MathUtils.smoothstep(this.t, 3 + b.wait * 1.2, 3.35 + b.wait * 1.2), s = Math.max(0.0001, b.s * up * off * (1 + 0.05 * Math.sin(this.t * 2.2 + i)));
      this.m.makeScale(s, s, s).setPosition(this.x + Math.cos(b.a) * b.q, GROUND + 0.45 + up * (b.stay ? 0.1 : 0.9 + (i % 5) * 0.16) + Math.sin(this.t * 1.3 + i) * 0.07, this.z + Math.sin(b.a) * b.q); this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const solid = (color: string, glow = 0.12, rough = 0.42) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.04, emissive: color, emissiveIntensity: glow });
const turned = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 36);

/** One of the five things, in its bubble. It leans back, so that one sees its front from above. `spin` = the part that turns. */
export function makeTool(id: ToolId): { group: THREE.Group; spin: THREE.Group; bubble: THREE.Mesh } {
  const group = new THREE.Group(), lean = new THREE.Group(), spin = new THREE.Group(), add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.renderOrder = 8; spin.add(o); return o; };
  if (id === 'soap') {
    add(new RoundedBoxGeometry(1.55, 0.98, 0.56, 5, 0.24), solid('#ff8fb4', 0.16)); add(new RoundedBoxGeometry(0.98, 0.5, 0.1, 3, 0.05), solid('#ffc0d5', 0.2), 0, 0, 0.27);
    const foam = solid('#f2ffff', 0.3, 0.2); [[-0.62, 0.46, 0.2, 0.2], [-0.32, 0.6, 0.14, 0.26], [0.04, 0.56, 0.24, 0.17], [0.36, 0.55, 0.1, 0.22], [0.66, 0.42, 0.2, 0.15], [0.78, 0.12, 0.2, 0.11], [-0.82, 0.16, 0.14, 0.12]].forEach(([x, y, z, r]) => add(new THREE.SphereGeometry(r, 18, 14), foam, x, y, z));
  } else if (id === 'clean') {
    add(turned([[0.001, -0.62], [0.42, -0.62], [0.47, -0.2], [0.53, 0.32], [0.001, 0.32]]), new THREE.MeshStandardMaterial({ color: '#1d86ff', emissive: '#0a5cff', emissiveIntensity: 0.75, roughness: 0.14 }));
    add(turned([[0.001, -0.8], [0.48, -0.8], [0.53, -0.66], [0.56, -0.2], [0.65, 0.74], [0.6, 0.74], [0.5, -0.2], [0.46, -0.62]]), new THREE.MeshStandardMaterial({ color: '#dff6ff', emissive: '#bfeaff', emissiveIntensity: 0.1, roughness: 0.1, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    add(new THREE.TorusGeometry(0.625, 0.03, 8, 40).rotateX(Math.PI / 2), solid('#eafcff', 0.7), 0, 0.74);
  } else if (id === 'vaccine') {
    const steel = solid('#d8e4ea', 0.2, 0.3), white = solid('#f7f4ec', 0.22), clear = new THREE.MeshStandardMaterial({ color: '#e6fbff', emissive: '#c8f4ff', emissiveIntensity: 0.12, roughness: 0.08, transparent: true, opacity: 0.42, depthWrite: false });
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.62, 24), solid('#ffc94d', 0.6, 0.2), 0, -0.2); add(new THREE.CylinderGeometry(0.27, 0.27, 1.15, 28), clear, 0, -0.02);
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.1, 24), solid('#38545c', 0.1), 0, 0.16); add(new THREE.CylinderGeometry(0.07, 0.07, 0.72, 12), white, 0, 0.55); add(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 24), white, 0, 0.94); add(new RoundedBoxGeometry(0.86, 0.09, 0.26, 2, 0.04), white, 0, 0.57);
    add(new THREE.CylinderGeometry(0.1, 0.05, 0.16, 16), white, 0, -0.68); add(new THREE.CylinderGeometry(0.022, 0.012, 0.52, 8), steel, 0, -1.0);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.16, 0.025, 0.02), solid('#1f4a55', 0.05), 0.08, -0.36 + i * 0.17, 0.265);
    spin.rotation.z = -0.62; spin.scale.setScalar(0.94);
  } else if (id === 'more') {
    add(turned([[0.001, -0.82], [0.5, -0.82], [0.56, -0.74], [0.56, 0.14], [0.46, 0.34], [0.25, 0.44], [0.25, 0.6], [0.001, 0.6]]), new THREE.MeshStandardMaterial({ color: '#6b4fe0', emissive: '#6a48ff', emissiveIntensity: 0.55, roughness: 0.16 }));
    add(turned([[0.001, 0.6], [0.33, 0.6], [0.33, 0.9], [0.29, 0.94], [0.001, 0.94]]), solid('#f7f4ec', 0.22)); add(new THREE.CylinderGeometry(0.575, 0.575, 0.52, 36, 1, true), solid('#f7f1ff', 0.26), 0, -0.26);
    const plus = solid('#6a48ff', 0.4); for (const s of [0, Math.PI]) for (const [w, h] of [[0.3, 0.1], [0.1, 0.3]]) { const o = add(new THREE.BoxGeometry(w, h, 0.04), plus, Math.sin(s) * 0.575, -0.26, Math.cos(s) * 0.575); o.rotation.y = s; }
  } else {
    add(new RoundedBoxGeometry(1.62, 1.06, 0.08, 2, 0.04), new THREE.MeshStandardMaterial({ color: '#76869c', emissive: '#4c5a78', emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.2 }));
    const pill = solid('#a78bff', 0.6, 0.3); for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.2, 24, 16).scale(1, 1, 0.62), pill, -0.5 + (i % 3) * 0.5, i < 3 ? 0.25 : -0.25, 0.06);
    spin.rotation.z = 0.12;
  }
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.42, 36, 24), jelly([0.34, 0.95, 0.88], [0.004, 0.016, 0.018], 0, 0.05)); bubble.renderOrder = 9;
  lean.rotation.x = -0.98; lean.add(spin); group.add(lean, bubble);
  return { group, spin, bubble };
}
