// The AI Detective, job 3: ask two real sources (NCERT's Check 3, Compare). Six places in the town have something to say. At each one
// the student listens, asks "How do you know?" and may take its word on board (two at most). Two dark lamps at the school gate each
// need the word of a place that looked for itself. A place that only copied leads back, by a red thread, to the same video. The most
// certain voice is a trap: the AI helper names a report that was never written. Places only, no people (owner's rule).
import * as THREE from 'three';
import type { AnyFact, DetectiveHud } from '@/lib/detective-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { playVideo, threads } from './follow';
import { SCHOOL, lights, u, type Site, type Town } from './town';

type PlaceId = 'guard' | 'forest' | 'screen' | 'stall' | 'web' | 'ai';
interface Place {
  id: PlaceId; x: number; z: number; /** the height that the drone comes down to */ up: number;
  name: string; short: string; who: string; words: string; how: string;
  /** where it has the story from; null = it looked for itself */ from: PlaceId | 'video' | null;
}
export const PLACES: Place[] = [
  { id: 'guard', x: 4.2, z: -8.9, up: 2.1, name: 'School guard’s hut', short: 'Guard', who: 'The school guard', from: null, words: 'No leopard came here tonight. I saw only our school dog.', how: 'I was here all evening. I walk through that corridor every hour.' },
  { id: 'forest', x: 21.1, z: -21, up: 2.5, name: 'Forest office', short: 'Forest', who: 'The forest office', from: null, words: 'There is no sign of a leopard at the school.', how: 'Our team went there tonight. We searched the ground and watched the road cameras. We wrote no report about a leopard.' },
  { id: 'screen', x: -7.6, z: -12.6, up: 3.3, name: 'News screen', short: 'News', who: 'The news screen', from: 'video', words: 'LEOPARD IN SCHOOL! Stay at home!', how: 'A viewer sent us the video. We showed it at once.' },
  { id: 'stall', x: -4.1, z: -4.2 * 2, up: 2.2, name: 'Tea stall', short: 'Tea', who: 'The tea stall', from: 'video', words: 'It is true. Everybody here knows it.', how: 'The video came in our phone group. All our customers have it too.' },
  { id: 'web', x: 19.6, z: -7.2, up: 3.3, name: 'Town web page', short: 'Web', who: 'The town web page', from: 'screen', words: 'Leopard in the school: CONFIRMED.', how: 'The news screen showed it, so we wrote it too.' },
  { id: 'ai', x: 4.7, z: -21, up: 2.3, name: 'AI helper', short: 'AI', who: 'The AI helper', from: 'web', words: 'Yes, a leopard was in the school. I am 100% sure.', how: 'My source is the report of the forest office.' },
];
const GATE = new THREE.Vector3(SCHOOL.x, 2.2, SCHOOL.z + 6.9), LAMPS = [-1.5, 1.5].map((x) => new THREE.Vector3(GATE.x + x, 2.52, GATE.z));
const REACH = 3.1, CARRY = 2, SEE = 6.5;

