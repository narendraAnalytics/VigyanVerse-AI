// Superbug Survival: the dish round the bacteria, seen like in a dark-field microscope: a black-green ground, a rim of glass that
// catches the light, lamps of the lab far out of focus, the glass dropper with the medicine, and the medicine itself (light and
// thousands of small grains). All made in code.
import * as THREE from 'three';

/** Half the width of the dish. The bacteria and the probe live on y = 0; the ground lies a little below. */
export const DISH = 26;
export const GROUND = -1.15;
export const FOG = '#020d10';

/** Shared by every shader here. */
export const u = {
  uTime: { value: 0 }, uProbe: { value: new THREE.Vector3() }, uFocus: { value: new THREE.Vector3() }, uFog: { value: new THREE.Color(FOG) },
  /** how far the probe's lamp reaches */ uLampR: { value: 6.2 },
  /** 0 = the camera is near, 1 = it sees the whole dish: then nothing hides in the dark */ uWide: { value: 0 },
  /** how far the medicine has come from the middle, and how much of it is left in the water */ uWave: { value: 0 }, uMist: { value: 0 },
  /** where it was dropped, and how far it may run (job 4: only inside one sample) */ uWaveAt: { value: new THREE.Vector2() }, uReach: { value: 99 },
  uNoise: { value: null as THREE.Texture | null },
};

export const PLAIN = 'varying vec3 vW; varying vec3 vN; varying vec2 vUv; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }';
export const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

export function makeGround(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(DISH + 1.4, 96), new THREE.ShaderMaterial({ uniforms: u, vertexShader: PLAIN, fragmentShader: /* glsl */ `
    uniform float uTime, uLampR, uWide, uWave, uMist, uReach; uniform vec2 uWaveAt; uniform vec3 uProbe, uFocus, uFog; uniform sampler2D uNoise; varying vec3 vW;
    void main() {
      vec2 p = vW.xz; float r = length(p), n = texture2D(uNoise, p * 0.021 + uTime * 0.0016).r, m = texture2D(uNoise, p * 0.085 - uTime * 0.004).g, f = texture2D(uNoise, p * 0.42).b;
      vec3 c = mix(vec3(0.0004, 0.0032, 0.0046), vec3(0.0016, 0.0125, 0.0155), n * 0.75 + m * 0.25) * (0.72 + 0.5 * f);
      // a soft light from below, stronger in the middle of the dish
      c += vec3(0.0008, 0.0070, 0.0085) * exp(-r * r / 420.0);
      // the probe's lamp: a pool of light with a sharper edge, like the bright field of a microscope
      float d = distance(p, uProbe.xz) / uLampR, pool = exp(-d * d * 1.9), ring = exp(-pow((d - 1.0) * 9.0, 2.0));
      c += vec3(0.013, 0.046, 0.042) * pool * (0.75 + 0.5 * m) + vec3(0.012, 0.040, 0.036) * ring * 0.5;
      // the shadows of the water's surface
      c += vec3(0.0025, 0.0150, 0.0165) * pow(1.0 - abs(texture2D(uNoise, p * 0.05 + vec2(uTime * 0.006, 0.0)).a * 2.0 - 1.0), 9.0) * 0.55;
      // the medicine: a front of violet light, and what it leaves behind
      float q = distance(p, uWaveAt), front = exp(-pow((q - uWave) * 0.42, 2.0)) + 0.55 * exp(-pow((q - uWave) * 0.13, 2.0)), inside = 1.0 - smoothstep(uWave - 1.5, uWave + 0.4, q);
      c += step(0.01, uWave) * (1.0 - smoothstep(uReach - 0.3, uReach + 0.3, q)) * uMist * (vec3(0.30, 0.23, 0.72) * front * 0.40 + vec3(0.018, 0.012, 0.050) * inside * (0.4 + 0.9 * m));
      c = mix(c, uFog, max(smoothstep(17.0, 34.0, distance(p, uFocus.xz)) * (1.0 - uWide), smoothstep(${(DISH - 0.6).toFixed(1)}, ${(DISH + 1.2).toFixed(1)}, r) * 0.6));
      gl_FragColor = vec4(c, 1.0);${END}` }));
  m.rotation.x = -Math.PI / 2; m.position.y = GROUND;
  return m;
}

