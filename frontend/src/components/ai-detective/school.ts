// The AI Detective, job 2: the school corridor at night, made in code, in true sizes: 1 unit = 50 cm, so a paw print of 7 cm is 0.14
// long. Only one lamp burns, on the left wall. The leopard video is a picture of this same corridor, taken once as the night has it
// (nights.ts): with a wrong clock and a wrong shadow, or true but dark and blurry. The student compares the two.
import * as THREE from 'three';
import type { Leopard } from './leopard';
import { dice, FLAT } from './leopard';
import type { Animal, Night } from './nights';

export const CM = 0.02;
export const LAMP = new THREE.Vector3(-2.62, 3.4, -14);
/** Where the leopard stands in the video, the print to measure, the clock, the chart with the prints. */
export const PLACE = { leopard: new THREE.Vector3(0.45, 0, -14), print: new THREE.Vector3(0.7, 0, -9.55), clock: new THREE.Vector3(-2.93, 4.25, -21.6), chart: new THREE.Vector3(-2.95, 2.75, -4.8) };
/** Where the camera stood that filmed the video. */
export const FILMED = { eye: new THREE.Vector3(1.0, 2.7, -5.2), look: new THREE.Vector3(0.74, 2.08, -14) };
export const PRINTS: { name: Animal; cm: number; size: string; claws: boolean }[] = [
  { name: 'Jungle cat', cm: 3.5, size: '3 to 4 cm', claws: false }, { name: 'Leopard', cm: 10.5, size: '10 to 11 cm', claws: false }, { name: 'Dog', cm: 7, size: 'about 7 cm, dogs differ', claws: true },
];
export const CHART = { w: 1.02, h: 0.56, step: 0.325, y: 0.035 };
/** The video, for the phones and for the card beside the game. */
export const video: { still: HTMLCanvasElement | null; clock: HTMLCanvasElement | null; /** the corridor alone, for the picture wall of job 4 */ empty: HTMLCanvasElement | null } = { still: null, clock: null, empty: null };

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; };
/** What a poor camera makes of a picture in the dark: few points, little light, grain. `soft` = how many times fewer points. */
function poor(c: HTMLCanvasElement, soft: number, dark: number): void {
  const [s, a] = canvas(Math.round(c.width / soft), Math.round(c.height / soft)), g = c.getContext('2d')!, r = dice(7);
  a.imageSmoothingQuality = 'high'; a.drawImage(c, 0, 0, s.width, s.height); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height);
  g.fillStyle = `rgba(5,11,20,${dark})`; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < (c.width * c.height) / 34; i++) { g.fillStyle = `rgba(190,210,235,${(r() * 0.13).toFixed(3)})`; g.fillRect(r() * c.width, r() * c.height, 2, 2); }
}
const texture = (c: HTMLCanvasElement): THREE.CanvasTexture => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/** A paw print, toes to the right (also used behind the school: trail-world.ts). `long` = from the heel to the tip of the longest toe; the heel is at (x, y). */
export function paw(g: CanvasRenderingContext2D, x: number, y: number, long: number, claws: boolean, color: string): void {
  const wide = claws ? 0.92 : 1.12;
  g.save(); g.translate(x, y); g.scale(long, long * wide); g.fillStyle = color;
  g.beginPath(); g.moveTo(0.48, 0); g.bezierCurveTo(0.47, 0.13, 0.27, 0.17, 0.17, 0.27); g.bezierCurveTo(0.05, 0.33, -0.02, 0.19, 0.03, 0.09); g.quadraticCurveTo(0.055, 0, 0.03, -0.09); g.bezierCurveTo(-0.02, -0.19, 0.05, -0.33, 0.17, -0.27); g.bezierCurveTo(0.27, -0.17, 0.47, -0.13, 0.48, 0); g.fill();
  for (const [a, b, turn] of [[0.50, 0.335, 0.35], [0.845, 0.145, 0.10], [0.845, -0.145, -0.10], [0.50, -0.335, -0.35]]) {
    g.save(); g.translate(a, b); g.rotate(turn);
    g.beginPath(); g.ellipse(0, 0, 0.155, claws ? 0.098 : 0.112, 0, 0, 7); g.fill();
    if (claws) { g.beginPath(); g.moveTo(0.175, -0.032); g.quadraticCurveTo(0.25, -0.01, 0.285, 0.012); g.quadraticCurveTo(0.22, 0.035, 0.175, 0.032); g.fill(); }
    g.restore();
  }
  g.restore();
}

