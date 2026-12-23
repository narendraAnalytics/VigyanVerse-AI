// Oxygen Zero, job 3 "Split the water": what you see inside the splitter, at the size of a molecule: the blue water with countless
// far molecules, the two carbon rods, and the atoms. Built from code. Colours as in school models: oxygen red, hydrogen white.
import * as THREE from 'three';
import { nameTag } from '../cell-rescue/world';

export type El = 'H' | 'O';
/** The middle of each rod is this far left and right. */
export const ROD_X = 10.6;
const SIZE: Record<El, number> = { H: 0.44, O: 0.66 };

const ballH = new THREE.SphereGeometry(SIZE.H, 32, 24), ballO = new THREE.SphereGeometry(SIZE.O, 36, 28), stick = new THREE.CylinderGeometry(0.11, 0.11, 1, 14);
const matH = new THREE.MeshStandardMaterial({ color: '#f7f4ec', roughness: 0.28, emissive: '#9fc4dd', emissiveIntensity: 0.16 });
const matO = new THREE.MeshStandardMaterial({ color: '#e2392b', roughness: 0.28, emissive: '#7a0f08', emissiveIntensity: 0.4 });
const matStick = new THREE.MeshStandardMaterial({ color: '#c9d2da', roughness: 0.4 });
/** Shared by every round on the page: never disposed with one of them. */
export const KEEP_ATOMS = new Set<unknown>([ballH, ballO, stick, matH, matO, matStick]);

const ball = (el: El) => { const m = new THREE.Mesh(el === 'H' ? ballH : ballO, el === 'H' ? matH : matO); m.castShadow = m.receiveShadow = true; return m; };
function bond(a: THREE.Vector3, b: THREE.Vector3): THREE.Mesh {
  const m = new THREE.Mesh(stick, matStick);
  m.position.copy(a).lerp(b, 0.5); m.scale.y = a.distanceTo(b); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

/** One loose atom with its letter on it. */
export function makeAtom(el: El): THREE.Group {
  const g = new THREE.Group(), letter = nameTag(el, 'rgba(0,0,0,0)', el === 'H' ? '#1b4d6e' : '#ffffff', el === 'H' ? 0.62 : 0.8);
  letter.name = 'tag'; g.add(ball(el), letter);
  return g;
}

/** The two H atoms sit at an angle of about 104.5 degrees, lying flat so that the camera sees the bent shape. */
export const H_AT = [-1, 1].map((s) => new THREE.Vector3(Math.sin(s * 0.912) * 0.98, 0, Math.cos(0.912) * 0.98));
export function makeWater(): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Group(), o = new THREE.Vector3(); body.name = 'body';
  body.add(ball('O')); for (const p of H_AT) { const h = ball('H'); h.position.copy(p); body.add(h, bond(o, p)); }
  const tag = nameTag('H₂O', '#e8f8ff', '#0d3f5c', 0.7); tag.position.y = 1.5; tag.name = 'tag';
  g.add(body, tag);
  return g;
}

/** Two atoms joined, inside a gas bubble: H-H with one bond, O=O with two. */
export function makeGas(el: El): THREE.Group {
  const g = new THREE.Group(), half = el === 'H' ? 0.42 : 0.62, r = el === 'H' ? 0.95 : 1.15;
  const a = ball(el), b = ball(el); a.position.x = -half; b.position.x = half; g.add(a, b);
  for (const z of el === 'H' ? [0] : [-0.2, 0.2]) g.add(bond(new THREE.Vector3(-half, 0, z), new THREE.Vector3(half, 0, z)));
  const skin = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 26), new THREE.MeshStandardMaterial({ color: '#dff6ff', roughness: 0.04, transparent: true, opacity: 0.22, emissive: '#9fe0ff', emissiveIntensity: 0.35, depthWrite: false }));
  const tag = nameTag(el === 'H' ? 'H₂' : 'O₂', el === 'H' ? '#f4fbff' : '#ffe1da', el === 'H' ? '#1b4d6e' : '#a3200f', 0.72); tag.position.y = r + 0.55;
  g.add(skin, tag);
  return g;
}

/** The empty place beside a lonely atom. */
export function makeGhost(el: El): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(SIZE[el], 14, 10), new THREE.MeshBasicMaterial({ color: el === 'H' ? '#ffffff' : '#ffb0a0', wireframe: true, transparent: true, opacity: 0.4, depthWrite: false }));
  m.visible = false; return m;
}

export interface Inside { group: THREE.Group; update: (dt: number, time: number, camera: THREE.Camera) => void; /** a rod flashes: 0 left, 1 right */ flash: (side: number) => void }