/** The glass: it is drawn as light only (the edges shine, the rest is clear). `k` = how strong. */
export function glass(k: number, tint = '#9ff5ea'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...u, uK: { value: k }, uTint: { value: new THREE.Color(tint) } }, vertexShader: PLAIN, fragmentShader: /* glsl */ `
    uniform float uK, uWide, uWave, uMist, uReach; uniform vec2 uWaveAt; uniform vec3 uTint, uFocus; varying vec3 vW, vN; varying vec2 vUv;
    void main() {
      vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float e = pow(1.0 - abs(dot(N, V)), 2.4), a = atan(vW.z, vW.x);
      // two windows of the lab are mirrored in the glass
      float shine = pow(max(0.0, sin(a * 1.0 + 2.2)), 18.0) + 0.6 * pow(max(0.0, sin(a + 5.0)), 40.0) + 0.35 * pow(max(0.0, sin(a * 3.0 + 1.0)), 12.0);
      vec3 c = uTint * (e * (0.05 + 0.75 * shine) + 0.0035) * uK;
      c += vec3(0.55, 0.42, 1.2) * exp(-pow((distance(vW.xz, uWaveAt) - uWave) * 0.4, 2.0)) * step(0.01, uWave) * (1.0 - smoothstep(uReach + 1.0, uReach + 2.0, distance(vW.xz, uWaveAt))) * uMist * 0.5;
      gl_FragColor = vec4(c * (1.0 - smoothstep(20.0, 42.0, distance(vW.xz, uFocus.xz)) * (1.0 - uWide) * 0.8), 1.0);${END}` });
}

export function makeRim(): THREE.Group {
  const g = new THREE.Group(), R = DISH + 0.5, wall: [number, number][] = [[R, GROUND], [R + 0.05, 1.2], [R + 0.12, 2.5], [R + 0.32, 2.85], [R + 0.62, 2.85], [R + 0.8, 2.5], [R + 0.86, GROUND - 0.4], [R - 0.4, GROUND - 0.8]];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(wall.map(([x, y]) => new THREE.Vector2(x, y)), 128), glass(1)));
  // where the water touches the glass it climbs a little: a thin bright line
  const line = new THREE.Mesh(new THREE.TorusGeometry(R - 0.1, 0.05, 8, 160), glass(2.6)); line.rotation.x = Math.PI / 2; line.position.y = 0.5;
  const top = new THREE.Mesh(new THREE.TorusGeometry(R + 0.47, 0.09, 8, 160), glass(1.8)); top.rotation.x = Math.PI / 2; top.position.y = 2.87;
  g.add(line, top); g.renderOrder = 6;
  return g;
}

/** Lamps of the lab, far out of focus: soft discs behind the dish, seen only when the camera is high. */
export function makeLights(low: boolean): THREE.InstancedMesh {
  const n = low ? 14 : 34, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: 'varying vec2 vUv; varying float vI; void main() { vUv = uv * 2.0 - 1.0; vI = fract(instanceMatrix[3].x * 3.71 + instanceMatrix[3].z * 1.37); vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * length(instanceMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
    fragmentShader: `uniform float uTime, uWide; varying vec2 vUv; varying float vI; void main() { float r = length(vUv), disc = 1.0 - smoothstep(0.86, 1.0, r); vec3 c = vI < 0.45 ? vec3(0.05, 0.42, 0.40) : vI < 0.8 ? vec3(0.22, 0.17, 0.52) : vec3(0.55, 0.30, 0.08); c *= disc * (0.09 + 0.10 * smoothstep(0.6, 0.98, r)) * (0.8 + 0.2 * sin(uTime * 0.5 + vI * 20.0)) * (0.35 + 0.65 * uWide); gl_FragColor = vec4(c, 1.0);${END}` }), n);
  const M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const a = i * 2.399, r = DISH + 7 + ((i * 7) % 24), k = 3 + ((i * 5) % 7); M.makeScale(k, k, k).setPosition(Math.cos(a) * r * 1.5, GROUND - 5 - (i % 5), Math.sin(a) * r); m.setMatrixAt(i, M); }
  m.frustumCulled = false; m.renderOrder = 1;
  return m;
}

