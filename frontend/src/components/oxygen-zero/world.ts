// Oxygen Zero: everything you see, built from code (no downloaded models or pictures): the Earth, the space station with its
// solar wings, the broken water tank, the ice and the repair pod.
import * as THREE from 'three';

/** Where the sunlight comes from: low, from the left, so every shape has a bright and a dark side. */
export const SUN = new THREE.Vector3(-0.72, 0.62, 0.3).normalize();
/** Where the pod gives the ice. */
export const HATCH = new THREE.Vector3(0, 0, -4.4);
export const TANK = new THREE.Vector3(13.5, 0, -7.6);
/** The water splitter, and the two sockets (left rod, right rod) where the battery's cables go. */
export const DRUM = new THREE.Vector3(-8.6, 0, -6.2);
export const SOCKETS = [-1, 1].map((s) => new THREE.Vector3(DRUM.x + s * 2.62, 0, DRUM.z + 1.15));

/** A small, repeatable random row: the scene looks the same in every game. */
export function dice(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/* ------------------------------------------------------------------ the Earth */

/** Direction from the camera to the middle of the Earth. It hangs below the station; its edge crosses the top of the screen. */
const EARTH_DIR = new THREE.Vector3(-0.17, -0.955, -0.245).normalize();
const EARTH_FAR = 200;
const EARTH_R = EARTH_FAR * Math.sin(THREE.MathUtils.degToRad(47.5));

const noiseGlsl = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 7; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }`;

/** Land, clouds and city lights are costly to work out, so they are drawn ONCE into a texture. r height, g clouds, b cities, a dryness. */
function bakeEarth(renderer: THREE.WebGLRenderer, size: number): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
  rt.texture.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; ${noiseGlsl}
      void main() {
        vec2 p = vUv * 7.0;
        vec2 w = vec2(fbm(p * 0.7 + 2.0), fbm(p * 0.7 + 11.0));
        float h = fbm(p * 0.62 + w * 0.9 + 5.3) + 0.12 * (fbm(p * 5.0) - 0.5);
        // clouds: long bands pulled along by the wind, with holes
        vec2 q = p * vec2(0.8, 1.25) + 30.0; vec2 c1 = vec2(fbm(q), fbm(q + 5.2)); vec2 c2 = vec2(fbm(q + 2.4 * c1 + 1.7), fbm(q + 2.4 * c1 + 9.2));
        float cl = fbm(q * 1.1 + 2.6 * c2);
        float town = smoothstep(0.50, 0.74, fbm(p * 2.6 + 40.0));
        float cities = smoothstep(0.80 - town * 0.22, 0.97, noise(p * 95.0)) * town * (0.35 + 0.9 * noise(p * 30.0 + 7.0));
        gl_FragColor = vec4(h, cl, cities, fbm(p * 1.4 + 60.0));
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene();
  quad.frustumCulled = false; scene.add(quad);
  renderer.setRenderTarget(rt); renderer.render(scene, new THREE.Camera()); renderer.setRenderTarget(null);
  quad.geometry.dispose(); mat.dispose();
  return rt;
}

export interface Earth { group: THREE.Group; texture: THREE.WebGLRenderTarget; update: (camera: THREE.Camera, time: number, /** job 5: the ship flies far, but the Earth stays where it was seen from here */ from?: THREE.Vector3) => void }

export function makeEarth(renderer: THREE.WebGLRenderer, low: boolean): Earth {
  const texture = bakeEarth(renderer, low ? 1024 : 2048), group = new THREE.Group();
  const up = EARTH_DIR.clone().negate(), east = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize(), north = new THREE.Vector3().crossVectors(up, east);
  const uniforms = { uMap: { value: texture.texture }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(-0.86, 0.42, -0.2).normalize() }, uUp: { value: up }, uEast: { value: east }, uNorth: { value: north } };
  const vertexShader = 'varying vec3 vN; varying vec3 vW; void main() { vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const ball = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 160, 100), new THREE.ShaderMaterial({
    uniforms, vertexShader,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime; uniform vec3 uSun, uUp, uEast, uNorth; varying vec3 vN, vW;
      void main() {
        vec3 n = normalize(vN), V = normalize(cameraPosition - vW);
        // the ground passes slowly below: the station flies round the Earth
        vec2 at = vec2(dot(n, uEast), dot(n, uNorth)) * 0.52 + vec2(0.42, 0.5) + vec2(uTime * 0.00035, uTime * 0.00012);
        vec4 t = texture2D(uMap, at);
        float e = 0.0022;
        float land = smoothstep(0.545, 0.56, t.r);
        float slope = texture2D(uMap, at + vec2(e, 0.0)).r - t.r; // hills catch the low sun
        vec3 sea = mix(vec3(0.006, 0.045, 0.16), vec3(0.015, 0.20, 0.32), smoothstep(0.42, 0.555, t.r));
        vec3 green = mix(vec3(0.03, 0.13, 0.04), vec3(0.20, 0.18, 0.08), smoothstep(0.42, 0.6, t.a));
        vec3 ground = mix(green, vec3(0.33, 0.27, 0.19), smoothstep(0.60, 0.74, t.r)) * (1.0 + slope * 26.0);
        vec3 c = mix(sea, ground, land);
        float cloud = smoothstep(0.47, 0.70, t.g);
        float shade = smoothstep(0.47, 0.70, texture2D(uMap, at + vec2(-0.004, 0.001)).g); // the clouds' shadow
        c *= 1.0 - 0.45 * shade;
        float day = dot(n, uSun), lit = smoothstep(-0.10, 0.42, day);
        float glint = pow(max(dot(reflect(-uSun, n), V), 0.0), 26.0) * (1.0 - land) * (1.0 - cloud);
        c = mix(c, vec3(0.70, 0.76, 0.84), cloud * 0.86) * lit * 1.25 + glint * vec3(0.55, 0.42, 0.25) * lit;
        c *= mix(vec3(1.25, 0.72, 0.5), vec3(1.0), smoothstep(-0.04, 0.24, day)); // sunset colours where day meets night
        c += t.b * land * (1.0 - cloud * 0.8) * (1.0 - smoothstep(-0.12, 0.10, day)) * vec3(1.7, 1.0, 0.42);
        c += vec3(0.004, 0.008, 0.022);
        // the air: a blue veil that thickens at the edge
        float rim = 1.0 - max(dot(n, V), 0.0);
        float air = smoothstep(-0.25, 0.45, day);
        c = mix(c, vec3(0.16, 0.42, 0.95) * air, pow(rim, 3.2) * 0.85);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const airR = EARTH_R * 1.028;
  const halo = new THREE.Mesh(new THREE.SphereGeometry(airR, 160, 100), new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMid: { value: new THREE.Vector3() } }, vertexShader, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun, uMid; varying vec3 vN, vW;
      void main() {
        // how high above the ground the line of sight passes
        vec3 d = normalize(vW - cameraPosition), m = uMid - cameraPosition; float b = dot(m, d);
        vec3 near = cameraPosition + d * b; float h = (length(near - uMid) - ${EARTH_R.toFixed(2)}) / ${(airR - EARTH_R).toFixed(2)};
        float a = exp(-max(h, 0.0) * 4.6) * (1.0 - smoothstep(0.75, 1.0, h));
        float day = smoothstep(-0.30, 0.45, dot(normalize(near - uMid), uSun));
        vec3 c = mix(vec3(0.95, 0.40, 0.16), mix(vec3(0.16, 0.46, 1.0), vec3(0.62, 0.86, 1.0), exp(-max(h, 0.0) * 11.0)), smoothstep(0.05, 0.6, day));
        gl_FragColor = vec4(c * a * day * 1.5, a * day);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  ball.renderOrder = -20; halo.renderOrder = -19;
  ball.frustumCulled = halo.frustumCulled = false;
  group.add(ball, halo);
  const mid = (halo.material as THREE.ShaderMaterial).uniforms.uMid.value as THREE.Vector3;
  return {
    group, texture,
    // so far away that it does not come nearer when the pod moves; only a little shift
    update: (camera, time, from = camera.position) => {
      group.position.copy(camera.position).addScaledVector(from, -0.14).addScaledVector(EARTH_DIR, EARTH_FAR);
      mid.copy(group.position); uniforms.uTime.value = time;
    },
  };
}

export function makeStars(n: number): THREE.Points {
  const r = dice(77), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const y = r() * 2 - 1, a = r() * Math.PI * 2, k = Math.sqrt(1 - y * y), b = 0.25 + r() ** 5 * 1.6;
    pos.set([Math.cos(a) * k * 330, y * 330, Math.sin(a) * k * 330], i * 3);
    c.setHSL(r() < 0.3 ? 0.08 : 0.6, 0.45, 0.8).multiplyScalar(b); col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
  p.renderOrder = -30; p.frustumCulled = false;
  return p;
}

/* ------------------------------------------------------------------ surfaces drawn on a canvas */

export function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D, r: () => number) => void, seed = 5): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, dice(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** White blankets sewn together, with seams, rivets and a few darker patches, as on a real station. */
const hullSkin = () => canvas(1024, 512, (x, r) => {
  x.fillStyle = '#e9e6de'; x.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) {
    const v = 218 + Math.floor(r() * 30); x.fillStyle = `rgb(${v},${v - 2},${v - 8})`; x.fillRect(i * 128 + 2, j * 85.4 + 2, 124, 81.4);
    if (r() < 0.16) { x.fillStyle = r() < 0.5 ? '#b9bfc6' : '#cbb68c'; x.fillRect(i * 128 + 18, j * 85.4 + 16, 60 + r() * 34, 30 + r() * 22); }
    x.fillStyle = 'rgba(90,86,80,.55)'; for (let k = 0; k < 7; k++) { x.fillRect(i * 128 + 8 + k * 18, j * 85.4 + 6, 2.4, 2.4); x.fillRect(i * 128 + 8 + k * 18, j * 85.4 + 78, 2.4, 2.4); }
  }
  x.strokeStyle = 'rgba(70,66,62,.75)'; x.lineWidth = 2.5;
  for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, 512); x.stroke(); }
  for (let j = 0; j <= 6; j++) { x.beginPath(); x.moveTo(0, j * 85.4); x.lineTo(1024, j * 85.4); x.stroke(); }
});

const solarSkin = () => canvas(512, 1024, (x, r) => {
  x.fillStyle = '#b98b3e'; x.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 20; j++) {
    const g = x.createLinearGradient(i * 64, j * 51.2, i * 64 + 64, j * 51.2 + 51), k = r() * 14;
    g.addColorStop(0, `rgb(${20 + k},${34 + k},${92 + k})`); g.addColorStop(1, `rgb(${34 + k},${58 + k},${142 + k})`);
    x.fillStyle = g; x.fillRect(i * 64 + 2.5, j * 51.2 + 2.5, 59, 46);
    x.strokeStyle = 'rgba(170,190,235,.28)'; x.lineWidth = 1; for (let q = 1; q < 4; q++) { x.beginPath(); x.moveTo(i * 64 + q * 16, j * 51.2 + 3); x.lineTo(i * 64 + q * 16, j * 51.2 + 48); x.stroke(); }
  }
});

/* ------------------------------------------------------------------ the station */

export interface Station { group: THREE.Group; ring: THREE.MeshStandardMaterial; alarms: THREE.MeshBasicMaterial; wings: THREE.Object3D[]; drum: THREE.Group; /** the water inside the drum: scale x and z = how full */ water: THREE.Mesh; /** left and right carbon rod */ rods: THREE.MeshStandardMaterial[]; /** round things the pod bumps into: x, z, radius */ solid: [number, number, number][] }

export function makeStation(): Station {
  const group = new THREE.Group(), skin = hullSkin();
  const white = new THREE.MeshStandardMaterial({ map: skin, roughness: 0.62, metalness: 0.08 });
  const plain = new THREE.MeshStandardMaterial({ color: '#dcd8ce', roughness: 0.55, metalness: 0.15 });
  const steel = new THREE.MeshStandardMaterial({ color: '#8f97a3', roughness: 0.34, metalness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.6, metalness: 0.5 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d9a03c', roughness: 0.3, metalness: 0.9 });
  const lampLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.45, 0.7) });
  const alarms = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.2) });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; into.add(m); return m;
  };
  /** A round room lying along x (or z), with its rings, end caps and hand rails. */
  const room = (x: number, z: number, r: number, len: number, along: 'x' | 'z', y = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); if (along === 'x') g.rotation.z = Math.PI / 2; else g.rotation.x = Math.PI / 2; group.add(g);
    add(new THREE.CylinderGeometry(r, r, len, 48, 1), white, 0, 0, 0, g);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(s > 0 ? r * 0.62 : r, s > 0 ? r : r * 0.62, 0.7, 48), plain, 0, s * (len / 2 + 0.35), 0, g);
      const rim = add(new THREE.TorusGeometry(r, 0.09, 10, 60), steel, 0, s * len / 2, 0, g); rim.rotation.x = Math.PI / 2;
    }
    for (let i = 1; i < Math.round(len / 2.6); i++) { const b = add(new THREE.TorusGeometry(r + 0.01, 0.05, 8, 60), steel, 0, -len / 2 + i * 2.6, 0, g); b.rotation.x = Math.PI / 2; }
    return g;
  };
  /** Round windows with warm light: people live here. */
  const windows = (x: number, z: number, r: number, y = 0) => {
    const a = 0.72, py = y + Math.sin(a) * r, pz = z + Math.cos(a) * r;
    for (const [mat, size, out] of [[steel, 0.36, 0.02], [lampLit, 0.25, 0.07]] as const) {
      const m = add(new THREE.CylinderGeometry(size, size, 0.12, 28), mat, x, py + Math.sin(a) * out, pz + Math.cos(a) * out); m.rotation.x = Math.PI / 2 - a; m.castShadow = false;
    }
  };

  room(0, -10.4, 2.1, 12, 'x');
  room(0, -7, 1.45, 3.6, 'z');
  room(-10.6, -10.4, 1.6, 6.4, 'x');
  for (const x of [-4.4, -2.9, 2.9, 4.4]) windows(x, -10.4, 2.1);
  for (const x of [-12, -10.6]) windows(x, -10.4, 1.6);
  const cap = add(new THREE.SphereGeometry(1.7, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), plain, 0, 1.75, -10.4); cap.scale.y = 0.55;
  add(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), steel, 0.5, 3.6, -10.8);

  // the ice hatch: a ring that glows
  const ring = new THREE.MeshStandardMaterial({ color: '#7fe3f2', emissive: '#35c8e6', emissiveIntensity: 1.6, roughness: 0.4 });
  const mouth = add(new THREE.TorusGeometry(1.32, 0.17, 16, 64), ring, 0, 0, -4.34); mouth.castShadow = false;
  add(new THREE.TorusGeometry(1.58, 0.13, 12, 64), steel, 0, 0, -4.5);
  add(new THREE.CylinderGeometry(1.5, 1.5, 0.9, 48, 1, true), plain, 0, 0, -4.95).rotation.x = Math.PI / 2;
  const hole = add(new THREE.CircleGeometry(1.24, 40), new THREE.MeshBasicMaterial({ color: '#04202c' }), 0, 0, -4.44); hole.castShadow = false;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(new THREE.BoxGeometry(0.24, 0.24, 0.3), gold, Math.cos(a) * 1.72, Math.sin(a) * 1.72, -4.55).rotation.z = a; }

  // the water splitter: a glass drum with two rods. It turns slowly: without weight, bubbles do not rise by themselves
  const drum = new THREE.Group(); drum.position.copy(DRUM); group.add(drum);
  const glass = new THREE.MeshStandardMaterial({ color: '#a9e8f7', roughness: 0.06, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
  const shell = add(new THREE.CylinderGeometry(1.35, 1.35, 3.6, 48, 1, true), glass, 0, 0, 0, drum); shell.rotation.z = Math.PI / 2; shell.castShadow = false;
  const water = add(new THREE.CylinderGeometry(1.27, 1.27, 3.4, 40), new THREE.MeshStandardMaterial({ color: '#3f9fe0', roughness: 0.1, transparent: true, opacity: 0.36, emissive: '#0f4f8c', emissiveIntensity: 0.5, depthWrite: false }), 0, 0, 0, drum);
  water.rotation.z = Math.PI / 2; water.castShadow = false; water.scale.set(0.001, 1, 0.001);
  const rods: THREE.MeshStandardMaterial[] = [];
  for (const s of [-1, 1]) {
    const carbon = dark.clone(); rods.push(carbon);
    add(new THREE.CylinderGeometry(1.5, 1.5, 0.42, 48), white, s * 1.95, 0, 0, drum).rotation.z = Math.PI / 2;
    add(new THREE.TorusGeometry(1.42, 0.1, 10, 50), gold, s * 1.72, 0, 0, drum).rotation.y = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.17, 0.17, 1.35, 20), carbon, s * 1.05, 0, 0, drum).rotation.z = Math.PI / 2;
  }
  // the sockets stand still while the drum turns
  for (const p of SOCKETS) {
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 28), steel, p.x, 0, DRUM.z).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.2, 0.2, 1.1, 20), steel, p.x, 0, DRUM.z + 0.5).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.36, 0.3, 0.26, 28), gold, p.x, 0, p.z - 0.12).rotation.x = Math.PI / 2;
  }
  add(new THREE.CylinderGeometry(0.34, 0.34, 3.2, 20), steel, -8.6, 0, -8.2).rotation.x = Math.PI / 2;

  // the long beam and the solar wings
  const beam = new THREE.Group(); beam.position.set(0, 1.5, -14.2); group.add(beam);
  const bars: THREE.Matrix4[] = [], bar = (a: THREE.Vector3, b: THREE.Vector3) => bars.push(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, a.distanceTo(b), 1)));
  const at = (i: number, k: number) => new THREE.Vector3(-30 + i * 2, k & 1 ? 0.6 : -0.6, k & 2 ? 0.6 : -0.6);
  for (let i = 0; i <= 30; i++) {
    for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) bar(at(i, a), at(i, b));
    if (i < 30) { for (let k = 0; k < 4; k++) bar(at(i, k), at(i + 1, k)); bar(at(i, i % 2 ? 2 : 3), at(i + 1, i % 2 ? 3 : 2)); bar(at(i, i % 2 ? 1 : 3), at(i + 1, i % 2 ? 3 : 1)); }
  }
  const lattice = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 1, 6), steel, bars.length);
  bars.forEach((m, i) => lattice.setMatrixAt(i, m)); lattice.castShadow = true; lattice.frustumCulled = false; beam.add(lattice);
  const solar = new THREE.MeshStandardMaterial({ map: solarSkin(), roughness: 0.24, metalness: 0.35, side: THREE.DoubleSide });
  const wings: THREE.Object3D[] = [];
  for (const x of [-25, -18.6, 18.6, 25]) for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(x, 1.5, -14.2 + s * 1.3); group.add(w); wings.push(w);
    const p = add(new THREE.PlaneGeometry(4.6, 11), solar, 0, 0, s * 6, w); p.rotation.x = -Math.PI / 2;
    add(new THREE.CylinderGeometry(0.09, 0.09, 12, 10), gold, 0, -0.06, s * 5.8, w).rotation.x = Math.PI / 2;
  }
  for (const x of [-6.4, 6.4]) { const w = add(new THREE.BoxGeometry(3, 0.08, 5), plain, x, 2.6, -17.6); w.rotation.x = 0.2; }

  // the broken tank: a dented ball in a cage, with a dark crack
  const tank = new THREE.Group(); tank.position.copy(TANK); group.add(tank);
  const ballGeo = new THREE.SphereGeometry(1.9, 48, 32), bp = ballGeo.attributes.position as THREE.BufferAttribute, crack = new THREE.Vector3(0.1, 0.45, 0.88).normalize(), v = new THREE.Vector3();
  for (let i = 0; i < bp.count; i++) { v.fromBufferAttribute(bp, i); const near = Math.max(0, 1 - v.clone().normalize().distanceTo(crack) / 0.55); v.multiplyScalar(1 - near * 0.1); bp.setXYZ(i, v.x, v.y, v.z); }
  ballGeo.computeVertexNormals();
  add(ballGeo, new THREE.MeshStandardMaterial({ color: '#c9d3dc', roughness: 0.32, metalness: 0.6 }), 0, 0, 0, tank);
  const star = new THREE.Shape(), rs = dice(9);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, k = i % 2 ? 0.26 + rs() * 0.1 : 0.62 + rs() * 0.4; if (i) star.lineTo(Math.cos(a) * k, Math.sin(a) * k); else star.moveTo(k, 0); }
  const gap = add(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: '#05070c', side: THREE.DoubleSide }), crack.x * 1.8, crack.y * 1.8, crack.z * 1.8, tank); gap.lookAt(crack.clone().multiplyScalar(9).add(TANK)); gap.castShadow = false;
  for (const a of [0, Math.PI / 2]) { const t = add(new THREE.TorusGeometry(2.12, 0.08, 10, 60), gold, 0, 0, 0, tank); t.rotation.y = a + 0.75; }
  add(new THREE.CylinderGeometry(0.28, 0.28, 6.4, 18), steel, 9.1, 0, -9.3).rotation.set(0, 0.32, Math.PI / 2);
  for (const [x, y, z] of [[12, 2.05, -7.8], [0, 2.95, -10.2], [-13.4, 1.75, -10.2]] as const) add(new THREE.SphereGeometry(0.17, 16, 12), alarms, x, y, z).castShadow = false;

  const solid: Station['solid'] = [[TANK.x, TANK.z, 2.2], [drum.position.x, drum.position.z, 1.9], [drum.position.x - 1.6, drum.position.z, 1.5], [drum.position.x + 1.6, drum.position.z, 1.5], [0, -6.4, 1.6]];
  return { group, ring, alarms, wings, drum, water, rods, solid };
}

/* ------------------------------------------------------------------ ice */

const iceGeos: THREE.BufferGeometry[] = [];
/** Shared by all games on the page: never disposed with one of them. */
export const KEEP_ICE = new Set<unknown>();
const iceMat = new THREE.MeshStandardMaterial({ color: '#d3f1ff', roughness: 0.14, metalness: 0, transparent: true, opacity: 0.93, emissive: '#2f86b8', emissiveIntensity: 0.34, flatShading: true });
const snowMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#7fb4d6', emissiveIntensity: 0.2, flatShading: true });
KEEP_ICE.add(iceMat).add(snowMat);

export function makeIce(n: number): THREE.Group {
  const k = n % 4;
  if (!iceGeos[k]) {
    const r = dice(31 + k * 17), geo = new THREE.IcosahedronGeometry(0.72, 1), p = geo.attributes.position as THREE.BufferAttribute, seen = new Map<string, number>(), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { // the same corner moves the same way in every triangle
      v.fromBufferAttribute(p, i); const key = v.toArray().map((q) => q.toFixed(2)).join();
      if (!seen.has(key)) seen.set(key, 0.72 + r() * 0.5);
      v.multiplyScalar(seen.get(key)!); p.setXYZ(i, v.x * 1.15, v.y * 0.86, v.z);
    }
    geo.computeVertexNormals(); iceGeos[k] = geo; KEEP_ICE.add(geo);
  }
  const g = new THREE.Group(), main = new THREE.Mesh(iceGeos[k], iceMat), side = new THREE.Mesh(iceGeos[(k + 1) % 4] ?? iceGeos[k], snowMat);
  main.castShadow = main.receiveShadow = true;
  side.scale.setScalar(0.42); side.position.set(0.5, 0.22, 0.28);
  g.add(main, side);
  return g;
}

/* ------------------------------------------------------------------ the repair pod */

export interface Pod { group: THREE.Group; hull: THREE.Group; flames: THREE.Mesh[]; brakes: THREE.Mesh[] }

export function makePod(): Pod {
  const group = new THREE.Group(), hull = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f6f1e6', roughness: 0.36, metalness: 0.08 });
  const orange = new THREE.MeshStandardMaterial({ color: '#f07a24', roughness: 0.42, metalness: 0.1, emissive: '#7a2c05', emissiveIntensity: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: '#7d8592', roughness: 0.32, metalness: 0.85 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; hull.add(m); return m; };
  // the nose points to +z in the pod's own space
  add(new THREE.SphereGeometry(0.82, 40, 30), white, 0, 0, -0.1).scale.set(1, 0.86, 1.08);
  add(new THREE.TorusGeometry(0.79, 0.1, 14, 50), orange, 0, 0, -0.28);
  const glass = add(new THREE.SphereGeometry(0.62, 36, 26), new THREE.MeshPhysicalMaterial({ color: '#2fb7d4', roughness: 0.04, metalness: 0.1, clearcoat: 1, emissive: '#0f7f9c', emissiveIntensity: 0.55 }), 0, 0.2, 0.4); glass.scale.set(1.02, 0.86, 0.86);
  const frame = add(new THREE.TorusGeometry(0.6, 0.055, 10, 44), steel, 0, 0.2, 0.4); frame.rotation.x = Math.PI / 2 - 0.2;
  const flames: THREE.Mesh[] = [], brakes: THREE.Mesh[] = [];
  const fire = (color: THREE.Color, len: number, r: number) => new THREE.Mesh(new THREE.ConeGeometry(r, len, 18, 1, true).translate(0, len / 2, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  for (const s of [-1, 1]) {
    const tank = add(new THREE.CapsuleGeometry(0.27, 0.72, 10, 24), white, s * 0.92, -0.12, -0.28); tank.rotation.x = Math.PI / 2;
    const band = add(new THREE.TorusGeometry(0.28, 0.05, 10, 30), orange, s * 0.92, -0.12, -0.1); band.receiveShadow = false;
    const nozzle = add(new THREE.CylinderGeometry(0.15, 0.27, 0.34, 24, 1, true), steel, s * 0.92, -0.12, -1.05); nozzle.rotation.x = Math.PI / 2; (nozzle.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    const f = fire(new THREE.Color(0.5, 1.3, 2.4), 1.5, 0.2); f.position.set(s * 0.92, -0.12, -1.16); f.rotation.x = -Math.PI / 2; hull.add(f); flames.push(f);
    const b = fire(new THREE.Color(0.9, 1.2, 1.6), 0.8, 0.13); b.position.set(s * 0.92, -0.12, 0.42); b.rotation.x = Math.PI / 2; hull.add(b); brakes.push(b);
    // arm: upper part, elbow, claw
    const arm = add(new THREE.CapsuleGeometry(0.075, 0.62, 6, 12), steel, s * 0.56, -0.42, 0.72); arm.rotation.set(Math.PI / 2 - 0.12, 0, s * 0.16);
    add(new THREE.SphereGeometry(0.13, 16, 12), orange, s * 0.5, -0.4, 1.12);
    for (const q of [-1, 1]) { const c = add(new THREE.CapsuleGeometry(0.045, 0.24, 5, 10), steel, s * 0.5 + q * 0.1, -0.4, 1.33); c.rotation.set(Math.PI / 2, 0, -q * 0.32); }
    const lamp = add(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.2, 1.7) }), s * 0.44, -0.22, 0.86); lamp.castShadow = false;
  }
  const mast = add(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), steel, 0.24, 0.92, -0.42); mast.rotation.z = -0.2;
  add(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.4, 0.25) }), 0.3, 1.22, -0.42).castShadow = false;
  group.add(hull);
  return { group, hull, flames, brakes };
}
