// Needs vs Wants: the game itself (three.js, one class, no React inside the loop). Two places: the room of the family (home.ts) and the lane with
// the shops (bazaar.ts). The money and the goods: goods.ts. He looks around at home, shops with ₹3,000, needs money for a medicine on Sunday night,
// and on Monday he sees what the shopping did. Prompts say what a key does and what a thing costs, never what is wise.
import * as THREE from 'three';
import { gameDrawn, saveResult } from '@/lib/cell-rescue-store';
import { MONDAY, NEEDS_GAME, NEEDS_LINE, NEEDS_SAYS, NEW_NEEDS, needsHud, type NeedsFact, type NeedsStep } from '@/lib/needs-store';
import { disposeAll } from '../../moon-walk/kit';
import { Paints, clamp, damp, lerp, loadFont, smooth, spot, u } from '../city/paint';
import { Build } from '../city/paint';
import { Person, clothOf, type Look } from '../city/person';
import { clothBag } from '../city/shop';
import { faced } from '../space/folk';
import { Bazaar, type LaneMood } from './bazaar';
import { COUNTER, GOODS, LOOKS, LOOKS_MIN, MEDICINE, Shopping, good, rupees, type Good, type LookId, type Need } from './goods';
import { Home, type HomeMood } from './home';
import { BED, CHEMIST, GATE_X, HOME_DOOR, HOME_SOLID, LANE, LANE_DOOR, POSTS, ROOM, STALLS, STOOL, STOVE, TABLE, outOf } from './places';
import { NeedsSound } from './sound';
import { closedUmbrella, openUmbrella, satchel, shoes, ware } from './wares';

