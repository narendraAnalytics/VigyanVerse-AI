// Clean City Mission: the game itself (three.js, one class, no React inside the loop). Jobs 1 and 2 (collect, sort) and 5 (the
// corner) are here; the wall is wall.ts, the drain drain.ts, the street lane.ts. Little films are generator scripts: `yield 2`
// waits two seconds. Hints and prompts never name the right bin or the right thing for the corner.
import * as THREE from 'three';
import { gameDrawn, saveResult } from '@/lib/cell-rescue-store';
import { BINS, CITY, CITY_LINE, CITY_STAR_LEFT, CITY_STAR_WRONG, CITY_TIME, FIXES, LITTER, NEW_CITY, WHY, cityHud, wrongBin, type CityFact, type CityStep, type FixId, type Litter, type LitterId, type Why } from '@/lib/city-store';
import { disposeAll } from '../../moon-walk/kit';
import { BIN_AT, BIN_Z, CART, CORNER, DRAIN, END, FRONT, KERB, Lane, NEAR, STANDS, WALL, floorAt, type Block } from './lane';
import { Bin, Truck, bag, bucket, fix, litter, tool, type ToolId } from './things';
import { CLUMPS, Drain, GRATE } from './drain';
import { HOLDS, TOOLS, bendAt, hold, wield } from './grip';
import { Crow, dog } from './people';
import { Person, type Look, type Pose } from './person';
import { BODY, Crowd, NIGHT_END, NIGHT_GAP, NIGHT_GO, NIGHT_STOP, PLACE, nightPath, nightSpot, nightStop, push, thingsAt, type Round } from './crowd';
import { Shop } from './shop';
import { SchoolWall } from './wall';
import { StreetSound } from './sound';
import { Build, canvasTexture, clamp, damp, font, loadFont, lerp, smooth, spot, spring, u } from './paint';

export interface CityOptions { host: HTMLElement; promptEl: HTMLElement; /** the name over the thing in his hand */ tagEl: HTMLElement; low: boolean; reduced: boolean; onKey: (code: string, down: boolean) => void }
type Script = Generator<number, void, void>;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FIX_IDS: FixId[] = ['fine', 'lamp', 'bigbin', 'times', 'garden'];
const TOOL_AT: Record<ToolId, [number, number]> = { tongs: [8.05, -3.6], brush: [-7.6, -3.6], hook: [21.4, -1.45] };
const NIGHT: Why[] = ['dark', 'truck', 'ugly', 'truck', 'dark', 'ugly'];
const LOOKS: Look[] = [{ shirt: '#e58a4a', legs: '#33506e', tall: 1.7 }, { shirt: '#8e1d3f', legs: '#8e1d3f', sari: '#e4572e', tall: 1.62 }, { shirt: '#4fb0a5', legs: '#4a4046', tall: 1.74 }, { shirt: '#f3e3b8', legs: '#efe4cc', hair: '#d9d5ca', kurta: true, tall: 1.72 }, { shirt: '#7f9fd6', legs: '#3d3a45', skin: '#8f5733', tall: 1.76 }, { shirt: '#2b7a4a', legs: '#2b7a4a', sari: '#e0ac2e', skin: '#b87a4e', tall: 1.6 }, { shirt: '#c86a5a', legs: '#33506e', tall: 1.68 }];
/** the neighbours who walk through the lane */
const PASSERS: Look[] = [LOOKS[4], { shirt: '#6a3b86', legs: '#6a3b86', sari: '#2f8f86', skin: '#9c6239', tall: 1.61 }, { shirt: '#e9d3a2', legs: '#6b4a36', kurta: true, tall: 1.75 }, { shirt: '#f2efe2', legs: '#8e1d3f', shorts: true, tall: 1.4, skin: '#b87a4e' }, LOOKS[6]];
const FULL = LITTER.length;

export class CityEngine {
  readonly sound = new StreetSound();
  private readonly renderer: THREE.WebGLRenderer; private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  private lane!: Lane; private wall!: SchoolWall; private drain!: Drain; private me!: Person; private sackOn = true; private crowd!: Crowd; private shop!: Shop; private hint = false; private cawIn = 3; private truck!: Truck; private pup!: ReturnType<typeof dog>;
  private readonly people: Person[] = []; private readonly walkers: Person[] = []; private readonly crews: Person[] = []; private readonly night: Person[] = []; private readonly crows: Crow[] = []; private readonly bins: Bin[] = [];
  private readonly bits = new Map<LitterId, THREE.Mesh>(); private readonly gone = new Set<LitterId>(); private readonly tools = new Map<ToolId, THREE.Mesh>(); private held: ToolId | null = null;
  private queue: Litter[] = []; private flying = false; private readonly fixes = new Map<FixId, THREE.Group>(); private carry: FixId | null = null; /** “It did not help” over a thing in the corner */ private readonly tags: THREE.Sprite[] = []; /** “Garbage bags!” over the heap in the corner, until the night there */ private heapTag: THREE.Sprite | null = null; private heapSeen = false; private clump = -1; private pulled = 0; private pull = 0; /** what lies on the cart, in the order it came */ private readonly load: number[] = []; private readonly loose: { i: number; t: number }[] = [];
  private readonly bubbles = new Map<string, THREE.SpriteMaterial>(); private heap: THREE.Mesh[] = []; private art!: THREE.Mesh; private readonly halo: THREE.Mesh; private readonly arrow: THREE.Mesh; private shadowMap!: THREE.Texture;
  private readonly pos = V(-7.4, 0, 1.6); private speed = 0; private readonly keys = new Set<string>(); private pointer: { x: number; y: number } | null = null; private readonly ray = new THREE.Raycaster();
  private readonly eye = V(-34, 32, 48); private readonly look = V(6, 7, -14); private shot: { eye: THREE.Vector3; look: THREE.Vector3; k?: number } | null = null; private intro = 0; private sway = V();
  private raf = 0; private last = 0; private time = 0; private clock = 0; private clockOn = false; private dead = false; private ratio: number; private slow = 0; private even = false; private pace = 0.016; private readonly ro: ResizeObserver;
  private script: Script | null = null; private wait = 0; private fast = false; private readonly tweens: { t: number; d: number; f: (k: number) => void; end?: () => void }[] = []; private busy = 0; private pose: Pose = 'free';
  private brushWas: THREE.Vector2 | null = null; private noteId = 0; private noteOff = 0; private readonly tmp = V(); private aim: { at: THREE.Vector3; text: string; act: () => void } | null = null;
  /** he takes a thing or puts it in its place: walk there, turn to it, bend, lift or lower */ private job: { id: FixId; put: boolean; path: [number, number][]; phase: 'walk' | 'face' | 'reach' | 'move' | 'let go'; t: number; slip: THREE.Vector3 } | null = null; private grip = 0; private lift = 0; private goal: [number, number] | null = null;
  /** the brush or the hook at work: where its tip should be, where it is (seen from him), how much he works with it */ private tip: THREE.Vector3 | null = null; private readonly tipAt = V(0.2, 1.2, 0.6); private readonly tipNow = V(); private work = 0; private drop1: { to: THREE.Vector3; t: number; go: () => void } | null = null; private readonly wielded = { at: V(), turn: new THREE.Quaternion(), left: V(), right: V() };
  private readonly flecks: THREE.InstancedMesh; private readonly fl: { p: THREE.Vector3; v: THREE.Vector3; t: number; d: number; g: number; s: number }[] = []; private flAt = 0; private readonly m4 = new THREE.Matrix4(); private readonly q4 = new THREE.Quaternion(); private readonly e4 = new THREE.Euler();

