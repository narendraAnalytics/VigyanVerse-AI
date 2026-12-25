// The AI Detective, job 4: enter the AI machine. A hall with a wall of thousands of small pictures. The student loads two sets into the
// machine, starts it, and pulls a cloud of loose dots through five rings; each ring cleans it a little, until a shape walks out of the
// noise. It can only make what it was shown: dogs in, a dog comes out. At the end the new video plays beside the one from the phones.
// Everything is drawn by code: no AI picture, no AI call.
import * as THREE from 'three';
import type { AnyFact, DetectiveHud } from '@/lib/detective-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { Leopard, dice, type Cloud } from './leopard';
import { video, type School } from './school';
import { sizeTag } from './sources';

/** A job in a world of its own, behind the dark: the AI machine on one night, the paw prints behind the school (trail.ts) on another. */
export interface FarJob {
  readonly scene: THREE.Scene;
  /** where the drone may fly, and where it looks when it comes in */
  readonly field: { x0: number; x1: number; front: number; back: number }; readonly yaw: number;
  /** what it looks at lies on the ground: the drone may stand over it */ readonly flat?: boolean;
  /** the drone is the eye and is not seen */ readonly hides?: boolean;
  /** the right thing is said: the clock may stop */ readonly over: boolean;
  readonly above: number; readonly focus: THREE.Vector3 | null;
  begin(pos: THREE.Vector3, aim: THREE.Vector3): void;
  enter(wrong: number, line: string): void;
  height(x: number): number;
  /** where the search light goes when nothing is near; what it lights up */
  shine(pos: THREE.Vector3, yaw: number, to: THREE.Vector3): void; light?(aim: THREE.Vector3, lens: THREE.Vector3): void;
  moved(): void; lead(pos: THREE.Vector3, vel: THREE.Vector3, dt: number): boolean;
  act(): void; drop(): void;
  goal(p: THREE.Vector3): THREE.Vector3 | null; prompt(): { text: string; at: THREE.Vector3 } | null;
  update(dt: number, time: number, pos: THREE.Vector3, eye: THREE.Vector3, tag: number, playing: boolean): void;
  camera(pos: THREE.Vector3, wide: number, eye: THREE.Vector3, look: THREE.Vector3): void;
  dispose(): void;
}

type Kind = 'dog' | 'cat' | 'room';
const KINDS: Kind[] = ['dog', 'cat', 'room'];
const SHELF: Record<Kind, { x: number; name: string; short: string; load: string }> = {
  dog: { x: -12.2, name: '9,000 dogs', short: 'Dogs', load: 'Load the dog pictures' },
  cat: { x: -8.6, name: '3,000 leopards', short: 'Leopards', load: 'Load the leopard pictures' },
  room: { x: -5.0, name: '2,000 school corridors', short: 'Corridors', load: 'Load the corridor pictures' },
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const INTAKE = V(-0.6, 1.75, -1.5), STAGE = V(22, 0.5, -1.6), TURN = 0.95, NORMAL = V(Math.sin(TURN), 0, Math.cos(TURN));
/** The rings: a zigzag, so that a straight flight misses some. `left` = how much noise is left behind each. */
const RINGS = [[3.4, 0.4, 1.15, 0.66], [6.7, -1.9, 1.3, 0.42], [10.1, 0.9, 1.5, 0.22], [13.8, -1.7, 1.75, 0.09], [17.6, 0.2, 2.0, 0]].map(([x, z, r, left], i) => ({ x, z, r, left, y: 0.35 + r * 0.93, warm: i / 4 }));
const SIGNS = [{ x: STAGE.x - 4.7, right: false, text: ['This machine', 'made the video'] }, { x: STAGE.x + 4.7, right: true, text: ['A machine can make', 'such a video'] }].map((s) => ({ ...s, at: V(s.x, 2.1, 1.7) }));
/** The rings and the stands under them: cold at the start, warm at the end, never grey between. */
const GLOW = ['#4fcfff', '#9be4ff', '#fff0dc', '#ffdca4', '#ffc877'].map((c) => new THREE.Color(c)), STAND = ['#0c2f66', '#1d2668', '#341a52', '#451a30', '#4c200e'], HOT = new THREE.Color('#ff3b46');
/** What the teacher asks for in each part of the job. */
const LINES = { clean: 'The machine is running. Fly to a ring and press Space: the loose dots follow you through it. Go from 1 to 5.', show: 'Look at the stage, and at the two videos behind it.', say: 'What have you shown with your machine? Fly to the sign that says it.' };
const HALL = { x0: -15, x1: 27.5, front: -3.6, back: 4 };
const { clamp, damp, lerp } = THREE.MathUtils;
/** The last step of a shader when it draws straight on the screen (weak computers); it does nothing where the glow is on. */
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

interface MachineContext {
  leopard: Leopard; school: School; renderer: THREE.WebGLRenderer; glow: THREE.Texture; low: boolean; sound: Sound;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  show: (patch: Partial<DetectiveHud>) => void;
  done: () => void;
}
type Near = Kind | 'start' | 0 | 1 | null;

const board = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const write = (g: CanvasRenderingContext2D, size: number, text: string, x: number, y: number, color: string) => { g.fillStyle = color; g.font = `700 ${size}px Georgia, serif`; g.textAlign = 'center'; g.fillText(text, x, y); };

/** A board of light with an answer on it, for the student to fly to. */
export function signBoard(text: string[]): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const map = board(820, 320, (g) => { g.fillStyle = '#0f4a55'; g.beginPath(); g.roundRect(6, 6, 808, 308, 44); g.fill(); g.strokeStyle = '#fff3dc'; g.lineWidth = 12; g.stroke(); text.forEach((l, i) => write(g, 70, l, 410, 140 + i * 90, '#fff3dc')); });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.25), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.8, 0.8), map, transparent: true, opacity: 0, side: THREE.DoubleSide, depthTest: false })); s.renderOrder = 8; return s;
}
/** `near` = the drone is beside it, `out` = tried and wrong, `won` = the right thing is said. */
export function lightSign(s: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, on: boolean, near: boolean, out: boolean, won: boolean, dt: number): void {
  s.material.opacity = damp(s.material.opacity, on ? 1 : 0, 4, dt); s.visible = s.material.opacity > 0.02; s.scale.setScalar(damp(s.scale.x, near ? 1.14 : 1, 6, dt));
  if (out) s.material.color.setRGB(1.0, 0.24, 0.22); else if (won) s.material.color.setRGB(0.62, 1.15, 0.92); else s.material.color.setScalar(near ? 0.94 : 0.76);
}