/** The grains of the medicine: they come with the wave, drift in the water and fade. */
export function makeGrains(low: boolean): THREE.Points {
  const n = low ? 500 : 1700, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (DISH - 0.8); pos.set([Math.cos(a) * r, -0.6 + Math.random() * 2.4, Math.sin(a) * r], i * 3); seed[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...u, uPx: { value: 700 } },
    vertexShader: 'attribute float aSeed; uniform float uTime, uWave, uMist, uPx, uReach; uniform vec2 uWaveAt; varying float vA; void main() { vec3 p = position; float t = uTime * 0.5 + aSeed * 60.0; p += vec3(sin(t * 1.3), sin(t * 0.9) * 0.5, cos(t * 1.1)) * 0.55; float r = distance(position.xz, uWaveAt), in1 = smoothstep(0.0, 2.2, uWave - r + aSeed * 1.2) * step(r, uReach); vA = step(0.01, uWave) * in1 * uMist * (0.45 + 0.55 * sin(t * 4.0)) * (0.5 + exp(-pow((uWave - r) * 0.35, 2.0)) * 1.6); vec4 m = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = vA < 0.004 ? 0.0 : uPx * (0.13 + 0.17 * aSeed) / -m.z; }',
    fragmentShader: `varying float vA; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); float a = exp(-r * r * 5.0) + 0.9 * exp(-r * r * 40.0); if (r > 1.0) discard; gl_FragColor = vec4(vec3(0.62, 0.52, 1.25) * a * vA * 0.85, 1.0);${END}` }));
  p.frustumCulled = false; p.renderOrder = 7;
  return p;
}

/** The front of the medicine as a low, standing curtain of light. */
export function makeCurtain(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 120, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: PLAIN,
    fragmentShader: `uniform float uTime, uMist; uniform sampler2D uNoise; varying vec2 vUv; void main() { float n = texture2D(uNoise, vec2(vUv.x * 5.0, vUv.y * 0.25 - uTime * 0.10)).r; float a = pow(1.0 - vUv.y, 2.6) * (0.35 + 1.1 * n) * uMist; gl_FragColor = vec4(vec3(0.42, 0.33, 0.98) * a * 0.62, 1.0);${END}` }));
  m.visible = false; m.frustumCulled = false; m.renderOrder = 8;
  return m;
}

export interface Dropper { group: THREE.Group; drop: THREE.Mesh; light: THREE.Sprite }
/** The glass dropper: its tip is at the group's own origin. */
export function makeDropper(glow: THREE.Texture): Dropper {
  const group = new THREE.Group(), line = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 40);
  const tube = new THREE.Mesh(line([[0.17, 0], [0.22, 0.02], [0.3, 1.2], [0.42, 2.0], [0.95, 3.4], [1.12, 4.2], [1.12, 17]]), glass(3.2, '#c9d8ff'));
  const inside = new THREE.Mesh(line([[0.001, 0.02], [0.12, 0.05], [0.2, 1.2], [0.32, 2.0], [0.84, 3.4], [1.0, 4.2], [1.0, 8.4], [0.001, 8.5]]), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: PLAIN,
    fragmentShader: `uniform float uTime; uniform sampler2D uNoise; varying vec3 vN, vW; varying vec2 vUv; void main() { float f = abs(dot(normalize(vN), normalize(cameraPosition - vW))), n = texture2D(uNoise, vec2(vUv.x * 1.2, vUv.y * 1.5 - uTime * 0.03)).r; vec3 c = mix(vec3(0.75, 0.66, 1.35), vec3(0.24, 0.15, 0.66), pow(f, 0.8)) * (0.55 + 0.75 * n); gl_FragColor = vec4(c, 0.82);${END}` }));
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24).translate(0, -0.34, 0), new THREE.ShaderMaterial({ uniforms: u, vertexShader: PLAIN,
    fragmentShader: `varying vec3 vN, vW; void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float f = 1.0 - max(dot(N, V), 0.0); vec3 c = mix(vec3(0.42, 0.30, 0.98), vec3(1.25, 1.10, 1.75), pow(f, 1.6)) + vec3(1.4) * pow(max(dot(reflect(-normalize(vec3(-0.4, 0.9, 0.3)), N), V), 0.0), 40.0); gl_FragColor = vec4(c, 1.0);${END}` }));
  const light = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#8f74ff', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  light.scale.setScalar(6); light.position.y = -0.3; tube.renderOrder = 10; inside.renderOrder = 9; light.renderOrder = 8;
  group.add(inside, tube, drop, light); group.visible = false;
  return { group, drop, light };
}