  constructor(private readonly o: CityOptions) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.32; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.domElement.className = 'cr-canvas';
    this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5); o.host.appendChild(r.domElement);
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, depthWrite: false })); this.halo.renderOrder = 4;
    const tri = new THREE.Shape(); tri.moveTo(0, 0.5); tri.lineTo(0.36, -0.24); tri.lineTo(0, -0.06); tri.lineTo(-0.36, -0.24); tri.closePath(); this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23e', transparent: true, opacity: 0.95, depthTest: false })); this.arrow.renderOrder = 9;
    this.flecks = new THREE.InstancedMesh(new THREE.CircleGeometry(0.07, 7), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 220); this.flecks.frustumCulled = false; for (let i = 0; i < 220; i++) { this.flecks.setColorAt(i, new THREE.Color('#fff')); this.fl.push({ p: V(0, -9, 0), v: V(), t: 1, d: 1, g: 0, s: 1 }); }
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize();
    window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true); window.addEventListener('blur', this.onBlur); document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pointerup', this.onUp); window.addEventListener('pointercancel', this.onUp); window.addEventListener('pointermove', this.onMove); r.domElement.addEventListener('pointerdown', this.onDown); r.domElement.addEventListener('webglcontextlost', this.onLost);
    cityHud.set({ ...NEW_CITY, muted: cityHud.get().muted }); this.sound.muted = cityHud.get().muted; this.sound.start();
    // the signs need the sign painter's letters: build the lane when they are here (at most 1.5 s)
    void Promise.race([loadFont(o.host), new Promise((done) => setTimeout(done, 1500))]).then(() => { if (!this.dead) { try { this.build(); this.raf = requestAnimationFrame(this.frame); } catch (e) { console.error('[city] the lane could not be built', e); cityHud.set({ phase: 'broken' }); gameDrawn(); } } });
  }

  private build(): void {
    const { low } = this.o, lane = (this.lane = new Lane(low)), { scene, paints: p } = lane; this.shadowMap = spot('rgba(38,20,30,0.55)', 'rgba(38,20,30,0)');
    this.wall = new SchoolWall(); this.drain = new Drain(p, low); scene.add(this.wall.group, this.drain.group, this.halo, this.arrow, this.flecks); this.arrow.visible = false;
    const person = (k: Look, x: number, z: number, turn = 0) => { const t = new Person(p, k, this.shadowMap); t.root.position.set(x, floorAt(z), z); t.root.rotation.y = turn; scene.add(t.root); return t; };
    this.me = person({ shirt: '#f4a620', legs: '#2f5f9a', cap: '#d8433a', shorts: true, tall: 1.58 }, this.pos.x, this.pos.z); this.me.load(0);
    this.people.push(person(LOOKS[3], 5.9, -4.5, 0));
    this.crowd = new Crowd(low ? 3 : 5); this.crowd.all.forEach((_, i) => this.walkers.push(person(i === this.crowd.all.length - 1 ? LOOKS[1] : PASSERS[i], 0, 0, Math.PI))); this.shop = new Shop(p, scene, person(LOOKS[2], 0.5, -4.9, 0), this.crowd, this.walkers);
    for (let i = 0; i < 2; i++) { const t = person({ shirt: '#33506e', legs: '#33506e', cap: '#f28a1e', vest: true, tall: 1.72 }, 0, 0); t.root.visible = false; this.crews.push(t); }
    for (let i = 0; i < NIGHT.length; i++) { const t = person(LOOKS[(i + 1) % 7], -14, 0); t.root.visible = false; this.night.push(t); }
    for (const [x, z] of [[-22.2, -2.6], [-24.6, -2.2], [-15.6, 1.8], [3.2, 2.6], [17, 2.4]]) { const c = new Crow(p, V(x, floorAt(z), z)); this.crows.push(c); scene.add(c.root); }
    this.pup = dog(p); this.pup.root.position.set(3.5, 0.2, -3.4); scene.add(this.pup.root); this.truck = new Truck(p, this.shadowMap); scene.add(this.truck.root);
    BINS.forEach((_, i) => { const b = new Bin(i, p, true); b.root.position.set(BIN_AT[i], 0.2, BIN_Z); this.bins.push(b); scene.add(b.root); });
    LITTER.forEach((l, i) => { const m = litter(l.id, p); m.scale.setScalar(1.25); m.position.set(l.at[0], floorAt(l.at[1]), l.at[1]); m.rotation.y = i * 1.1; this.bits.set(l.id, m); scene.add(m); });
    (['tongs', 'brush', 'hook'] as const).forEach((id) => { const m = tool(id, p); const [x, z] = TOOL_AT[id]; m.position.set(x, floorAt(z) + (id === 'tongs' ? 1.25 : id === 'brush' ? 1.28 : 1.24), z); m.rotation.z = id === 'tongs' ? 0 : 0.12; this.tools.set(id, m); scene.add(m); }); const pail = bucket(p); pail.position.set(-7.1, 0.2, -3.7); scene.add(pail);
    // the cart for the muck, and the heap in the corner
    const cart = new THREE.Group(); cart.position.set(CART.x, 0, CART.z); cart.add(new Build().box(0, 0.52, 0, 1.7, 0.09, 0.95, '#a8713f').box(0, 0.6, 0.46, 1.7, 0.2, 0.05, '#2f7a72', { foot: 0 }).box(0, 0.6, -0.46, 1.7, 0.2, 0.05, '#2f7a72', { foot: 0 }).box(0.84, 0.6, 0, 0.05, 0.2, 0.92, '#2f7a72', { foot: 0 }).box(-1.15, 0.66, 0.3, 0.7, 0.05, 0.05, '#7a5333', { foot: 0 }).box(-1.15, 0.66, -0.3, 0.7, 0.05, 0.05, '#7a5333', { foot: 0 }).add(new THREE.TorusGeometry(0.27, 0.04, 6, 20), '#33303a', 0.45, 0.3, 0.52, { foot: 0 }).add(new THREE.TorusGeometry(0.27, 0.04, 6, 20), '#33303a', -0.45, 0.3, 0.52, { foot: 0 }).mesh(p.toy, true)); scene.add(cart);
    for (let i = 0; i < 15; i++) this.drop(CORNER.x + ((i * 1.37) % 3.4) - 1.7, CORNER.z + ((i * 0.71) % 1.5) - 0.5, i > 9 ? 0.3 : 0);
    FIX_IDS.forEach((id, i) => { const g = fix(id, p); g.position.set(-26.6 + i * 2.05, 0, 1.7); g.visible = false; this.fixes.set(id, g); scene.add(g); });
    this.art = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.75), new THREE.MeshLambertMaterial({ transparent: true, map: canvasTexture(1024, 332, (g, w, h) => { g.fillStyle = '#f7c95c'; g.fillRect(0, 0, w, h); g.fillStyle = '#a23a1f'; g.fillRect(0, h * 0.8, w, h); const C = ['#8e1d3f', '#2f7a72', '#e4572e', '#2b5a1c']; for (let i = 0; i < 7; i++) { const x = 90 + i * 141, y = h * 0.4 + (i % 2) * 34; for (let q = 0; q < 12; q++) { g.save(); g.translate(x, y); g.rotate((q * Math.PI) / 6); g.fillStyle = C[(i + (q % 2)) % 4]; g.beginPath(); g.ellipse(0, -40, 11, 30, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#fff0c0'; g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); } }) })); this.art.position.set(CORNER.x, 0.98, FRONT - 1.2); this.art.visible = false; scene.add(this.art);
    this.renderer.shadowMap.needsUpdate = true; if (this.o.reduced) this.intro = 99; void this.renderer.compileAsync(scene, this.camera).catch(() => {});
  }

  /* ---------------------------------------------------------------- input */
  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase, muted, film } = cityHud.get(), code = e.code; if (!/^(Key[WASDPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/.test(code) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (code === 'Space' && phase !== 'play' && phase !== 'intro' && e.target instanceof HTMLButtonElement) return;
    e.preventDefault(); e.stopPropagation(); if (e.repeat) return; this.o.onKey(code, true); if (phase !== 'paused') this.sound.start(); if (phase === 'lost' || phase === 'won' || phase === 'broken') return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; } if (code === 'KeyM') { this.setMuted(!muted); return; }
    if (phase === 'intro') this.intro = 99; if (phase === 'paused') return; this.keys.add(code); if (code === 'Space') { if (film) this.fast = true; else this.act(); }
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.pointer = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onLost = (e: Event) => { e.preventDefault(); cityHud.set({ phase: 'broken' }); };
  private readonly onDown = (e: PointerEvent) => { const { phase, step, film } = cityHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'intro') { this.intro = 99; return; } if (film) { this.fast = true; return; } this.pointer = { x: e.clientX, y: e.clientY }; if (step === 'sort' && phase === 'play') { const p = this.world(e.clientX, e.clientY, BIN_Z + 0.4); const i = p && p.y > -0.2 && p.y < 2.2 ? BIN_AT.findIndex((x) => Math.abs(x - p.x) < 0.7) : -1; if (i >= 0) { this.pointer = null; this.throwTo(i); } } };
  private readonly onMove = (e: PointerEvent) => { const w = window.innerWidth, h = window.innerHeight; this.sway.set((e.clientX / w - 0.5) * 1.3, -(e.clientY / h - 0.5) * 0.7, 0); if (this.pointer) this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onUp = () => { this.pointer = null; };
  /** the place under the pointer: on the ground, or on an upright plane at depth `z` */
  private world(x: number, y: number, z?: number): THREE.Vector3 | null { const r = this.renderer.domElement.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera); return this.ray.ray.intersectPlane(z === undefined ? new THREE.Plane(V(0, 1, 0), 0) : new THREE.Plane(V(0, 0, 1), -z), V()); }
  /** where the pointer is held on the school wall; null = not on the wall */
  private rubAt(): THREE.Vector3 | null { const p = this.pointer && this.world(this.pointer.x, this.pointer.y, WALL.z); return p && p.y > 0 && p.y < 3.2 && p.x > WALL.x0 && p.x < WALL.x1 ? p : null; }
  hold(on: boolean): void { if (on) { this.keys.add('Space'); if (cityHud.get().film) this.fast = true; else if (cityHud.get().phase === 'play') this.act(); } else this.keys.delete('Space'); }
  pause(on: boolean): void { const { phase } = cityHud.get(); if (on && (phase === 'play' || phase === 'intro')) { this.keys.clear(); this.pointer = null; this.sound.hush(true); cityHud.set({ phase: 'paused' }); } if (!on && phase === 'paused') { this.sound.hush(false); cityHud.set({ phase: this.intro < 5.4 ? 'intro' : 'play' }); } }
  setMuted(m: boolean): void { this.sound.setMuted(m); cityHud.set({ muted: m }); }

  /* ---------------------------------------------------------------- small helpers */
  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: CityFact): void { this.noteOff = this.time + 7.5; cityHud.set({ note: { id: ++this.noteId, tone, text, fact } }); }
  private miss(text: string, fact?: CityFact): void { this.sound.wrong(); cityHud.set((h) => ({ wrong: h.wrong + 1 })); this.say('wrong', text, fact); }
  private tween(d: number, f: (k: number) => void, end?: () => void): void { this.tweens.push({ t: 0, d, f, end }); }
  private arc(m: THREE.Object3D, to: THREE.Vector3, d: number, high: number, end?: () => void): void { const from = m.position.clone(), r = m.rotation.x; this.tween(d, (k) => { m.position.lerpVectors(from, to, k); m.position.y += Math.sin(k * Math.PI) * high; m.rotation.x = r + k * 5; }, () => { m.rotation.x = r; end?.(); }); }
  /** A bag thrown from the hand: first to the side, then in, so that it never flies through what stands there. */
  private toss(m: THREE.Object3D, to: THREE.Vector3, end: () => void): void { const from = m.position.clone(); this.tween(0.6, (k) => { const side = smooth(k / 0.6); m.position.set(lerp(from.x, to.x, side), lerp(from.y, to.y, k) + Math.sin(k * Math.PI) * 0.75, lerp(from.z, to.z, smooth((k - 0.45) / 0.55))); m.rotation.x = Math.sin(k * Math.PI) * 0.7; }, () => { m.rotation.x = 0; end(); }); }
  private burst(at: THREE.Vector3, colours: string[], n: number, speed = 3, g = 7, size = 1): void { for (let i = 0; i < n; i++) { const q = this.flAt++ % 220, a = Math.random() * 6.28; Object.assign(this.fl[q], { t: 0, d: 0.6 + Math.random() * 0.9, g, s: size * (0.6 + Math.random() * 0.8) }); this.fl[q].p.copy(at); this.fl[q].v.set(Math.cos(a) * speed * Math.random(), speed * (0.5 + Math.random() * 0.8), Math.sin(a) * speed * Math.random()); this.flecks.setColorAt(q, new THREE.Color(colours[i % colours.length])); } if (this.flecks.instanceColor) this.flecks.instanceColor.needsUpdate = true; }
  private drop(x: number, z: number, y = 0): THREE.Mesh { const m = bag(this.lane.paints, this.heap.length); m.position.set(x, 0.2 + y, z); m.rotation.y = x * 5; m.scale.setScalar(1.15); this.heap.push(m); this.lane.scene.add(m); return m; }
  private clearHeap(): void { for (const m of this.heap) { m.removeFromParent(); m.geometry.dispose(); } this.heap = []; }
  private take(id: ToolId): void { this.leaveTool(); const m = this.tools.get(id)!; this.held = id; m.position.set(0, 0.02, 0); m.scale.setScalar(1); m.rotation.set(0, 0, 0); this.me.hand.add(m); this.sound.pick(2); cityHud.set(id === 'tongs' ? { tongs: true, held: id } : { held: id }); if (id === 'brush') this.say('info', 'You have the brush. Go close to the wall, hold Space and walk along it.'); if (id === 'hook') this.say('info', 'You have the hook. Go to the blocked end of the drain and hold Space.'); }
  private leaveTool(): void { if (!this.held) return; this.tools.get(this.held)!.visible = false; this.held = null; cityHud.set({ held: null }); this.tip = null; this.goal = null; this.work = 0; this.me.grip = 0; this.me.bend = 0; }
  private go(step: CityStep): void { this.sound.step(); cityHud.set({ step, line: CITY_LINE[step], prompt: null }); }
  private bubble(text: string, good: boolean): THREE.SpriteMaterial { let m = this.bubbles.get(text); if (!m) { m = new THREE.SpriteMaterial({ depthTest: false, map: canvasTexture(640, 220, (g, w, h) => { g.fillStyle = good ? '#e4f2c4' : '#fff1cf'; g.strokeStyle = good ? '#2b5a1c' : '#8e1d3f'; g.lineWidth = 7; g.beginPath(); g.roundRect(8, 8, w - 16, h - 60, 44); g.fill(); g.stroke(); for (const [x, y, r] of [[w / 2, h - 34, 13], [w / 2 + 20, h - 11, 8]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); } g.fillStyle = good ? '#2b5a1c' : '#8e1d3f'; g.textAlign = 'center'; g.textBaseline = 'middle'; let px = 58; g.font = `${px}px ${font.family}`; const q = g.measureText(text).width; if (q > w - 70) { px *= (w - 70) / q; g.font = `${px}px ${font.family}`; } g.fillText(text, w / 2, (h - 52) / 2 + 5); }) }); this.bubbles.set(text, m); } return m; }

  /* ---------------------------------------------------------------- the jobs: what is near, and what Space does */
  private find(): void {
    const { step } = cityHud.get(), P = this.pos, far = (x: number, z: number) => Math.hypot(P.x - x, P.z - z), put = (at: THREE.Vector3, text: string, act: () => void) => { this.aim = { at, text, act }; }; this.aim = null; if (this.busy > 0) return;
    const tool = (id: ToolId, name: string) => { const [x, z] = TOOL_AT[id]; if (this.held !== id && far(x, z) < 1.5) put(V(x, 0.3, z), `Take ${name}`, () => this.take(id)); };
    if (step === 'collect') {
      tool('tongs', 'the tongs'); let best = 1.25, hit: Litter | null = null; for (const l of LITTER) if (!this.gone.has(l.id) && far(...l.at) < best) { best = far(...l.at); hit = l; }
      if (hit) { const l = hit; put(V(l.at[0], floorAt(l.at[1]), l.at[1]), `Pick up: ${l.name}`, () => this.pickUp(l)); }
    } else if (step === 'sort') { const i = this.binNear(); if (i >= 0 && this.queue.length && !this.flying) put(V(BIN_AT[i], 0.1, BIN_Z + 0.6), `Throw into: ${BINS[i].name}`, () => this.throwTo(i)); }
    else if (step === 'wall') tool('brush', 'the brush');
    else if (step === 'drain') {
      if (this.held !== 'hook') tool('hook', 'the hook'); else if (this.clump >= 0) { const near = far(CART.x, CART.z) < 2.7; put(near ? V(CART.x, 0.2, CART.z + 0.6) : V(P.x, 0, P.z + 0.3), near ? 'Put it on the cart' : 'Put it down here', () => this.putClump(near)); }
      else if (far(GRATE - 0.6, DRAIN.z + 0.9) < 1.5 && this.pulled < CLUMPS) put(V(GRATE - 0.5, 0.1, DRAIN.z + 0.7), 'Hold to pull it out', () => {});
    } else if (step === 'corner') {
      if (this.carry) { if (far(CORNER.x, CORNER.z + 1.2) < 2.9) put(V(CORNER.x, 0.2, CORNER.z + 1), 'Put it in the corner', () => this.place()); }
      else for (const id of FIX_IDS) { const g = this.fixes.get(id)!; if (g.visible && !cityHud.get().placed.includes(id) && far(g.position.x, g.position.z) < 1.15) put(V(g.position.x, 0, g.position.z + 0.3), `Take ${FIXES[id].name}`, () => this.fetch(id)); }
    }
  }
  private act(): void { if (cityHud.get().phase !== 'play' || this.busy > 0) return; if (this.aim) this.aim.act(); else this.explain(); }
  /** Space with nothing to do: say why, never stay silent. This is no wrong move. */
  private explain(): void {
    const { step } = cityHud.get();
    if (step === 'wall' && this.held !== 'brush') this.say('info', 'Your hands are empty. The brush stands beside the blue bucket, at the right end of the wall: follow the yellow arrow and press Space there.');
    else if (step === 'wall' && !this.atWall()) this.say('info', 'Go close to the school wall, then hold Space.');
    else if (step === 'drain' && this.held !== 'hook') this.say('info', 'Your hands are empty. The hook stands at the right end of the drain: follow the yellow arrow and press Space there.');
  }
  /** The tip of the tool follows `tip`, seen from him, so it never lags behind when he walks. */
  private useTool(dt: number): void {
    const id = this.held, on = !!this.tip && (id === 'brush' || id === 'hook'); this.work = damp(this.work, on ? 1 : 0, on ? 11 : 8, dt); if (id !== 'brush' && id !== 'hook') return; const P = this.pos, r = this.me.root.rotation.y, s = Math.sin(r), c = Math.cos(r);
    if (this.tip) { const x = this.tip.x - P.x, z = this.tip.z - P.z, k = this.work < 0.35 ? 30 : id === 'brush' && this.work > 0.8 ? 45 : 15; this.tipAt.set(damp(this.tipAt.x, x * c - z * s, k, dt), damp(this.tipAt.y, this.tip.y - P.y, k, dt), damp(this.tipAt.z, x * s + z * c, k, dt)); }
    const a = this.tipAt; this.tipNow.set(P.x + a.x * c + a.z * s, P.y + a.y, P.z - a.x * s + a.z * c); const w = this.wielded; wield(TOOLS[id], P, this.tipNow, w); this.me.reach[0].copy(w.left); this.me.reach[1].copy(w.right); this.me.grip = this.work; this.me.bend = this.work * TOOLS[id].bend(a.y);
  }
  private atWall(): boolean { return this.pos.x > WALL.x0 - 0.3 && this.pos.x < WALL.x1 + 0.4 && this.pos.z < -2.5; }
  private binNear(): number { const { x, z } = this.pos; if (z > 0.6) return -1; let best = 0.95, at = -1; BIN_AT.forEach((b, i) => { if (Math.abs(b - x) < best) { best = Math.abs(b - x); at = i; } }); return at; }

  private pickUp(l: Litter): void {
    if (l.sharp && this.held !== 'tongs') { const text = 'Broken glass cuts. Never pick it up with your hand. Something that can hold it for you hangs on a pole beside the chai cart: follow the yellow arrow.'; if (this.hint) this.say('wrong', text); else this.miss(text); this.hint = true; return; }
    const m = this.bits.get(l.id)!; this.gone.add(l.id); this.busy = 0.75; this.pose = 'pick'; const n = this.gone.size;
    this.tween(0.36, () => {}, () => { this.sound.pick(n); if (l.sharp) this.sound.clink(); this.pose = 'free'; const from = m.position.clone(); this.tween(0.42, (k) => { m.position.set(lerp(from.x, this.pos.x, k), lerp(from.y, floorAt(this.pos.z) + 0.9, k) + Math.sin(k * 3.14) * 0.9, lerp(from.z, this.pos.z - 0.1, k)); m.rotation.y += 0.25; m.scale.setScalar(1.25 * (1 - k * 0.75)); }, () => {
      m.visible = false; this.burst(V(this.pos.x, 1.2, this.pos.z), ['#ffe27a', '#fff6d8'], 8, 1.6, 5, 0.7); this.me.load(n / FULL, true); cityHud.set({ collected: n });
      if (l.sharp) this.say('good', 'Well done! The tongs kept your fingers safe, and paper goes around the glass.'); if (n === 1) this.say('info', 'Into the sack! It is lighter to carry it now than to see it here every day.'); if (n === LITTER.length) { this.leaveTool(); this.queue = [...LITTER].sort((a, b) => ((a.id.length * 7 + a.at[0]) % 5) - ((b.id.length * 7 + b.at[0]) % 5)); this.go('sort'); this.showNext(); this.say('good', 'The lane is free of litter. Now walk to the four bins with your sack.'); } }); });
  }
  private showNext(): void { const l = this.queue[0]; cityHud.set({ item: l?.name ?? null }); if (!l) return; const m = this.bits.get(l.id)!; m.visible = true; this.me.over.add(m); m.position.set(0, 0, 0); m.rotation.set(0.35, 0, 0); this.tween(0.35, (k) => m.scale.setScalar(1.3 * spring(k))); this.me.load(this.queue.length / FULL); }
  private throwTo(i: number): void {
    const l = this.queue[0]; if (!l || this.flying || !this.bins[i]) return; this.flying = true; this.pose = 'wave'; this.busy = 0.35; const m = this.bits.get(l.id)!, b = this.bins[i]; this.me.over.getWorldPosition(this.tmp); this.lane.scene.add(m); m.position.copy(this.tmp); this.sound.whoosh(); b.open = true;
    this.arc(m, V(BIN_AT[i], 1.0, BIN_Z), 0.55, 1.3, () => {
      this.pose = 'free'; const right = BINS[i].id === l.bin, at = V(BIN_AT[i], 1.5, BIN_Z + 0.2);
      if (right) { m.visible = false; this.flying = false; this.queue.shift(); b.thump(); this.sound.thud(); this.sound.good(); this.burst(at, [BINS[i].colour, '#ffe27a', '#fff6d8'], 26, 3.4); cityHud.set((h) => ({ sorted: h.sorted + 1 })); this.say('good', `${l.name}: ${l.good}`, l.fact); if (this.queue.length) this.showNext(); else this.sorted(); }
      else { b.no(); this.burst(at, ['#6b5a3a', '#4a4a3a', '#8a7a4a'], 22, 2.6, 6, 1.3); this.miss(`${l.name}: ${wrongBin(l, BINS[i].id)}`); this.arc(m, V(this.pos.x, 2.1, this.pos.z), 0.6, 1.1, () => { this.flying = false; this.showNext(); }); }
    });
  }
  private sorted(): void { cityHud.set({ item: null }); this.noSack(); this.tween(2.6, () => {}, () => { this.go('wall'); this.say('good', 'Well done! Everything is in the right bin. Next: clean the school wall.'); }); }
  private noSack(): void { this.sackOn = false; this.me.load(null); }
  private scrubbing(dt: number): void {
    const { step, phase } = cityHud.get(), near = this.atWall(), space = this.keys.has('Space'), rub = step === 'wall' && !space ? this.rubAt() : null; const on = step === 'wall' && phase === 'play' && this.held === 'brush' && near && this.busy <= 0 && (space || (!!rub && Math.abs(rub.x - this.pos.x) < 1.9)); let touch = false;
    if (on) {
      // Space: one walk along the wall cleans it: the strokes, the pace (move) and the width (wall.ts) belong together
      // Mouse: the brush goes where the pointer is, as far as his arm reaches
      const x = rub ? clamp(rub.x, WALL.x0 + 0.2, WALL.x1 - 0.2) : this.pos.x + Math.sin(this.time * 2.2) * 0.04, y = rub ? clamp(rub.y, 0.41, 2.69) : 1.55 + Math.sin(this.time * 7.6) * 1.14;
      this.tip = V(clamp(x, this.pos.x - 0.75, this.pos.x + 0.75), y, WALL.z + 0.03); const q = this.tipNow; touch = this.work > 0.8 && Math.abs(q.z - WALL.z) < 0.16; // dirt only comes off where the bristles are
      if (touch) { const was = this.brushWas ?? new THREE.Vector2(q.x, q.y); if (this.wall.scrub(q.x, q.y, was.x, was.y)) this.burst(V(q.x + Math.random() * 0.3 - 0.15, q.y, WALL.z + 0.12), ['#ffffff', '#e8fbff', '#d6f2fa'], 2, 0.5, 5, 1.3); else if (Math.random() < 0.25) this.burst(V(q.x, q.y - 0.05, WALL.z + 0.1), ['#ffffff', '#cfeaf4'], 1, 0.25, 6, 0.9); this.brushWas = new THREE.Vector2(q.x, q.y); }
    }
    if (step === 'wall' && !on) this.tip = null; if (!touch) this.brushWas = null; this.sound.scrub(touch); if (step === 'wall' && this.busy <= 0) this.pose = on ? 'scrub' : 'free'; if (on) this.me.face(-0.42, -0.9, dt, 14);
    const k = Math.min(1, this.wall.done / 0.95); if (step === 'wall' && Math.floor(k * 100) !== Math.floor(cityHud.get().wall * 100)) cityHud.set({ wall: k });
    if (step === 'wall' && k >= 1) { this.wall.finish(this.time); this.leaveTool(); this.pose = 'free'; cityHud.set({ wall: 1, step: 'drain', line: 'Look at the wall!' }); this.sound.win(); this.busy = 3.6; this.shot = { eye: V(-14.2, 3, 8.6), look: V(-14.2, 1.7, -5) }; for (let i = 0; i < 6; i++) this.burst(V(-19 + i * 2, 2.4, -4.4), ['#ffe27a', '#f59a1c', '#e8476a', '#fff6d8'], 9, 2.6, 4); this.say('good', 'Clean! The painted dancers have their wall back. It is our duty to look after public property.', 'publicProperty'); this.tween(3.6, () => {}, () => { this.shot = null; this.go('drain'); this.lane.mood('storm', false, 5); this.drain.rain = 0.25; this.drain.level = -0.1; this.sound.rain(0.35); this.sound.morning = false; }); }
  }
  private pulling(dt: number): void {
    const { step } = cityHud.get(); if (step !== 'drain') return; const on = this.aim?.text === 'Hold to pull it out' && (this.keys.has('Space') || (!!this.pointer && Math.hypot(this.pos.x - GRATE + 0.6, this.pos.z - DRAIN.z - 0.9) < 1.4)); if (this.busy <= 0) this.pose = on ? 'pull' : this.clump >= 0 ? 'carry' : 'free';
    const i = this.drain.clumps.findIndex((m) => !m.userData.out), next = i >= 0 ? this.drain.clumps[i] : null, home = i >= 0 ? this.drain.home(i) : null, tug = Math.sin(this.time * 9);
    this.goal = null; let there = false; if (on && home) { const x = home.x - 0.1, z = DRAIN.z + 1.02, off = Math.hypot(this.pos.x - x, this.pos.z - z); there = off < 0.4; if (off > 0.12) this.goal = [x, z]; }
    const was = this.pull; this.pull = on && there && this.work > 0.7 ? Math.min(1, this.pull + dt / 1.15) : Math.max(0, this.pull - dt * 1.6); if (was !== this.pull) cityHud.set({ pull: this.pull });
    if (!this.drop1) this.tip = null;
    if (on && next && home) { // the hook goes in under the lump, and he tugs until it lets go
      const x = home.x - this.pos.x, z = home.z - this.pos.z; this.me.face(x * 0.91 - z * 0.42, z * 0.91 + x * 0.42, dt); const k = this.pull; next.position.set(home.x, home.y + k * 0.14, home.z + k * (0.08 + tug * 0.05)); this.tip = next.position.clone(); this.tip.y += there ? -0.08 : 0.35; if (k > 0.1 && Math.random() < dt * 9) this.burst(V(home.x, 0.1, home.z), ['#5b4a32', '#a9b7b0'], 2, 1.2, 8, 0.8);
    }
    if (this.pull >= 1 && next) { this.pull = 0; cityHud.set({ pull: 0 }); next.userData.out = true; this.clump = i; this.busy = 0.35; this.sound.plop(); this.burst(V(home!.x, 0.2, home!.z), ['#5b4a32', '#8a7a5a', '#a9b7b0'], 20, 2.4, 8, 1.2); }
    if (this.clump >= 0 && !this.drop1) { const r = this.me.root.rotation.y; this.tip = V(this.pos.x + Math.sin(r) * 0.95, this.pos.y + 0.62, this.pos.z + Math.cos(r) * 0.95); }
    if (this.drop1) { // over the cart (or the road), then the lump slides off
      const q = this.drop1, x = q.to.x - this.pos.x, z = q.to.z - this.pos.z, l = Math.hypot(x, z); q.t += dt; this.busy = Math.max(this.busy, 0.1); this.me.face(x, z, dt); if (l > 1.3 && q.t < 0.8) this.goal = [q.to.x - (x / l) * 1.25, q.to.z - (z / l) * 1.25]; const k = Math.min(1, 1.45 / l); this.tip = V(this.pos.x + x * k, q.to.y + 0.3, this.pos.z + z * k); if (q.t > 0.4 && (l < 1.35 || q.t > 0.8)) { this.drop1 = null; this.goal = null; this.tip = null; q.go(); }
    }
    if (this.clump >= 0) { const m = this.drain.clumps[this.clump]; m.position.lerp(this.tmp.copy(this.tipNow).setY(this.tipNow.y + 0.1), 1 - Math.exp(-26 * dt)); m.rotation.z = Math.sin(this.time * 5) * 0.12; if (Math.random() < dt * 7) this.burst(V(m.position.x, m.position.y - 0.12, m.position.z), ['#6b5a3a', '#9fb0ac'], 1, 0.15, 7, 0.7); }
    // what lies on the road is washed back into the drain
    for (let q = this.loose.length - 1; q >= 0; q--) { const l = this.loose[q]; l.t -= dt; if (l.t > 0) continue; this.loose.splice(q, 1); const m = this.drain.clumps[l.i], from = m.position.clone(), to = this.drain.home(l.i); this.tween(1.6, (k) => { m.position.lerpVectors(from, to, smooth(k)); m.position.y += k < 0.75 ? 0.05 : 0; }, () => { m.userData.out = false; this.pulled--; this.sound.plop(); this.waterNow(); }); this.miss('You left it on the road, and the rain washed it straight back into the drain.'); }
  }
  private waterNow(): void { const k = this.pulled / CLUMPS; this.drain.level = lerp(0.16, -0.1, k); this.drain.flood = lerp(0.85, 0.35, k); this.drain.rain = 0.5 + k * 0.4; this.drain.flow = 0.2 + k * 0.6; this.sound.rain(0.5 + k * 0.6); cityHud.set({ clumps: this.pulled }); }
  private putClump(cart: boolean): void {
    const i = this.clump, m = this.drain.clumps[i], r = this.me.root.rotation.y, n = this.load.length; this.pulled++; this.pull = 0;
    const fall = (to: THREE.Vector3, end: () => void) => { this.clump = -1; const from = m.position.clone(), turn = m.rotation.z; this.tween(0.24, (k) => { m.position.lerpVectors(from, to, k); m.position.y = lerp(from.y, to.y, k * k); m.rotation.z = turn * (1 - k); }, end); };
    if (!cart) { let to = V(this.pos.x + Math.sin(r) * 0.95, 0.14, this.pos.z + Math.cos(r) * 0.95); if (to.z < KERB + 0.3 || this.lane.blocks.some((b) => Math.abs(to.x - b.x) < b.w / 2 + 0.25 && Math.abs(to.z - b.z) < b.d / 2 + 0.25)) to = V(this.pos.x, 0.14, this.pos.z + 0.8); this.drop1 = { to, t: 0, go: () => fall(to, () => { this.sound.plop(); this.loose.push({ i, t: 1.8 }); this.waterNow(); }) }; return; }
    const [x, y, z] = [[0.45, 0, 0.22], [0.42, 0, -0.14], [0, 0, 0.22], [-0.03, 0, -0.14], [0.2, 0.22, 0.06]][n % 5], to = V(CART.x + x, 0.78 + y, CART.z + z); this.load.push(i);
    this.drop1 = { to, t: 0, go: () => fall(to, () => { this.sound.thud(); this.waterNow(); if (n === 0) this.say('good', 'Bags and packets! Plastic does not rot, so it stays in the drain and blocks it.', 'staysLong'); if (this.load.length >= CLUMPS) { this.leaveTool(); this.run(this.freed()); } }) };
  }

  /* ---------------------------------------------------------------- the little films */
  private run(s: Script): void { this.job = null; this.goal = null; this.tip = null; this.crowd.clear(); this.script = s; this.wait = 0; this.fast = false; this.keys.clear(); this.pointer = null; }
  private *freed(): Script {
    this.clockOn = false; cityHud.set({ film: 'The drain is open', prompt: null }); this.pose = 'wave'; this.shot = { eye: V(18.2, 5.2, 4.6), look: V(18.2, 0.1, -2.3) }; Object.assign(this.drain, { flow: 2.6, level: -0.36, flood: 0, rain: 1 }); this.sound.gush(); this.say('good', 'The water runs again. It can rain as much as it likes: the lane stays dry.'); yield 4.2;
    this.lane.mood('clear', false, 3); this.drain.rain = 0; this.drain.rainbow = 1; this.sound.rain(0); this.sound.morning = true; this.pose = 'free'; this.shot = { eye: V(8, 5.6, 17), look: V(8, 5, -4), k: 1.4 }; yield 3.4;
    // the truck comes for the four bins
    cityHud.set({ film: 'The truck is here', line: CITY_LINE.truck }); this.pos.set(7.6, 0, 0.2); this.me.root.rotation.y = 0.9; this.shot = { eye: V(11.6, 4.4, 11.4), look: V(11.6, 1.9, -2.4), k: 1.6 }; const t = this.truck.root; t.visible = true; t.rotation.y = Math.PI; t.position.set(34, 0, 2.2); this.sound.near = 0.85; this.tween(3.2, (k) => { t.position.x = lerp(34, 12.1, 1 - (1 - k) ** 2.4); }); yield 3.3;
    this.pose = 'wave'; this.crews.forEach((c, i) => { c.root.visible = true; c.root.position.set(8.4 + i * 7.6, 0, 3.4); c.pose = 'wave'; c.root.rotation.y = i ? -0.5 : 0.5; }); yield 0.8;
    for (let i = 0; i < 4; i++) { const b = this.bins[i], door = this.truck.doors[3 - i]; b.open = true; b.thump(); for (let q = 0; q < 3; q++) { const m = bag(this.lane.paints, i + q); m.position.set(BIN_AT[i], 1.2, BIN_Z); m.scale.setScalar(0.9); this.lane.scene.add(m); this.tween(q * 0.16 + 0.01, () => {}, () => this.arc(m, V(12.1 - door.x, 1.9, 2.2), 0.7, 2.1, () => { m.removeFromParent(); m.geometry.dispose(); this.burst(V(12.1 - door.x, 2.1, 2.2), [BINS[i].colour, '#fff6d8'], 8, 2); })); } this.sound.pick(i); yield 0.75; b.open = false; }
    yield 0.5; yield* this.emptyCart();
    this.say('info', '“Namaste! When waste is sorted, our hands are safe and the work is quick. Thank you.”', 'sanitaryBin'); yield 3.8;
    this.crews.forEach((c) => { c.root.visible = false; }); this.tween(3, (k) => { t.position.x = lerp(12.1, -22, k * k); }); yield 2.6; this.sound.near = 0; t.visible = false; this.pose = 'free';
    yield* this.nightFilm(true);
  }
  /** One of the crew lifts the lumps from the cart, turns round and lays them in the tray of the truck. */
  private *emptyCart(): Script {
    const c = this.crews[1], R = c.root, Z = 1.13, t = this.truck.root, wide = this.shot; this.shot = { eye: V(19.6, 4.1, 6), look: V(15.1, 0.8, 1.1), k: 2.2 }; this.say('good', 'The muck from the drain goes along too. It is wet and mixed, so it gets its own tray and never touches the sorted waste.');
    const lumps = [...this.load].reverse().map((i) => this.drain.clumps[i]); if (!lumps.length) return; c.pose = 'free'; const x0 = lumps[0].position.x; R.userData.v = 1.6;
    this.tween(1, (k) => { const way = [[16, 3.4], [16.4, 2.2], [16.4, Z], [x0, Z]], q = Math.min(2.999, k * 3), n = Math.floor(q), a = way[n], b = way[n + 1]; R.position.set(lerp(a[0], b[0], q - n), 0, lerp(a[1], b[1], q - n)); c.face(k > 0.9 ? 0 : b[0] - a[0], k > 0.9 ? -1 : b[1] - a[1], 0.016, 12); }, () => { R.userData.v = 0; }); yield 1.05;
    for (let n = 0; n < lumps.length; n++) {
      const m = lumps[n], rest = m.position.clone(), from = R.position.x, r0 = R.rotation.y, spin = Math.atan2(Math.sin(Math.PI - r0), Math.cos(Math.PI - r0)), slot = V(t.position.x + 3.2 + [0.24, -0.24, 0.24, -0.24, 0][n], n > 3 ? 0.98 : 0.78, t.position.z + [-0.28, -0.28, 0.24, 0.24, 0][n]), at = V(), mid = V();
      this.tween(1, (k) => {
        const walk = smooth(k / 0.2), turn = smooth((k - 0.45) / 0.27); R.position.x = lerp(lerp(from, rest.x, walk), slot.x, turn); R.rotation.y = r0 + spin * walk - Math.PI * turn; R.userData.v = k < 0.2 && Math.abs(from - rest.x) > 0.1 ? 0.8 : 0; const s = Math.sin(R.rotation.y), q = Math.cos(R.rotation.y); mid.set(R.position.x + s * 0.42, 0.95, R.position.z + q * 0.42);
        if (k < 0.74) m.position.lerpVectors(rest, mid, smooth((k - 0.28) / 0.17)); else { m.position.lerpVectors(at, slot, (k - 0.74) / 0.18 > 1 ? 1 : (k - 0.74) / 0.18); } if (k < 0.74) at.copy(m.position);
        c.bend = 0.45 * smooth((k - 0.1) / 0.15) * (1 - smooth((k - 0.32) / 0.15)); c.grip = smooth((k - 0.1) / 0.15) * (1 - smooth((k - 0.76) / 0.12)); for (const i of [0, 1]) c.reach[i].set(m.position.x + (i ? 0.2 : -0.2) * q, m.position.y - 0.03, m.position.z - (i ? 0.2 : -0.2) * s);
      }, () => { m.position.copy(slot); t.attach(m); this.sound.thud(); this.burst(slot, ['#5b4a32', '#8a7a5a'], 6, 1, 8, 0.8); }); yield 1.02;
    }
    c.grip = 0; c.bend = 0; c.pose = 'wave'; this.load.length = 0; yield 0.7; this.shot = wide;
  }
  /** In the morning the truck takes the bags of the night, so that there is room to work in the corner. */
  private *fetchBags(): Script {
    if (!this.heap.length) return; const t = this.truck.root, stop = -25.6; this.pos.set(-15.2, 0.2, -2.6); this.shot = { eye: V(-21.6, 5.3, 13), look: V(-22.4, 1.3, -1.6), k: 2.4 }; t.visible = true; t.rotation.y = Math.PI; t.position.set(-6, 0, 3.2); this.sound.near = 0.7; this.tween(1.7, (k) => { t.position.x = lerp(-6, stop, 1 - (1 - k) ** 2); }); yield 1.8;
    this.crews.forEach((c, i) => { c.root.visible = true; c.root.position.set(i ? -19.4 : -25.4, 0.2, -2.3); c.root.rotation.y = i ? -0.5 : 0.5; c.pose = 'wave'; }); const bags = this.heap; this.heap = [];
    bags.forEach((m, i) => this.tween(0.05 + i * 0.2, () => {}, () => this.arc(m, V(stop + 3.2 + (i % 2) * 0.3 - 0.15, 0.9, 3.2), 0.6, 1.5, () => { this.sound.thud(); m.removeFromParent(); m.geometry.dispose(); }))); yield 0.9 + bags.length * 0.2;
    this.crews.forEach((c) => { c.root.visible = false; }); this.tween(1.5, (k) => { t.position.x = lerp(stop, -48, k * k); }); yield 1.55; t.visible = false; this.sound.near = 0;
  }
  private *nightFilm(first: boolean): Script {
    const { placed, spent, night } = cityHud.get(); this.tags.forEach((s) => { s.visible = false; }); cityHud.set({ film: first ? 'Night. Listen to them.' : `Night ${night + 1}`, step: 'corner', line: first ? CITY_LINE.watch : 'Shh. Let us see if it works.', bags: null, note: null, prompt: null }); this.clearHeap(); this.sound.morning = false;
    this.pos.set(-15.4, 0, 3.4); this.me.root.rotation.y = -1.9; this.shot = { eye: V(-21.6, 3.1, 7.6), look: V(-22.4, 2, -4), k: 1.8 }; this.lane.mood('night', false, 2.4); yield 2.8;
    let bags = 0, inBin = 0; const ground: { x: number; z: number }[] = [], has = (id: FixId) => placed.includes(id);
    for (let i = 0; i < NIGHT.length; i++) {
      const w = NIGHT[i], ok = has(WHY[w].by), toy = this.night[i], b = bag(this.lane.paints, i), stop = nightStop(i); toy.root.visible = true; toy.root.position.set(-13.5, 0, -1.4); toy.pose = 'free'; b.position.set(0, -0.36, 0); b.scale.setScalar(0.8); toy.hand.add(b);
      const go = (from: number, to: number, end: () => void) => { let was = nightPath(i, ok, from), at = 0; this.tween(to - from, (k) => { const q = nightPath(i, ok, from + k * (to - from)), dx = q.x - was.x, dz = q.z - was.z, dt = (k - at) * (to - from); if (dt > 0 && Math.hypot(dx, dz) > 1e-4) { toy.face(dx, dz, dt, 9); toy.root.userData.v = Math.hypot(dx, dz) / dt; } toy.root.position.set(q.x, damp(toy.root.position.y, floorAt(q.z), 14, dt), q.z); was = q; at = k; }, () => { toy.root.userData.v = 0; end(); }); };
      go(0, NIGHT_STOP, () => {
        this.tween(0.4, (k) => toy.face(0, -1, 0.016 + k * 0.01, 12)); const s = new THREE.Sprite(this.bubble(ok ? WHY[w].fixed : WHY[w].says, ok)); s.renderOrder = 20; s.position.set(stop, 2.75, -2.4); this.lane.scene.add(s); this.tween(2.1, (k) => { const q = spring(Math.min(1, k * 7)) * (k > 0.92 ? (1 - k) / 0.08 : 1); s.scale.set(4.3 * q, 1.48 * q, 1); }, () => s.removeFromParent());
        this.tween(1.5, () => {}, () => { if (!ok) { toy.hand.getWorldPosition(this.tmp); this.lane.scene.add(b); b.position.copy(this.tmp); b.scale.setScalar(1.15); this.heap.push(b); const bin = has('bigbin') && !inBin; if (bin) inBin++; else bags++; const spot = nightSpot(i, thingsAt(placed), ground), to = bin ? V(CORNER.x + PLACE.bigbin[0], 1.37, CORNER.z + PLACE.bigbin[1]) : V(spot.x, 0.2, spot.z); if (!bin) ground.push(spot); this.toss(b, to, () => this.sound.thud()); } else this.sound.pick(i);
          this.tween(NIGHT_GO - NIGHT_STOP - 1.5, () => {}, () => go(NIGHT_GO, NIGHT_END, () => { toy.root.visible = false; if (ok) b.removeFromParent(); })); });
      }); yield NIGHT_GAP;
    }
    yield NIGHT_END - NIGHT_GAP + 0.4; this.lane.mood('morning', false, 2.2); this.sound.morning = true; yield 2.4; yield* this.fetchBags();
    if (first) { cityHud.set({ film: null, line: CITY_LINE.corner }); FIX_IDS.forEach((id, i) => { const g = this.fixes.get(id)!; g.visible = true; this.tween(0.35 + i * 0.12, (k) => g.scale.setScalar(Math.max(0.01, spring(k)))); }); this.shot = null; this.say('info', 'Six bags in one night, and each of them had a reason. The truck took them, but tonight they come back.'); return; }
    const bad = placed.filter((id) => FIXES[id].useless && !spent.includes(id)); cityHud.set({ night: night + 1, bags });
    if (!bags) { yield* this.wonFilm(); return; }
    this.sound.wrong(); this.say('wrong', bad.length ? bad.map((id) => FIXES[id].useless).join(' ') : 'Somebody still had a reason to come.'); cityHud.set((h) => ({ wrong: h.wrong + bad.length, film: null, line: CITY_LINE.again, spent: [...h.spent, ...bad] }));
    for (const id of bad) { const s = new THREE.Sprite(this.bubble('It did not help', false)); s.renderOrder = 20; s.position.set(CORNER.x + PLACE[id][0], id === 'bigbin' ? 2.05 : 2.4, CORNER.z + PLACE[id][1]); this.lane.scene.add(s); this.tags.push(s); this.tween(0.5, (k) => { const q = Math.max(0.01, spring(k)); s.scale.set(1.9 * q, 0.654 * q, 1); }); } this.tags.forEach((s) => { s.visible = true; }); this.shot = null; this.renderer.shadowMap.needsUpdate = true;
  }
  private *wonFilm(): Script {
    cityHud.set({ film: 'Not one bag', line: CITY_LINE.won }); this.sound.win(); this.sound.near = 0.5; this.shot = { eye: V(-22, 3.4, 9), look: V(-22.6, 1.9, -4), k: 1.4 }; FIX_IDS.forEach((id) => { if (!cityHud.get().placed.includes(id)) this.fixes.get(id)!.visible = false; }); this.pos.set(-23.9, 0, -0.9); this.me.root.rotation.y = 0; this.pose = 'wave';
    // and now the corner gets its four bins
    BINS.forEach((_, i) => { const b = new Bin(i, this.lane.paints, true); b.root.position.set(CORNER.x + 0.65 + i * 0.82, 0.2, CORNER.z + 1.9); this.lane.scene.add(b.root); this.tween(0.5 + i * 0.18, (k) => b.root.scale.setScalar(Math.max(0.01, spring(k)) * 0.72)); });
    this.night.forEach((t, i) => { t.root.visible = true; t.root.userData.v = 0; t.pose = 'wave'; t.root.position.set(-26.8 + i * 1.12 + (i > 2 ? 3.8 : 0), 0, -0.9 - (i % 2) * 0.5); t.root.rotation.y = 0; }); for (let i = 0; i < 9; i++) { this.burst(V(-26 + ((i * 2.3) % 7), 4.6, -1.5), ['#f59a1c', '#ffd23e', '#e8476a', '#fff6d8', '#74ac45'], 20, 2, 1.7, 1.3); yield 0.6; }
    const { wrong } = cityHud.get(), seconds = Math.floor(this.clock), stars = 1 + (wrong <= CITY_STAR_WRONG ? 1 : 0) + (CITY_TIME - seconds >= CITY_STAR_LEFT ? 1 : 0); saveResult(CITY, { stars, seconds }); cityHud.set({ phase: 'won', film: null, stars, seconds, note: null, prompt: null });
  }
  /** Space beside a thing: he walks round to its front, bends and lifts it. */
  private fetch(id: FixId): void {
    const g = this.fixes.get(id)!.position, h = HOLDS[id], P = this.pos, z = g.z + h.d, path: [number, number][] = []; if (P.z < z - 0.12) { const w = h.half + 0.38, x = Math.abs(P.x - g.x) < w ? g.x + (P.x < g.x ? -w : w) : P.x; path.push([x, P.z], [x, z]); } path.push([g.x, z]); this.carry = id; this.lift = 0; this.grip = 0; this.job = { id, put: false, path, phase: 'walk', t: 0, slip: V() };
  }
  /** Space at the corner: he walks to the place, bends and sets it down. */
  private place(): void {
    const id = this.carry!, x = CORNER.x + PLACE[id][0], z = CORNER.z + PLACE[id][1] + HOLDS[id].d, path: [number, number][] = this.pos.z < -2.3 ? [[this.pos.x, -2.2]] : []; path.push([x, -2.2], [x, z]); this.job = { id, put: true, path, phase: 'walk', t: 0, slip: V() };
  }
  private working(dt: number): void {
    const j = this.job; if (!j) return; const h = HOLDS[j.id], g = this.fixes.get(j.id)!, P = this.pos, next = (phase: typeof j.phase) => { j.phase = phase; j.t = 0; }; this.busy = Math.max(this.busy, 0.1); j.t += dt; this.goal = null;
    if (j.phase === 'walk') { const [x, z] = j.path[0]; if (Math.hypot(P.x - x, P.z - z) < 0.05) { j.path.shift(); j.t = 0; if (!j.path.length) next('face'); } else if (j.t > 3) { if (!j.put) this.carry = null; this.job = null; } else this.goal = [x, z]; return; } // somebody is in the way: try again
    if (j.phase === 'face') { this.me.face(0, -1, dt, 16); if (j.t > 0.32) { this.me.root.rotation.y = Math.PI; if (j.put) { hold(g, h, 0, P, Math.PI); j.slip.set(CORNER.x + PLACE[j.id][0], 0.2, CORNER.z + PLACE[j.id][1]).sub(g.position); next('move'); } else next('reach'); } return; }
    if (j.phase === 'reach') { const k = smooth(j.t / 0.32); this.grip = k; this.me.bend = h.bend * k; if (j.t > 0.36) { const was = g.position.clone(); hold(g, h, 0, P, Math.PI); j.slip.copy(was).sub(g.position); this.sound.pick(1); next('move'); } return; }
    if (j.phase === 'move') {
      const k = smooth(j.t / 0.75); this.lift = j.put ? 1 - k : k; this.me.bend = bendAt(h, this.lift); if (k < 1) return; if (!j.put) { this.job = null; return; }
      const at = V(CORNER.x + PLACE[j.id][0], 0.2, CORNER.z + PLACE[j.id][1]); g.position.copy(at); g.rotation.set(0, 0, 0); this.carry = null; this.sound.thud(); this.burst(at.setY(0.3), ['#d9c39a', '#ffe27a', '#fff6d8'], 14, 1.6); this.renderer.shadowMap.needsUpdate = true; if (j.id === 'garden') { this.art.visible = true; this.tween(0.7, (q) => { (this.art.material as THREE.MeshLambertMaterial).opacity = q; }); } next('let go'); return;
    }
    const k = smooth(j.t / 0.35); this.grip = 1 - k; this.me.bend = h.bend * (1 - k); if (k < 1) return; this.job = null; const placed = [...cityHud.get().placed, j.id]; cityHud.set({ placed }); if (placed.length - cityHud.get().spent.length === 3) { this.busy = 1; this.tween(0.6, () => {}, () => this.run(this.nightFilm(false))); }
  }
  /** What he carries is in front of him, and his hands are on it. */
  private holding(dt: number): void {
    const id = this.carry ?? (this.job?.phase === 'let go' ? this.job.id : null); if (!id) { this.useTool(dt); if (!this.held || this.held === 'tongs') { this.me.grip = 0; this.me.bend = 0; } return; }
    const h = HOLDS[id], g = this.fixes.get(id)!, j = this.job, moves = !j || j.put ? j?.phase !== 'let go' : j.phase === 'move'; if (moves) { const y = g.position.y; hold(g, h, this.lift, this.pos, this.me.root.rotation.y); if (j?.phase === 'move') g.position.addScaledVector(j.slip, 1 - this.lift); if (id === 'bigbin') g.position.y = damp(y, floorAt(g.position.z), 16, dt); }
    g.updateMatrixWorld(true); h.hands(this.lift).forEach((q, i) => g.localToWorld(this.me.reach[i].set(...q))); this.me.grip = this.grip;
  }

  /* ---------------------------------------------------------------- one frame */
  private readonly frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const raw = this.last ? (now - this.last) / 1000 : 0.016; if (this.even && raw < 0.029) return; this.last = now; const { phase } = cityHud.get(); if (phase === 'paused' || phase === 'broken') return;
    if (!this.even && raw < 0.2 && this.time > 3) { this.pace = this.pace * 0.97 + raw * 0.03; if (this.pace > 0.021) this.even = true; } // an even 30 pictures a second looks calmer than 40 to 50
    this.tick(Math.min(raw, 0.05)); this.renderer.render(this.lane.scene, this.camera); gameDrawn();
    this.slow = raw > 0.2 || this.time < 4 ? 0 : this.slow * 0.98 + (raw > 0.04 ? 0.02 : 0); if (this.slow > 0.7 && this.ratio > 0.8) { this.slow = 0; this.ratio = this.ratio > 1 ? 1 : 0.8; this.resize(); }
  };
  tick(dt: number): void {
    const s = cityHud.get(), quick = this.fast && s.film ? 5 : 1; for (let i = 0; i < quick; i++) this.step(dt);
    const { film, phase, step } = cityHud.get(); if (phase === 'intro') { this.intro += dt; if (this.intro >= 5.4) { cityHud.set({ phase: 'play' }); this.clockOn = true; } }
    const play = cityHud.get().phase === 'play' && !film; this.move(dt, play); if (play) this.find(); else this.aim = null; this.scrubbing(dt); if (play) this.pulling(dt);
    if (play && this.clockOn) { const before = CITY_TIME - this.clock; this.clock += dt; const left = CITY_TIME - this.clock; this.sound.near = 0.06 + 0.5 * (this.clock / CITY_TIME) ** 1.5; if (before > 60 && left <= 60) this.say('info', 'The truck is in the next lane! One minute left.'); if (left < 10 && Math.ceil(before) !== Math.ceil(left)) this.sound.tick(); if (left <= 0) { this.clockOn = false; this.keys.clear(); this.sound.timeUp(); cityHud.set({ phase: 'lost', seconds: CITY_TIME, note: null, prompt: null }); } else if (Math.floor(this.clock) !== cityHud.get().seconds) cityHud.set({ seconds: Math.floor(this.clock) }); }
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; cityHud.set({ note: null }); }
    this.guide(play, step); this.view(dt); this.nameTag(); this.heapName(play && step !== 'corner' && this.heap.length > 0 && this.pos.x < -14);
  }
  /** A student who comes to the corner is told what the dark heap is. */
  private heapName(on: boolean): void {
    if (!on) { if (this.heapTag) this.heapTag.visible = false; return; } if (!this.heapTag) { const s = (this.heapTag = new THREE.Sprite(this.bubble('Garbage bags!', false))); s.renderOrder = 20; s.scale.set(3.4, 1.17, 1); s.material.toneMapped = false; s.material.fog = false; this.lane.scene.add(s); }
    this.heapTag.visible = true; this.heapTag.position.set(CORNER.x, 2.05 + Math.sin(this.time * 2.5) * 0.06, CORNER.z); if (!this.heapSeen) { this.heapSeen = true; this.say('info', 'These are garbage bags. People dump them in this corner. We will come back to it later.'); }
  }
  /** The name stays just above the thing, in his hand and on its way to the bin. */
  private nameTag(): void {
    const l = this.queue[0]; if (!l || !cityHud.get().item) return; const c = this.renderer.domElement, w = c.clientWidth, el = this.o.tagEl, half = el.offsetWidth / 2 + 8; this.camera.updateMatrixWorld(); const q = this.bits.get(l.id)!.getWorldPosition(this.tmp); q.y += 0.42; q.project(this.camera);
    el.style.transform = `translate(${clamp(((q.x + 1) / 2) * w, half, Math.max(half, w - half))}px, ${Math.max(el.offsetHeight + 8, ((1 - q.y) / 2) * c.clientHeight)}px) translate(-50%, -100%)`;
  }
  private step(dt: number): void {
    this.time += dt; u.uTime.value = this.time; this.busy = Math.max(0, this.busy - dt); for (const t of [...this.tweens]) { t.t += dt; const k = Math.min(1, t.t / t.d); t.f(k); if (k >= 1) { this.tweens.splice(this.tweens.indexOf(t), 1); t.end?.(); } }
    if (this.script) { this.wait -= dt; if (this.wait <= 0) { const s = this.script, n = s.next(); if (n.done) { if (this.script === s) { this.script = null; this.fast = false; } } else this.wait += n.value; } }
    this.lane.update(dt, this.time, this.look.x); this.wall.update(this.time); this.drain.update(dt, this.time, this.look.x); this.pup.update(this.time); this.bins.forEach((b) => b.update(dt, this.time)); if (this.truck.root.visible) this.truck.update(dt, this.time, 6);
    this.neighbours(dt); this.hands(dt); for (const p of this.people) p.update(dt, 0); if (Math.sin(this.time * 0.4) > 0.8 && Math.abs(this.pos.x - 5.8) < 4) this.people[0].pose = 'wave'; else this.people[0].pose = 'free'; for (const p of [...this.crews, ...this.night]) if (p.root.visible) p.update(dt, (p.root.userData.v as number) || 0);
    const day = u.uNight.value < 0.3 && u.uWet.value < 0.6; for (const c of this.crows) { c.root.visible = day; if (day && c.update(dt, this.pos)) { this.sound.flap(); this.caw(c, 1); } }
    if (day && (this.cawIn -= dt) < 0) { this.cawIn = 5 + Math.random() * 8; const near = this.crows.filter((c) => Math.abs(c.root.position.x - this.look.x) < 17); if (near.length) this.caw(near[Math.floor(Math.random() * near.length)], 0.75); }
    this.fl.forEach((f, i) => { if (f.t < f.d) { f.t += dt; f.v.y -= f.g * dt; f.p.addScaledVector(f.v, dt); if (f.p.y < 0.03) { f.p.y = 0.03; f.v.set(0, 0, 0); } } const k = f.t < f.d ? f.s * (1 - (f.t / f.d) ** 3) : 0; this.flecks.setMatrixAt(i, this.m4.compose(f.p, this.q4.setFromEuler(this.e4.set(this.time * 5 + i, i, this.time * 3)), this.tmp.setScalar(k))); }); this.flecks.instanceMatrix.needsUpdate = true;
  }
  private move(dt: number, on: boolean): void {
    if (on) this.working(dt); const k = this.keys, d = this.tmp.set(0, 0, 0), goal = on ? this.goal : null; if (goal) d.set(goal[0] - this.pos.x, 0, goal[1] - this.pos.z); else if (on && this.busy <= 0) { if (k.has('KeyA') || k.has('ArrowLeft')) d.x--; if (k.has('KeyD') || k.has('ArrowRight')) d.x++; if (k.has('KeyW') || k.has('ArrowUp')) d.z--; if (k.has('KeyS') || k.has('ArrowDown')) d.z++; if (!d.lengthSq() && this.pointer) { const w = cityHud.get().step === 'wall' && this.held === 'brush' ? this.rubAt() : null, p = w ? null : this.world(this.pointer.x, this.pointer.y); if (w) { const at = this.atWall(); if (!at || Math.abs(w.x - this.pos.x) > 0.7) d.set(w.x - this.pos.x, 0, at ? 0 : WALL.z + 0.97 - this.pos.z); } else if (p) { p.sub(this.pos).setY(0); if (p.length() > 0.35) d.copy(p); } } }
    const left = d.length(), slow = goal ? Math.min(this.job ? 2.6 : 1.8, 0.25 + left * 6) : this.pose === 'scrub' ? 1.4 : this.pose === 'pull' ? 0 : this.clump >= 0 || this.carry ? 3.3 : k.has('ShiftLeft') || k.has('ShiftRight') || (this.pointer && d.length() > 5) ? 7 : 4.5, want = d.lengthSq() ? slow : 0; this.speed = goal ? Math.min(want, this.speed + 12 * dt) : damp(this.speed, want, want ? 9 : 14, dt); const stay = this.pose === 'scrub' && !d.z;
    if (d.lengthSq() || stay) {
      if (d.lengthSq()) d.normalize(); const P = this.pos, r = 0.32, go = goal ? Math.min(left, this.speed * dt) : this.speed * dt; P.x += d.x * go; P.z += d.z * go; if (stay) P.z += clamp(WALL.z + 0.97 - P.z, -1.8 * dt, 1.8 * dt); const { blocks, rounds } = this.solid(true); push(P, r, blocks, rounds);
      const room = this.job || this.drop1 ? null : this.carry ? HOLDS[this.carry].room : this.clump >= 0 ? { d: 0.95, r: 0.2, side: [0] } : null; if (room) { const a = this.me.root.rotation.y, s = Math.sin(a), q = Math.cos(a); for (const w of room.side) { const c = { x: P.x + s * room.d + q * w, z: P.z + q * room.d - s * w }, { x, z } = c; push(c, room.r, blocks, rounds); P.x += c.x - x; P.z += c.z - z; } push(P, r, blocks, rounds); } // what he carries does not go through anything either
      P.x = clamp(P.x, -27, END); P.z = clamp(P.z, P.x < -20.6 ? CORNER.z + (this.heap.length ? 0.6 : 0.1) : FRONT + (this.sackOn ? 0.78 : 0.55), NEAR + 0.7); if (this.pose !== 'scrub' && this.pose !== 'pull' && !this.drop1 && d.lengthSq()) this.me.face(d.x, d.z, dt); }
    this.pos.y = damp(this.pos.y, floorAt(this.pos.z), 16, dt); this.me.root.position.copy(this.pos); this.me.pose = this.pose !== 'free' ? this.pose : this.carry && this.grip > 0 ? 'carry' : cityHud.get().step === 'sort' && this.queue.length && !this.flying ? 'show' : 'free'; this.holding(dt); this.me.update(dt, this.speed); if (this.me.step) this.sound.foot(0.3 + this.speed * 0.025, (this.pos.x - this.look.x) / 14, floorAt(this.pos.z) > 0);
    const near = cityHud.get().step === 'sort' ? this.binNear() : -1; if (!cityHud.get().film && !this.flying) this.bins.forEach((b, i) => { b.open = i === near; }); if (cityHud.get().step === 'sort' && !this.flying && this.queue[0]) this.bits.get(this.queue[0].id)!.rotation.y += dt * 1.4;
  }
  /** What nobody can walk through right now. The boy also stops at the neighbours; they look out for him themselves. */
  private solid(forMe: boolean): { blocks: Block[]; rounds: Round[] } {
    const blocks = [...this.lane.blocks], rounds: Round[] = [...STANDS], { step, placed } = cityHud.get(); if (this.heap.length) blocks.push({ x: CORNER.x, z: CORNER.z + 0.05, w: 3.9, d: 1.6 });
    if (step === 'corner') for (const id of FIX_IDS) { const g = this.fixes.get(id)!; if (!g.visible || this.carry === id) continue; const { x, z } = g.position; if (id === 'bigbin' || id === 'garden') blocks.push({ x, z, w: id === 'garden' ? 1.8 : 1.45, d: id === 'garden' ? 0.6 : 0.95 }); else rounds.push({ x, z, r: placed.includes(id) || id === 'lamp' ? 0.2 : 0.3 }); }
    if (!forMe && this.carry) { const { r, side } = HOLDS[this.carry].room, g = this.fixes.get(this.carry)!, a = g.rotation.y; for (const w of side) rounds.push({ x: g.position.x + Math.cos(a) * w, z: g.position.z - Math.sin(a) * w, r }); } if (forMe) { for (const w of this.crowd.all) if (w.here) rounds.push({ x: w.x, z: w.z, r: BODY }); } else if (step === 'collect') for (const l of LITTER) if (!this.gone.has(l.id)) rounds.push({ x: l.at[0], z: l.at[1], r: 0.24 });
    return { blocks, rounds };
  }
  private neighbours(dt: number): void {
    const { film, step, phase } = cityHud.get(), P = this.pos; if (!film && phase !== 'won') { const { blocks, rounds } = this.solid(false); this.crowd.update(dt, { x: P.x, z: P.z, r: 0.32 }, blocks, rounds, step === 'drain'); }
    this.shop.act(dt); this.crowd.all.forEach((w, i) => { const p = this.walkers[i]; p.root.visible = w.here; if (!w.here) return; p.root.position.set(w.x, w.y, w.z); const v = Math.hypot(w.v, w.vz); if (w.shop < 0 ? w.v > 0.12 : v > 0.12) p.face(w.dir * w.v, w.vz, dt, w.shop < 0 ? 7 : 4); p.update(dt, v); const d = Math.hypot(w.x - P.x, (w.z - P.z) * 0.7); if (p.step && d < 13) this.sound.foot(0.3 * (1 - d / 13) ** 1.4, (w.x - this.look.x) / 11, floorAt(w.z) > 0); }); this.shop.place();
  }
  private caw(c: Crow, k: number): void { const d = Math.abs(c.root.position.x - this.look.x); c.caw(); this.sound.caw(0.5 * k * Math.max(0.25, 1 - d / 22), (c.root.position.x - this.look.x) / 13); }
  /** Long tools are carried upright and come down for the work; the tongs shine once the boy knows that he needs them. */
  private hands(dt: number): void { const { step } = cityHud.get(), m = this.held && this.tools.get(this.held); if (m && this.held !== 'tongs') { m.position.set(0, 0.02, 0); m.rotation.set(Math.PI - 0.05, 0, 0); if (this.work > 0.002) { const h = this.me.hand; h.updateWorldMatrix(true, false); h.getWorldQuaternion(this.q4).invert(); m.position.lerp(h.worldToLocal(this.tmp.copy(this.wielded.at)), this.work); m.quaternion.slerp(this.q4.multiply(this.wielded.turn), this.work); } } const t = this.tools.get('tongs')!; if (this.held !== 'tongs' && step === 'collect') { const s = this.hint ? 1.35 + Math.sin(this.time * 6) * 0.18 : 1.1; t.scale.setScalar(damp(t.scale.x, s, 9, dt)); t.rotation.z = this.hint ? Math.sin(this.time * 9) * 0.16 : 0; if (this.hint && Math.random() < dt * 5) this.burst(V(TOOL_AT.tongs[0] + Math.random() * 0.4 - 0.2, 1.1 + Math.random() * 0.4, TOOL_AT.tongs[1] + 0.15), ['#ffe27a', '#fff6d8'], 1, 0.7, 1.4, 0.8); } }
  /** The ring and the arrow show places, never the right bin or the right thing for the corner. */
  private guide(on: boolean, step: CityStep): void {
    const a = this.aim, P = this.pos; let to: [number, number] | null = null; if (on && step === 'collect' && this.hint && !this.gone.has('glass')) { const g = LITTER.find((l) => l.id === 'glass')!; if (this.held !== 'tongs') { if (Math.hypot(P.x - TOOL_AT.tongs[0], P.z - TOOL_AT.tongs[1]) > 1.5) to = TOOL_AT.tongs; } else if (!a) to = g.at; } if (on && !a) { if (step === 'sort' && Math.abs(P.x - 11.8) > 4) to = [11.8, -2]; if (step === 'wall') to = this.held === 'brush' ? (P.z > -2.5 || P.x > WALL.x1 + 0.4 ? [-9, -3.6] : null) : TOOL_AT.brush; if (step === 'drain') to = this.held === 'hook' ? (this.clump >= 0 ? null : [GRATE - 0.6, DRAIN.z + 0.9]) : TOOL_AT.hook; if (step === 'corner') to = this.carry ? [CORNER.x, CORNER.z + 1.5] : Math.abs(P.x + 22.5) > 6 ? [-22.5, 1.5] : null; }
    this.halo.visible = !!a; if (a) { this.halo.position.set(a.at.x, floorAt(a.at.z) + 0.03, a.at.z); this.halo.scale.setScalar(1 + Math.sin(this.time * 6) * 0.08); }
    this.arrow.visible = !!to; if (to) { const dx = to[0] - P.x, dz = to[1] - P.z, l = Math.hypot(dx, dz) || 1; this.arrow.position.set(P.x + (dx / l) * (1.1 + Math.sin(this.time * 6) * 0.12), 0.32, P.z + (dz / l) * 1.1); this.arrow.rotation.y = Math.atan2(-dx, -dz); }
    const t = a?.text ?? null; if (cityHud.get().prompt !== t) cityHud.set({ prompt: t }); if (!a) return; const q = this.tmp.copy(a.at).project(this.camera), c = this.renderer.domElement; this.o.promptEl.style.transform = `translate(${clamp(((q.x + 1) / 2) * c.clientWidth, 150, c.clientWidth - 150)}px, ${Math.min(((1 - q.y) / 2) * c.clientHeight + 22, c.clientHeight - (q.x * c.clientWidth < 1180 - c.clientWidth ? 160 : 60))}px) translate(-50%, 0)`;
  }
  private view(dt: number): void {
    const { step, film } = cityHud.get(), P = this.pos, slim = this.camera.aspect < 1.5 ? Math.min(2, 1.5 / this.camera.aspect) : 1, x = clamp(P.x, -20, 19); let e = V(x, 5.3, 14.4), l = V(x, 2.95, -2.4), k = 3;
    if (this.shot) { e = this.shot.eye.clone(); l = this.shot.look.clone(); k = this.shot.k ?? 2.4; } else if (!film) { if (step === 'sort' && Math.abs(P.x - 11.8) < 4.6) { e = V(11.8, 4.5, 6.8); l = V(11.8, 1.5, -3.3); k = 2.4; } if (step === 'wall' && P.x < WALL.x1 + 1.4 && this.held === 'brush') { const q = clamp(P.x, -17.4, -10.6); e = V(q, 2.9, 7.6); l = V(q, 1.8, -5); k = 2.4; } if (step === 'drain' && P.x > 13.4) { e = V(15.7, 5.9, 5); l = V(18.1, 0.3, -2); k = 2.2; } if (step === 'corner' && P.x < -16) { e = V(-22.4, 4.2, 11); l = V(-22.4, 1.7, -2.8); k = 2.2; } }
    e.sub(l).multiplyScalar(slim).add(l); e.add(this.sway); if (cityHud.get().phase === 'intro') { const q = smooth(this.intro / 5.2); this.eye.set(lerp(-34, e.x, q), lerp(32, e.y, q), lerp(48, e.z, q)); this.look.set(lerp(6, l.x, q), lerp(7, l.y, q), lerp(-14, l.z, q)); } else { for (const c of ['x', 'y', 'z'] as const) { this.eye[c] = damp(this.eye[c], e[c], k, dt); this.look[c] = damp(this.look[c], l[c], k, dt); } }
    this.camera.position.copy(this.eye); this.camera.lookAt(this.look);
  }
  private resize(): void { const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  /** For tests on localhost only: straight to a job. */
  skipTo(step: CityStep): void {
    if (process.env.NODE_ENV === 'production') return; this.intro = 99; cityHud.set({ phase: 'play' }); this.clockOn = true; if (step === 'collect') return; for (const l of LITTER) { this.gone.add(l.id); this.bits.get(l.id)!.visible = false; } cityHud.set({ collected: 12, step }); if (step === 'sort') { this.queue = [...LITTER]; this.go('sort'); this.showNext(); this.pos.set(11, 0, -1); return; } this.noSack(); cityHud.set({ sorted: 12 }); if (step === 'wall') { this.go('wall'); this.pos.set(-9, 0.2, -3.6); this.take('brush'); return; }
    this.wall.finish(this.time); cityHud.set({ wall: 1 }); if (step === 'drain') { this.go('drain'); this.lane.mood('storm', true); this.pos.set(19.4, 0, -1.4); this.take('hook'); this.waterNow(); return; } this.clockOn = false; this.run(this.nightFilm(true));
  }
  dispose(): void {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.close(); window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true); window.removeEventListener('blur', this.onBlur); document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pointerup', this.onUp); window.removeEventListener('pointercancel', this.onUp); window.removeEventListener('pointermove', this.onMove); this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    if (this.lane) { disposeAll(this.lane.scene); Person.forget(); this.lane.paints.dispose(); this.lane.glow.dispose(); this.shadowMap?.dispose(); for (const m of this.bubbles.values()) { m.map?.dispose(); m.dispose(); } } this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