export class MachineJob implements FarJob {
  readonly field = HALL; readonly yaw = Math.PI / 2;
  readonly scene = new THREE.Scene();
  private readonly c: MachineContext;
  private readonly dog: Leopard;
  private readonly clouds: Record<'cat' | 'dog', Cloud[]>;
  private readonly target = new THREE.WebGLRenderTarget(564, 354, { type: THREE.HalfFloatType });
  private readonly wallU = { uAtlas: { value: null as THREE.Texture | null }, uLit: { value: new THREE.Vector3() }, uTime: { value: 0 } };
  private readonly cards: THREE.InstancedMesh;
  private readonly flying: { from: THREE.Vector3; at: number }[] = [];
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly tags: { s: THREE.Sprite; kind: Kind | 'ring' | 'screen' }[] = [];
  private readonly screens: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly signs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly flash = RINGS.map(() => 0);
  private readonly was = V(HALL.x0, 0, 0);
  private phase: 'load' | 'clean' | 'show' | 'say' | 'party' = 'load';
  private loads: Kind[] = [];
  private near: Near = null;
  /** the ring within reach of Space; the way through it, while the drone flies by itself; the ring that was flown past */
  private gate: number | null = null;
  private path: THREE.Vector3[] = [];
  private past = -1;
  /** a "go to ring n" is on the screen: it leaves as soon as that ring is done */
  private hint = false;
  private rung = 0;
  private blur = 0;
  private t = 0;
  private idle = 0;
  private wrongs = 0;
  private tried = false;
  private time = 0;
  private order = '';
  /** seconds that the eye rests on the order when the student comes in; the first move ends it */
  private intro = 3.4;
  private frame = 0;

  constructor(c: MachineContext) {
    this.c = c;
    this.dog = new Leopard(c.low ? 9000 : 16000, 'dog', c.leopard.u.uHigh);
    // one cloud that follows the drone, and what it leaves in each ring
    const many = (a: Leopard, n: number) => [a.cloud(n), ...RINGS.map(() => a.cloud(c.low ? 2500 : 6000))];
    this.clouds = { cat: many(c.leopard, c.low ? 9000 : 26000), dog: many(this.dog, 16000) };
    for (const k of [...this.clouds.cat, ...this.clouds.dog]) { k.points.visible = false; k.points.renderOrder = 4; this.scene.add(k.points); }
    this.wallU.uAtlas.value = this.atlas();
    this.cards = this.pictures();
    this.build();
    this.scene.background = new THREE.Color(0.0025, 0.011, 0.017);
    const key = new THREE.DirectionalLight('#ffe2b8', 1.5); key.position.set(-5, 9, 10);
    this.scene.add(key, new THREE.HemisphereLight('#6fd9d9', '#20140a', 0.75));
    this.show(false); c.school.make(c.renderer, this.target, null, true, c.leopard.u.uHigh); // once now, in the dark: no stop later
  }

  /* ---------------------------------------------------------------- the hall */