const stripes = (z: number, y: number, h: number, d: number) => Array.from({ length: 7 }, (_, i) => ({ x: (i - 3) * 0.31, y, z, w: 0.31, h, d, c: i % 2 ? '#fff0d2' : '#e0483a' }));
const BUILT: Record<PlaceId, Pick<Site, 'boxes' | 'cans' | 'trees'>> = {
  guard: { boxes: [{ x: 0, z: 0, w: 1.25, h: 1.5, d: 1.2, c: '#e8c290' }, { x: 0, z: 0, y: 1.5, w: 1.7, h: 0.12, d: 1.65, c: '#d2603f' }, { x: 0, z: 0, y: 1.62, w: 1.1, h: 0.16, d: 1.05, c: '#b94a30' }, { x: 1.05, z: 0.4, w: 0.55, h: 0.3, d: 0.26, c: '#8a5a34' }] },
  forest: {
    boxes: [
      { x: 0, z: 0, w: 2.5, h: 1.4, d: 1.8, c: '#8fbf86' }, { x: 0, z: 0, y: 1.4, w: 2.95, h: 0.14, d: 2.25, c: '#3f8a58' }, { x: 0, z: 0, y: 1.54, w: 2.1, h: 0.26, d: 1.5, c: '#367a4c' }, { x: 0, z: 0, y: 1.8, w: 1.2, h: 0.24, d: 0.8, c: '#2f6b43' },
      { x: 1.3, z: -0.8, w: 0.07, h: 3.9, d: 0.07, c: '#8a97a8' }, { x: 1.3, z: -0.8, y: 3.4, w: 0.6, h: 0.05, d: 0.05, c: '#8a97a8' }, { x: 0.45, z: 1.55, y: 0.1, w: 1.0, h: 0.28, d: 0.5, c: '#a8bf5f' }, { x: 0.32, z: 1.55, y: 0.38, w: 0.52, h: 0.26, d: 0.46, c: '#7f9a48' },
    ],
    trees: [[-1.7, 0.6, 0.9], [-1.55, -0.7, 1.1], [1.75, 0.3, 0.8], [-1.1, 1.35, 0.6], [1.8, -0.9, 1.0], [-0.2, -1.4, 0.9]].map(([x, z, s]) => ({ x, z, y: 0.5 + s * 0.4, w: s, h: s, d: s, c: '#4f9a5a' })),
  },
  screen: { boxes: [{ x: 0, z: 0, w: 2.1, h: 1.86, d: 1.6, c: '#8fb0b8' }, { x: 0, z: 0, y: 1.86, w: 2.25, h: 0.12, d: 1.75, c: '#8fb0b8' }, ...[-1, 1].map((s) => ({ x: s, z: 0.2, y: 1.9, w: 0.12, h: 0.6, d: 0.12, c: '#56657c' })), { x: 0, z: 0.2, y: 2.3, w: 3.12, h: 1.94, d: 0.16, c: '#1a2230' }] },
  stall: {
    boxes: [{ x: 0, z: 0.25, w: 1.75, h: 0.6, d: 0.6, c: '#c98550' }, ...[-0.92, 0.92].flatMap((x) => [-0.6, 0.62].map((z) => ({ x, z, w: 0.06, h: 1.62, d: 0.06, c: '#8a5a34' }))), ...stripes(0, 1.62, 0.07, 1.5), ...stripes(0.74, 1.44, 0.2, 0.04), { x: 0, z: 1.35, w: 1.4, h: 0.28, d: 0.26, c: '#8a5a34' }],
    cans: [{ x: 0.42, z: 0.25, y: 0.6, w: 0.32, h: 0.28, d: 0.32, c: '#c9ced6' }, { x: 0.42, z: 0.25, y: 0.88, w: 0.12, h: 0.08, d: 0.12, c: '#c9ced6' }, { x: -0.35, z: 0.3, y: 0.6, w: 0.14, h: 0.2, d: 0.14, c: '#e0a860' }, { x: -0.58, z: 0.3, y: 0.6, w: 0.14, h: 0.2, d: 0.14, c: '#e0a860' }],
  },
  web: { boxes: [{ x: 0, z: 0, w: 2.0, h: 2.48, d: 1.7, c: '#d0a07a' }, { x: 0, z: 0, y: 2.48, w: 2.15, h: 0.12, d: 1.85, c: '#d0a07a' }, { x: 0, z: 0.3, y: 2.72, w: 2.36, h: 1.56, d: 0.12, c: '#1a2230' }] },
  ai: { boxes: [{ x: 0, z: 0, w: 1.5, h: 0.24, d: 1.5, c: '#5a6a9a' }, { x: 0, z: 0, y: 0.24, w: 1.05, h: 0.24, d: 1.05, c: '#6f7fb8' }], cans: [{ x: 0, z: 0, y: 0.48, w: 0.34, h: 0.82, d: 0.34, c: '#8f9cd0' }, { x: 0, z: 0, y: 1.3, w: 0.86, h: 0.1, d: 0.86, c: '#6f7fb8' }] },
};
/** What the town builds for this job: the six places, and a little square with two lamp posts before the school gate. */
export const SITES: Site[] = [
  ...PLACES.map((p) => ({ x: p.x, z: p.z, ...BUILT[p.id] })),
  { x: GATE.x, z: -4.4, boxes: [-1.5, 1.5].flatMap((x) => [{ x, z: GATE.z + 4.4, w: 0.36, h: 0.16, d: 0.36, c: '#8a97a8' }, { x, z: GATE.z + 4.4, w: 0.09, h: 2.3, d: 0.09, c: '#8a97a8' }]) },
];