function drawClock(size: number, hour: number, minute: number, odd: Record<number, string>): HTMLCanvasElement {
  const [c, g] = canvas(size, size), R = size / 2, ink = '#2a2420';
  g.translate(R, R); g.fillStyle = '#7a3320'; g.beginPath(); g.arc(0, 0, R * 0.99, 0, 7); g.fill(); g.fillStyle = '#f7efda'; g.beginPath(); g.arc(0, 0, R * 0.89, 0, 7); g.fill();
  g.strokeStyle = ink; for (let i = 0; i < 60; i++) { g.save(); g.rotate((i * Math.PI) / 30); g.lineWidth = R * (i % 5 ? 0.008 : 0.022); g.beginPath(); g.moveTo(0, -R * 0.86); g.lineTo(0, -R * (i % 5 ? 0.83 : 0.80)); g.stroke(); g.restore(); }
  g.fillStyle = ink; g.font = `700 ${R * 0.19}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) { const a = (i * Math.PI) / 6; g.fillText(odd[i] ?? String(i), Math.sin(a) * R * 0.67, -Math.cos(a) * R * 0.67 + R * 0.012); }
  g.lineCap = 'round';
  for (const [turn, long, wide] of [[(hour + minute / 60) / 12, 0.36, 0.055], [minute / 60, 0.52, 0.034]]) { g.save(); g.rotate(turn * Math.PI * 2); g.lineWidth = R * wide; g.beginPath(); g.moveTo(0, R * 0.08); g.lineTo(0, -R * long); g.stroke(); g.restore(); }
  g.fillStyle = '#b3352c'; g.beginPath(); g.arc(0, 0, R * 0.045, 0, 7); g.fill();
  return c;
}

function drawChart(): HTMLCanvasElement {
  const k = 1536 / CHART.w, [c, g] = canvas(1536, Math.round(CHART.h * k));
  g.fillStyle = '#6d3f22'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#f6ead0'; g.fillRect(22, 22, c.width - 44, c.height - 44);
  g.textAlign = 'center'; g.fillStyle = '#7a2a18'; g.font = '700 74px Georgia, serif'; g.fillText('Whose paw print?', c.width / 2, 118);
  g.fillStyle = '#5a4a38'; g.font = '600 40px Georgia, serif'; g.fillText('All prints in their real size', c.width / 2, 174);
  PRINTS.forEach((p, i) => {
    const x = c.width / 2 + (i - 1) * CHART.step * k, y = c.height / 2 - CHART.y * k, long = p.cm * CM * k;
    g.fillStyle = '#fffaf0'; g.beginPath(); g.roundRect(x - 0.15 * k, y - 0.115 * k, 0.30 * k, 0.345 * k, 16); g.fill();
    paw(g, x - long / 2, y, long, p.claws, '#4a2f1c');
    g.fillStyle = '#7a2a18'; g.font = '700 54px Georgia, serif'; g.fillText(p.name, x, y + 0.205 * k - 92);
    g.fillStyle = '#3c3026'; g.font = '600 36px Georgia, serif'; g.fillText(p.size, x, y + 0.205 * k - 42); g.fillText(p.claws ? 'claw marks show' : 'no claw marks', x, y + 0.205 * k + 2);
  });
  return c;
}

/** Light of the corridor: the lamp, a little blue night from the arches, and the drone's search light. */
const LIGHT = /* glsl */ `
  uniform vec3 uLamp; uniform vec4 uSpot; uniform float uTime;
  float H(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
  vec3 light(vec3 p, vec3 n) {
    vec3 l = uLamp - p; float d = dot(l, l), s = distance(p, uSpot.xyz) / uSpot.w;
    float on = max(dot(n, normalize(l)), 0.0) * 0.85 + 0.15;
    vec3 c = vec3(1.0, 0.66, 0.34) * on * (30.0 / (d + 13.0));
    c += vec3(0.10, 0.17, 0.30) * (0.42 + 0.35 * max(n.x, 0.0)) * (0.7 + 0.3 * smoothstep(6.0, 1.0, p.y));
    return c + vec3(0.62, 1.0, 0.93) * 0.95 * exp(-s * s * 1.6);
  }`;
interface Box { x: number; y?: number; z: number; w: number; h: number; d: number; c: string }

export class School {
  readonly scene = new THREE.Scene();
  readonly u = { uLamp: { value: LAMP.clone() }, uSpot: { value: new THREE.Vector4(0, 1, 0, 1) }, uTime: { value: 0 } };
  /** the lamp that the leopard's shadow obeys: the student turns it round the leopard */
  readonly turned = { value: LAMP.clone() };
  readonly tint = { value: new THREE.Color(0.004, 0.006, 0.012) };
  readonly cat: THREE.Points;
  readonly shade: THREE.Points;
  /** the light ruler on the floor and on the chart, with its end line */
  readonly ruler = new THREE.Group();
  readonly long = { value: 0 };
  readonly ring: THREE.Mesh;
  readonly rays: THREE.LineSegments;
  readonly marks: Record<'print' | 'chart' | 'clock', THREE.Sprite>;
  /** the leopard's outline on the floor, where it stood in the video: the way to the shadow clue */
  readonly outline: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly clock: THREE.MeshBasicMaterial;
  private readonly face: THREE.Texture;
  /** the clock as an AI machine draws it, and the leopard with fur: both only for the video */
  private readonly odd: THREE.Texture;
  private readonly fur: THREE.Points;
  private dog: { fur: THREE.Points; shade: THREE.Points } | null = null;
  private readonly dark = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(50, 376 / 236, 0.1, 80);
  private readonly maps: THREE.Texture[] = [];

  constructor(leopard: Leopard, glow: THREE.Texture, renderer: THREE.WebGLRenderer, low: boolean, private readonly night: Night['room']) {
    this.build(glow, low); this.dark.background = new THREE.Color(0.006, 0.008, 0.012);
    const face = texture(drawClock(512, 9, 48, {})), chart = texture(drawChart()); this.maps.push(face, chart); this.face = face;
    this.clock = new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(0.62, 0.60, 0.56) });
    this.wall(new THREE.CircleGeometry(0.55, 48), this.clock, PLACE.clock); this.wall(new THREE.PlaneGeometry(CHART.w, CHART.h), new THREE.MeshBasicMaterial({ map: chart, color: new THREE.Color(0.66, 0.64, 0.6) }), PLACE.chart);
    this.trail();

    this.cat = new THREE.Points(leopard.points.geometry, leopard.points.material); this.cat.frustumCulled = false;
    this.shade = leopard.shadow(this.turned, this.tint);
    const fur = (this.fur = leopard.withFur(this.u.uLamp));
    for (const p of [this.cat, this.shade, fur]) { p.position.copy(PLACE.leopard); p.scale.setScalar(0.74); p.rotation.y = -0.42; this.scene.add(p); }
    this.shade.renderOrder = 2; this.cat.renderOrder = 4;

    const bright = (o: Partial<THREE.MeshBasicMaterialParameters> = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.9, 1.7), transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, ...o });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.088, 0.104, 40), bright()); this.ring.renderOrder = 12;
    this.rays = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.5), transparent: true, opacity: 0, depthWrite: false })); this.rays.frustumCulled = false; this.rays.renderOrder = 6;
    this.buildRuler(bright);
    const mark = (at: THREE.Vector3, up: number, side = 0) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffc861', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.copy(at).add(new THREE.Vector3(side, up, 0)); s.renderOrder = 5; this.scene.add(s); return s; };
    this.marks = { print: mark(PLACE.print, 0.2), chart: mark(PLACE.chart, 0, 0.3), clock: mark(PLACE.clock, 0, 0.3) };
    // it lies in the middle of the place, to no side of it: it must not look like a shadow that tells the answer
    const shape = texture(leopard.outline(renderer)); this.maps.push(shape);
    this.outline = new THREE.Mesh(new THREE.PlaneGeometry(FLAT.w, FLAT.h).translate(FLAT.x, 0, 0).rotateX(-Math.PI / 2), bright({ map: shape, depthTest: true })); this.outline.renderOrder = 3;
    this.outline.position.copy(PLACE.leopard).setY(0.012); this.outline.scale.setScalar(0.74); this.outline.rotation.y = -0.42; this.scene.add(this.outline);
    this.scene.add(this.ring, this.rays, this.ruler);

    const odd = drawClock(512, ...night.hands, night.odd); this.odd = texture(odd); this.maps.push(this.odd);
    this.film(renderer, odd);
    fur.visible = false;
    this.cat.visible = this.shade.visible = this.ring.visible = this.ruler.visible = false;
  }

  /** The corridor as the video has it: its clock, its shadow, nothing of the game in it. false = as it really is. */
  private staged(on: boolean): void {
    for (const x of [this.cat, this.ring, this.ruler, this.outline, ...Object.values(this.marks)]) x.visible = !on;
    this.clock.map = on ? this.odd : this.face; if (on) this.clock.color.setRGB(0.7, 0.67, 0.6); else this.clock.color.setRGB(0.62, 0.60, 0.56);
    this.turned.value.set(on && !this.night.shadow ? 2 * PLACE.leopard.x - LAMP.x : LAMP.x, LAMP.y, LAMP.z); // as if the lamp hung on the other side
    if (on) this.u.uSpot.value.set(0, -50, 0, 1);
  }
  /** The video: this corridor, seen once from where the camera stood, with a leopard, and with the clock and the shadow of this night. */
  private film(r: THREE.WebGLRenderer, odd: HTMLCanvasElement): void {
    this.staged(true); this.cam.position.copy(FILMED.eye); this.cam.lookAt(FILMED.look);
    r.setPixelRatio(1); r.setSize(752, 472, false);
    const shot = (cat: boolean) => {
      this.fur.visible = this.shade.visible = cat; r.render(this.scene, this.cam);
      const [c, g] = canvas(752, 472); g.filter = 'brightness(1.15) saturate(0.9)'; g.drawImage(r.domElement, 0, 0, 752, 472); g.filter = 'none';
      const v = g.createRadialGradient(376, 236, 170, 376, 236, 470); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(4,8,14,.6)'); g.fillStyle = v; g.fillRect(0, 0, 752, 472);
      if (this.night.dim) poor(c, 4.4, 0.4);
      return c;
    };
    video.empty = shot(false); video.still = shot(true);
    const [k, h] = canvas(376, 376); h.fillStyle = '#c9b48c'; h.fillRect(0, 0, 376, 376); h.filter = 'blur(0.7px) saturate(0.85)'; h.drawImage(odd, 14, 14, 348, 348); h.filter = 'none'; if (this.night.dim) poor(k, 2.3, 0.36); video.clock = k;
    this.staged(false);
  }
  /** Job 4: what the student's machine has made, as it moves. room = false: it was never shown a corridor, so all round is dark. */
  make(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget, dog: Leopard | null, room: boolean, high: { value: number }): void {
    if (dog && !this.dog) {
      this.dog = { fur: dog.withFur(this.u.uLamp), shade: dog.shadow(this.turned, this.tint) }; this.dog.shade.renderOrder = 2;
      for (const p of [this.dog.fur, this.dog.shade]) { p.position.copy(PLACE.leopard); p.scale.setScalar(0.62); p.rotation.y = -0.42; }
    }
    const fur = dog ? this.dog!.fur : this.fur, shade = dog ? this.dog!.shade : this.shade, scene = room ? this.scene : this.dark, was = high.value, home = r.getRenderTarget();
    this.staged(true); fur.visible = true; shade.visible = room; scene.add(fur); if (room) scene.add(shade);
    high.value = 760; r.setRenderTarget(to); r.render(scene, this.cam); r.setRenderTarget(home); high.value = was;
    this.scene.add(this.fur); this.fur.visible = shade.visible = false; if (dog) scene.remove(fur, shade);
    this.staged(false); this.cat.visible = this.ring.visible = this.ruler.visible = false;
  }

  private wall(geo: THREE.BufferGeometry, m: THREE.Material, at: THREE.Vector3): THREE.Mesh { const k = new THREE.Mesh(geo, m); k.rotation.y = Math.PI / 2; k.position.copy(at); this.scene.add(k); return k; }

  private build(glow: THREE.Texture, low: boolean): void {
    const walls: Box[] = [], things: Box[] = [], cream = '#e9d9b4', wood = '#8a4f2b', from = 9, to = -34, mid = (from + to) / 2, long = from - to;
    walls.push({ x: -3.15, z: mid, w: 0.3, h: 6, d: long, c: cream }, { x: 0, z: to - 0.15, w: 6.6, h: 6, d: 0.3, c: cream }, { x: 3.15, z: mid, w: 0.34, h: 1.6, d: long, c: cream });
    things.push({ x: 0, z: mid, y: 6, w: 6.6, h: 0.2, d: long, c: '#cfc4a8' }, { x: 3.15, z: mid, y: 1.6, w: 0.46, h: 0.1, d: long, c: '#a8573a' }, { x: 3.15, z: mid, y: 5.1, w: 0.34, h: 0.9, d: long, c: cream });
    for (let z = 7; z > to; z -= 5) { walls.push({ x: 3.15, z, w: 0.62, h: 6, d: 0.62, c: cream }); things.push({ x: 0, z, y: 5.65, w: 6.3, h: 0.36, d: 0.36, c: '#bfb190' }); }
    const doors: [number, string][] = [[-1.4, 'Class 9 A'], [-8.1, 'Class 10 A'], [-17.8, 'Science lab'], [-26, 'Library']];
    for (const [z, name] of doors) {
      things.push({ x: -2.97, z, w: 0.12, h: 4.15, d: 2.1, c: '#5a3018' }, { x: -2.9, z, w: 0.1, h: 3.95, d: 1.78, c: wood }, { x: -2.84, z, y: 2.3, w: 0.05, h: 1.25, d: 1.1, c: '#33506a' }, { x: -2.84, z, y: 0.5, w: 0.05, h: 1.3, d: 1.3, c: '#9c5f38' }, { x: -2.8, z: z + 0.7, y: 1.85, w: 0.12, h: 0.24, d: 0.07, c: '#d9b45c' });
      const [c, g] = canvas(420, 92); g.fillStyle = '#12636a'; g.fillRect(0, 0, 420, 92); g.fillStyle = '#fff3dc'; g.font = '700 52px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 210, 49);
      const t = texture(c); this.maps.push(t); this.wall(new THREE.PlaneGeometry(1.5, 0.33), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.5, 0.48, 0.44) }), new THREE.Vector3(-2.95, 4.5, z));
    }
    const pots: Box[] = [], leaves: Box[] = [], r = dice(4);
    for (const z of [4.4, -5.6, -20.6, -30.6]) { pots.push({ x: 2.6, z, w: 0.56, h: 0.52, d: 0.56, c: '#b5573a' }); for (let k = 0; k < 5; k++) { const s = 0.36 + r() * 0.3; leaves.push({ x: 2.6 + (r() - 0.5) * 0.45, z: z + (r() - 0.5) * 0.45, y: 0.5 + r() * 0.62, w: s, h: s * 1.2, d: s, c: r() > 0.5 ? '#4f9a5a' : '#7fae4e' }); } }
    for (const z of [-12, -22.6]) { const x = z === -12 ? -2.55 : -2.5; if (z !== -12) things.push({ x, z, y: 0.82, w: 0.72, h: 0.09, d: 2.5, c: '#9c5f38' }, { x, z: z - 1, w: 0.6, h: 0.82, d: 0.12, c: '#5a3018' }, { x, z: z + 1, w: 0.6, h: 0.82, d: 0.12, c: '#5a3018' }); }
    things.push({ x: -2.9, z: LAMP.z, y: LAMP.y - 0.3, w: 0.2, h: 0.62, d: 0.34, c: '#4a5560' }, { x: -2.95, z: LAMP.z, y: LAMP.y + 0.3, w: 0.05, h: 1.4, d: 0.05, c: '#4a5560' });

    const vertexShader = /* glsl */ `varying vec3 vW, vN, vC; void main() { mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(position, 1.0); vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vW = w.xyz; vN = normalize(mat3(M) * (normal / s)); vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * w; }`;
    const paint = (wall: boolean) => new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader, defines: wall ? { WALL: 1 } : {}, side: THREE.DoubleSide,
      fragmentShader: `${LIGHT} varying vec3 vW, vN, vC; void main() {
        vec3 p = vec3(vW.x, abs(vW.y), vW.z), n = normalize(vN), c = vC; if (vW.y < 0.0) n.y = -n.y;
        #ifdef WALL
        c = p.y < 2.25 ? vec3(0.13, 0.36, 0.33) : c; c = p.y > 2.25 && p.y < 2.36 ? vec3(0.45, 0.09, 0.05) : c; c *= p.y < 0.28 ? 0.45 : 1.0;
        #endif
        c *= 0.90 + 0.10 * H(floor(p.zy * 26.0)) - 0.05 * H(floor(p.xz * 3.0));
        float corner = 0.55 + 0.45 * smoothstep(0.0, 0.9, p.y) * smoothstep(6.1, 4.9, p.y);
        gl_FragColor = vec4(c * light(p, n) * corner, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), can = new THREE.CylinderGeometry(0.5, 0.36, 1, 16).translate(0, 0.5, 0), leaf = new THREE.IcosahedronGeometry(0.6, 1), plain = paint(false);
    const many = (g: THREE.BufferGeometry, m: THREE.Material, list: Box[]) => { const I = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(); list.forEach((b, i) => { I.setMatrixAt(i, M.compose(new THREE.Vector3(b.x, b.y ?? 0, b.z), q, new THREE.Vector3(b.w, b.h, b.d))); I.setColorAt(i, new THREE.Color(b.c)); }); I.frustumCulled = false; return I; };
    const solid = [many(cube, paint(true), walls), many(cube, plain, things), many(can, plain, pots), many(leaf, plain, leaves)];
    this.scene.add(...solid);
    // the polished floor: the corridor once more, upside down, under half clear tiles
    if (!low) for (const m of solid) { const k = new THREE.InstancedMesh(m.geometry, m.material, m.count); k.instanceMatrix = m.instanceMatrix; k.instanceColor = m.instanceColor; k.frustumCulled = false; k.scale.y = -1; this.scene.add(k); }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6.4, long).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${LIGHT} varying vec3 vW; void main() {
        vec2 q = vW.xz / 1.2, f = fract(q), id = floor(q); float line = step(0.012, f.x) * step(0.012, f.y), far = distance(vW, cameraPosition);
        vec3 c = mod(id.x + id.y, 2.0) < 0.5 ? vec3(0.62, 0.55, 0.42) : vec3(0.36, 0.40, 0.36);
        c *= mix(0.86 + 0.28 * H(floor(vW.xz * 90.0)) * smoothstep(9.0, 2.0, far), 0.96, smoothstep(2.0, 9.0, far)) * (0.55 + 0.45 * line);
        float edge = 0.55 + 0.45 * smoothstep(0.0, 0.7, 3.0 - abs(vW.x));
        gl_FragColor = vec4(c * light(vW, vec3(0.0, 1.0, 0.0)) * edge, ${low ? '1.0' : '0.80'});
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    floor.position.set(0, 0, mid); floor.renderOrder = 1; this.scene.add(floor);
    // outside the arches: the town, half asleep, half afraid
    const out = new THREE.Mesh(new THREE.PlaneGeometry(90, 26), new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIGHT} varying vec2 v; void main() {
        float b = floor(v.x / 2.6), top = -5.5 + 5.6 * H(vec2(b, 3.0)); vec3 c = mix(vec3(0.05, 0.10, 0.17), vec3(0.008, 0.02, 0.06), smoothstep(-6.0, 9.0, v.y)) + vec3(0.10, 0.012, 0.02) * smoothstep(3.0, -7.0, v.y);
        if (v.y < top) { vec2 g = v / vec2(0.52, 0.72), f = fract(g); float on = step(0.72, H(floor(g) + b)) * step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.8); c = vec3(0.010, 0.018, 0.035) + on * (H(floor(g) * 3.0) > 0.45 ? vec3(0.62, 0.34, 0.11) : vec3(0.7, 0.05, 0.07)); }
        else if (H(floor(v * 5.0)) > 0.992) c += 0.35;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    out.rotation.y = -Math.PI / 2; out.position.set(16, 5, mid); this.scene.add(out);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.5, 1.4) })); bulb.position.copy(LAMP); this.scene.add(bulb);
    for (const s of low ? [1] : [1, -1]) { const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffb35c', transparent: true, opacity: s > 0 ? 0.75 : 0.22, depthWrite: false, blending: THREE.AdditiveBlending })); g.position.set(LAMP.x + 0.15, LAMP.y * s, LAMP.z); g.scale.setScalar(2.7); g.renderOrder = 3; this.scene.add(g); }
    const lamp = new THREE.PointLight('#ffb35c', 26, 22); lamp.position.copy(LAMP);
    this.scene.add(lamp, new THREE.HemisphereLight('#6f95cc', '#4a3a28', 0.9));
  }

  /** Muddy prints from the arches to the classroom door; the student measures the one at PLACE.print. */
  private trail(): void {
    const { cm, claws } = this.night.print, [c, g] = canvas(512, 512), k = 512 / 0.26; paw(g, 256 - (cm / 2) * CM * k, 256, cm * CM * k, claws, '#fff');
    const t = texture(c), m = new THREE.MeshBasicMaterial({ map: t, color: '#1c0f07', transparent: true, opacity: 0.9, depthWrite: false }), plane = new THREE.PlaneGeometry(0.26, 0.26).rotateX(-Math.PI / 2); this.maps.push(t);
    const long = claws ? 0.62 : 0.88; // a larger animal, longer steps
    for (let i = claws ? -4 : -3; i <= (claws ? 3 : 2); i++) { const p = new THREE.Mesh(plane, m); p.position.set(PLACE.print.x + i * long, 0.006, PLACE.print.z + (i ? i * 0.09 + (i % 2 ? 0.17 : 0) : 0)); p.rotation.y = i ? -0.14 : 0; p.renderOrder = 2; this.scene.add(p); }
  }

  /** A strip of light with a mark at every centimetre; it is cut off at `long` (in cm). */
  private buildRuler(bright: (o?: Partial<THREE.MeshBasicMaterialParameters>) => THREE.MeshBasicMaterial): void {
    const [c, g] = canvas(1120, 120); g.fillStyle = 'rgba(255,255,255,.34)'; g.fillRect(0, 0, 1120, 120); g.fillStyle = '#fff';
    for (let i = 0; i <= 14; i++) g.fillRect(i * 80 - 3, 0, 6, i % 5 ? 52 : 92);
    const t = texture(c); this.maps.push(t);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.03).translate(0.5, 0, 0), bright({ map: t })), end = new THREE.Mesh(new THREE.PlaneGeometry(0.0028, 0.24), bright()), start = new THREE.Mesh(end.geometry, end.material);
    strip.position.y = -0.095; strip.renderOrder = end.renderOrder = start.renderOrder = 10;
    strip.onBeforeRender = () => { t.repeat.x = this.long.value / 14; };
    this.ruler.add(strip, end, start);
  }
  /** Lays the ruler: its left end at `at`, `cm` long, flat on the floor or upright on the wall. */
  lay(at: THREE.Vector3, cm: number, floor: boolean): void {
    this.long.value = cm; this.ruler.visible = true; this.ruler.position.copy(at); this.ruler.rotation.set(floor ? -Math.PI / 2 : 0, floor ? 0 : Math.PI / 2, 0);
    const [strip, end, start] = this.ruler.children, low = floor ? this.night.print.cm * CM * 0.5 + 0.025 : 0.095; // under the print, not on its toes
    strip.position.y = -low; end.scale.y = start.scale.y = low / 0.095; strip.scale.x = Math.max(0.001, cm * CM); end.position.x = cm * CM;
  }
  /** Rays from the lamp to the leopard; `through` = on to the floor behind it. */
  shine(through: boolean): void {
    const at = [[0.9, 1.25], [0.1, 1.2], [-0.8, 1.15], [1.5, 1.2]].flatMap(([x, y]) => { const p = this.cat.localToWorld(new THREE.Vector3(x, y, 0)); return [LAMP, through ? LAMP.clone().lerp(p, LAMP.y / (LAMP.y - p.y)) : p]; });
    this.rays.geometry.setFromPoints(at); (this.rays.material as THREE.LineBasicMaterial).opacity = 1;
  }
  dispose(): void { this.maps.forEach((t) => t.dispose()); for (const p of this.dog ? [this.dog.fur, this.dog.shade] : []) (p.material as THREE.Material).dispose(); }
}