  /** Twelve small pictures, four of each set: the dogs, the leopards and the corridor of this game itself. */
  private atlas(): THREE.CanvasTexture {
    const r = dice(12), dog = this.dog.shape(this.c.renderer), cat = this.c.leopard.shape(this.c.renderer), sky = [['#0f5e66', '#8fd0c0'], ['#8a4a14', '#f2c06a'], ['#1b3f86', '#9cc3ee'], ['#5b2a52', '#eba08c']];
    const tint = (shape: HTMLCanvasElement, color: string) => { const k = document.createElement('canvas'); k.width = shape.width; k.height = shape.height; const g = k.getContext('2d')!; g.drawImage(shape, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, k.width, k.height); return k; };
    return board(1024, 576, (g) => {
      for (let i = 0; i < 12; i++) {
        const x = (i % 4) * 256, y = Math.floor(i / 4) * 192, kind = KINDS[Math.floor(i / 4)], [low, high] = sky[(i + Math.floor(i / 4)) % 4];
        g.save(); g.beginPath(); g.rect(x, y, 256, 192); g.clip();
        if (kind === 'room') { const e = video.empty!, zoom = [1, 1.5, 1.25, 1.9][i % 4], w = e.width / zoom, h = e.height / zoom, flip = i % 2 ? -1 : 1; g.translate(x + 128, y + 96); g.scale(flip, 1); g.filter = 'brightness(1.5)'; g.drawImage(e, (e.width - w) * 0.42, (e.height - h) * 0.4, w, h, -135, -96, 270, 192); } else {
          const back = g.createLinearGradient(0, y, 0, y + 192); back.addColorStop(0, low); back.addColorStop(1, high); g.fillStyle = back; g.fillRect(x, y, 256, 192);
          g.fillStyle = low; g.beginPath(); g.ellipse(x + 60 + r() * 130, y + 196, 190, 46 + r() * 22, 0, 0, 7); g.fill();
          const size = 0.27 + 0.05 * r(); g.translate(x + 128, y + 116); g.scale(i % 2 ? -size : size, size); g.drawImage(tint(kind === 'dog' ? dog : cat, kind === 'dog' ? '#5b3218' : '#f0a23c'), -500, -256);
          if (kind === 'cat') { g.fillStyle = 'rgba(70,30,8,.85)'; for (let k = 0; k < 26; k++) { g.beginPath(); g.arc(-200 + r() * 400, -40 + r() * 84, 10 + r() * 7, 0, 7); g.fill(); } }
        }
        g.restore(); g.strokeStyle = '#f7efda'; g.lineWidth = 12; g.strokeRect(x + 6, y + 6, 244, 180);
      }
    });
  }
  private picture(count: number): THREE.InstancedMesh {
    const g = new THREE.PlaneGeometry(1, 0.75);
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(count), 1)); g.setAttribute('aNear', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: this.wallU, side: THREE.DoubleSide,
      vertexShader: 'attribute float aTile, aNear; varying vec2 v; varying float vTile, vNear, vR, vY; void main() { v = uv; vTile = aTile; vNear = aNear; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vR = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9, 78.2, 31.7))) * 43758.5); vY = abs(w.y); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas; uniform vec3 uLit; uniform float uTime; varying vec2 v; varying float vTile, vNear, vR, vY;
        void main() {
          float t = floor(vTile + 0.5), row = floor(t / 4.0), lit = row < 0.5 ? uLit.x : row < 1.5 ? uLit.y : uLit.z;
          vec3 c = texture2D(uAtlas, (vec2(mod(t, 4.0), 2.0 - row) + v) / vec2(4.0, 3.0)).rgb;
          float blink = 0.6 + 0.4 * sin(uTime * (0.7 + vR) + vR * 60.0), wall = (0.045 + 0.34 * step(0.90, fract(vR * 91.7)) * blink + 0.62 * lit * (0.55 + 0.45 * blink)) * smoothstep(0.4, 5.0, vY);
          gl_FragColor = vec4(c * mix(wall, 0.42 + 0.42 * lit, vNear), 1.0);${OUT}`,
    }), count);
    m.frustumCulled = false;
    return m;
  }
  /** The wall that it learns from, the three piles in front of it, and the cards that fly into the machine. */
  private pictures(): THREE.InstancedMesh {
    const r = dice(4), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1), low = this.c.low, wide = low ? 62 : 92, high = low ? 13 : 20, wall = this.picture(wide * high + 27);
    const tile = wall.geometry.attributes.aTile as THREE.BufferAttribute, near = wall.geometry.attributes.aNear as THREE.BufferAttribute;
    let n = 0;
    const put = (at: THREE.Vector3, turn: number, tilt: number, size: number, t: number, close: number) => { wall.setMatrixAt(n, M.compose(at, q.setFromEuler(e.set(tilt, turn, tilt * 0.6)), one.clone().multiplyScalar(size))); tile.setX(n, t); near.setX(n, close); n++; };
    for (let y = 0; y < high; y++) for (let k = 0; k < wide; k++) { const a = (k / (wide - 1) - 0.5) * 2.55 + (y % 2) * 0.012, R = 31 + r() * 0.8; put(V(4 + Math.sin(a) * R, -0.2 + y * (low ? 1.35 : 0.98), 9 - Math.cos(a) * R), -a, 0, low ? 1.15 : 0.86, Math.floor(r() * 12), 0); }
    KINDS.forEach((kind, row) => { for (let k = 0; k < 9; k++) { const up = k % 3; put(V(SHELF[kind].x + (up - 1) * 0.78 + (r() - 0.5) * 0.1, 1.05 + Math.floor(k / 3) * 0.72, -2.5 - Math.abs(up - 1) * -0.18 + r() * 0.05), -(up - 1) * 0.35, (r() - 0.5) * 0.09, 0.76, row * 4 + ((k + row) % 4), 1); } });
    this.scene.add(wall);
    if (!low) { const m = new THREE.InstancedMesh(wall.geometry, wall.material, wall.count); m.instanceMatrix = wall.instanceMatrix; m.frustumCulled = false; m.scale.y = -1; this.scene.add(m); }
    const cards = this.picture(48); (cards.geometry.attributes.aNear.array as Float32Array).fill(1); cards.renderOrder = 3; this.scene.add(cards);
    return cards;
  }

  private build(): void {
    const solid = new THREE.Group(), paint = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.38, emissive: color, emissiveIntensity: 0.06, ...o });
    const cream = paint('#f3e4c4'), brass = paint('#e8b04a', { metalness: 0.5, emissiveIntensity: 0.16 }), teal = paint('#1f7f78', { emissiveIntensity: 0.18 }), dark = paint('#0d2e36');
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const k = new THREE.Mesh(g, m); k.position.set(x, y, z); solid.add(k); return k; };
    const light = (color: THREE.Color, o: Partial<THREE.MeshBasicMaterialParameters> = {}) => new THREE.MeshBasicMaterial({ color, ...o });
    const tag = (text: string, at: THREE.Vector3, kind: Kind | 'ring' | 'screen') => { const s = nameTag(text, '#fff3dcf2', '#0f4a55', 0.6); s.position.copy(at); s.material.opacity = 0; this.scene.add(s); this.tags.push({ s, kind }); };

    for (const k of KINDS) { add(new THREE.CylinderGeometry(1.35, 1.5, 0.5, 48), dark, SHELF[k].x, 0.25, -2.4); add(new THREE.TorusGeometry(1.37, 0.03, 8, 64).rotateX(Math.PI / 2), brass, SHELF[k].x, 0.5, -2.4); tag(SHELF[k].name, V(SHELF[k].x, 3.35, -2.4), k); }
    // the machine: a drum with a funnel on top, two windows for the two sets, a glass mouth on the right
    add(new THREE.CylinderGeometry(1.1, 1.1, 2.5, 48).rotateZ(Math.PI / 2), cream, INTAKE.x, INTAKE.y, INTAKE.z);
    for (const x of [-1.05, 0, 1.05]) add(new THREE.TorusGeometry(1.11, 0.075, 12, 60).rotateY(Math.PI / 2), brass, INTAKE.x + x, INTAKE.y, INTAKE.z);
    add(new THREE.CylinderGeometry(1.05, 0.4, 0.85, 40, 1, true), paint('#1f7f78', { side: THREE.DoubleSide, emissiveIntensity: 0.18 }), INTAKE.x, INTAKE.y + 1.42, INTAKE.z); add(new THREE.TorusGeometry(1.05, 0.05, 10, 60).rotateX(Math.PI / 2), brass, INTAKE.x, INTAKE.y + 1.85, INTAKE.z);
    add(new THREE.CylinderGeometry(1.0, 1.25, 0.66, 48), teal, INTAKE.x, 0.33, INTAKE.z);
    add(new THREE.SphereGeometry(0.86, 36, 20, 0, Math.PI * 2, 0, 1.4).rotateZ(-Math.PI / 2), paint('#2f9fd0', { emissive: '#0d86c8', emissiveIntensity: 0.55, roughness: 0.06 }), INTAKE.x + 1.1, INTAKE.y, INTAKE.z);
    for (const x of [-0.52, 0.52]) add(new THREE.BoxGeometry(0.9, 0.7, 0.12), dark, INTAKE.x + x, INTAKE.y, INTAKE.z + 1.08);
    const order = board(1000, 250, (g) => { g.fillStyle = '#0f4a55'; g.beginPath(); g.roundRect(0, 0, 1000, 250, 34); g.fill(); g.strokeStyle = '#e8b04a'; g.lineWidth = 10; g.stroke(); write(g, 46, 'The order', 500, 74, '#ffd98a'); write(g, 62, 'A leopard walks in a', 500, 145, '#fff3dc'); write(g, 62, 'school corridor.', 500, 214, '#fff3dc'); });
    add(new THREE.PlaneGeometry(3.5, 0.875), light(new THREE.Color(0.92, 0.92, 0.92), { map: order, transparent: true }), INTAKE.x, INTAKE.y + 2.75, INTAKE.z);

    RINGS.forEach((k, i) => {
      const color = GLOW[i], ring = new THREE.Mesh(new THREE.TorusGeometry(k.r, 0.045 + 0.006 * i, 12, 96), light(color.clone().multiplyScalar(1.3)));
      ring.position.set(k.x, k.y, k.z); ring.rotation.y = TURN; this.rings.push(ring); solid.add(ring);
      add(new THREE.CylinderGeometry(k.r * 0.86, k.r * 0.95, 0.4, 56), paint(STAND[i], { emissiveIntensity: 0.32 }), k.x, 0.2, k.z);
      tag(String(i + 1), V(k.x, k.y + k.r + 0.42, k.z), 'ring');
    });
    add(new THREE.CylinderGeometry(2.7, 2.95, 0.5, 72), paint('#2a1a12', { emissive: '#ff8a2e', emissiveIntensity: 0.05 }), STAGE.x, 0.25, STAGE.z); add(new THREE.TorusGeometry(2.72, 0.035, 8, 90).rotateX(Math.PI / 2), brass, STAGE.x, 0.5, STAGE.z);

    const old = new THREE.CanvasTexture(video.still!); old.colorSpace = THREE.SRGBColorSpace;
    [old, this.target.texture].forEach((map, i) => {
      const x = STAGE.x + (i ? 2.75 : -2.75), s = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 2.95), light(new THREE.Color(0, 0, 0), { map }));
      add(new THREE.BoxGeometry(5.05, 3.3, 0.1), brass, x, 4.6, -4.68); add(new THREE.BoxGeometry(4.93, 3.18, 0.16), dark, x, 4.6, -4.62); s.position.set(x, 4.6, -4.52); this.scene.add(s); this.screens.push(s);
      tag(i ? 'From this machine' : 'On the phones', V(x, 2.72, -4.3), 'screen');
    });
    for (const k of SIGNS) { const s = signBoard(k.text); s.position.copy(k.at); this.scene.add(s); this.signs.push(s); }
    this.scene.add(solid);
    if (!this.c.low) { const m = solid.clone(); m.scale.y = -1; this.scene.add(m); }

    // the round hall behind the pictures: deep blue, warm behind the stage
    const back = new THREE.Mesh(new THREE.CylinderGeometry(33.5, 33.5, 60, 72, 1, true), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
      fragmentShader: 'varying vec3 w; void main() { float y = abs(w.y), a = length(vec2(w.x - 24.0, y - 5.0)), b = length(vec2(w.x + 4.0, y - 7.0)); gl_FragColor = vec4(vec3(0.003, 0.014, 0.022) + vec3(0.006, 0.045, 0.075) * smoothstep(0.0, 11.0, y) + vec3(0.05, 0.017, 0.012) * exp(-a * a * 0.012) + vec3(0.004, 0.040, 0.055) * exp(-b * b * 0.006), 1.0);' + OUT,
    }));
    back.position.set(4, 0, 9); back.renderOrder = -3; this.scene.add(back);

    // dark glass, with rings of light round the stage and the machine
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(150, 90).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, vertexShader: 'varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
      fragmentShader: `varying vec3 w; float ring(vec2 c) { float r = length(w.xz - c); return smoothstep(0.045, 0.0, abs(fract(r * 0.42) - 0.5) * 0.45) * 0.11 * exp(-r * 0.16); }
        void main() { gl_FragColor = vec4(vec3(0.002, 0.010, 0.014) + vec3(0.05, 0.5, 0.5) * (ring(vec2(${STAGE.x.toFixed(1)}, ${STAGE.z.toFixed(1)})) + ring(vec2(${INTAKE.x.toFixed(1)}, ${INTAKE.z.toFixed(1)}))), ${this.c.low ? '1.0' : '0.80'});${OUT}`,
    }));
    floor.position.y = 0.002; floor.renderOrder = -1; this.scene.add(floor);
  }

  /* ---------------------------------------------------------------- the job */

  begin(pos: THREE.Vector3, aim: THREE.Vector3): void { pos.set(HALL.x0 + 1, this.height(HALL.x0), 2); aim.set(pos.x + 4, 1.6, 0); }
  /** The search light looks straight ahead. */
  shine(pos: THREE.Vector3, yaw: number, to: THREE.Vector3): void { to.set(pos.x + Math.sin(yaw) * 4, pos.y - 0.5, pos.z + Math.cos(yaw) * 4); }
  enter(wrong: number, order: string): void {
    this.wrongs = wrong; this.order = order; this.hud(); this.c.show({ line: order, hall: true });
    this.c.say('info', 'This wall is full of pictures: a machine like this learns from them. Load two sets, start it, and see what it can make.');
  }
  private hud(): void { this.c.show({ loads: this.loads.map((k) => SHELF[k].short), rings: this.rung, running: this.phase === 'clean', wrong: this.wrongs }); }
  /** The new video is on, and the eye looks at the whole stage. */
  private get staged(): boolean { return this.phase === 'show' || this.phase === 'say' || this.phase === 'party'; }
  private get cloud(): Cloud[] { return this.clouds[this.loads.includes('cat') ? 'cat' : 'dog']; }
  /** The student has said the right thing: the clock may stop. */
  get over(): boolean { return this.phase === 'party'; }
  /** How high the drone flies here: through the middle of the rings. */
  height(x: number): number {
    if (this.staged) return 1.85; // low, before the stage
    const line = [[-3, 2.2], ...RINGS.map((k) => [k.x, k.y]), [STAGE.x, 2.5]], i = line.findIndex((k) => x < k[0]);
    if (i <= 0) return i ? 2.5 : 2.2;
    return lerp(line[i - 1][1], line[i][1], (x - line[i - 1][0]) / (line[i][0] - line[i - 1][0]));
  }
  /** The student flies on. */
  moved(): void { if (this.intro < 2.6) this.intro = 0; }
  /** How high the drone stands beside a thing, so that it hides nothing. */
  get above(): number { return typeof this.near === 'number' ? 1.35 : this.near === 'start' ? 2.0 : 1.5; }
  private at(n: Near): THREE.Vector3 | null { return n === null ? null : n === 'start' ? INTAKE : typeof n === 'number' ? SIGNS[n].at : V(SHELF[n].x, 1.9, -2.4); }
  get focus(): THREE.Vector3 | null { return this.at(this.near); }
  private find(p: THREE.Vector3): Near {
    const list: Near[] = this.phase === 'load' ? [...KINDS, 'start'] : this.phase === 'say' ? [0, 1] : [];
    let best: Near = null, d = 2.9;
    for (const n of list) { const a = this.at(n)!, k = Math.hypot(a.x - p.x, (a.z - p.z) * 0.6); if (k < d) { d = k; best = n; } }
    return best;
  }
  /** The arrow comes only after a while: to a pile not loaded, the machine, the next ring. It never tells which pictures or which sign. */
  goal(p: THREE.Vector3): THREE.Vector3 | null {
    if (this.near !== null || this.idle < 9) return null;
    if (this.phase === 'load') return this.loads.length > 1 ? INTAKE : KINDS.filter((k) => !this.loads.includes(k)).map((k) => this.at(k)!).sort((a, b) => a.distanceTo(p) - b.distanceTo(p))[0];
    const k = RINGS[this.rung]; return this.phase === 'clean' && k ? V(k.x, k.y + 0.7, k.z) : null;
  }
  prompt(): { text: string; at: THREE.Vector3 } | null {
    const n = this.near, at = this.focus;
    if (this.gate !== null) { const k = RINGS[this.gate]; return { text: `Pull the dots through ring ${this.gate + 1}`, at: V(k.x, k.y - k.r * 0.5, k.z) }; }
    if (n === null || !at) return null;
    if (n === 'start') return { text: this.loads.length > 1 ? 'Start the machine' : 'It needs two sets of pictures', at };
    if (typeof n === 'number') return n === 0 && this.tried ? null : { text: 'This is what it shows', at };
    return this.loads.includes(n) ? null : { text: this.loads.length > 1 ? 'Two sets are in. Take one out (X)' : SHELF[n].load, at };
  }
  act(): void {
    const n = this.near;
    if (this.phase === 'clean') {
      if (this.path.length) return;
      if (this.gate !== null) { this.pull(this.gate); return; }
      this.c.sound.bump(); if (this.blur <= 0) this.toRing('info', `Fly closer to ring ${this.rung + 1}, then press Space.`);
      return;
    }
    if (n === null) return;
    this.idle = 0;
    if (n === 'start') { if (this.loads.length > 1) this.start(); else this.c.sound.bump(); return; }
    if (typeof n === 'number') { this.choose(n); return; }
    if (this.loads.includes(n)) return;
    if (this.loads.length > 1) { this.c.sound.bump(); return; }
    this.loads.push(n); this.c.sound.grab(this.loads.length - 1); this.c.burst(this.at(n)!, '#8ff5e4', 16, 3);
    const r = dice(this.frame), tile = this.cards.geometry.attributes.aTile as THREE.BufferAttribute, first = this.loads.length === 1 ? 2 : 25;
    for (let i = 0; i < 23; i++) { this.flying[first + i] = { from: i < 9 ? V(SHELF[n].x + (r() - 0.5) * 2, 1 + r() * 1.6, -2.3) : V(SHELF[n].x - 6 + r() * 14, 3 + r() * 8, -19), at: this.time + r() * 0.8 }; tile.setX(first + i, KINDS.indexOf(n) * 4 + (i % 4)); }
    tile.setX(this.loads.length - 1, KINDS.indexOf(n) * 4); tile.needsUpdate = true;
    this.hud();
    if (this.loads.length === 1) this.c.say('info', 'These pictures are its training data: the examples in which it finds patterns. It has room for one more set.', 'trainingData');
    else this.c.say('info', 'Two sets are in. Does that fit the order? Then start the machine.');
  }
  /** X: takes the last set out again. */
  drop(): void { if (this.phase !== 'load' || !this.loads.length) return; this.loads.pop(); this.c.sound.bump(); this.hud(); }

  private start(): void {
    this.phase = 'clean'; this.c.show({ line: LINES.clean }); this.rung = 0; this.near = null; this.t = 0; this.blur = 0; this.past = -1;
    const a = this.cloud[0]; a.points.position.set(INTAKE.x + 1.6, 1.2, INTAKE.z); a.points.scale.setScalar(0.2); a.u.uGone.value = 1; a.u.uWarm.value = 0; a.u.uDull.value = 0; a.u.uAlpha.value = 0;
    this.c.sound.go(); this.c.burst(V(INTAKE.x + 1.8, INTAKE.y, INTAKE.z), '#58d8ff', 40, 4); this.hud();
    this.c.say('info', 'It starts with noise: only loose dots. Each ring cleans them a little. Begin at ring 1.');
  }
  /** Space at a ring: the drone flies through it by itself, from the front, and the dots follow. */
  private pull(i: number): void {
    const k = RINGS[i], p = this.was, dx = p.x - k.x, dz = p.z - k.z, across = dx * NORMAL.z - dz * NORMAL.x, out = (across < 0 ? -1 : 1) * (k.r + 0.9);
    this.idle = 0; this.gate = null; this.c.sound.dash();
    this.path = [
      // it stands behind the ring: first round its edge
      ...(dx * NORMAL.x + dz * NORMAL.z > -0.3 ? [V(k.x + NORMAL.z * out, 0, k.z - NORMAL.x * out)] : []),
      V(k.x - NORMAL.x * 1.3, 0, k.z - NORMAL.z * 1.3), V(k.x, 0, k.z), V(k.x + 2.1, 0, k.z + 0.7),
    ].map((a) => a.setZ(clamp(a.z, HALL.front, HALL.back)));
  }
  /** While the drone flies through a ring by itself: sets its speed; false = the student flies. */
  lead(pos: THREE.Vector3, vel: THREE.Vector3, dt: number): boolean {
    if (this.phase !== 'clean') this.path = [];
    while (this.path.length && Math.hypot(this.path[0].x - pos.x, this.path[0].z - pos.z) < 0.45) this.path.shift();
    const to = this.path[0]; if (!to) return false;
    const dx = to.x - pos.x, dz = to.z - pos.z, d = Math.hypot(dx, dz), v = Math.min(8, damp(Math.hypot(vel.x, vel.z), 6.5, 6, dt));
    vel.set((dx / d) * v, 0, (dz / d) * v); return true;
  }
  private toRing(tone: 'info' | 'wrong', text: string): void { this.hint = true; this.c.say(tone, text); }
  /** The drone has flown through ring i. */
  private through(i: number): void {
    if (i < this.rung || (this.blur > 0 && i !== this.rung)) return;
    this.idle = 0; this.flash[i] = 1;
    if (i > this.rung) {
      this.wrongs += 1; this.blur = 3.4; this.c.sound.wrong(); this.c.burst(V(RINGS[i].x, RINGS[i].y, RINGS[i].z), '#ff5a62', 22, 4); this.hud();
      this.toRing('wrong', `Only a blur is left. This machine cleans in small steps, and you missed ring ${this.rung + 1}. Go back to it.`);
      return;
    }
    if (this.hint) { this.hint = false; this.c.show({ note: null }); }
    this.rung += 1; this.blur = 0; this.c.sound.give(i); this.c.burst(V(RINGS[i].x, RINGS[i].y, RINGS[i].z), i < 2 ? '#58d8ff' : '#ffd08a', 24, 4); this.hud();
    if (i === 1) this.c.say('info', 'Look: a shape begins. In each step it keeps what fits the patterns in its pictures.');
    if (i === 4) this.finish();
  }
  private finish(): void {
    this.phase = 'show'; this.c.show({ line: LINES.show }); this.t = 0; this.gate = null; this.c.sound.step(); this.show(true); this.hud();
    const cat = this.loads.includes('cat'), room = this.loads.includes('room');
    if (cat && room) { this.c.say('good', 'There it walks, and no leopard was ever here. The machine learned patterns from many pictures, and made a new one from them.', 'newImages'); return; }
    this.wrongs += 1; this.c.sound.wrong(); this.hud();
    if (!cat) this.c.say('wrong', 'A dog! The order was a leopard, but this machine never saw one. It knows only what you feed it.', 'feedLearns');
    else this.c.say('wrong', 'A leopard in the dark. This machine never saw a school corridor, so it cannot make one. It knows only what you feed it.', 'feedLearns');
  }
  private choose(i: number): void {
    if (this.phase !== 'say' || (i === 0 && this.tried)) return;
    if (!SIGNS[i].right) {
      this.tried = true; this.wrongs += 1; this.c.sound.wrong(); this.c.burst(SIGNS[i].at, '#ff5a62', 24, 4); this.hud();
      this.c.say('wrong', 'Not so fast. You have shown that a machine can do it. You have not shown who made this video, or with which machine.'); return;
    }
    this.phase = 'party'; this.t = 0; this.near = null; this.c.sound.win(); this.c.burst(SIGNS[i].at, '#8ff5e4', 40, 5);
    this.c.say('good', 'Yes, that is what we know: a video like this needs no leopard at all. Who made it, we cannot say. A good detective says only what the clues show.');
  }
  private show(on: boolean): void { for (const s of this.screens) s.userData.on = on; }

  update(dt: number, time: number, pos: THREE.Vector3, eye: THREE.Vector3, tag: number, playing: boolean): void {
    this.time = time; this.t += dt; this.frame += 1; this.intro = Math.max(0, this.intro - dt); this.wallU.uTime.value = time;
    this.near = playing ? this.find(pos) : this.phase === 'party' ? null : this.near;
    if (playing && this.near === null) this.idle += dt;
    if (this.phase === 'clean') {
      RINGS.forEach((k, i) => {
        const side = (p: THREE.Vector3) => (p.x - k.x) * NORMAL.x + (p.z - k.z) * NORMAL.z, a = side(this.was), b = side(pos);
        if (a < 0 && b >= 0 && Math.abs((pos.x - k.x) * NORMAL.z - (pos.z - k.z) * NORMAL.x) < k.r && Math.abs(b - a) < 3) this.through(i);
      });
      // the nearest ring that is not done yet: also a wrong one, further on
      let reach = 2.9; this.gate = null;
      if (playing && !this.path.length && this.phase === 'clean') RINGS.forEach((k, i) => { const d = Math.hypot(k.x - pos.x, k.z - pos.z); if (i >= this.rung && d < reach) { reach = d; this.gate = i; } });
      if (this.blur > 0 && this.gate !== this.rung) this.gate = null;
      const next = RINGS[this.rung];
      if (next && !this.path.length && this.blur <= 0 && this.past !== this.rung && pos.x > next.x + 2.2) { this.past = this.rung; this.idle = 9; this.toRing('info', `You flew past ring ${this.rung + 1}. Go back to it and press Space.`); }
    } else this.gate = null;
    // from the last ring to the middle, before the stage: as far from one sign as from the other
    if (this.phase === 'show') { pos.x = damp(pos.x, STAGE.x, 1.5, dt); pos.z = damp(pos.z, 3.0, 1.5, dt); }
    this.was.copy(pos);
    if (this.phase === 'show' && this.t > 7) {
      if (this.loads.includes('cat') && this.loads.includes('room')) { this.phase = 'say'; this.c.show({ line: LINES.say }); this.idle = 0; this.c.say('info', 'Now compare the two videos. Both have a wrong clock and a wrong shadow. What does your test show? Fly to a sign.', 'lookParts'); }
      else { this.phase = 'load'; this.loads = []; this.rung = 0; this.idle = 0; this.show(false); this.hud(); this.c.show({ line: this.order }); this.c.say('info', 'The machine is empty again. Read the order: which pictures does it need?'); }
    }
    if (this.phase === 'party' && this.t > 9.5) { this.t = -1e9; this.c.done(); }
    this.moveCloud(dt, time, pos); this.moveCards(time); this.lights(dt, time, eye, tag);
    // the new video, ten pictures a second
    if (this.screens[1].userData.on && this.frame % 3 === 0) {
      const own = (this.loads.includes('cat') ? this.c.leopard : this.dog).u; own.uStep.value = time * 0.55;
      this.c.school.make(this.c.renderer, this.target, this.loads.includes('cat') ? null : this.dog, this.loads.includes('room'), this.c.leopard.u.uHigh);
    }
  }

  private moveCloud(dt: number, time: number, pos: THREE.Vector3): void {
    const running = this.phase !== 'load', list = this.cloud, lead = list[0], stage = this.staged, gone = this.phase === 'party' ? clamp((this.t - 1.6) / 3.2, 0, 1) : 0;
    this.blur = Math.max(0, this.blur - dt);
    const left = this.rung ? RINGS[this.rung - 1].left : 1, size = stage ? 0.98 : lerp(0.40, 0.74, this.rung / 5), p = lead.points;
    for (const k of [...this.clouds.cat, ...this.clouds.dog]) if (!list.includes(k)) { k.u.uAlpha.value = 0; k.points.visible = false; }
    if (stage) { p.position.x = damp(p.position.x, STAGE.x, 1.5, dt); p.position.y = damp(p.position.y, STAGE.y, 1.5, dt); p.position.z = damp(p.position.z, STAGE.z, 1.5, dt); } else if (running) {
      // it waits at the machine's mouth until the drone comes past, and it never hangs back in front of a ring that is done
      const x = Math.max(INTAKE.x + 2.3, pos.x - 1.1 - size * 1.8, this.rung ? RINGS[this.rung - 1].x + 0.9 + size * 1.3 : 0); p.position.x = damp(p.position.x, x, 4.5, dt); p.position.z = damp(p.position.z, pos.z, 4.5, dt); p.position.y = damp(p.position.y, Math.max(0.12, this.height(p.position.x) - 1.05 * size), 5, dt);
    }
    p.scale.setScalar(damp(p.scale.x, size, 2.2, dt)); p.rotation.y = damp(p.rotation.y, stage ? -0.28 : 0, 2, dt);
    lead.u.uGone.value = gone > 0 ? Math.max(lead.u.uGone.value, gone) : damp(lead.u.uGone.value, left, 2.4, dt); lead.u.uDull.value = damp(lead.u.uDull.value, this.blur > 0 ? 1 : 0, 3, dt);
    lead.u.uWarm.value = damp(lead.u.uWarm.value, this.rung / 5, 2.4, dt); lead.u.uStep.value += dt * (stage ? 0.62 : 0.45);
    lead.u.uAlpha.value = damp(lead.u.uAlpha.value, !running ? 0 : gone > 0 ? 0.62 * (1 - gone) : lerp(0.26, 0.55, (this.rung / 5) ** 0.8) * (this.loads.includes('cat') ? 1 : 1.35), 2.5, dt);
    for (const k of list) { k.u.uTime.value = time; k.points.visible = k.u.uAlpha.value > 0.01; }
    // what each ring has made stays in it, once the moving cloud is away: from noise to shape, side by side
    RINGS.forEach((k, i) => {
      const c = list[i + 1], s = k.r * 0.40; c.points.position.set(k.x, k.y - 1.05 * s, k.z); c.points.scale.setScalar(s); c.u.uSize.value = 0.05; c.u.uGone.value = k.left; c.u.uWarm.value = k.warm; c.u.uStep.value = 0.12 + i * 0.08;
      const far = clamp((Math.abs(p.position.x - k.x) - 2.1) / 1.5, 0, 1); c.u.uAlpha.value = damp(c.u.uAlpha.value, running && i < this.rung && !gone ? (stage ? 0.2 : 0.62) * far : 0, 3, dt); c.points.visible = c.u.uAlpha.value > 0.01;
    });
  }
  private readonly M = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly e = new THREE.Euler(); private readonly p = V(0, 0, 0); private readonly s = V(0, 0, 0);
  private moveCards(time: number): void {
    const set = (i: number, size: number) => this.cards.setMatrixAt(i, this.M.compose(this.p, this.q.setFromEuler(this.e), this.s.setScalar(size)));
    // two windows of the machine show what is in it
    for (const i of [0, 1]) { this.e.set(0, 0, 0); this.p.set(INTAKE.x + (i ? 0.52 : -0.52), INTAKE.y, INTAKE.z + 1.15); set(i, i < this.loads.length ? 0.76 : 0); }
    for (let i = 2; i < 48; i++) {
      const f = this.flying[i], k = f ? clamp((time - f.at) / 1.25, 0, 1) : 1, on = f && time > f.at && k < 1;
      if (on) { this.p.copy(f.from).lerp(this.s.set(INTAKE.x, INTAKE.y + 1.6, INTAKE.z), k * k * (3 - 2 * k)); this.p.y += Math.sin(k * Math.PI) * 2.6; this.e.set(k * 2, k * 3 + i, 0); }
      set(i, on ? 0.72 * (1 - k * 0.6) : 0);
    }
    this.cards.instanceMatrix.needsUpdate = true;
  }
  private lights(dt: number, time: number, eye: THREE.Vector3, tag: number): void {
    const lit = this.wallU.uLit.value; KINDS.forEach((k, i) => lit.setComponent(i, damp(lit.getComponent(i), this.near === k ? 1 : !this.loads.includes(k) ? 0 : this.phase === 'load' ? 0.6 : 0.26, 4, dt)));
    this.rings.forEach((r, i) => {
      this.flash[i] = Math.max(0, this.flash[i] - dt * 0.9); const done = this.phase !== 'load' && i < this.rung, on = this.staged ? 0.22 : this.phase === 'load' ? 0.5 : done ? 1.5 : 0.95 + 0.12 * Math.sin(time * 2 + i);
      r.material.color.copy(GLOW[i]); if (this.blur > 2.2 && i >= this.rung) r.material.color.lerp(HOT, 0.8); r.material.color.multiplyScalar(on + 2 * this.flash[i]);
    });
    for (const { s, kind } of this.tags) {
      const on = kind === 'screen' ? this.staged : kind === 'ring' ? this.phase === 'clean' || this.phase === 'load' : this.phase === 'load' && this.near !== kind;
      s.material.opacity = damp(s.material.opacity, on ? 1 : 0, 5, dt); s.visible = s.material.opacity > 0.02; sizeTag(s, eye, tag);
    }
    this.screens.forEach((s, i) => { const k = s.material.color.r, to = s.userData.on ? (i ? 1.15 : 1.35) : 0; s.material.color.setScalar(damp(k, to, 2.5, dt)); });
    this.signs.forEach((s, i) => lightSign(s, this.phase === 'say' || (this.phase === 'party' && i === 1 && this.t < 7), this.near === i, i === 0 && this.tried, this.phase === 'party', dt));
  }

  /** Where the eye goes: beside the drone, closer at the piles and the machine, and before the whole stage at the end. */
  camera(pos: THREE.Vector3, wide: number, eye: THREE.Vector3, look: THREE.Vector3): void {
    this.view(pos, wide, eye, look);
    if (wide > 1.8) look.y -= 0.135 * (eye.z - look.z); // an upright phone: the words are below, so the picture goes up
  }
  private view(pos: THREE.Vector3, wide: number, eye: THREE.Vector3, look: THREE.Vector3): void {
    if (this.staged) { const x = STAGE.x + clamp(pos.x - STAGE.x, -5, 5) * (wide > 1.3 ? 0.8 : 0.22); eye.set(x, 4.5, STAGE.z + 14 * Math.min(wide, 1.75)); look.set(x, 3.6, STAGE.z); return; }
    if (this.intro > 0) { eye.set(INTAKE.x - 0.6, 4.4, INTAKE.z + 8.6 * Math.min(wide, 2)); look.set(INTAKE.x - 0.6, 4.0, INTAKE.z); return; }
    const at = this.focus, x = clamp(at ? (at.x * 2 + pos.x) / 3 : pos.x + 0.8, HALL.x0 + 2, HALL.x1 - 3), h = this.height(pos.x), d = (at ? 7.8 : 9.4) * wide;
    eye.set(x, h + 2.0, d + pos.z * 0.35); look.set(x, h + (at ? 0.75 : 0.55), -3);
  }
  dispose(): void { this.target.dispose(); this.wallU.uAtlas.value?.dispose(); }
}