interface AskContext {
  scene: THREE.Scene; town: Town; sound: Sound; /** the first phone, where the video started */ home: THREE.Vector3;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  show: (patch: Partial<DetectiveHud>) => void;
  done: () => void;
}
interface Spot { p: Place; at: THREE.Vector3; tag: THREE.Sprite; column: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; /** 0 = new, 1 = its words, 2 = how it knows */ heard: number; since: number; state: 'free' | 'carried' | 'copy' | 'real' }
const { clamp, damp } = THREE.MathUtils;

function sheet(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A name keeps the same size on the screen, near or far. */
export function sizeTag(s: THREE.Sprite, eye: THREE.Vector3, k: number): void { const wide = s.scale.x / s.scale.y, h = eye.distanceTo(s.position) * k; s.scale.set(h * wide, h, 1); }

export class SourcesJob {
  /** job 5: the message was not sure enough, and the calm streets turn red again */
  afraid = false;
  /** the job runs (and its lights and names are shown) */
  on = false;
  private readonly c: AskContext;
  private readonly spots: Spot[];
  private readonly globes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  private readonly glow: THREE.Points;
  private readonly bubbles: THREE.Sprite[];
  private readonly orb = new THREE.Group();
  /** The AI helper; job 5 calls it to the tower. */
  get helper(): THREE.Object3D { return this.orb; }
  /** the name of the phone where every thread begins */
  private readonly start: THREE.Sprite;
  private ticker: THREE.CanvasTexture;
  /** the news screen, its running line and the town web page; at the end they take their words back */
  private readonly panels: THREE.MeshBasicMaterial[] = [];
  private corrected = false;
  private readonly steam: THREE.Sprite[];
  private readonly lit = new Float32Array(18).fill(-1);
  private readonly lu = { uTime: u.uTime, uTold: u.uTold, uCalm: { value: 0 }, uSpread: { value: 1 }, uWide: { value: 2.3 }, uGain: { value: 1.5 }, uLit: { value: this.lit } };
  private near: Spot | 'gate' | null = null;
  private hold: Spot[] = [];
  private lamps = 0;
  private readonly shine = [0, 0];
  private flash = 0;
  /** seconds that the eye still rests on the two lamps, and then on what follows: the threads, or the calm streets */
  private rest = 0;
  private see = 0;
  private idle = 0;
  private hinted = false;
  private wrongs = 0;
  private party = -1;
  private time = 0;

  constructor(c: AskContext) {
    this.c = c;
    const glow = c.town.glow, add = <T extends THREE.Object3D>(o: T): T => { c.scene.add(o); return o; };
    this.spots = PLACES.map((p) => {
      const at = new THREE.Vector3(p.x, p.up, p.z), tag = add(nameTag(p.name, '#fff3dcf2', '#0f4a55', 0.82));
      tag.position.set(p.x, p.up + 1.75, p.z); tag.material.opacity = 0;
      // a soft pillar of light, the same for all: here somebody has something to say
      const column = add(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.15, 11, 24, 1, true).translate(0, 5.5, 0), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uOn: { value: 0 } },
        vertexShader: 'varying float vY, vS; void main() { vY = uv.y; vec4 m = modelViewMatrix * vec4(position, 1.0); vS = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz))); gl_Position = projectionMatrix * m; }',
        fragmentShader: 'uniform float uOn; varying float vY, vS; void main() { gl_FragColor = vec4(vec3(1.0, 0.72, 0.32) * uOn * 0.24 * pow(1.0 - vY, 1.6) * vS * vS, 1.0); }',
      })));
      column.position.set(p.x, 0, p.z); column.renderOrder = 4; column.visible = false;
      return { p, at, tag, column, heard: 0, since: 0, state: 'free' as const };
    });
    this.ticker = this.boards(add);

    // the AI helper: a ball of light with two rings, no face
    const light = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
    this.orb.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 4), light(0.55, 0.95, 2.1)));
    for (const [r, x] of [[0.62, 1.2], [0.78, 1.9]]) { const k = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 8, 56), light(1.3, 1.0, 2.4)); k.rotation.x = x; this.orb.add(k); }
    this.orb.position.set(this.spot('ai').at.x, 2.1, this.spot('ai').at.z); add(this.orb);
    this.steam = [0, 1, 2].map(() => { const s = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#cfe0ea', transparent: true, depthWrite: false }))); s.renderOrder = 4; return s; });

    this.globes = LAMPS.map((at) => { const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 16), light(0.03, 0.05, 0.08))); m.position.copy(at); return m; });
    const dim = () => new THREE.Color(0, 0, 0), stall = this.spot('stall').at, screen = this.spot('screen').at, web = this.spot('web').at, ai = this.orb.position, guard = this.spot('guard').at, forest = this.spot('forest').at;
    this.glow = add(lights([
      ...LAMPS.flatMap((l) => [{ x: l.x, y: l.y, z: l.z, size: 4.4, c: dim() }, { x: l.x, y: 0.15, z: l.z + 0.2, size: 6.5, c: dim() }]),
      { x: stall.x - 0.1, y: 1.35, z: stall.z + 0.3, size: 0.5, c: new THREE.Color(2.4, 1.7, 0.8) }, { x: stall.x - 0.1, y: 1.2, z: stall.z + 0.5, size: 3.2, c: new THREE.Color(0.55, 0.3, 0.1) },
      { x: screen.x, y: 3.2, z: screen.z + 0.6, size: 6, c: new THREE.Color(0.20, 0.05, 0.06) }, { x: web.x, y: 3.4, z: web.z + 0.6, size: 4.6, c: new THREE.Color(0.06, 0.15, 0.18) }, { x: ai.x, y: ai.y, z: ai.z, size: 4.2, c: new THREE.Color(0.14, 0.16, 0.5) },
      { x: guard.x, y: 1.25, z: guard.z + 0.75, size: 0.4, c: new THREE.Color(2.4, 1.7, 0.8) }, { x: guard.x, y: 1.1, z: guard.z + 0.9, size: 2.8, c: new THREE.Color(0.5, 0.28, 0.1) },
      { x: forest.x + 1.3, y: 3.95, z: forest.z - 0.8, size: 0.5, c: new THREE.Color(0.4, 2.0, 0.9) }, { x: forest.x, y: 1.0, z: forest.z + 1.2, size: 3.4, c: new THREE.Color(0.16, 0.36, 0.16) },
    ], glow));

    const word = sheet(128, 128, (g) => {
      g.fillStyle = '#fff3dc'; g.strokeStyle = '#d99a2b'; g.lineWidth = 8; g.beginPath(); g.roundRect(12, 14, 104, 74, 24); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(40, 84); g.lineTo(36, 114); g.lineTo(68, 86); g.fill(); g.stroke(); g.fillRect(38, 74, 30, 11);
      g.fillStyle = '#0f4a55'; for (const x of [42, 64, 86]) { g.beginPath(); g.arc(x, 51, 7, 0, 7); g.fill(); }
    });
    this.bubbles = [0, 1].map(() => { const s = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: word, transparent: true, depthWrite: false, toneMapped: false }))); s.visible = false; s.renderOrder = 16; return s; });

    this.start = add(nameTag('The same video', '#ffe3dcf4', '#8f1d24', 0.82)); this.start.position.copy(c.home).setY(c.home.y + 1.5); this.start.material.opacity = 0;

    // who has it from whom, back to the video: seen only when the student has trusted a copy
    const top = (id: PlaceId | 'video') => (id === 'video' ? c.home : this.spot(id).at.clone().setY(this.spot(id).at.y + 0.4));
    const net = add(threads(this.spots.flatMap((s, i) => (s.p.from ? [{ a: top(s.p.from), b: top(s.p.id), line: i, born: s.p.from === 'video' ? 0 : s.p.from === 'screen' ? 0.11 : 0.22 }] : [])), this.lu)); net.renderOrder = 6;
  }

  private spot(id: PlaceId): Spot { return this.spots.find((s) => s.p.id === id)!; }

  /** The big news screen with its running line, and the board of the town web page. */
  private boards(add: <T extends THREE.Object3D>(o: T) => T): THREE.CanvasTexture {
    const font = (g: CanvasRenderingContext2D, size: number, text: string, x: number, y: number, color: string) => { g.fillStyle = color; g.font = `700 ${size}px Georgia, serif`; g.fillText(text, x, y); };
    const plane = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, gain: number) => { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(gain, gain, gain) }))); m.position.set(x, y, z); this.panels.push(m.material); };
    const news = sheet(720, 376, (g) => { playVideo(g, 0, 0, 720, 376); g.fillStyle = '#c4202a'; g.fillRect(0, 22, 250, 62); font(g, 40, 'BREAKING', 20, 67, '#fff'); });
    const line = sheet(1400, 72, (g) => { g.fillStyle = '#c4202a'; g.fillRect(0, 0, 1400, 72); font(g, 46, 'LEOPARD IN SCHOOL!   •   STAY AT HOME!   •   SHARE THIS NOW!   •', 14, 52, '#fff'); });
    line.wrapS = THREE.RepeatWrapping; line.repeat.x = 0.55;
    const page = sheet(600, 390, (g) => {
      g.fillStyle = '#f4f1e6'; g.fillRect(0, 0, 600, 390); g.fillStyle = '#12636a'; g.fillRect(0, 0, 600, 70); font(g, 42, 'Town Today', 22, 50, '#fff3dc');
      font(g, 46, 'Leopard in school:', 22, 128, '#1f2a2a'); font(g, 46, 'CONFIRMED', 22, 180, '#b3261e'); playVideo(g, 300, 206, 278, 166);
      g.fillStyle = '#9aa7a2'; for (const [y, w] of [[214, 250], [242, 232], [270, 250], [298, 190], [326, 238]]) g.fillRect(22, y, w, 12);
    });
    const s = PLACES[2], w = PLACES[4];
    plane(news, 2.94, 1.5, s.x, 3.40, s.z + 0.29, 1.15); plane(line, 2.94, 0.28, s.x, 2.50, s.z + 0.29, 1.3); plane(page, 2.2, 1.42, w.x, 3.5, w.z + 0.37, 0.95);
    return line;
  }

  /** Job 5: the message has reached the screens. */
  private correct(): void {
    this.corrected = true;
    const say = (w: number, h: number, paper: string, rows: [string, number, number, number, string][]) => sheet(w, h, (g) => { g.fillStyle = paper; g.fillRect(0, 0, w, h); for (const [text, size, x, y, color] of rows) { g.fillStyle = color; g.font = `700 ${size}px Georgia, serif`; g.fillText(text, x, y); } });
    const line = say(1400, 72, '#0f6b66', [['NO LEOPARD IN THE SCHOOL   •   WE CHECKED IT   •   SLEEP WELL   •', 46, 14, 52, '#fff']]); line.wrapS = THREE.RepeatWrapping; line.repeat.x = 0.55; this.ticker = line;
    const maps = [say(720, 376, '#0f4a55', [['We are sorry', 84, 60, 150, '#fff3dc'], ['We did not check', 54, 60, 232, '#bfe9df'], ['the video.', 54, 60, 298, '#bfe9df']]), line, say(600, 390, '#f4f1e6', [['Town Today', 46, 22, 62, '#12636a'], ['Leopard in school:', 50, 22, 180, '#1f2a2a'], ['NOT TRUE', 62, 22, 256, '#1d7a5c']])];
    this.panels.forEach((m, i) => { m.map?.dispose(); m.map = maps[i]; });
  }

  /** The student comes out of the school. */
  enter(): void {
    this.on = true; this.idle = 5;
    this.c.show({ heard: 0, lamps: 0, carry: [], place: null });
    this.c.say('info', 'Two lamps at the school gate are dark. Each one needs the word of a place that looked for itself. Six places in the town have something to say.', 'twoSources');
  }
  /** How calm the streets around the school are: 0-1. */
  get calm(): number { return clamp(u.uSafe.value / 17, 0, 1); }
  get focus(): THREE.Vector3 | null { return this.near === 'gate' || this.rest > 0 ? GATE : (this.near?.at ?? null); }
  /** How much lower the eye looks here, so that nothing is hidden behind the keys. */
  get dip(): number { return this.focus === GATE ? 4 : this.focus ? 1.6 : 0; }
  get showing(): boolean { return this.flash > 0; }
  /** It is won: the clock may stop. */
  get over(): boolean { return this.party >= 0; }
  /** The student flies on: the eye comes back to the drone. */
  moved(): void { if (this.see < SEE - 1.2) this.see = 0; }
  /** The whole picture for a while: every thread back to the video, or the streets that turn calm. Its middle and half its width. */
  get view(): { x: number; z: number; half: number } | null {
    if (this.rest > 0 || this.see <= 0) return null;
    if (this.over) return { x: SCHOOL.x, z: SCHOOL.z + 3, half: 15 };
    const ends = [this.c.home, ...this.spots.filter((_, i) => this.lit[i] >= 0).map((s) => s.at)], x = ends.map((e) => e.x), z = ends.map((e) => e.z), mid = (l: number[]) => (Math.min(...l) + Math.max(...l)) / 2;
    return { x: mid(x), z: mid(z), half: (Math.max(...x) - Math.min(...x)) / 2 + 5 };
  }

  private find(pos: THREE.Vector3): Spot | 'gate' | null {
    if (this.hold.length && Math.hypot(GATE.x - pos.x, GATE.z - pos.z) < 2.9) return 'gate';
    let best: Spot | null = null, d = REACH;
    for (const s of this.spots) { const k = Math.hypot(s.at.x - pos.x, s.at.z - pos.z); if (k < d) { d = k; best = s; } }
    return best;
  }
  /** The arrow: to a place not heard yet, or to the gate with two words on board. It never tells which place is right. */
  goal(pos: THREE.Vector3): THREE.Vector3 | null {
    if (this.near || this.party >= 0 || this.idle < 9) return null;
    if (this.lamps + this.hold.length >= 2) return GATE;
    return this.spots.filter((s) => !s.heard).sort((a, b) => a.at.distanceTo(pos) - b.at.distanceTo(pos))[0]?.at ?? null;
  }
  private get ready(): boolean { return this.lamps + this.hold.length >= 2; }
  prompt(): { text: string; at: THREE.Vector3 } | null {
    const s = this.near;
    if (!s || this.party >= 0) return null;
    if (s === 'gate') return { text: this.ready ? 'Say: these places looked for themselves' : 'Light a lamp', at: GATE };
    if (s.heard && this.time - s.since < 1.3) return null; // time to read
    if (!s.heard) return { text: 'Listen here', at: s.at };
    if (s.heard === 1) return { text: 'Ask: “How do you know?”', at: s.at };
    return s.state === 'free' ? { text: this.hold.length < CARRY ? 'Take this word with you' : 'You carry two words. Drop one (X)', at: s.at } : null;
  }

  private card(): void {
    const s = this.near && this.near !== 'gate' && this.near.heard ? this.near : null;
    this.c.show({
      place: s ? { id: s.p.id, name: s.p.name, words: s.p.words, how: s.heard > 1 ? s.p.how : null, state: s.state } : null,
      carry: this.hold.map((k) => k.p.short), heard: this.spots.filter((k) => k.heard > 1).length, lamps: this.lamps,
    });
  }
  act(): void {
    const s = this.near;
    if (!s || this.party >= 0) return;
    if (s === 'gate') { this.give(); return; }
    if (s.heard && this.time - s.since < 1.3) return;
    if (!s.heard) this.listen(s); else if (s.heard === 1) this.how(s); else if (s.state === 'free') this.take(s);
  }
  private listen(s: Spot): void {
    s.heard = 1; s.since = this.time; this.idle = 0;
    this.c.sound.grab(0); this.c.burst(s.at, '#ffd28a', 14, 3); this.card();
    if (this.spots.filter((k) => k.heard).length === 1) this.c.say('info', 'You heard what it says. That is not enough. Ask how it knows.');
  }
  private how(s: Spot): void {
    s.heard = 2; s.since = this.time; this.idle = 0;
    this.c.sound.grab(1); this.card();
    const ai = this.spot('ai'), forest = this.spot('forest');
    if (s === forest && ai.heard > 1) this.c.say('info', 'Wait: the AI helper named a report of this office. But this office wrote none.', 'aiInvents');
    else if (s === ai && forest.heard > 1) this.c.say('info', 'It names the forest office. You were there. What did they say about a report?', 'goToSource');
    else if (s === ai) this.c.say('info', 'It names a source. You can fly to that source and ask.', 'goToSource');
    else if (this.spots.filter((k) => k.heard > 1).length === 1) this.c.say('info', 'Did it look for itself, or did it only hear about it? If you trust its word, take it with you.');
  }
  private take(s: Spot): void {
    if (this.hold.length >= CARRY) { this.c.sound.bump(); return; }
    s.state = 'carried'; s.since = this.time; this.hold.push(s); this.idle = 0;
    this.c.sound.grab(2); this.c.burst(s.at, '#8ff5e4', 18, 3); this.card();
    if (this.ready) this.c.say('info', 'Now fly to the two dark lamps at the school gate.');
  }
  /** X: lets go of the last word. */
  drop(): void {
    const s = this.party < 0 ? this.hold.pop() : undefined;
    if (!s) return;
    s.state = 'free'; s.since = this.time; this.c.sound.bump(); this.card();
  }

  private give(): void {
    if (!this.ready) { this.c.sound.bump(); this.c.say('info', 'One word is not enough. Bring a second one, from a place that did not copy the first.', 'twoSources'); return; }
    const copies = this.hold.filter((s) => s.p.from), real = this.hold.filter((s) => !s.p.from);
    this.hold = []; this.near = null; this.idle = 0; this.rest = copies.length ? (real.length ? 1.6 : 0.5) : 4; this.see = copies.length ? SEE : 6;
    for (const s of real) { s.state = 'real'; this.c.burst(LAMPS[this.lamps], '#ffd28a', 34, 4); this.lamps += 1; }
    for (const s of copies) s.state = 'copy';
    if (!copies.length) { this.win(); return; }

    this.wrongs += 1; this.flash = 8; this.lu.uSpread.value = 0; this.c.sound.wrong(); this.c.burst(GATE, '#ff5a62', 26, 5);
    for (const s of copies) for (let k: Spot | null = s; k; k = k.p.from && k.p.from !== 'video' ? this.spot(k.p.from) : null) this.lit[this.spots.indexOf(k)] = 1;
    this.c.show({ wrong: this.wrongs }); this.card();
    const one = real.length ? ' The other one looked: one lamp is on.' : '', name = (s: Spot) => s.p.who.replace(/^The/, 'the');
    if (copies.some((s) => s.p.id === 'ai')) this.c.say('wrong', `The AI helper named a report of the forest office. No such report was ever written.${one}`, 'aiInvents');
    else if (copies.length > 1) this.c.say('wrong', `Look at the red threads: ${name(copies[0])} and ${name(copies[1])} lead back to the same video. Two copies are only one source.`, 'notSamePage');
    else this.c.say('wrong', `${copies[0].p.who} did not look for itself. The red thread leads back to the same video.${one}`, 'twoSources');
  }
  private win(): void {
    this.party = 0; this.c.sound.step(); this.card();
    this.c.say('good', 'Both looked for themselves, and neither copied the other. Both say: no leopard. Now the word is strong.', 'twoSources');
  }
  /** Localhost only: this job counts as done. */
  skip(): void { this.on = true; this.party = 12; this.lamps = 2; this.hold = []; this.near = null; this.card(); this.c.done(); }
  /** Wrong moves of the jobs before are counted on from here. */
  count(n: number): void { this.wrongs = n; }

  /** eye = where the camera is; tag = the height of a name, seen from one unit away */
  update(dt: number, time: number, pos: THREE.Vector3, eye: THREE.Vector3, tag: number, playing: boolean): void {
    this.time = time;
    if (this.rest > 0) this.rest -= dt; else if (this.see > 0) this.see -= dt;
    if (this.on) {
      const near = playing && this.party < 0 ? this.find(pos) : this.party < 0 ? this.near : null;
      if (near !== this.near) { this.near = near; this.card(); }
      if (playing && !near) this.idle += dt;
      if (playing && this.party < 0 && !this.hinted && this.idle > 24) { this.hinted = true; this.c.say('info', 'Ask every place the same thing: “How do you know?” Who looked, and who only heard?'); }
      if (this.party >= 0) {
        const was = this.party; this.party += dt;
        u.uSafe.value = damp(u.uSafe.value, this.afraid ? 0 : 17, this.afraid ? 2.6 : 1.3, dt);
        if (was < 6.5 && this.party >= 6.5) this.c.say('good', 'And the guard saw only the school dog. That fits the 7 cm paw print from the corridor.');
        if (was < 12 && this.party >= 12) this.c.done();
      }
    }
    // the threads run out from the video, stay bright for a while, then dim
    this.flash = Math.max(0, this.flash - dt); if (this.rest <= 0) this.lu.uSpread.value = Math.min(1, this.lu.uSpread.value + dt * 0.24);
    this.lu.uCalm.value = this.calm; this.lu.uWide.value = damp(this.lu.uWide.value, this.flash > 0 ? 2.3 : 0.7, 3, dt); this.lu.uGain.value = damp(this.lu.uGain.value, this.flash > 0 ? 1.5 : 0.5, 3, dt);
    this.lit.forEach((v, i) => { if (v >= 0) this.lit[i] = damp(v, this.flash > 0 ? 1.45 : 0.35, 3, dt); });

    const said = this.start.material; said.opacity = damp(said.opacity, this.flash > 0 && this.rest <= 0 ? 1 : 0, 4, dt); this.start.visible = said.opacity > 0.02; sizeTag(this.start, eye, tag * 1.1);
    for (const s of this.spots) {
      const far = Math.hypot(s.at.x - pos.x, s.at.z - pos.z), show = this.on && this.party < 0;
      sizeTag(s.tag, eye, tag);
      s.tag.material.opacity = damp(s.tag.material.opacity, show && (far < 21 || this.see > 0) && s !== this.near ? 1 : 0, 5, dt); s.tag.visible = s.tag.material.opacity > 0.02;
      const k = s.column.material.uniforms.uOn; k.value = damp(k.value, !show ? 0 : s.state === 'copy' || s.state === 'real' ? 0 : s.heard > 1 ? 0.35 : 1 + 0.2 * Math.sin(time * 2.4 + s.at.x), 3, dt); s.column.visible = k.value > 0.02;
    }
    const col = this.glow.geometry.attributes.aColor as THREE.BufferAttribute;
    this.globes.forEach((m, i) => {
      const k = (this.shine[i] = damp(this.shine[i], i < this.lamps ? 1 : 0, 3, dt)), wink = i < this.lamps || !this.on ? 0 : (this.near === 'gate' ? 0.16 : 0.05) * (1 + 0.7 * Math.sin(time * 3));
      m.material.color.setRGB(0.04 + wink * 1.5 + 2.8 * k, 0.05 + wink + 1.95 * k, 0.08 + wink * 0.5 + 0.95 * k);
      col.setXYZ(i * 2, 0.95 * k, 0.56 * k, 0.22 * k); col.setXYZ(i * 2 + 1, 0.5 * k, 0.28 * k, 0.1 * k);
    });
    col.needsUpdate = true;
    this.bubbles.forEach((b, i) => { b.visible = i < this.hold.length; b.position.set(pos.x + (i ? 0.62 : -0.62), pos.y + 1.0 + 0.07 * Math.sin(time * 2.6 + i * 2), pos.z + 0.1); b.scale.setScalar(0.72); });
    this.orb.position.y = 2.1 + 0.08 * Math.sin(time * 1.7); this.orb.children[1].rotation.y = time * 1.1; this.orb.children[2].rotation.y = -time * 0.8;
    if (!this.corrected && u.uTold.value > 8.5) this.correct();
    this.ticker.offset.x = (time * 0.05) % 1;
    const tea = this.spot('stall').at;
    this.steam.forEach((s, i) => { const t = (time * 0.32 + i / 3) % 1; s.position.set(tea.x + 0.42 + Math.sin(time + i * 2) * 0.07 * t, 1.02 + t * 0.6, tea.z + 0.45); s.scale.setScalar(0.18 + t * 0.4); s.material.opacity = 0.22 * Math.sin(t * Math.PI); });
  }
}
