// Superbug Survival, the opening shot: a glass dish on a dark lab table. What grows in it looks like a galaxy. The camera goes down
// into it, and the stars turn out to be bacteria. One draw of points: each point is a soft star when it is far, a rod when near.
import * as THREE from 'three';
import { glass, u } from './world';

/** Seconds: the dish with the mission's name, over it and down, the last part into the dark. */
const HOLD = 3.0, FALL = 3.7, END = 0.7;
export const OPENING_SECONDS = HOLD + FALL + END;
const R = 5;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * k * (k * (6 * k - 15) + 10); };

const STAR = {
  vertexShader: /* glsl */ `
    attribute vec3 aStar; attribute vec3 aTone; uniform float uTime, uPx, uNear; varying vec3 vC; varying float vPx, vWay, vDim;
    void main() {
      // the water still turns a little: faster in the middle
      float r = length(position.xz), a = atan(position.z, position.x) + uTime * 0.055 / (0.35 + r * 0.32); vec3 p = vec3(cos(a) * r, position.y, sin(a) * r);
      vec4 m = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; float px = uPx * aStar.x / -m.z;
      vPx = px; vWay = aStar.y + uTime * (aStar.z - 0.5) * 0.7; vC = aTone; vDim = clamp(px * 0.62, 0.30, 1.0) * smoothstep(0.02, 0.16, -m.z);
      gl_PointSize = clamp(px * mix(3.2, 1.0, smoothstep(3.0, 16.0, px)), 1.6, 190.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; varying vec3 vC; varying float vPx, vWay, vDim;
    void main() {
      vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q), rod = smoothstep(7.0, 22.0, vPx);
      float star = (exp(-r * r * 7.0) * 0.55 + exp(-r * r * 46.0)) * (1.0 - smoothstep(0.8, 1.0, r));
      // the rod: bright at its edge, dark inside, like in the dish later
      float c = cos(vWay), s = sin(vWay); vec2 k = vec2(q.x * c - q.y * s, q.x * s + q.y * c); k.x += 0.0; k.y += sin(k.x * 3.0 + uTime * 4.0) * 0.03;
      float d = length(vec2(max(abs(k.x) - 0.52, 0.0), k.y)) - 0.30, body = 1.0 - smoothstep(-0.03, 0.02, d), rim = exp(-pow((d + 0.045) * 17.0, 2.0)), core = exp(-pow(k.y * 7.0, 2.0)) * (1.0 - smoothstep(0.2, 0.5, abs(k.x)));
      vec3 col = mix(vC * star * 0.15, vC * (rim * 0.95 + body * 0.10 + core * 0.28) + vec3(0.5) * exp(-pow(length(k - vec2(-0.2, -0.14)) * 9.0, 2.0)) * body, rod);
      gl_FragColor = vec4(col * vDim, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export class DishOpening {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.02, 90);
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly dish = new THREE.Group();
  private readonly goal = new THREE.Vector3(1.55, 0, 0.72);

  constructor(low: boolean) {
    const n = low ? 7000 : 19000, pos = new Float32Array(n * 3), star = new Float32Array(n * 3), tone = new Float32Array(n * 3), c = new THREE.Color(), bell = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    for (let i = 0; i < n; i++) {
      // two arms that wind outwards, a bright middle, a thin veil between them
      const veil = Math.random() < 0.26, core = !veil && Math.random() < 0.12;
      let r = core ? Math.abs(bell()) * 1.15 : 0.5 + Math.random() ** 0.86 * (R - 0.75), a = Math.random() * Math.PI * 2;
      if (!veil && !core) { a = (i % 2) * Math.PI + (i % 7 === 0 ? 1.45 : 0) + Math.log(r + 0.32) * 2.15 + bell() * (0.20 + 0.62 / (r + 0.75)); r += bell() * 0.30; }
      r = Math.min(R - 0.12, Math.abs(r));
      pos.set([Math.cos(a) * r, bell() * 0.05 * (1.6 - r / R), Math.sin(a) * r], i * 3);
      star.set([0.017 + Math.random() * 0.019, Math.random() * 6.283, Math.random()], i * 3);
      const odd = Math.random() < 0.012, k = r / R;
      if (odd) c.setRGB(1.5, 0.82, 0.24); else if (core || k < 0.22) c.setRGB(0.72, 1.12, 1.02); else if (Math.random() < 0.16 + k * 0.22) c.setRGB(0.42, 0.42, 1.15); else c.setRGB(0.16, 0.95, 0.86);
      const b = (odd ? 1.2 : 0.45 + Math.random() * 0.8) * (veil ? 0.55 : 1); tone.set([c.r * b, c.g * b, c.b * b], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aStar', new THREE.BufferAttribute(star, 3)); g.setAttribute('aTone', new THREE.BufferAttribute(tone, 3));
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ ...STAR, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPx: { value: 1200 }, uNear: { value: 0 } } }));
    this.stars.frustumCulled = false; this.stars.renderOrder = 3; this.stars.position.y = 0.14;

    // the glass: base, wall, a rounded lip, and the light it throws on the table
    const wall: [number, number][] = [[0.01, 0.02], [R - 0.1, 0.02], [R + 0.02, 0.1], [R + 0.05, 0.85], [R + 0.1, 0.95], [R + 0.19, 0.95], [R + 0.24, 0.85], [R + 0.24, 0.04], [R + 0.1, -0.06], [0.01, -0.06]];
    const shell = new THREE.Mesh(new THREE.LatheGeometry(wall.map(([x, y]) => new THREE.Vector2(x, y)), 140), glass(1.5));
    const ring = (r: number, y: number, t: number, k: number) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 180), glass(k)); m.rotation.x = Math.PI / 2; m.position.y = y; m.renderOrder = 4; return m; };
    this.dish.add(shell, ring(R + 0.145, 0.96, 0.035, 3.4), ring(R + 0.2, 0.0, 0.03, 2.4), ring(R, 0.2, 0.014, 3));
    const table = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `uniform float uTime; uniform sampler2D uNoise; varying vec3 vW; void main() { vec2 p = vW.xz; float r = length(p), n = texture2D(uNoise, p * vec2(0.03, 0.11)).r, a = atan(p.y, p.x);
        vec3 c = vec3(0.0016, 0.0062, 0.0085) * 0.6 * (0.6 + 0.8 * n); float out1 = max(r - ${(R + 0.25).toFixed(2)}, 0.0);
        c += vec3(0.005, 0.040, 0.042) * exp(-out1 * 0.95) * (0.32 + 0.9 * pow(max(0.0, sin(a + 0.9)), 3.0)) * step(0.001, out1);
        c += vec3(0.020, 0.014, 0.062) * exp(-out1 * 0.42) * pow(max(0.0, sin(a - 2.1)), 4.0) * step(0.001, out1);
        c += vec3(0.0010, 0.0085, 0.0100) * exp(-r * r * 0.16) + vec3(0.0006, 0.0040, 0.0052) * (1.0 - step(0.001, out1));
        c *= exp(-r * 0.045); gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
    table.rotation.x = -Math.PI / 2; table.position.y = -0.09;
    this.scene.background = new THREE.Color('#010608');
    this.scene.add(table, this.dish, this.stars);
    this.update(0);
  }

  /** `t` seconds since the start. Returns the shot: 0 the dish, 1 going down, 2 the dots are bacteria. */
  update(t: number, height = 800): 0 | 1 | 2 {
    const down = ease((t - HOLD) / FALL), slow = t * 0.05;
    this.stars.material.uniforms.uTime.value = t; this.stars.material.uniforms.uPx.value = height / Math.tan((this.camera.fov * Math.PI) / 360) * 1.7;
    // the glass knows the time and the light of the game: a quiet one here
    u.uFocus.value.set(0, 0, 0); u.uWave.value = 0; u.uWide.value = 1;
    const turn = -0.62 + slow + down * 0.75, wide = this.camera.aspect < 1 ? 1.55 / Math.max(0.45, this.camera.aspect) ** 0.6 : 1;
    // from the side of the table to straight above, and then down; each second it gets a fixed part nearer
    const tilt = lerp(0.60, 1.42, ease((t - HOLD * 0.72) / (FALL * 0.62))), far = Math.exp(lerp(Math.log(15.4 * wide), Math.log(0.30), down));
    const g = this.goal, k = smoothstep(down, 0.0, 0.55), x = g.x * k, z = g.z * k + (1 - k) * 0.25;
    this.camera.position.set(x + Math.sin(turn) * Math.cos(tilt) * far, 0.14 + Math.sin(tilt) * far, z + Math.cos(turn) * Math.cos(tilt) * far);
    this.camera.lookAt(x, 0.14 - (1 - k) * 0.4, z);
    this.camera.updateProjectionMatrix();
    return t < HOLD ? 0 : t < HOLD + FALL * 0.72 ? 1 : 2;
  }

  dispose(): void {
    this.scene.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    u.uWide.value = 0;
  }
}