/** Soft living stuff (viruses, cells of the body, white blood cells): the edge shines, the inside is clear. */
export function jelly(edge: [number, number, number], deep: [number, number, number], wobble: number, alpha: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: alpha > 0.94, uniforms: { ...u, uEdge: { value: new THREE.Vector3(...edge) }, uDeep: { value: new THREE.Vector3(...deep) }, uWob: { value: wobble }, uAlpha: { value: alpha } },
    vertexShader: `uniform float uTime, uWob; varying vec3 vW, vN; void main() {
      #ifdef USE_INSTANCING
        mat4 M = modelMatrix * instanceMatrix;
      #else
        mat4 M = modelMatrix;
      #endif
      vec3 at = M[3].xyz, p = position; float k = sin(p.x * 2.1 + uTime * 1.3 + at.x) * sin(p.y * 1.9 - uTime * 1.1) + sin(p.z * 2.3 + uTime * 0.9 + at.z) * 0.6; p += normal * k * uWob;
      vec4 w = M * vec4(p, 1.0); vW = w.xyz; vN = mat3(M) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uAlpha, uWide; uniform vec3 uEdge, uDeep, uProbe; varying vec3 vW, vN; void main() {
      vec3 N = normalize(vN + vec3(0.0, 0.0001, 0.0)), V = normalize(cameraPosition - vW); float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 1.7), lamp = 1.0 - smoothstep(3.0, 7.0, distance(vW.xz, uProbe.xz));
      vec3 c = (uDeep + uEdge * rim) * (0.55 + 0.65 * lamp + 0.35 * uWide) + vec3(0.9, 1.0, 1.0) * pow(max(dot(reflect(-normalize(vec3(-0.45, 0.85, -0.3)), N), V), 0.0), 24.0) * (0.12 + 0.3 * lamp);
      gl_FragColor = vec4(c, uAlpha + (1.0 - uAlpha) * rim);${END}` });
}

/** A ring of light on the ground: the mark a student sets, or the bacterium in the lamp. */
export function makeRing(color: THREE.ColorRepresentation, inner: number, outer: number, opacity: number): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 56), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 11; m.visible = false;
  return m;
}

/** A white blood cell. `wake` 0 = it sleeps (grey and stiff), 1 = awake. */
export function makeWhite(): { group: THREE.Group; wake: (k: number) => void } {
  const group = new THREE.Group(), skin = jelly([0.62, 0.72, 0.78], [0.07, 0.10, 0.13], 0.3, 0.6), core = jelly([0.75, 0.5, 1.1], [0.2, 0.08, 0.34], 0.06, 0.95), body = new THREE.Mesh(new THREE.SphereGeometry(1.5, 48, 32), skin);
  for (let k = 0; k < 3; k++) { const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), core); lobe.position.set(Math.cos(k * 2.1) * 0.46, 0, Math.sin(k * 2.1) * 0.42); lobe.renderOrder = 4; group.add(lobe); }
  body.scale.y = 0.72; body.renderOrder = 5; group.add(body);
  const set = (m: THREE.ShaderMaterial, edge: number[], deep: number[], k: number) => { m.uniforms.uEdge.value.fromArray(edge).multiplyScalar(k); m.uniforms.uDeep.value.fromArray(deep).multiplyScalar(k); };
  return { group, wake: (k) => { set(skin, [0.62, 0.72, 0.78], [0.07, 0.10, 0.13], 0.3 + 0.7 * k); set(core, [0.5 + 0.25 * k, 0.5, 0.6 + 0.5 * k], [0.09 + 0.11 * k, 0.08, 0.12 + 0.22 * k], 0.4 + 0.6 * k); skin.uniforms.uWob.value = 0.05 + 0.25 * k; } };
}