/** `plus`: which side the + cable is on (0 left, 1 right). */
export function makeInside(plus: number, glowMap: THREE.Texture, low: boolean): Inside {
  const group = new THREE.Group(), uTime = { value: 0 };
  // the water all round: light falls in from above, deep blue below
  const sea = new THREE.Mesh(new THREE.SphereGeometry(120, 40, 28), new THREE.ShaderMaterial({
    uniforms: { uTime }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec3 vP;
      float wave(vec2 p) { return sin(p.x * 3.1 + uTime * 0.25 + 1.7 * sin(p.y * 2.3 - uTime * 0.18)) * sin(p.y * 3.7 - uTime * 0.2 + 1.3 * sin(p.x * 1.9)); }
      void main() {
        float h = smoothstep(-1.0, 0.15, vP.y);
        vec3 c = mix(vec3(0.010, 0.060, 0.170), vec3(0.030, 0.250, 0.430), h);
        vec2 q = vP.xz / (1.15 + vP.y * 0.4);
        float net = pow(1.0 - abs(wave(q * 2.2)), 7.0) + 0.6 * pow(1.0 - abs(wave(q * 3.9 + 4.0)), 9.0);
        c += vec3(0.05, 0.17, 0.22) * net * 0.55;
        c += vec3(0.10, 0.26, 0.30) * exp(-6.0 * dot(q - vec2(-0.2, -0.35), q - vec2(-0.2, -0.35)));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sea.renderOrder = -20; sea.frustumCulled = false; group.add(sea);

  // countless other molecules, far below: one instanced ball for all O, one for all H
  const n = low ? 70 : 140, far = new THREE.Group();
  const farO = new THREE.InstancedMesh(new THREE.SphereGeometry(SIZE.O, 12, 8), new THREE.MeshLambertMaterial({ color: '#a8434a' }), n), farH = new THREE.InstancedMesh(new THREE.SphereGeometry(SIZE.H, 10, 7), new THREE.MeshLambertMaterial({ color: '#b9d3df' }), n * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), h = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.set((Math.random() - 0.5) * 62, -7 - Math.random() * 20, (Math.random() - 0.62) * 58); q.setFromEuler(new THREE.Euler(Math.random() * 7, Math.random() * 7, Math.random() * 7));
    farO.setMatrixAt(i, m.compose(p, q, one)); H_AT.forEach((x, k) => farH.setMatrixAt(i * 2 + k, m.compose(h.copy(x).applyQuaternion(q).add(p), q, one)));
  }
  farO.frustumCulled = farH.frustumCulled = false; far.add(farO, farH); group.add(far);

  // the rods: huge at this size
  const glow: { mat: THREE.MeshStandardMaterial; halo: THREE.SpriteMaterial; v: number }[] = [];
  [-1, 1].forEach((s, i) => {
    const pos = i === plus, c = pos ? '#e8482f' : '#2f7fe0';
    const mat = new THREE.MeshStandardMaterial({ color: '#3a3f4a', roughness: 0.75, metalness: 0.2, emissive: c, emissiveIntensity: 0.2 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 44, 48, 1), mat); rod.rotation.x = Math.PI / 2; rod.position.set(s * ROD_X, -0.4, -4); rod.receiveShadow = true; group.add(rod);
    for (let z = -20; z <= 12; z += 4) { const band = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.07, 10, 48), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8 })); band.position.set(s * ROD_X, -0.4, z); group.add(band); }
    const halo = new THREE.SpriteMaterial({ map: glowMap, color: c, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const z of [-4, 5]) { const x = new THREE.Sprite(halo); x.position.set(s * (ROD_X - 0.6), 0, z); x.scale.setScalar(11); group.add(x); }
    for (const z of [-3.5, 3.5]) { const sign = nameTag(pos ? '+' : '\u2212', pos ? '#d2351c' : '#1f66c4', '#ffffff', 1.5); sign.position.set(s * (ROD_X + 0.1), 1.5, z); group.add(sign); }
    glow.push({ mat, halo, v: 0 });
  });
  return {
    group,
    flash: (side) => { glow[side].v = 1; },
    update: (dt, time, camera) => {
      uTime.value = time; sea.position.copy(camera.position); far.position.set(Math.sin(time * 0.11) * 1.2, Math.sin(time * 0.17) * 0.7, Math.cos(time * 0.09) * 1.2);
      glow.forEach((g, i) => { g.v = THREE.MathUtils.damp(g.v, 0, 2, dt); const k = 0.5 + 0.5 * Math.sin(time * 2 + i * 3); g.mat.emissiveIntensity = 0.16 + k * 0.08 + g.v * 1.1; g.halo.opacity = 0.2 + k * 0.05 + g.v * 0.4; });
    },
  };
}