export interface NeedsOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; onKey: (code: string, down: boolean) => void }
type Mood = 'smile' | 'calm' | 'worry';
interface Aim { at: THREE.Vector3; text: string; act: () => void; text2?: string; act2?: () => void; /** nothing to do here: only a tick and these words */ done?: boolean }
interface Walker { p: Person; s: number; v: number; pace: number }
interface Deal { g: Good; t: number; kind: 'buy' | 'back' | 'mend' | 'eat'; done: boolean; beat: number }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), KEYS = /^(Key[WASDFPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/, INTRO = 4, ME = 0.28;
/** Where his fingertip goes when he looks at a thing at home: in front of the thing, never inside it. */
const TOUCH: Record<LookId, [number, number, number]> = { myShoes: [2.7, 0.55, -2.05], herShoes: [1.94, 0.53, -2.08], umbrella: [3.75, 0.84, -1.07], uniform: [-0.55, 1.54, -2.32], myUniform: [-1.75, 1.44, -2.31], bag: [0.65, 1.56, -2.2], books: [-3.1, 0.89, 0.32], pencils: [-3.13, 0.82, 1.18] };
/** Where a hand takes hold of a thing in the shop: a handle, a loop, the near edge (from its foot, in metres). */
const HOLD: Partial<Record<Good['id'], [number, number, number]>> = { uniformNew: [0, 0.15, -0.02], dress: [0, 0.15, -0.02], shoesPlain: [0, 0.09, 0.2], shoesHer: [0, 0.09, 0.18], shoesSport: [0, 0.12, 0.21], notebooks: [0, 0.1, 0.15], bagPlain: [0, 0.46, 0], bagHero: [0, 0.46, 0], bat: [0, 0.7, 0], headphones: [0, 0.29, 0], umbrellaNew: [0, 0.68, 0] };
/** She strokes his head: the middle of her palm (Person.headAt) and how far he looks down. Measured: scripts/check-needs-hands.ts. */
export const STROKE = [0.006, 0.377, 0.076, 0.317], STROKE_LIFT = 0.7, STROKE_LAY = [-0.68, 0.35, -0.73] as const;
/** Where on the way to school he notices what. */
const SEES: [number, Need][] = [[-10.6, 'umbrella'], [-6.2, 'myShoes'], [-1.2, 'herShoes'], [3.8, 'bag'], [9.6, 'uniform'], [14.4, 'books']];
export const ME_LOOK: Look = { shirt: '#e2902f', legs: '#3c5a52', skin: '#9c6239', hair: '#1d1412', tee: true, hairdo: 'quiff', tall: 1.5, child: true }, SIS_LOOK: Look = { shirt: '#e8688a', legs: '#f2dcae', kurta: true, child: true, skin: '#a86f45', tall: 1.2, hairdo: 'braid' };
export const MUM_LOOK: Look = { shirt: '#8e1d3f', legs: '#8e1d3f', sari: '#3f8f5a', skin: '#a8683f', tall: 1.58, drape: true };
const SELLERS: { k: Look; mood: Mood }[] = [
  { k: { shirt: '#8e1d3f', legs: '#8e1d3f', sari: '#d9822b', skin: '#a8683f', tall: 1.58, lite: true }, mood: 'smile' }, { k: { shirt: '#2f8f86', legs: '#33404a', skin: '#8f5733', tall: 1.7, tee: true, hairdo: 'quiff', lite: true }, mood: 'smile' }, { k: { shirt: '#f2ead8', legs: '#5b4636', skin: '#b87a4e', hair: '#8f8a84', tall: 1.66, vest: false, lite: true }, mood: 'calm' }, { k: { shirt: '#c8452a', legs: '#2f3440', skin: '#a8683f', tall: 1.72, tee: true, cap: '#e8b92c', lite: true }, mood: 'smile' },
  { k: { shirt: '#5b9a4a', legs: '#f4ead0', scarf: '#f4d35e', kurta: true, hairdo: 'bun', skin: '#c08a5e', tall: 1.56, lite: true }, mood: 'smile' }, { k: { shirt: '#f0a63a', legs: '#4a4046', skin: '#7a4a2c', tall: 1.68, lite: true }, mood: 'smile' }, { k: { shirt: '#b9a27a', legs: '#5a4a3a', skin: '#8f5733', hair: '#b3ada4', tall: 1.62, lite: true }, mood: 'smile' },
  { k: { shirt: '#f4efe2', legs: '#4a5a52', skin: '#a8683f', tall: 1.68, lite: true }, mood: 'smile' },
];
const PASSERS: Look[] = [
  { shirt: '#7a3b8f', legs: '#e8d9ef', scarf: '#f0c987', kurta: true, hairdo: 'long', skin: '#b87a4e', tall: 1.57, lite: true }, { shirt: '#6f9a62', legs: '#3b3a45', skin: '#8f5733', tall: 1.72, lite: true }, { shirt: '#9c1f4a', legs: '#9c1f4a', sari: '#2f8f86', hair: '#cfcac2', skin: '#a8683f', tall: 1.52, lite: true }, { shirt: '#d9764a', legs: '#4e5a45', skin: '#a8683f', tall: 1.66, tee: true, hairdo: 'quiff', lite: true }, { shirt: '#4f79b8', legs: '#f0ead8', scarf: '#f4b73a', kurta: true, hairdo: 'braid', skin: '#c08a5e', tall: 1.55, lite: true },
];
/** The neighbours walk round and round: to the right on the near way, back on the other one. */
const X0 = -12.9, X1 = 17.1, LONG = X1 - X0, WIDE = LANE.ways[1] - LANE.ways[0], ROUND = 2 * (LONG + WIDE);
const onWay = (s: number): [number, number] => { const q = ((s % ROUND) + ROUND) % ROUND; if (q < LONG) return [X0 + q, LANE.ways[0]]; if (q < LONG + WIDE) return [X1, LANE.ways[0] + q - LONG]; if (q < 2 * LONG + WIDE) return [X1 - (q - LONG - WIDE), LANE.ways[1]]; return [X0, LANE.ways[1] - (q - 2 * LONG - WIDE)]; };

export class NeedsEngine {
  readonly sound = new NeedsSound(); private readonly renderer: THREE.WebGLRenderer; private readonly camera = new THREE.PerspectiveCamera(48, 1, 0.08, 220); private readonly paints = new Paints(); private readonly cloth = clothOf(); private readonly shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.04 }); private readonly shadow = spot('rgba(46,22,14,0.55)', 'rgba(46,22,14,0)'); private env: THREE.Texture | null = null;
  private home!: Home; private lane!: Bazaar; private scene!: THREE.Scene; private me!: Person; private sis!: Person; private mother!: Person; /** the same mother and the same boy with a smile: only their faces are used (Person.mood) */ private glad: Person | null = null; private proud: Person | null = null; private friend!: Person; private readonly sellers: Person[] = []; private readonly passers: Walker[] = []; private meDay!: Person; private sisDay!: Person; private bag!: THREE.Group; private parcels!: THREE.Mesh; private umbrella: THREE.Mesh | null = null; private readonly old: Partial<Record<Need, THREE.Mesh>> = {}; private halo!: THREE.Mesh; private arrow!: THREE.Mesh; private wishing: THREE.Mesh | null = null; private packet!: THREE.Mesh; private slip!: THREE.Mesh;
  private shop = new Shopping(); private deal: Deal | null = null; private gaze: { id: LookId; t: number } | null = null; private ready = true; /** the medicine is in his hand */ private got = false; /** his mother has it */ private paid = false; /** the mother looks round to him, 0 to 1 */ private heed = 0; /** the chemist gives it to him now */ private fetching = false; private short = false; /** the purse was too small for something: the shops offer to take things back */ private tight = false; private warned = false; private readonly told = new Set<string>(); private saysT = 0; private speaker: Person | null = null; private noted = 0; private walked = 0; private poured = false;
  private readonly pos = V(1.3, 0, 1.5); private readonly vel = V(); private readonly sisAt = V(); private sisV = 0; private side = -1;
  private movie: { t: number; end: number; then: () => void } | null = null; private readonly keys = new Set<string>(); private readonly eye = V(3, 2.2, 5); private readonly look = V(0, 1, 0); private cut = true; private intro = 0; private over = false; private cool = 0; private noteId = 0; private noteOff = 0; private aim: Aim | null = null; private readonly tmp = V(); private readonly from = V(); private readonly path = V();
  private raf = 0; private last = 0; private time = 0; private seconds = 0; private dead = false; private ratio: number; private slow = 0; private even = false; private pace = 0.016; private readonly ro: ResizeObserver;

  constructor(private readonly o: NeedsOptions) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.domElement.className = 'cr-canvas'; this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5); o.host.appendChild(r.domElement);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize();
    window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true); window.addEventListener('blur', this.onBlur); document.addEventListener('visibilitychange', this.onHide); r.domElement.addEventListener('webglcontextlost', this.onLost); r.domElement.addEventListener('pointerdown', this.onDown);
    needsHud.set({ ...NEW_NEEDS, muted: needsHud.get().muted }); this.sound.muted = needsHud.get().muted; this.sound.start();
    void Promise.race([loadFont(o.host), new Promise((ok) => setTimeout(ok, 1500))]).then(() => { if (!this.dead) { try { this.build(); this.raf = requestAnimationFrame(this.frame); } catch (e) { console.error('[needs] the bazaar could not be built', e); needsHud.set({ phase: 'broken' }); gameDrawn(); } } });
  }

  private person(k: Look, n: number, mood: Mood = 'smile'): Person { return new Person(this.paints, faced(k, n, mood), this.shadow, this.cloth); }
  private build(): void {
    this.env = this.skyLight(); this.home = new Home(this.paints, this.env, this.shiny); this.lane = new Bazaar(this.paints, this.o.low, this.env, this.shiny, () => { this.renderer.shadowMap.needsUpdate = true; }); this.scene = this.home.scene; const lane = this.lane.scene;
    this.meDay = this.me = this.person(ME_LOOK, 2, 'calm'); this.sisDay = this.sis = this.person(SIS_LOOK, 2); this.mother = this.person(MUM_LOOK, 2, 'calm'); this.scene.add(this.me.root, this.sis.root, this.mother.root);
    STALLS.forEach((s, i) => { const { k, mood } = SELLERS[i], p = this.person(k, i + 3, mood); p.root.position.set(s.seller, s.low ? 0.06 : 0, s.low ? -3.42 : -3.72); if (s.low) { p.sit = 1; p.feet[0] = 0.1; p.feet[1] = 0.42; } this.sellers.push(p); lane.add(p.root); });
    PASSERS.slice(0, this.o.low ? 3 : 5).forEach((k, i) => { const p = this.person(k, i + 1); this.passers.push({ p, s: i * (ROUND / 5) + 4, v: 0, pace: 0.86 + ((i * 3) % 5) * 0.06 }); lane.add(p.root); });
    this.friend = this.person({ shirt: '#c23b62', legs: '#2f4a5a', skin: '#b87a4e', tee: true, hairdo: 'quiff', tall: 1.52, child: true }, 4); this.friend.root.position.set(-3.5, 0, -1.2); lane.add(this.friend.root);
    // the family's shopping bag, and the old things that he brings along
    const bag = clothBag(this.paints, '#f0d49a', '#8e1d3f'); bag.full.visible = false; this.bag = bag.root; this.parcels = new Build().box(-0.05, -0.12, 0, 0.11, 0.14, 0.07, '#d9764a', { foot: 0 }).box(0.06, -0.12, 0.005, 0.09, 0.11, 0.07, '#2f8f86', { foot: 0 }).mesh(this.paints.toy); this.parcels.visible = false; this.bag.add(this.parcels); this.bag.visible = false; lane.add(this.bag);
    const old = (n: Need, f: (b: Build) => void) => { const b = new Build(9); f(b); const m = b.mesh(this.shiny); m.visible = false; lane.add(m); this.old[n] = m; }; old('myShoes', (b) => shoes(b, 0, 0, 0, { c: '#33231f', sole: '#5a4034', s: 1.12, gape: 0.09 })); old('bag', (b) => satchel(b, 0, 0, 0, '#a86a2e', true)); old('umbrella', (b) => closedUmbrella(b, 0, 0, 0, '#5a4a66', { rz: 1.3, broken: true }));
    // the medicine in a paper bag with a green cross, and the doctor's paper
    this.packet = new Build(12).box(0, -0.075, 0, 0.1, 0.13, 0.045, '#fbf1d8', { foot: 0 }).box(0, 0.05, 0, 0.104, 0.022, 0.05, '#e9d3a4', { foot: 0 }).box(0, -0.045, 0.024, 0.018, 0.056, 0.003, '#1f9a50', { foot: 0 }).box(0, -0.026, 0.024, 0.056, 0.018, 0.003, '#1f9a50', { foot: 0 }).box(0, -0.045, -0.024, 0.018, 0.056, 0.003, '#1f9a50', { foot: 0 }).box(0, -0.026, -0.024, 0.056, 0.018, 0.003, '#1f9a50', { foot: 0 }).mesh(this.paints.toy); this.slip = new Build(13).box(0, 0, 0, 0.09, 0.003, 0.13, '#fdf6e2', { foot: 0 }).box(0, 0.003, -0.03, 0.06, 0.001, 0.006, '#7a5a8c', { foot: 0 }).box(0, 0.003, 0, 0.06, 0.001, 0.006, '#7a5a8c', { foot: 0 }).mesh(this.paints.toy); this.packet.visible = this.slip.visible = false; lane.add(this.packet, this.slip);
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, opacity: 0.8, depthWrite: false })); this.halo.renderOrder = 4; const tri = new THREE.Shape(); tri.moveTo(0, 0.42); tri.lineTo(0.3, -0.2); tri.lineTo(0, -0.05); tri.lineTo(-0.3, -0.2); tri.closePath(); this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23e', transparent: true, opacity: 0.95, depthTest: false })); this.arrow.renderOrder = 9; this.halo.visible = this.arrow.visible = false; this.scene.add(this.halo, this.arrow);
    this.me.root.rotation.y = 2.6; this.sit(); if (this.o.reduced) this.intro = 99; this.renderer.shadowMap.needsUpdate = true; void this.renderer.compileAsync(this.scene, this.camera).catch(() => {}); void this.renderer.compileAsync(lane, this.camera).catch(() => {});
  }
  /** A small warm sky: shiny things and wet stones have something to reflect. */
  private skyLight(): THREE.Texture {
    const s = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color('#6b4a3a'), b = new THREE.Color('#ffd7a0'), t = new THREE.Color('#a9c4d8'), q = new THREE.Color(); for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; q.copy(y < 0 ? a : b); if (y > 0) q.lerp(t, smooth(y * 1.4)); else q.lerp(b, smooth(1 + y * 5)); c.set([q.r, q.g, q.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }); s.add(new THREE.Mesh(g, m)); const pm = new THREE.PMREMGenerator(this.renderer), x = pm.fromScene(s, 0.02).texture; pm.dispose(); g.dispose(); m.dispose(); return x;
  }
  /** The sister on the rug, drawing. */
  private sit(): void { const s = this.sis; s.root.position.set(0.75, 0.01, 0.75); s.root.rotation.set(0, 0.25, 0); s.sit = 1; s.feet[0] = 0.05; s.feet[1] = 0.56; }

  /* ---------------------------------------------------------------- input */
  private readonly onKeyDown = (e: KeyboardEvent) => { const { phase } = needsHud.get(), code = e.code; if (code === 'Enter' && !e.repeat && phase === 'play' && this.movie && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); this.skip(); return; } if (!KEYS.test(code) || e.ctrlKey || e.metaKey || e.altKey) return; if (code === 'Space' && phase !== 'play' && phase !== 'intro' && e.target instanceof HTMLButtonElement) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.key(code, true); };
  private readonly onKeyUp = (e: KeyboardEvent) => this.key(e.code, false);
  /** A key of the keyboard or a button on the screen. */
  key(code: string, on: boolean): void {
    this.o.onKey(code, on); if (!on) { this.keys.delete(code); return; } const { phase, muted } = needsHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'won' || phase === 'broken') return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; } if (code === 'KeyM') { this.setMuted(!muted); return; } if (phase === 'intro') { this.intro = 99; return; } if (phase === 'paused') return; this.keys.add(code); if (this.movie || this.deal || this.cool > 0) return; if (code === 'Space') this.aim?.act(); if (code === 'KeyF') this.aim?.act2?.();
  }
  private readonly onBlur = () => { for (const k of this.keys) this.o.onKey(k, false); this.keys.clear(); };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onLost = (e: Event) => { e.preventDefault(); needsHud.set({ phase: 'broken' }); };
  private readonly onDown = () => { const { phase } = needsHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'intro') this.intro = 99; };
  pause(on: boolean): void { const { phase } = needsHud.get(); if (on && (phase === 'play' || phase === 'intro')) { this.onBlur(); this.sound.hush(true); needsHud.set({ phase: 'paused' }); } if (!on && phase === 'paused') { this.sound.hush(false); needsHud.set({ phase: this.intro < INTRO ? 'intro' : 'play' }); } }
  setMuted(m: boolean): void { this.sound.setMuted(m); needsHud.set({ muted: m }); }
  private down(...c: string[]): boolean { return c.some((k) => this.keys.has(k)); }

  /* ---------------------------------------------------------------- small helpers */
  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: NeedsFact, long = 7): void { this.noteOff = this.time + long; needsHud.set({ note: { id: ++this.noteId, tone, text, fact } }); }
  private speak(k: keyof typeof NEEDS_SAYS, who: Person | null, long = 5.5): void { this.saysT = long; if (this.speaker) this.speaker.speak = 0; this.speaker = who; needsHud.set({ says: NEEDS_SAYS[k] }); }
  /** A few seconds without play; Enter ends it. */
  private film(name: string, end: number, then: () => void): void { this.movie = { t: 0, end, then }; this.aim = null; this.onBlur(); needsHud.set({ film: name, prompt: null, prompt2: null }); }
  skip(): void { const m = this.movie; if (!m) return; this.movie = null; needsHud.set({ film: null }); m.then(); }
  private purse(): void { const s = this.shop; needsHud.set({ money: s.money, seen: [...s.seen], bought: [...s.bought], later: [...s.later], missing: s.missing() }); }
  /** Another place or another time of the day. */
  private go(step: NeedsStep, place: 'home' | 'lane', mood: HomeMood | LaneMood, line: string, x: number, z: number, yaw: number): void {
    this.sound.step(); this.onBlur(); this.gaze = null; this.deal = null; this.aim = null; if (place === 'home') this.home.set(mood as HomeMood); else { this.lane.set(mood as LaneMood); if (mood !== 'rain') for (const id of this.shop.bought) if (!good(id).mends) this.lane.goods.get(id)!.visible = false; } this.scene = place === 'home' ? this.home.scene : this.lane.scene; this.scene.add(this.me.root, this.sis.root, this.halo, this.arrow, this.packet); this.packet.visible = this.got && !this.paid; this.slip.visible = this.fetching = false; this.sellers[CHEMIST.stall].root.position.z = -3.72; this.me.point = 0; this.vel.set(0, 0, 0); this.pos.set(x, 0, z); this.me.root.rotation.set(0, yaw, 0); this.me.grip = 0; this.me.bend = this.me.nod = 0; this.bag.visible = place === 'lane' && mood !== 'rain'; this.me.bag = this.bag.visible ? 1 : 0; const s = this.sis; s.root.rotation.set(0, yaw, 0); s.root.children[2].visible = true; s.sit = 0; s.grip = 0; s.bend = 0; this.sisAt.set(x - 0.6, 0, z + 0.45); this.sisV = 0;
    this.cut = true; this.saysT = 0; this.sound.morning = place === 'home' && mood !== 'night'; this.sound.rain(mood === 'rain' ? 0.8 : 0); this.renderer.shadowMap.needsUpdate = true; this.renderer.toneMappingExposure = mood === 'night' ? 1.25 : 1.1; needsHud.set({ step, line, film: null, note: null, says: null, prompt: null, prompt2: null }); this.purse();
  }

  /* ---------------------------------------------------------------- walking */
  private circles(): { x: number; z: number; r: number }[] {
    if (this.scene === this.home.scene) { const m = this.mother.root.position, s = this.sis.root.position, list = [{ x: m.x, z: m.z, r: 0.32 }]; if (this.home.mood === 'day') list.push({ x: s.x, z: s.z, r: 0.46 }); return list; }
    if (this.lane.mood === 'rain') return []; return [{ x: this.friend.root.position.x, z: this.friend.root.position.z, r: 0.28 }, ...this.passers.map(({ p }) => ({ x: p.root.position.x, z: p.root.position.z, r: 0.28 }))];
  }
  private walk(dt: number, on: boolean): void {
    const P = this.pos, bx = P.x, bz = P.z, rain = this.scene === this.lane.scene && this.lane.mood === 'rain'; let x = 0, z = 0; if (on && !this.deal) { if (this.down('KeyA', 'ArrowLeft')) x--; if (this.down('KeyD', 'ArrowRight')) x++; if (this.down('KeyW', 'ArrowUp')) z--; if (this.down('KeyS', 'ArrowDown')) z++; } if ((x || z) && this.gaze && this.gaze.t > 0.5) this.gaze = null; if (this.gaze) x = z = 0;
    const slow = rain && !this.shop.has('herShoes'), shift = this.down('ShiftLeft', 'ShiftRight') && !slow, l = Math.hypot(x, z) || 1, want = slow ? 1.35 : rain ? (shift ? 3 : 2.2) : shift ? 4.2 : 2.5, k = 1 - Math.exp(-13 * dt); this.vel.x += ((x / l) * want - this.vel.x) * k; this.vel.z += ((z / l) * want - this.vel.z) * k; P.x += this.vel.x * dt; P.z += this.vel.z * dt;
    const close = !!this.deal || this.fetching; if (this.deal) { P.x = damp(P.x, this.deal.g.x - 0.14, 7, dt); P.z = damp(P.z, LANE.z0 - 0.16, 7, dt); } if (this.fetching) { P.x = damp(P.x, CHEMIST.x - 0.06, 6, dt); P.z = damp(P.z, LANE.z0 - 0.16, 7, dt); } if (this.paid && this.movie && this.scene === this.home.scene && this.home.mood === 'night') { P.x = damp(P.x, STOOL.x - 0.06, 6, dt); P.z = damp(P.z, STOOL.z - 0.74, 6, dt); }
    for (let n = 0; n < 2; n++) { for (const c of this.circles()) { const dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz), need = c.r + ME; if (d < need && d > 1e-5) { P.x += (dx / d) * (need - d); P.z += (dz / d) * (need - d); } } if (this.scene === this.home.scene) { outOf(HOME_SOLID, P, ME); P.x = clamp(P.x, ROOM.x0 + ME, ROOM.x1 - ME); P.z = clamp(P.z, ROOM.z0 + ME, ROOM.z1 - ME); } else { if (!close) outOf(POSTS, P, 0.23); P.x = clamp(P.x, LANE.x0, rain ? GATE_X + (this.movie ? 1.6 : -1.2) : LANE.x1 - 0.6); P.z = clamp(P.z, rain ? -1.5 : close ? LANE.z0 - 0.16 : Math.min(LANE.z0, damp(bz, LANE.z0, 9, dt)), rain ? 0.3 : LANE.z1); } }
    const v = dt > 0 ? Math.min(5, Math.hypot(P.x - bx, P.z - bz) / dt) : 0, m = this.me; this.walked = damp(this.walked, this.movie && this.movie.t < 0.05 ? 0 : v, 14, dt); m.root.position.copy(P); if (this.walked > 0.3 && (x || z)) { m.face(this.vel.x, this.vel.z, dt, 11); if (Math.abs(this.vel.x) > 0.6) this.side = -Math.sign(this.vel.x); }
  }
  /** His arms, and the bag that hangs from his hand. */
  private body(dt: number): void {
    const m = this.me; m.update(dt, this.walked); if (m.step) { if (this.lane.mood === 'rain' && this.scene === this.lane.scene && [-6, -1].some((x) => Math.abs(this.pos.x - x) < 1.3)) this.sound.splash(); else this.sound.foot(0.2, 0, true); }
    if (this.bag.visible) { m.root.updateWorldMatrix(true, true); m.hand.getWorldPosition(this.tmp); this.bag.position.copy(this.tmp).y -= 0.05; this.bag.rotation.y = m.root.rotation.y + Math.PI / 2; this.parcels.visible = this.shop.bought.some((id) => !good(id).mends); }
  }
  /** The sister goes with him, a little behind, and walks round everybody. */
  private follow(dt: number): void {
    const S = this.sisAt, P = this.pos, s = this.sis, rain = this.lane.mood === 'rain', bx = S.x, bz = S.z, tx = rain ? P.x + 0.24 : P.x + this.side * 0.72, tz = rain ? P.z + 0.5 : Math.min(LANE.z1, P.z + 0.5), dx = tx - S.x, dz = tz - S.z, d = Math.hypot(dx, dz), v = d < (rain ? 0.02 : 0.12) ? 0 : Math.min(4.4, d * (rain ? 9 : 3.4)); if (d > 1e-4) { S.x += (dx / d) * Math.min(d, v * dt); S.z += (dz / d) * Math.min(d, v * dt); }
    for (const c of [...this.circles(), { x: P.x, z: P.z, r: rain ? 0.2 : 0.3 }]) { const ex = S.x - c.x, ez = S.z - c.z, e = Math.hypot(ex, ez), need = c.r + 0.24; if (e < need && e > 1e-5) { S.x += (ex / e) * (need - e); S.z += (ez / e) * (need - e); } } outOf(POSTS, S, 0.2); S.z = clamp(S.z, LANE.z0, LANE.z1); S.x = clamp(S.x, LANE.x0, GATE_X + 4);
    const go = dt > 0 ? Math.min(5, Math.hypot(S.x - bx, S.z - bz) / dt) : 0; this.sisV = damp(this.sisV, go, 10, dt); s.root.position.copy(S); if (this.sisV > 0.35) s.face(S.x - bx, S.z - bz, dt, 8); else if (!rain) s.face(P.x - S.x + 0.001, P.z - S.z - 1.4, dt, 4); s.update(dt, this.sisV);
  }

  /* ---------------------------------------------------------------- 1. at home */
  private atHome(dt: number, on: boolean): void {
    const P = this.pos, m = this.me, h = this.home, M = this.mother, S = this.shop; h.update(dt, this.time); if (h.mood === 'day') {
      // the mother stirs in the pot; when he comes to her she looks round
      this.heed = damp(this.heed, Math.hypot(P.x - M.root.position.x, P.z - M.root.position.z) < 1.25 && P.x > M.root.position.x + 0.2 ? 1 : 0, 4, dt); h.kitchen.cook(M, this.time, this.heed); if (Math.floor(this.time / 2.9) !== Math.floor((this.time - dt) / 2.9)) this.sound.pot(); M.update(dt, 0);
      const s = this.sis; s.grip = 1; s.use[0] = 0.8; s.use[1] = 1; s.bend = 0.3; const a = s.root.rotation.y, fx = Math.sin(a), fz = Math.cos(a); for (const i of [0, 1]) { const q = i ? 0.1 : -0.12, w = i ? Math.sin(this.time * 4.3) * 0.03 : 0; s.reach[i].set(s.root.position.x + fx * 0.32 + fz * (q + w), 0.32, s.root.position.z + fz * 0.32 - fx * (q + w)); } s.update(dt, 0);
      if (this.gaze) { const g = this.gaze, [x, y, z] = TOUCH[g.id]; g.t += dt; m.face(x - P.x, z - P.z, dt, 9); m.use[0] = 0; m.use[1] = 1; m.reach[1].set(x, y, z); if (g.t > 4.2) this.gaze = null; } m.grip = damp(m.grip, this.gaze ? 1 : 0, 7, dt); m.point = damp(m.point, this.gaze ? 1 : 0, 9, dt); m.bend = damp(m.bend, this.gaze && TOUCH[this.gaze.id][1] < 0.6 ? 0.8 : 0, 6, dt);
      if (on && !this.gaze) { const near = LOOKS.map((l) => ({ l, d: Math.hypot(l.x - P.x, l.z - P.z) })).sort((a, b) => a.d - b.d)[0]; if (S.seen.length >= LOOKS_MIN && Math.hypot(HOME_DOOR.x - P.x, HOME_DOOR.z - P.z) < 0.95) this.aim = { at: V(HOME_DOOR.x, 0, HOME_DOOR.z), text: 'Go to the bazaar', act: () => this.toLane('evening') }; else if (near.d < 0.72) this.aim = { at: V(near.l.x, 0, near.l.z), text: `Look at: ${near.l.name}`, act: () => this.lookAt(near.l.id) }; }
    } else if (h.mood === 'night') {
      this.give(dt); M.update(dt, 0); this.sis.update(dt, 0);
      if (on && this.got && Math.hypot(P.x - STOOL.x, P.z - STOOL.z) < 1.3) this.aim = { at: V(STOOL.x, 0, STOOL.z - 0.85), text: 'Give the medicine to your mother', act: () => this.medicine() }; else if (on && !this.got && Math.hypot(HOME_DOOR.x - P.x, HOME_DOOR.z - P.z) < 0.95) this.aim = { at: V(HOME_DOOR.x, 0, HOME_DOOR.z), text: S.money >= MEDICINE ? 'Go to the medical shop' : 'Go back to the shops', act: () => this.toLane('night') };
    } else this.weeks(dt);
  }
  private lookAt(id: LookId): void { const l = LOOKS.find((q) => q.id === id)!, S = this.shop; this.gaze = { id, t: 0 }; this.sound.cloth(); if (!S.seen.includes(id)) { S.seen.push(id); this.sound.pick(S.seen.length); } this.say('info', l.text, undefined, 9); if (S.seen.length >= LOOKS_MIN && !this.told.has('door')) { this.told.add('door'); needsHud.set({ line: NEEDS_LINE.door }); } this.purse(); }
  private lie(): void { // on her back in the bed, the head on the pillow
    const s = this.sis; s.root.visible = true; s.root.children[2].visible = false; s.root.position.set(BED.x + 0.36, 0.585, BED.z); s.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0))); s.sit = 0; s.grip = 0; s.pose = 'free'; }
  private toNight(first: boolean): void {
    if (this.got) this.proud ??= this.smiling(ME_LOOK); this.go('night', 'home', 'night', NEEDS_LINE.night, first ? -0.4 : 3, first ? 1.5 : 1.2, -1.2); this.mother.turn = this.mother.nod = 0; this.lie(); const enough = this.shop.money >= MEDICINE; if (!enough && !this.got) { this.ready = false; this.short = true; } const next = () => needsHud.set({ line: this.got ? NEEDS_LINE.give : enough ? NEEDS_LINE.fetch : NEEDS_LINE.short }); if (first) this.film('Sunday night', 4.6, next); else next();
  }
  /** A place seen from him: to his right, up, ahead. */
  private byHim(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 { const a = this.me.root.rotation.y, s = Math.sin(a), c = Math.cos(a); return out.set(this.pos.x + x * c + z * s, y, this.pos.z - x * s + z * c); }
  /** The same person with a smile, not seen. It takes a moment to make, so it is made while the place changes, one at a time, and not when the game loads. */
  private smiling(k: Look): Person { const p = this.person(k, 2); p.root.visible = false; this.home.scene.add(p.root); return p; }
  /** Beside the bed: she sits with her hands at the blanket. He gives her the medicine with both hands, she takes it with both hands, smiles, strokes his head, and turns back to the bed. */
  private give(dt: number): void {
    const m = this.me, M = this.mother, t = this.paid ? (this.movie?.t ?? 99) : -1, part = (from: number, to: number) => smooth((t - from) / (to - from)), swing = part(0, 0.8) * (1 - part(4.4, 5.4)), yaw = -Math.PI / 2 - 0.62 * swing, fx = Math.sin(yaw), fz = Math.cos(yaw);
    // the hips stay on the stool while she turns
    M.root.position.set(STOOL.x + fx * 0.15, 0, STOOL.z + fz * 0.15); M.root.rotation.y = yaw; M.sit = 1; M.feet[0] = 0.42; M.feet[1] = 0.3; M.bend = 0.06; M.grip = 1; M.use[0] = M.use[1] = 1; const pat = Math.max(0, Math.sin(this.time * 1.5)) * 0.018; const near = V(BED.x + 0.78, 0.78 + pat, BED.z - 0.14), far = V(BED.x + 0.78, 0.78, BED.z + 0.1); M.reach[0].copy(near); M.reach[1].copy(far); M.turn = damp(M.turn, t >= 0 && t < 4.5 ? -0.62 : Math.sin(this.time * 0.5) * 0.14, 5, dt); M.nod = damp(M.nod, t < 0 || t > 4.5 ? 0.12 : t > 2.2 ? -0.02 : -0.2, 5, dt);
    m.use[0] = 1; m.use[1] = 0; m.point = 0; m.grip = damp(m.grip, this.got && t < 1.7 ? 1 : 0, 7, dt); if (!this.got) return; this.byHim(-0.13, 0.96, 0.27, this.from); if (t < 0) { m.reach[0].copy(this.from); this.packet.position.copy(this.from).y -= 0.07; this.packet.rotation.y = m.root.rotation.y; return; }
    m.face(STOOL.x - this.pos.x - 0.1, STOOL.z - this.pos.z, dt, 7); const out = part(0, 0.8), take = part(0.35, 1.1), lap = part(1.6, 2.3), bow = part(1.9, 2.5) * (1 - part(4.1, 4.8)), P = this.packet.position, meet = V(STOOL.x - 0.09, 0.95, STOOL.z - 0.4), rest = V(STOOL.x + fx * 0.3 + fz * 0.07, 0.72, STOOL.z + fz * 0.3 - fx * 0.07);
    P.copy(this.from).y -= 0.07; P.lerp(meet, out).lerp(rest, lap); this.packet.rotation.y = lerp(m.root.rotation.y, yaw + Math.PI * 2, lap);
    m.use[1] = out; const back = part(1.5, 2.1); for (const i of [0, 1]) { const q = i ? 0.062 : -0.062; m.reach[i].set(P.x + q * out, P.y + 0.07 - 0.045 * out, P.z - 0.02 * out); if (back > 0) m.reach[i].copy(meet).add(this.tmp.set(q * (1 + back), 0.025 - back * 0.1, -0.02 - back * 0.2)); }
    m.bend = damp(m.bend, bow * 0.62, 9, dt); m.nod = damp(m.nod, bow * STROKE[3] + (1 - bow) * 0.1, 7, dt);
    // her hands: both at the bag, then one keeps it and the other one goes to his head
    M.reach[1].lerp(this.path.set(P.x + 0.062 * (1 - lap), P.y - 0.03 + lap * 0.1, P.z + 0.035 * (1 - lap)), take); const care = part(2.2, 2.8) * (1 - part(4.1, 4.8)); M.reach[0].lerp(this.path.set(P.x - 0.062, P.y - 0.03, P.z + 0.035), take * (1 - part(1.8, 2.3))); if (care > 0) M.reach[0].lerp(m.headAt(STROKE[0], STROKE[1], STROKE[2] + Math.sin(this.time * 4.2) * 0.03, this.path), care); M.soft[0] = part(2, 2.6) * (1 - part(4.3, 4.9)); M.lift[0] = STROKE_LIFT * M.soft[0]; M.lay.splice(0, 3, ...STROKE_LAY); M.bend = 0.06 + care * 0.2;
    if (t > 1.5 && this.glad) { M.mood(this.glad); this.glad = null; } if (t > 3 && this.proud) { m.mood(this.proud); this.proud = null; }
  }
  /** At the counter: he shows the doctor's paper, and the chemist puts the medicine into his hand. */
  private fetch(): void { this.shop.money -= MEDICINE; this.got = this.fetching = true; this.purse(); this.sound.coins(4); this.speak('chemistGives', this.sellers[CHEMIST.stall], 5); this.film('Seva Medical Shop', 4.4, () => this.toNight(false)); }
  private handover(dt: number): void {
    const t = this.movie?.t ?? 99, m = this.me, c = this.sellers[CHEMIST.stall], C = c.root.position, X = CHEMIST.x - 0.1, meet = V(X, 1.13, COUNTER + 0.07), low = V(C.x + 0.12, 0.98, C.z + 0.3); m.face(0.02, -1, dt, 9); m.point = 0; m.use[0] = 1; m.use[1] = 0; m.grip = damp(m.grip, 1, 8, dt); m.bend = damp(m.bend, t < 2.9 ? 0.24 : 0, 6, dt); C.z = damp(C.z, -3.5, 5, dt); c.use[0] = 0; c.use[1] = 1; c.grip = damp(c.grip, t < 3 ? 1 : 0, 7, dt); c.bend = damp(c.bend, t < 2.9 ? 0.3 : 0, 5, dt);
    // the paper goes over, then the medicine comes back
    const back = this.byHim(-0.12, 1.0, 0.27, V()), ask = smooth(t / 0.6) * (1 - smooth((t - 1.05) / 0.5)), take = smooth((t - 1.75) / 0.5), draw = smooth((t - 2.75) / 0.6); m.reach[0].lerpVectors(back, meet, Math.max(ask, take * (1 - draw))); m.reach[0].z += 0.05; const paper = smooth((t - 0.75) / 0.5), bring = smooth((t - 1.55) / 0.7); c.reach[1].lerpVectors(low, meet, Math.max(smooth((t - 0.2) / 0.5) * (1 - paper), bring)); if (t > 2.75) c.reach[1].lerpVectors(meet, low, draw); c.reach[1].z -= 0.05;
    this.slip.visible = t < 1.3; this.slip.position.copy(t < 0.75 ? m.reach[0] : c.reach[1]); this.slip.position.z += t < 0.75 ? -0.06 : 0.06; this.packet.visible = t > 1.4; this.packet.position.copy(t < 2.45 ? c.reach[1] : this.path.lerpVectors(c.reach[1], m.reach[0], smooth((t - 2.45) / 0.3))); if (t > 2.75) this.packet.position.copy(m.reach[0]); this.packet.position.y -= 0.07; this.packet.rotation.y = 0;
  }
  private medicine(): void { this.paid = true; this.sound.cloth(); this.speak('thanks', this.mother, 5); needsHud.set({ ready: this.ready }); this.film('She will sleep now', 5.8, () => this.toMonday()); }

  /* ---------------------------------------------------------------- 2. in the bazaar */
  private toLane(mood: 'evening' | 'night'): void { if (mood === 'night') this.glad ??= this.smiling(MUM_LOOK); this.go(mood === 'evening' ? 'bazaar' : 'night', 'lane', mood, mood === 'evening' ? NEEDS_LINE.bazaar : this.shop.money >= MEDICINE ? NEEDS_LINE.chemist : NEEDS_LINE.short, mood === 'night' && this.shop.money >= MEDICINE ? 10.4 : -12.9, -1.2, Math.PI / 2); this.side = -1; this.sis.root.visible = mood === 'evening'; }
  private atLane(dt: number, on: boolean): void {
    const P = this.pos, S = this.shop, m = this.me, night = this.lane.mood === 'night'; this.lane.update(dt, this.time, P.x); if (this.fetching) { this.handover(dt); this.people(dt); return; } this.people(dt); if (!night) this.follow(dt); this.trade(dt); m.bend = damp(m.bend, this.deal ? (this.deal.kind === 'mend' ? 0.4 : 0.22) : 0, 6, dt); if (this.deal) m.face(0.12, -1, dt, 9); else if (P.z < -1.6 && this.walked < 0.3) m.face(0, -1, dt, 5);
    if (!on || this.deal) return; if (!night) this.calls(); const g = P.z < -1.25 ? GOODS.filter((q) => Math.abs(q.x - P.x) < 0.52).sort((a, b) => Math.abs(a.x - P.x) - Math.abs(b.x - P.x))[0] : undefined;
    if (g) { const at = V(g.x, 0, LANE.z0 + 0.12), stop = S.stop(g); if (stop === 'have') { if (!g.mends && (night ? S.money < MEDICINE : this.tight)) this.aim = { at, text: `Give back: ${g.name} · ${rupees(g.price)}`, act: () => this.start(g, 'back') }; else this.aim = { at, text: g.mends ? `${LOOKS.find((l) => l.id === g.helps)!.name}: mended` : `In your bag: ${g.name}`, act: () => {}, done: true }; } else if (!night) { const verb = g.mends ? '' : g.eaten ? 'Eat: ' : 'Buy: ', on2 = S.later.includes(g.id); this.aim = { at, text: `${verb}${g.name} · ${rupees(g.price)}`, act: () => this.start(g, g.mends ? 'mend' : g.eaten ? 'eat' : 'buy'), ...(g.mends || g.eaten ? {} : { text2: on2 ? 'Off the Later list' : 'Later list', act2: () => this.write(g) }) }; } }
    else if (this.atChemist()) { if (night && S.money >= MEDICINE) this.aim = { at: V(CHEMIST.x, 0, LANE.z0 + 0.12), text: `Show the doctor’s paper and pay · ${rupees(MEDICINE)}`, act: () => this.fetch() }; else if (this.saysT <= 0) this.aim = { at: V(CHEMIST.x, 0, LANE.z0 + 0.12), text: 'Talk to the chemist', act: () => { this.speak(night ? 'chemistNight' : 'chemist', this.sellers[CHEMIST.stall], 6.5); this.sound.speak(); } }; }
    else if (P.x < LANE_DOOR.x + 1.3) { const more = !night && S.seen.length < LOOKS.length; this.aim = { at: V(LANE_DOOR.x + 0.25, 0, LANE_DOOR.z + 0.2), text: night ? 'Go home' : 'Go home: the shopping is done', act: () => this.leaveLane(night), ...(more ? { text2: 'Look around at home again', act2: () => { this.go('home', 'home', 'day', NEEDS_LINE.again, 2.9, 1.1, -1.6); this.sit(); } } : {}) }; }
  }
  private atChemist(): boolean { return this.pos.z < -1.25 && Math.abs(this.pos.x - CHEMIST.x) < CHEMIST.r; }
  private leaveLane(night: boolean): void { if (!night && !this.shop.bought.length && !this.warned) { this.warned = true; this.say('info', 'Your bag is still empty. Press Space again if you want to go home like this.'); return; } this.toNight(!night); }
  private write(g: Good): void { const on = this.shop.wait(g.id); this.sound.tick(); this.say('info', on ? `“${g.name}” is on your Later list. The list goes home with you.` : `“${g.name}” is off your Later list.`, on ? 'postpone' : undefined, 6); this.purse(); this.cool = 0.25; }
  private start(g: Good, kind: Deal['kind']): void {
    if (kind !== 'back') { const stop = this.shop.stop(g); if (stop === 'money') { this.tight = this.shop.returnable().length > 0; this.sound.tick(); this.say('info', `It costs ${rupees(g.price)}. There is ${rupees(this.shop.money)} in the purse.${this.tight ? ' The shops take back what is new.' : ''}`); return; } if (stop === 'home') { this.sound.tick(); this.say('info', 'The cobbler asks: “What is broken?” You have not looked at it at home, so you cannot tell him.'); return; } if (stop === 'full') { this.say('info', 'Three plates! You are full, and so is your sister.'); return; } }
    this.deal = { g, t: 0, kind, done: false, beat: 0 }; this.gaze = null; needsHud.set({ prompt: null, prompt2: null });
  }
  /** Things go from hand to hand: nothing hovers. */
  private trade(dt: number): void {
    const d = this.deal, m = this.me, P = this.pos; m.grip = damp(m.grip, d ? 1 : 0, 8, dt); m.use[0] = 1; m.use[1] = 0; m.point = damp(m.point, d && d.t < 0.3 && (d.kind === 'buy' || d.kind === 'mend') ? 1 : 0, 12, dt); if (!d) return; d.t += dt; const g = d.g, ware3 = this.lane.goods.get(g.id)!, base = g.mends ? 0.395 : 0.92, shelf = this.from.set(g.x, base, COUNTER + (g.mends ? 0.02 : -0.02)), into = V(P.x - 0.16, 0.74, P.z - 0.24), seller = this.sellers[STALLS.findIndex((s) => g.x >= s.x0 && g.x <= s.x1)], S = this.shop;
    if (d.kind === 'buy' || d.kind === 'back') {
      const k0 = clamp((d.t - 0.45) / 0.75, 0, 1), k = d.kind === 'buy' ? smooth(k0) : 1 - smooth(k0), big = lerp(1, 0.34, k); this.path.lerpVectors(shelf, into, k); this.path.y += Math.sin(k * Math.PI) * 0.16; ware3.visible = true; ware3.position.copy(this.path); ware3.scale.setScalar(big); const [hx, hy, hz] = HOLD[g.id] ?? [0, 0.1, 0.15]; m.reach[0].set(this.path.x + hx * big, this.path.y + hy * big, this.path.z + hz * big + 0.02 + 0.04 * m.point); if (seller) { seller.grip = damp(seller.grip, d.t < 0.6 || d.kind === 'back' ? 1 : 0, 8, dt); seller.point = 1; seller.reach[1].set(g.x, base + 0.16, COUNTER - 0.24); seller.use[0] = 0; }
      if (!d.done && k0 >= 1) { d.done = true; this.sound.coins(); if (d.kind === 'buy') { S.buy(g.id); this.tight = false; ware3.visible = false; this.say('info', `${g.name}: in the bag. ${rupees(S.money)} left in the purse.`, undefined, 5); } else { S.giveBack(g.id); this.say('info', `The shop takes it back: ${rupees(g.price)} in the purse again. It is on your Later list.`, 'postpone', 6); if (this.short && S.money >= MEDICINE) needsHud.set({ line: NEEDS_LINE.enough }); } ware3.position.copy(shelf); ware3.scale.setScalar(1); this.purse(); } if (d.t > 1.5) this.end();
    } else if (d.kind === 'eat') {
      const k = smooth((d.t - 0.35) / 0.45); m.reach[0].set(lerp(g.x, P.x + 0.03, k), lerp(1.0, 1.3, k), lerp(COUNTER + 0.05, P.z - 0.17, k)); m.speak = d.t > 0.8 ? 0.8 : 0; this.sis.speak = d.t > 0.9 ? 0.7 : 0; if (!d.done && d.t > 0.85) { d.done = true; this.sound.crunch(); S.buy(g.id); this.say('info', `Crisp, sour and cold! You share the plate. ${rupees(S.money)} left in the purse.`, undefined, 5); this.purse(); } if (d.t > 1.7) { m.speak = this.sis.speak = 0; this.end(); }
    } else {
      const old = this.old[g.helps!]!, at = V(g.x - 0.26, 0.4, COUNTER + 0.1), k = d.t < 0.6 ? smooth(d.t / 0.5) : 1 - smooth((d.t - 2.2) / 0.5); old.visible = d.t < 2.75; old.position.lerpVectors(into, at, k); old.scale.setScalar(lerp(0.4, 1, k)); m.reach[0].copy(old.position); m.reach[0].y += 0.1; const work = d.t > 0.6 && d.t < 2.2; seller.grip = damp(seller.grip, work ? 1 : 0, 9, dt); seller.use[0] = seller.use[1] = 1; seller.point = 0; const tap = Math.abs(Math.sin(d.t * 9)); seller.reach[0].copy(at).add(this.tmp.set(-0.08, 0.1, -0.08)); seller.reach[1].copy(at).add(this.tmp.set(0.05, 0.12 + tap * 0.16, -0.06)); seller.bend = damp(seller.bend, work ? 0.35 : 0, 6, dt); const beat = Math.floor((d.t * 9) / Math.PI); if (work && beat !== d.beat) { d.beat = beat; this.sound.hammer(); }
      if (!d.done && d.t > 2.7) { d.done = true; S.buy(g.id); this.sound.coins(2); this.say('info', `Done! It holds again. ${rupees(S.money)} left in the purse.`, undefined, 5); this.purse(); } if (d.t > 2.95) this.end();
    }
  }
  private end(): void { if (this.deal) for (const m of Object.values(this.old)) m.visible = false; this.deal = null; this.cool = 0.3; this.sound.tick(); }
  /** The loud things call when he comes near, once each. */
  private calls(): void { if (this.saysT > 0 || this.time < this.noted) return; const x = this.pos.x, near = (k: keyof typeof NEEDS_SAYS, at: number, r: number, who: Person): boolean => { if (this.told.has(k) || Math.abs(x - at) > r) return false; this.told.add(k); this.noted = this.time + 7; this.speak(k, who); this.sound.speak(); return true; }; if (near('shoes', -4.9, 0.8, this.sellers[1])) return; if (near('friend', -3.3, 0.9, this.friend)) return; if (near('bag', -0.1, 0.8, this.sellers[2])) return; near('cobbler', 11.5, 1.1, this.sellers[6]); }
  private people(dt: number): void {
    const P = this.pos, t = this.time, night = this.lane.mood === 'night', others = [{ x: P.x, z: P.z }, ...(night ? [] : [{ x: this.sisAt.x, z: this.sisAt.z }])];
    this.sellers.forEach((p, i) => { const s = STALLS[i], near = P.x > s.x0 - 0.8 && P.x < s.x1 + 0.8, busy = (!!this.deal && this.deal.g.x >= s.x0 && this.deal.g.x <= s.x1) || (this.fetching && i === CHEMIST.stall); if (!s.low) p.face(near ? P.x - s.seller : Math.sin(t * 0.3 + i * 2) * 0.7, near ? 1.6 : 1.5, dt, 3); else p.root.rotation.y = -0.05; p.turn = s.low && near ? clamp((P.x - s.seller) * 0.35, -0.7, 0.7) : 0; if (!busy) { p.grip = damp(p.grip, 0, 6, dt); p.bend = damp(p.bend, 0, 6, dt); } p.pose = busy || s.low ? 'free' : this.speaker === p && this.saysT > 0 ? 'ask' : !near && !night && Math.sin(t * 0.37 + i * 1.9) > 0.8 ? 'wave' : 'free'; if (Math.abs(p.root.position.x - P.x) < 9 || dt === 0) p.update(dt, 0); });
    const f = this.friend; f.root.visible = !night; f.face(P.x - f.root.position.x, P.z - f.root.position.z, dt, Math.abs(P.x + 3.5) < 4 ? 4 : 0.5); f.pose = this.speaker === f && this.saysT > 0 ? 'ask' : Math.abs(P.x + 3.5) < 5 && !this.told.has('friend') ? 'wave' : 'free'; f.update(dt, 0);
    for (const w of this.passers) { const [x, z] = onWay(w.s), [nx, nz] = onWay(w.s + 0.75), wait = others.some((o) => Math.hypot(o.x - nx, o.z - nz) < 0.72) || this.passers.some((o) => { if (o === w) return false; const gap = (((o.s - w.s) % ROUND) + ROUND) % ROUND; return gap < 1.15; }); w.v = damp(w.v, wait ? 0 : w.pace, 5, dt); w.s += w.v * dt; const [ax, az] = onWay(w.s), [fx, fz] = onWay(w.s + 0.3); w.p.root.position.set(ax, 0, az); w.p.face(fx - x || 0.01, fz - z, dt, 6); w.p.update(dt, w.v > 0.06 ? w.v : 0); }
  }

  /* ---------------------------------------------------------------- 3. Monday, in the rain */
  private toMonday(): void {
    const S = this.shop, pack = S.bought.includes('bagHero') ? '#d0302c' : S.bought.includes('bagPlain') ? '#3f7d78' : '#a86a2e'; this.meDay.root.visible = this.sisDay.root.visible = false; this.me = this.person({ ...ME_LOOK, shirt: '#cfe0ea', legs: '#4a4a5c', tee: false, pack }, 2, S.has('umbrella') && S.has('myShoes') ? 'smile' : 'calm'); this.sis = this.person({ ...SIS_LOOK, shirt: '#cfe0ea', legs: '#8a2a48', tee: !S.has('uniform'), pack: '#c2543a' }, 2, S.has('herShoes') && S.has('uniform') ? 'smile' : 'worry');
    for (const p of [...this.sellers, this.friend, ...this.passers.map((w) => w.p)]) p.root.visible = false; this.bag.visible = false; this.go('monday', 'lane', 'rain', NEEDS_LINE.monday, -12.6, -0.6, Math.PI / 2); this.bag.visible = false; this.me.bag = 0; this.noted = 0; if (S.has('umbrella')) { const mended = S.bought.includes('fixUmbrella'); this.umbrella = openUmbrella(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), mended ? '#7a5a8c' : '#1f7a8a', mended); this.scene.add(this.umbrella); }
  }
  private atMonday(dt: number, on: boolean): void {
    const P = this.pos, S = this.shop, m = this.me, s = this.sis; this.lane.update(dt, this.time, P.x); if (this.movie) { const v = S.has('herShoes') ? 2.1 : 1.6; P.x += v * dt; this.walked = damp(this.walked, v, 12, dt); m.root.position.copy(P); m.face(1, 0, dt, 6); } this.follow(dt); if (this.sisV < 0.35) s.face(1, 0, dt, 4);
    // one umbrella over two heads, in the hand that is nearer to her
    if (this.umbrella) { const a = m.root.rotation.y, sway = Math.sin(this.time * 2) * 0.02, x = P.x + Math.sin(a) * 0.2, z = P.z + 0.2; m.grip = 1; m.use[0] = 1; m.use[1] = 0; m.reach[0].set(x, 1.06, z); this.umbrella.position.set(x, 1.06, z); this.umbrella.rotation.set(0.06 + sway, 0, -0.05); s.bend = m.bend = 0; } else { m.bend = damp(m.bend, 0.16, 4, dt); s.bend = damp(s.bend, 0.2, 4, dt); s.pose = 'free'; }
    if (!on) return; const at = SEES[this.noted]; if (at && P.x > at[0]) { this.noted++; const yes = S.has(at[1]); this.say(yes ? 'good' : 'info', MONDAY[at[1]][yes ? 'yes' : 'no'], undefined, 5.5); if (yes) this.sound.good(); else this.sound.plop(); if (at[1] === 'myShoes' && !yes) this.sound.splash(); if (at[1] === 'books') needsHud.set({ line: NEEDS_LINE.gate }); }
    // through the gate, and at once on to the next scene (owner)
    if (P.x > GATE_X - 1.3) this.film('The school gate', 1.1, () => this.toLater());
  }

  /* ---------------------------------------------------------------- 4. some weeks later */
  private toLater(): void {
    if (this.umbrella) this.umbrella.visible = false; this.me.root.visible = this.sis.root.visible = false; this.me = this.meDay; this.sis = this.sisDay; this.me.root.visible = this.sis.root.visible = true; this.me.grip = 0; const wish = this.shop.wish(); needsHud.set({ wish }); this.go('later', 'home', 'later', NEEDS_LINE.later, TABLE.x + 0.72, TABLE.z - 0.24, -Math.PI / 2); this.home.worn.visible = false; this.wishing = ware(wish).mesh(this.shiny, true); this.wishing.visible = false; this.wishing.position.set(TABLE.x + 0.04, 0.792, TABLE.z + 0.52); this.wishing.rotation.y = 0.6; this.scene.add(this.wishing); this.poured = false; this.film('Some weeks later', 9.4, () => this.finish());
  }
  private weeks(dt: number): void {
    const t = this.movie?.t ?? 99, m = this.me, s = this.sis, M = this.mother; if (t > 1.1 && !this.poured) { this.poured = true; this.home.open(); this.sound.pour(); } if (t > 4.4 && !this.wishing!.visible) { this.wishing!.visible = true; this.sound.win(); this.speak('sister', s, 6); this.say('good', `From the Later list: ${good(this.shop.wish()).name}.`, 'postpone', 9); }
    const B = this.home.box.position, hold = t < 3.6 ? 1 : 0; m.face(-1, t > 4.4 ? 0.9 : 0.35, dt, 5); m.grip = damp(m.grip, hold, 6, dt); m.use[0] = m.use[1] = 1; m.bend = damp(m.bend, hold * 0.12, 5, dt); m.reach[0].set(B.x + 0.1, B.y + 0.12, B.z - 0.12); m.reach[1].set(B.x + 0.1, B.y + 0.12, B.z + 0.12);
    s.root.position.set(TABLE.x + 0.8, 0, TABLE.z - 0.86); s.face(-0.7, 1, dt, 4); s.sit = 0; s.grip = 0; s.bend = 0; s.pose = t > 4.4 ? 'cheer' : 'free'; s.update(dt, 0); M.root.position.set(-1.75, 0, -0.75); M.sit = 0; M.bend = 0; M.grip = 0; M.face(-0.7, 1, dt, 5); M.pose = 'free'; M.turn = M.nod = 0; M.update(dt, 0);
  }
  private finish(): void { if (this.over) return; this.over = true; const S = this.shop, seconds = Math.floor(this.seconds), stars = S.stars(this.ready); saveResult(NEEDS_GAME, { stars, seconds }); needsHud.set({ phase: 'won', film: null, stars, seconds, ready: this.ready, missing: S.missing(), note: null, prompt: null, prompt2: null, says: null }); this.onBlur(); }

  /* ---------------------------------------------------------------- one frame */
  private readonly frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const raw = this.last ? (now - this.last) / 1000 : 0.016; if (this.even && raw < 0.029) return; this.last = now; const { phase } = needsHud.get(); if (phase === 'paused' || phase === 'broken') return;
    if (!this.even && raw < 0.2 && this.time > 3) { this.pace = this.pace * 0.97 + raw * 0.03; if (this.pace > 0.021) this.even = true; } this.tick(Math.min(raw, 0.05)); this.renderer.render(this.scene, this.camera); gameDrawn();
    this.slow = raw > 0.2 || this.time < 4 ? 0 : this.slow * 0.98 + (raw > 0.04 ? 0.02 : 0); if (this.slow > 0.7 && this.ratio > 0.8) { this.slow = 0; this.ratio = this.ratio > 1 ? 1 : 0.8; this.resize(); }
  };
  tick(dt: number): void {
    this.time += dt; u.uTime.value = this.time; if (needsHud.get().phase === 'intro') { this.intro += dt; if (this.intro >= INTRO) needsHud.set({ phase: 'play' }); } const play = needsHud.get().phase === 'play'; if (play && !this.over) this.seconds += dt; this.cool = Math.max(0, this.cool - dt); this.aim = null;
    if (this.movie && play && (this.movie.t += dt) >= this.movie.end) this.skip(); const on = play && !this.movie && !this.over; this.walk(dt, on);
    if (this.scene === this.home.scene) this.atHome(dt, on); else if (this.lane.mood === 'rain') this.atMonday(dt, on); else this.atLane(dt, on); this.body(dt);
    if (this.saysT > 0) { this.saysT -= dt; if (this.speaker) this.speaker.speak = this.saysT > 1.6 ? 0.7 : 0; if (this.saysT <= 0) { this.speaker = null; needsHud.set({ says: null }); } } if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; needsHud.set({ note: null }); } this.view(dt); this.guide(play && !this.movie && !this.over);
  }
  /** The ring shows where the key works, the arrow the way out: never what to buy. */
  private guide(on: boolean): void {
    const P = this.pos, home = this.scene === this.home.scene, S = this.shop, a = on && !this.gaze && !this.deal ? this.aim : null; let to: [number, number] | null = null; if (on && !a && !this.gaze) { if (home && this.home.mood === 'day' && S.seen.length >= LOOKS_MIN) to = [HOME_DOOR.x, HOME_DOOR.z]; if (home && this.home.mood === 'night') to = this.got ? [STOOL.x, STOOL.z - 0.6] : [HOME_DOOR.x, HOME_DOOR.z]; if (!home && this.lane.mood === 'rain' && P.x < -9) to = [GATE_X, P.z]; if (!home && this.lane.mood === 'night' && S.money >= MEDICINE) to = [CHEMIST.x, LANE.z0]; }
    this.halo.visible = !!a && !a.done; if (a) { this.halo.position.set(a.at.x, 0.025, a.at.z); this.halo.scale.setScalar(1 + Math.sin(this.time * 5) * 0.06); } this.arrow.visible = !!to; if (to) { const dx = to[0] - P.x, dz = to[1] - P.z, l = Math.hypot(dx, dz) || 1; this.arrow.position.set(P.x + (dx / l) * 0.85, 0.06, P.z + (dz / l) * 0.85); this.arrow.rotation.y = Math.atan2(-dx, -dz); }
    const text = a?.text ?? null, text2 = a?.text2 ?? null, h = needsHud.get(); if (h.prompt !== text || h.prompt2 !== text2 || h.done !== !!a?.done) needsHud.set({ prompt: text, prompt2: text2, done: !!a?.done }); if (!a) return; const q = this.tmp.set(P.x, 0, P.z).project(this.camera), c = this.renderer.domElement; this.o.promptEl.style.transform = `translate(${clamp(((q.x + 1) / 2) * c.clientWidth, 210, Math.max(210, c.clientWidth - 210))}px, ${clamp(((1 - q.y) / 2) * c.clientHeight + 16, 80, c.clientHeight - (c.clientWidth < 900 ? 170 : 74))}px) translate(-50%, 0)`;
  }
  private view(dt: number): void {
    const P = this.pos, c = this.camera, home = this.scene === this.home.scene, narrow = c.aspect < 1.3, fov = narrow ? 64 : 48; if (Math.abs(c.fov - fov) > 0.1) { c.fov = fov; c.updateProjectionMatrix(); } let e: THREE.Vector3, l: THREE.Vector3, s = 3.4; const { phase } = needsHud.get(), intro = phase === 'intro' || (phase === 'paused' && this.intro < INTRO);
    if (intro) { const k = smooth(this.intro / INTRO); e = V(lerp(-1.4, P.x * 0.4, k), lerp(1.5, 2.3, k), lerp(3.4, 5.7, k)); l = V(lerp(0.5, P.x * 0.45, k), lerp(1.1, 1.0, k), -0.8); s = 9; }
    else if (home) {
      if (this.home.mood === 'later') { const near = (this.movie?.t ?? 9) > 3.4; e = V(near ? -1.5 : -0.9, near ? 1.6 : 1.8, near ? 2.95 : 3.6); l = V(TABLE.x + 0.5, 1.0, TABLE.z - 0.05); s = 1.6; }
      else if (this.home.mood === 'night' && this.movie && this.paid) { e = V(-2.72, 1.5, 2.86); l = V(-1.2, 0.98, 2.02); s = 3.2; }
      else if (this.home.mood === 'night' && this.movie) { e = V(-1.15, 1.75, 4.75); l = V(-2.55, 0.72, 2.2); s = 1.6; }
      else if (this.gaze) { const [x, y, z] = TOUCH[this.gaze.id], wall = z < -2; e = wall ? V(x + (x > 0 ? -1.25 : 1.25), y + 0.62, z + 1.95) : V(x + (x < 0 ? 1.9 : -1.9), y + 0.75, z + 1.5); l = V(x, y, z); s = 2.6; }
      else { e = V(P.x * 0.42, 2.35, 5.75); l = V(P.x * 0.5, 0.95, -0.5 + P.z * 0.15); }
    } else if (this.lane.mood === 'rain') { const end = !!this.movie; e = V(P.x - (end ? 1.6 : 0.4), end ? 1.9 : 1.75, end ? 4.4 : 4.7); l = V(P.x + (end ? 1.2 : 0.7), 1.05, -0.7); s = 3; }
    else if (this.fetching) { e = V(CHEMIST.x + 1.15, 1.75, -1.0); l = V(CHEMIST.x - 0.12, 1.12, -2.95); s = 3; }
    else { const g = this.deal?.g ?? (P.z < -1.25 ? GOODS.find((q) => Math.abs(q.x - P.x) < 0.52) : undefined), near = !!g || this.atChemist(); e = near ? V(P.x + 0.75, g?.mends ? 1.95 : 2.12, 1.05) : V(P.x + 0.2, 2.75, 5.0); l = near ? V(P.x + 0.12, g?.mends ? 0.75 : 1.12, -2.9) : V(P.x, 1.35, -2.4); s = near ? 2.6 : 3; }
    if (this.cut) { this.cut = false; this.eye.copy(e); this.look.copy(l); } else for (const a of ['x', 'y', 'z'] as const) { this.eye[a] = damp(this.eye[a], e[a], s, dt); this.look[a] = damp(this.look[a], l[a], s + 0.6, dt); } c.position.copy(this.eye); c.lookAt(this.look);
  }
  private resize(): void { const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  /** For tests on localhost only: straight to a part, with some shopping done (`buy`). */
  skipTo(to: 'home' | 'bazaar' | 'night' | 'monday' | 'later', buy: Good['id'][] = []): void { if (process.env.NODE_ENV === 'production') return; this.intro = 99; needsHud.set({ phase: 'play' }); this.movie = null; const S = this.shop; if (to === 'home') return; for (const l of LOOKS) if (!S.seen.includes(l.id)) S.seen.push(l.id); for (const id of buy) if (S.buy(id) && !good(id).mends) this.lane.goods.get(id)!.visible = false; if (to === 'bazaar') this.toLane('evening'); if (to === 'night') this.toNight(true); if (to === 'monday') this.toMonday(); if (to === 'later') this.toLater(); }
  /** For tests: put him somewhere. */
  put(x: number, z: number): void { if (process.env.NODE_ENV !== 'production') this.pos.set(x, 0, z); }
  dispose(): void {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.close(); window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true); window.removeEventListener('blur', this.onBlur); document.removeEventListener('visibilitychange', this.onHide); this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost); this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    if (this.home) { disposeAll(this.home.scene); this.home.dispose(); } if (this.lane) { disposeAll(this.lane.scene); this.lane.dispose(); } this.env?.dispose(); this.cloth.map?.dispose(); this.cloth.bumpMap?.dispose(); this.cloth.dispose(); this.shiny.dispose(); this.shadow.dispose(); this.paints.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
