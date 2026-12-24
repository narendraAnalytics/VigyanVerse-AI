// Oxygen Zero, mission 2: the game itself (three.js, one class, no React inside the loop). It flies the pod, carries the ice and
// writes what the screen should say into `oxygenHud`; OxygenScreen.tsx draws that.
// Job 1 "Collect the ice" is here; job 2 "Switch on the splitter" = power.ts, job 3 "Split the water" = split.ts, job 4 "Choose the
// right pipe" = pipe.ts, job 5 "Fly home" = home.ts.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gameDrawn, saveResult, type FactId } from '@/lib/cell-rescue-store';
import { AIR_TIME, ICE_NEED, oxygenHud, STAR_LEFT, STAR_WRONG, type OxygenHud } from '@/lib/oxygen-store';
import { Sound } from '../cell-rescue/sound';
import { glowTexture, nameTag } from '../cell-rescue/world';
import { HomeJob } from './home';
import { KEEP_ATOMS } from './inside';
import { PipeJob } from './pipe';
import { PowerJob } from './power';
import { SplitJob } from './split';
import { HATCH, KEEP_ICE, SUN, TANK, makeEarth, makeIce, makePod, makeStars, makeStation, type Earth } from './world';

const HOLD = 3;
const TOP_SPEED = 10;
/** How far the pod may fly. */
const FIELD = { x: 19, back: -3.2, front: 9.5 };
/** The same inside the water, between the two rods. */
const WATER = { x: 6.9, back: -2.9, front: 7.4 };
const INTRO = 5.2;
const LINE = 'The water tank broke, and the water froze. Catch the ice and bring 6 loads to the blue ring. Ice is solid H₂O: we can make oxygen from it.';

interface Ice { g: THREE.Group; glow: THREE.Sprite; tag: THREE.Sprite; state: 'free' | 'held' | 'flying' | 'leaving'; v: THREE.Vector3; spin: THREE.Vector3; age: number; from: THREE.Vector3; to: THREE.Vector3; t: number; then: (() => void) | null }
export interface OxygenOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; onKey: (code: string, down: boolean) => void }

const V = () => new THREE.Vector3();
const { clamp, damp } = THREE.MathUtils;
const smooth = (t: number) => t * t * (3 - 2 * t);

export class OxygenEngine {
  readonly sound = new Sound();
  private readonly o: OxygenOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 700);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private raf = 0;
  private last = 0;
  private dead = false;
  private ratio = 1;
  private slow = 0;
  private shadows = true;
  private odd = false;
  private readonly ro: ResizeObserver;

  private readonly keys = new Set<string>();
  private pointer: { x: number; y: number } | null = null;
  private actAgain = 0;

  private readonly glowMap = glowTexture();
  private readonly earth: Earth;
  private readonly stars: THREE.Points;
  private readonly station = makeStation();
  private readonly pod = makePod();
  private readonly pos = new THREE.Vector3(-3.5, 0, 6);
  private readonly vel = V();
  private yaw = Math.PI * 0.75;
  private thrust = 0;
  private brake = 0;
  private dashWait = 0;
  private readonly ice: Ice[] = [];
  private readonly held: Ice[] = [];
  private made = 0;
  /** job 2 */
  private power: PowerJob | null = null;
  /** job 3 */
  private split: SplitJob | null = null;
  /** job 4 */
  private pipe: PipeJob | null = null;
  /** job 5 */
  private home: HomeJob | null = null;
  /** on the ship: where the camera is and looks, measured from the ship */
  private camera5: { eye: THREE.Vector3; look: THREE.Vector3; from: THREE.Vector3 } | null = null;
  private solids: [number, number, number][] = [];
  /** 0 = the crew has no oxygen yet, 1 = the station is full of air again */
  private refill = 0;
  private breathing = false;
  /** the pod is inside the splitter */
  private inside = false;
  private zoom = 0;
  private fill = 0;
  private readonly ring: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly names: { tag: THREE.Sprite; at: THREE.Vector3; reach: number; job?: 'ice' }[] = [];
  private readonly sparks: { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color }[] = [];
  private readonly sparkGeo = new THREE.BufferGeometry();
  private readonly env: THREE.Texture;

  private time = 0;
  private clock = 0;
  private intro = 0;
  private given = 0;
  private over = false;
  private flash = 0;
  private shake = 0;
  private leak = 0;
  private noteId = 0;
  private noteOff = 0;
  private braked = false;
  private readonly focus = new THREE.Vector3(0, 0, -2);
  private readonly tmp = V();

  constructor(o: OxygenOptions) {
    this.o = o;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: o.low, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.setClearColor('#02030a');
    r.domElement.className = 'cr-canvas';
    if (!o.low) { r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; }
    this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5);
    o.host.appendChild(r.domElement);

    // soft reflections, so the metal does not look black
    const pm = new THREE.PMREMGenerator(r), room = new RoomEnvironment();
    this.env = pm.fromScene(room, 0.04).texture;
    pm.dispose(); room.dispose();
    this.scene.environment = this.env; this.scene.environmentIntensity = 0.16;

    this.earth = makeEarth(r, o.low);
    this.stars = makeStars(o.low ? 900 : 2200);
    const sun = new THREE.DirectionalLight('#fff1d8', 3.4);
    sun.position.copy(SUN).multiplyScalar(60);
    if (!o.low) {
      sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
      Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, near: 10, far: 120 });
    }
    // the Earth throws blue light up from below
    this.scene.add(this.stars, this.earth.group, sun, new THREE.HemisphereLight('#1c2340', '#4f86d8', 0.95), this.station.group, this.pod.group);

    const flat = (geo: THREE.BufferGeometry, color: THREE.Color, opacity: number) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 15; this.scene.add(m); return m; };
    this.ring = flat(new THREE.RingGeometry(1.55, 1.68, 64), new THREE.Color(1.7, 1.2, 0.4), 0.85);
    this.ring.rotation.x = -Math.PI / 2;
    const tri = new THREE.Shape(); tri.moveTo(0, 0.62); tri.lineTo(0.44, -0.3); tri.lineTo(0, -0.08); tri.lineTo(-0.44, -0.3); tri.closePath();
    this.arrow = flat(new THREE.ShapeGeometry(tri), new THREE.Color(1.8, 1.35, 0.45), 1);

    const name = (text: string, x: number, y: number, z: number, reach: number, job?: 'ice') => { const tag = nameTag(text, '#eef6ffee', '#14233f', 0.9); tag.material.opacity = 0; tag.position.set(x, y, z); this.scene.add(tag); this.names.push({ tag, at: new THREE.Vector3(x, 0, z), reach, job }); };
    name('Ice goes in here', HATCH.x, 2.7, HATCH.z, 11, 'ice');
    name('Broken water tank', TANK.x, 3.2, TANK.z, 10);
    name('Water splitter', this.station.drum.position.x, 2.6, this.station.drum.position.z, 9);

    const max = 460;
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    const pts = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({ map: this.glowMap, size: 0.6, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; this.scene.add(pts);

    ([[3.2, 4.2], [8.6, 0.8], [13.4, 5.4], [-7.8, 1.6], [-13.6, 5.8], [17.2, 0.2], [5.6, 8.4], [-15.6, -0.6]] as const).forEach(([x, z]) => this.addIce(x, z));

    if (!o.low) {
      this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 2 }));
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.38, 0.55, 0.94);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(o.host);
    this.resize();
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    r.domElement.addEventListener('pointerdown', this.onPointer);
    r.domElement.addEventListener('pointermove', this.onPointerMove);
    r.domElement.addEventListener('webglcontextlost', this.onLost);

    oxygenHud.set({ phase: 'intro', step: 'ice', line: LINE, ice: 0, cargo: 0, air: 100, prompt: null, note: null, seconds: 0, hold: null, cables: 0, current: false, wrong: 0, atoms: [], split: 0, h2: 0, o2: 0, fade: false, tested: 0, piped: false, engine: [], riding: false, stars: 0 });
    this.sound.muted = oxygenHud.get().muted;
    this.sound.start(); // the student has just pressed Play
    if (o.reduced) this.intro = INTRO;
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- input */

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase, muted } = oxygenHud.get(), code = e.code;
    if (!/^(Key[WASDXPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/.test(code) || e.ctrlKey || e.metaKey || e.altKey) return;
    // in a box Space must still press the focused button
    if (code === 'Space' && phase !== 'play' && phase !== 'intro' && e.target instanceof HTMLButtonElement) return;
    e.preventDefault(); e.stopPropagation(); // the book behind must not turn its pages with the arrow keys
    if (e.repeat) return;
    this.o.onKey(code, true);
    this.sound.start();
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; }
    if (code === 'KeyM') { this.setMuted(!muted); return; }
    if (phase === 'intro') this.intro = INTRO;
    if (phase !== 'play' && phase !== 'intro') return;
    this.keys.add(code);
    if (phase !== 'play') return;
    if (code === 'Space') this.act();
    if (code === 'KeyX') this.drop();
    if (code.startsWith('Shift')) this.dash();
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.pointer = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onPointer = (e: PointerEvent) => { this.sound.start(); if (oxygenHud.get().phase === 'intro') this.intro = INTRO; this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerMove = (e: PointerEvent) => { if (this.pointer) this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerUp = () => { this.pointer = null; };
  private readonly onLost = (e: Event) => { e.preventDefault(); oxygenHud.set({ phase: 'broken' }); };

  /** On-screen buttons (touch, mouse). */
  press(what: 'act' | 'dash' | 'drop'): void {
    if (oxygenHud.get().phase !== 'play') return;
    if (what === 'act') this.act(); else if (what === 'dash') this.dash(); else this.drop();
  }
  pause(on: boolean): void {
    const { phase } = oxygenHud.get();
    if (on && (phase === 'play' || phase === 'intro')) { this.keys.clear(); this.pointer = null; this.sound.suspend(); oxygenHud.set({ phase: 'paused' }); }
    if (!on && phase === 'paused') { this.sound.resume(); oxygenHud.set({ phase: this.intro < INTRO ? 'intro' : 'play' }); }
  }
  setMuted(m: boolean): void { this.sound.setMuted(m); oxygenHud.set({ muted: m }); }

  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId, seconds = 5.5): void {
    if (this.over || oxygenHud.get().note?.text === text) return;
    this.noteOff = this.time + seconds;
    oxygenHud.set({ note: { id: ++this.noteId, tone, text, fact } });
  }

  /* ---------------------------------------------------------------- the ice */

  private addIce(x: number, z: number): void {
    const g = makeIce(this.made++), glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: '#62cfff', transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(4);
    const holder = new THREE.Group(), tag = nameTag('Ice, H₂O', '#d9f5ff', '#0d3f5c', 0.66);
    tag.position.y = 1.45; holder.add(g, glow, tag);
    holder.position.set(x, 0, z); this.scene.add(holder);
    const r = () => Math.random() - 0.5;
    this.ice.push({ g: holder, glow, tag, state: 'free', v: new THREE.Vector3(r() * 0.7, 0, r() * 0.5), spin: new THREE.Vector3(r(), r(), r()), age: 0, from: V(), to: V(), t: 0, then: null });
  }
  private remove(m: Ice): void {
    this.scene.remove(m.g);
    m.glow.material.dispose(); m.tag.material.map?.dispose(); m.tag.material.dispose();
    this.ice.splice(this.ice.indexOf(m), 1);
  }
  private nearest(reach = 3.2): Ice | null {
    let best: Ice | null = null, d = reach;
    for (const m of this.ice) { const k = m.state === 'free' && m.age > 0.4 ? m.g.position.distanceTo(this.pos) : 99; if (k < d) { d = k; best = m; } }
    return best;
  }
  private atHatch(): boolean { return this.held.length > 0 && this.pos.distanceTo(HATCH) < 4.4; }

  /** `held`: Space is still down from the last time. */
  private act(held = false): void {
    this.actAgain = 0.26;
    if (this.over) return;
    if (this.given >= ICE_NEED) { const d = this.job?.deed(this.pos); if (d && !(held && d.tap)) d.run(); return; }
    if (this.atHatch()) { this.give(); return; }
    const m = this.nearest();
    if (!m) return;
    if (this.held.length >= HOLD) { this.say('info', 'The pod is full: 3 loads at a time. Bring them to the blue ring first.'); return; }
    m.state = 'held'; this.held.push(m);
    this.sound.grab(this.held.length - 1);
    this.burst(m.g.position, '#8fdcff', 14, 3);
    // the caught ice pulls on the pod
    this.vel.multiplyScalar(0.86);
    oxygenHud.set({ cargo: this.held.length });
  }

  private drop(): void {
    if (this.job) { this.job.drop(this.pos); return; }
    const m = this.held.pop();
    if (!m) return;
    m.state = 'free'; m.age = 0; m.v.copy(this.vel).multiplyScalar(0.4);
    oxygenHud.set({ cargo: this.held.length });
  }

  private give(): void {
    const m = this.held.shift()!;
    m.state = 'flying'; m.t = 0; m.from.copy(m.g.position); m.to.copy(HATCH).setZ(HATCH.z - 1);
    const n = ++this.given;
    oxygenHud.set({ cargo: this.held.length, ice: n });
    m.then = () => {
      this.remove(m); this.flash = 1;
      this.burst(HATCH, '#8fe8ff', 26, 5); this.sound.give(n);
      if (n === 1) this.say('good', 'The ice melts inside and becomes water. Melting changes only the state: it is still H₂O.');
      if (n === ICE_NEED) this.startPower();
    };
    if (n === ICE_NEED) {
      // the ice that is left drifts away
      for (const x of this.ice) if (x.state === 'free' || x.state === 'held') { x.state = 'leaving'; x.age = 0; x.v.set((Math.random() - 0.5) * 2, 0, 3); }
      this.held.length = 0; oxygenHud.set({ cargo: 0 });
    }
  }

  /** From job 2 on, the job that is running knows what can be done here. */
  private get job(): PowerJob | SplitJob | PipeJob | HomeJob | null { return this.home ?? this.pipe ?? this.split ?? this.power; }

  private startSplit(): void {
    this.split = new SplitJob({
      scene: this.scene, sound: this.sound, glowMap: this.glowMap, low: this.o.low,
      say: (...a) => this.say(...a), burst: (...a) => this.burst(...a),
      enter: () => this.enterWater(),
      done: () => this.startPipe(),
    }, this.power!.joined);
  }

  private startPipe(): void {
    this.pipe = new PipeJob({
      scene: this.scene, solid: this.station.solid, sound: this.sound, glowMap: this.glowMap,
      say: (...a) => this.say(...a), burst: (...a) => this.burst(...a),
      leave: () => this.leaveWater(),
      air: () => { this.breathing = true; },
      done: () => this.startHome(),
    }, this.power!.joined);
  }

  private startHome(): void {
    this.home = new HomeJob({
      scene: this.scene, solid: this.station.solid, sound: this.sound, glowMap: this.glowMap, reduced: this.o.reduced,
      say: (...a) => this.say(...a), burst: (...a) => this.burst(...a),
      puff: (at, v, life, color) => { if (this.sparks.length < 440) this.sparks.push({ p: at.clone(), v, life, max: life, c: new THREE.Color(color) }); },
      lit: () => { this.keys.clear(); this.pointer = null; },
      done: () => this.finish(),
    }, this.pipe!.outlets());
  }

  private finish(): void {
    const { wrong } = oxygenHud.get(), seconds = Math.round(this.clock);
    const stars = 1 + (wrong <= STAR_WRONG ? 1 : 0) + (AIR_TIME - seconds >= STAR_LEFT ? 1 : 0);
    this.over = true; this.keys.clear(); this.noteOff = 0;
    saveResult(2, { stars, seconds });
    oxygenHud.set({ phase: 'won', stars, seconds, prompt: null, note: null });
  }

  private leaveWater(): void {
    this.inside = false; this.scene.fog = null; this.sparks.length = 0;
    this.station.group.visible = this.earth.group.visible = this.stars.visible = true; this.power!.show(true); this.split!.hide();
    this.station.solid.push(...this.solids);
    this.pos.set(-4.4, 0, 3.6); this.vel.set(0, 0, 0); this.yaw = Math.PI; this.focus.set(-5, 0, 0);
  }

  private enterWater(): void {
    this.inside = true; this.zoom = 1;
    this.station.group.visible = this.earth.group.visible = this.stars.visible = false; this.power!.show(false);
    for (const n of this.names) n.tag.visible = false;
    this.solids = this.station.solid.splice(0); this.sparks.length = 0;
    this.scene.fog = new THREE.Fog('#0b3f66', 33, 66);
    this.pos.set(0, 0, 3.4); this.vel.set(0, 0, 0); this.yaw = Math.PI; this.focus.set(0, 0, 2);
  }

  private startPower(): void {
    this.burst(HATCH, '#ffe08a', 60, 8);
    this.power = new PowerJob({
      scene: this.scene, station: this.station, sound: this.sound, glowMap: this.glowMap, low: this.o.low,
      say: (...a) => this.say(...a), burst: (...a) => this.burst(...a),
      done: () => this.startSplit(),
    });
  }

  private dash(): void {
    if (this.dashWait > 0 || this.over || this.home?.ride) return;
    this.dashWait = 1.2;
    const dir = this.vel.lengthSq() > 1 ? this.vel.clone().normalize() : new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vel.addScaledVector(dir, 6); this.thrust = 1.6;
    this.sound.dash(); this.burst(this.pos, '#8fd0ff', 12, 3);
  }

  private burst(at: THREE.Vector3, color: string, n: number, speed: number): void {
    for (let i = 0; i < (this.o.low ? n / 2 : n) && this.sparks.length < 440; i++) {
      const max = 0.5 + Math.random() * 0.8;
      this.sparks.push({ p: at.clone(), v: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.8)), life: max, max, c: new THREE.Color(color) });
    }
  }

  /* ---------------------------------------------------------------- one frame */

  private readonly frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (now - this.last) / 1000 : 0.016;
    this.last = now;
    const { phase } = oxygenHud.get();
    if (phase === 'paused' || phase === 'broken') return;
    this.tick(Math.min(raw, 0.05));
    // the shadows are drawn again every second frame: half the work, and nobody sees it
    if (this.shadows) this.renderer.shadowMap.needsUpdate = (this.odd = !this.odd);
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    gameDrawn();
    this.adapt(raw);
  };

  /** Slow computer: fewer pixels first, then no glow, then the shadows stand still. Never touches the game's speed. */
  private adapt(dt: number): void {
    this.slow = dt > 0.2 ? this.slow : this.slow * 0.98 + (dt > 0.03 ? 0.02 : 0);
    if (this.time < 6) this.slow = 0;
    if (this.slow < 0.7) return;
    this.slow = 0;
    if (this.ratio > 1) { this.ratio = 1; this.resize(); }
    else if (this.bloom?.enabled) this.bloom.enabled = false;
    else if (this.shadows) this.shadows = false;
    else if (this.ratio > 0.8) { this.ratio = 0.8; this.resize(); }
    else if (this.composer) { this.composer.dispose(); this.bloom?.dispose(); this.composer = this.bloom = null; } // straight to the screen
  }

  private tick(dt: number): void {
    this.time += dt;
    if (this.intro < INTRO) this.intro += dt;
    if (this.intro >= INTRO && oxygenHud.get().phase === 'intro') oxygenHud.set({ phase: 'play' });
    const playing = oxygenHud.get().phase === 'play' && !this.over;
    if (playing && !this.job?.still) this.runClock(dt);
    this.movePod(dt, playing);
    if (!this.inside) this.power?.update(dt, this.time, this.pos, this.vel, this.yaw);
    if (this.inside || !this.pipe) this.split?.update(dt, this.time, this.pos, this.vel, this.yaw, this.camera);
    this.pipe?.update(dt, this.time, this.pos, this.yaw);
    this.home?.update(dt, this.time, this.pos, this.yaw);
    if (this.home?.ride) this.dockPod(dt, this.home);
    if (this.breathing) this.refill = Math.min(1, this.refill + dt / 5);
    this.moveIce(dt);
    this.moveStation(dt);
    this.moveSparks(dt);
    this.guide(playing);
    this.moveCamera(dt);
    this.earth.update(this.camera, this.time, this.camera5?.from); this.stars.position.copy(this.camera.position);
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; oxygenHud.set({ note: null }); }
    if (playing && this.keys.has('Space')) { this.actAgain -= dt; if (this.actAgain <= 0) this.act(true); }
    const h = oxygenHud.get(), patch: Partial<OxygenHud> = {}, left = 1 - this.clock / AIR_TIME, air = Math.ceil((left + (1 - left) * this.refill) * 100), sec = Math.floor(this.clock);
    if (air !== h.air) patch.air = air;
    if (sec !== h.seconds) patch.seconds = sec;
    if (Object.keys(patch).length) oxygenHud.set(patch);
  }

  private runClock(dt: number): void {
    const before = AIR_TIME - this.clock;
    this.clock = Math.min(AIR_TIME, this.clock + dt);
    const left = AIR_TIME - this.clock;
    if (before > 60 && left <= 60) this.say('info', this.home ? 'One minute left!' : 'One minute of air left!');
    if (left < 10 && left > 0 && Math.ceil(before) !== Math.ceil(left)) this.sound.tick();
    if (left <= 0) { this.over = true; this.keys.clear(); this.noteOff = 0; this.sound.timeUp(); oxygenHud.set({ phase: 'lost', prompt: null, note: null }); }
  }

  /** The pod is the ship's cockpit now: it glides to the docking ring and stays there. */
  private dockPod(dt: number, home: HomeJob): void {
    const { group, hull, flames, brakes } = this.pod;
    this.docked = Math.min(1, this.docked + dt / 1.6);
    if (this.docked < 1) this.pos.lerp(home.dock, 1 - Math.exp(-4 * dt)); else this.pos.copy(home.dock);
    this.vel.set(0, 0, 0);
    group.position.copy(this.pos); group.quaternion.slerp(home.ship.group.quaternion, this.docked < 1 ? 1 - Math.exp(-5 * dt) : 1);
    hull.rotation.x = damp(hull.rotation.x, 0, 5, dt); hull.rotation.z = damp(hull.rotation.z, 0, 5, dt);
    for (const f of [...flames, ...brakes]) f.visible = false;
  }
  private docked = 0;

  private movePod(dt: number, playing: boolean): void {
    if (this.home?.ride) return;
    const k = this.keys, dir = this.tmp.set(0, 0, 0);
    if (playing) {
      if (k.has('KeyA') || k.has('ArrowLeft')) dir.x -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dir.x += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dir.z -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dir.z += 1;
      if (!dir.lengthSq() && this.pointer) { const p = this.toWorld(this.pointer.x, this.pointer.y); if (p && p.sub(this.pos).setY(0).length() > 1.2) dir.copy(p); }
    }
    const push = dir.lengthSq() > 0;
    if (push) dir.normalize();
    const against = push && this.vel.length() > 2.5 && dir.dot(this.vel) / this.vel.length() < -0.4;
    if (against && !this.braked) { this.braked = true; }
    // no air, so almost nothing slows the pod down (a very small helper brake keeps it easy to fly); braking is a little stronger
    this.vel.addScaledVector(dir, (against ? 30 : 17) / (1 + this.held.length * 0.14) * dt);
    this.vel.multiplyScalar(Math.exp(-(this.inside ? (push ? 1 : 2.6) : push ? 0.4 : 1.15) * dt)); // water slows the pod, empty space does not
    const v = this.vel.length();
    if (v > TOP_SPEED && this.dashWait < 0.8) this.vel.multiplyScalar(damp(v, TOP_SPEED, 4, dt) / v);
    this.pos.addScaledVector(this.vel, dt);
    this.dashWait = Math.max(0, this.dashWait - dt);
    if (playing && !this.braked && !this.inside && this.time > INTRO + 5 && !push && v > 4) { this.braked = true; this.say('info', 'You keep moving: there is no air to slow you down. Press the opposite key to brake.'); }

    for (const [x, z, r] of this.station.solid) {
      const dx = this.pos.x - x, dz = this.pos.z - z, d = Math.hypot(dx, dz) || 0.001, over = r + 1.05 - d;
      if (over <= 0) continue;
      const hit = -(this.vel.x * dx + this.vel.z * dz) / d;
      this.pos.x += (dx / d) * over; this.pos.z += (dz / d) * over;
      if (hit > 0) { this.vel.x += (dx / d) * hit * 1.4; this.vel.z += (dz / d) * hit * 1.4; if (hit > 3) { this.sound.bump(); this.shake = 0.18; } }
    }
    // the edge of the field and the station's long wall: a soft stop
    const edge = (axis: 'x' | 'z', lo: number, hi: number) => { const p = this.pos[axis], c = clamp(p, lo, hi); if (p !== c) { this.pos[axis] = c; if ((p < lo) === (this.vel[axis] < 0)) this.vel[axis] *= -0.3; } };
    if (this.inside) { edge('x', -WATER.x, WATER.x); edge('z', WATER.back, WATER.front); }
    else { edge('x', -FIELD.x, FIELD.x); edge('z', Math.abs(this.pos.x) < 1.6 ? HATCH.z + 1.7 : FIELD.back, FIELD.front); }

    // the nose turns to where the student steers; when braking it keeps looking ahead
    const aim = push && !against ? dir : this.held.length || v > 1.5 ? this.vel : null;
    let turn = 0;
    if (aim && aim.lengthSq() > 0.2) { const want = Math.atan2(aim.x, aim.z); turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)); this.yaw += turn * Math.min(1, dt * 5.5); }
    const { group, hull, flames, brakes } = this.pod;
    group.position.set(this.pos.x, Math.sin(this.time * 1.1) * 0.12, this.pos.z); group.rotation.y = this.yaw;
    hull.rotation.z = damp(hull.rotation.z, clamp(-turn * 0.7, -0.5, 0.5), 5, dt);
    hull.rotation.x = damp(hull.rotation.x, push && !against ? 0.14 : against ? -0.14 : 0, 5, dt);
    this.thrust = damp(this.thrust, push && !against ? 1 : 0, 9, dt); this.brake = damp(this.brake, against ? 1 : 0, 12, dt);
    const flick = 0.85 + Math.random() * 0.3;
    for (const f of flames) { f.visible = this.thrust > 0.04; f.scale.set(0.6 + this.thrust * 0.4, Math.max(0.01, this.thrust * flick), 0.6 + this.thrust * 0.4); }
    for (const b of brakes) { b.visible = this.brake > 0.04; b.scale.set(1, Math.max(0.01, this.brake * flick), 1); }
  }

  private moveIce(dt: number): void {
    for (const m of [...this.ice]) {
      m.age += dt;
      const p = m.g.position, body = m.g.children[0];
      body.rotation.x += m.spin.x * dt; body.rotation.y += m.spin.y * dt; body.rotation.z += m.spin.z * dt;
      if (m.state === 'free') {
        p.addScaledVector(m.v, dt); p.y = Math.sin(this.time * 0.7 + m.spin.x * 20) * 0.2;
        if (Math.abs(p.x) > FIELD.x - 1.2) m.v.x = -Math.sign(p.x) * Math.abs(m.v.x || 0.3);
        if (p.z < -0.8) m.v.z = Math.abs(m.v.z || 0.3); if (p.z > FIELD.front - 1) m.v.z = -Math.abs(m.v.z || 0.3);
        if (m.v.length() > 0.8) m.v.multiplyScalar(Math.exp(-0.8 * dt));
        m.g.scale.setScalar(damp(m.g.scale.x, 1, 5, dt)); m.tag.material.opacity = damp(m.tag.material.opacity, 1, 5, dt);
      } else if (m.state === 'leaving') {
        p.addScaledVector(m.v, dt); m.g.scale.setScalar(Math.max(0.01, 1 - m.age / 2.2)); m.tag.material.opacity = 0;
        if (m.age > 2.2) this.remove(m);
      } else if (m.state === 'held') {
        const i = this.held.indexOf(m), lead = i ? this.held[i - 1].g.position : this.pod.group.position, away = this.tmp.copy(p).sub(lead);
        if (away.length() < 0.01) away.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        p.lerp(away.normalize().multiplyScalar(i ? 1.7 : 2.2).add(lead), 1 - Math.exp(-9 * dt)); p.y = damp(p.y, 0, 5, dt);
        m.g.scale.setScalar(damp(m.g.scale.x, 0.84, 6, dt)); m.tag.material.opacity = damp(m.tag.material.opacity, 0, 8, dt);
      } else {
        m.t += dt / 0.7; const k = smooth(Math.min(1, m.t));
        p.lerpVectors(m.from, m.to, k); m.g.scale.setScalar(0.84 * (1 - k * 0.6)); m.glow.material.opacity = 0.32 * (1 - k);
        if (m.t >= 1) { const then = m.then; m.then = null; then?.(); }
      }
    }
  }

  private moveStation(dt: number): void {
    const s = this.station;
    this.flash = damp(this.flash, 0, 2.4, dt);
    s.ring.emissiveIntensity = 1.3 + 0.35 * Math.sin(this.time * 2.4) + this.flash * 4 + (this.held.length ? 0.7 : 0);
    if (this.breathing) s.alarms.color.setRGB(0.3, 2, 0.6); // all is well
    else s.alarms.color.setRGB(2.4, 0.3, 0.2).multiplyScalar(Math.sin(this.time * 5) > 0 ? 1 : 0.12);
    s.drum.rotation.x += dt * 0.5;
    this.fill = damp(this.fill, this.given / ICE_NEED, 1.6, dt); s.water.scale.set(Math.max(0.001, Math.sqrt(this.fill)), 1, Math.max(0.001, Math.sqrt(this.fill)));
    s.wings.forEach((w) => { w.rotation.z = 0.32 + Math.sin(this.time * 0.05) * 0.06; });
    // mist and ice crystals rush out of the crack
    this.leak -= dt;
    if (this.leak < 0 && !this.inside && this.sparks.length < 300) {
      this.leak = this.o.low ? 0.09 : 0.035;
      const max = 1.4 + Math.random() * 1.2;
      this.sparks.push({ p: new THREE.Vector3(TANK.x + 0.15, 0.75, TANK.z + 1.5), v: new THREE.Vector3(0.4 + (Math.random() - 0.5) * 2.4, 1.5 + (Math.random() - 0.5) * 1.6, 3.6 + Math.random() * 2.4), life: max, max, c: new THREE.Color('#7fb8dc').multiplyScalar(0.55) });
    }
  }

  private moveSparks(dt: number): void {
    const pos = this.sparkGeo.attributes.position as THREE.BufferAttribute, col = this.sparkGeo.attributes.color as THREE.BufferAttribute;
    let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]; s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.p.addScaledVector(s.v, dt); const k = s.life / s.max;
      pos.setXYZ(n, s.p.x, s.p.y, s.p.z); col.setXYZ(n, s.c.r * k, s.c.g * k, s.c.b * k); n += 1;
    }
    this.sparkGeo.setDrawRange(0, n); pos.needsUpdate = col.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- where to go next */

  private guide(playing: boolean): void {
    let goal: THREE.Vector3 | null = null, ring = 1;
    if (playing && this.given >= ICE_NEED) { const g = this.job?.goal(this.pos); if (g) { goal = g.at; ring = g.ring; } }
    else if (playing) {
      const left = ICE_NEED - this.given;
      goal = this.held.length >= Math.min(HOLD, left) ? HATCH : (this.ice.filter((m) => m.state === 'free').sort((a, b) => a.g.position.distanceTo(this.pos) - b.g.position.distanceTo(this.pos))[0]?.g.position ?? (this.held.length ? HATCH : null));
    }
    this.ring.visible = !!goal && goal !== HATCH && ring > 0;
    let far = 0;
    if (goal) {
      this.ring.position.set(goal.x, -0.9, goal.z); this.ring.scale.setScalar(ring * (1 + 0.08 * Math.sin(this.time * 4)));
      const v = this.tmp.copy(goal).sub(this.pos).setY(0); far = v.length(); v.normalize();
      this.arrow.position.set(this.pos.x + v.x * 2.5, 0.5, this.pos.z + v.z * 2.5); this.arrow.rotation.set(-Math.PI / 2, 0, Math.atan2(-v.x, -v.z)); this.arrow.scale.setScalar(1 + 0.1 * Math.sin(this.time * 6));
    }
    this.arrow.visible = !!goal && far > 5;
    if (!this.inside) for (const n of this.names) { const m = n.tag.material; m.opacity = damp(m.opacity, playing && !this.home?.ride && !(this.power && n.job === 'ice') && n.at.distanceTo(this.pos) < n.reach ? 1 : 0, 6, 0.016); n.tag.visible = m.opacity > 0.02; }

    let text: string | null = null, at: THREE.Vector3 | null = null;
    if (playing && this.given >= ICE_NEED) { const d = this.job?.deed(this.pos); if (d) { text = d.text; at = d.at; } }
    else if (playing) {
      if (this.atHatch()) { text = 'Give the ice'; at = HATCH; }
      else { const m = this.nearest(); if (m) { text = this.held.length >= HOLD ? 'Full: go to the blue ring' : 'Catch the ice'; at = m.g.position; } }
    }
    if (oxygenHud.get().prompt !== text) oxygenHud.set({ prompt: text });
    if (at) { const p = this.tmp.set(at.x, at.y - 0.4, at.z + 1.7).project(this.camera), r = this.renderer.domElement; this.o.promptEl.style.transform = `translate(${((p.x + 1) / 2) * r.clientWidth}px, ${((1 - p.y) / 2) * r.clientHeight}px) translate(-50%, 0)`; }
  }

  private moveCamera(dt: number): void {
    if (this.home?.ride) {
      const { home } = this, at = home.ship.group.position, wide = this.camera.aspect < 1.2 ? 1.2 / this.camera.aspect : 1, k = 1 - Math.exp(-1.7 * dt);
      this.camera5 ??= { eye: this.camera.position.clone().sub(at), look: new THREE.Vector3(this.focus.x, 0, this.focus.z - 2.6).sub(at), from: this.camera.position.clone() };
      this.camera5.eye.lerp(this.tmp.copy(home.eye).multiplyScalar(wide), k); this.camera5.look.lerp(home.look, k);
      this.camera.position.copy(at).add(this.camera5.eye); this.camera.lookAt(this.tmp.copy(at).add(this.camera5.look));
      return;
    }
    const aspect = this.camera.aspect, wide = aspect < 1.2 ? 1.2 / aspect : 1;
    // inside the water both rods stay on the screen
    const wideX = this.inside ? 1.6 : 11, x = clamp(this.pos.x + this.vel.x * 0.3, -wideX, wideX), z = clamp(this.pos.z + this.vel.z * 0.22, this.inside ? 0 : -2.5, this.inside ? 2.6 : 4.5);
    // job 4: a little further back, so that the notes do not cover the tops of the tubes
    this.focus.x = damp(this.focus.x, x, 2.6, dt); this.focus.z = damp(this.focus.z, this.pipe && !this.inside ? z - 2.4 : z, 2.6, dt);
    let up = 12.8 * wide, back = 18.2 * wide, side = 0;
    if (this.intro < INTRO) { const k = 1 - smooth(clamp(this.intro / (INTRO - 0.5), 0, 1)); up += k * 13; back += k * 34; side = -k * 30; }
    if (this.zoom > 0) { this.zoom = Math.max(0, this.zoom - dt / 1.6); const k = 1 - smooth(this.zoom) * 0.6; up *= k; back *= k; }
    this.shake = Math.max(0, this.shake - dt);
    const sh = this.o.reduced ? 0 : this.shake * 0.7;
    this.camera.position.set(this.focus.x + side + (Math.random() - 0.5) * sh, up + (Math.random() - 0.5) * sh, this.focus.z + back);
    this.camera.lookAt(this.focus.x, 0, this.focus.z - 2.6);
  }

  private toWorld(x: number, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), V());
  }

  private resize(): void {
    const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight);
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); this.bloom!.setSize((w * this.ratio) / 2, (h * this.ratio) / 2); /* a soft glow needs no fine pixels */ }
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    this.sound.close();
    this.scene.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.geometry && !KEEP_ICE.has(m.geometry) && !KEEP_ATOMS.has(m.geometry)) m.geometry.dispose();
      for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
        if (KEEP_ICE.has(mat) || KEEP_ATOMS.has(mat)) continue;
        (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose();
      }
    });
    this.earth.texture.dispose(); this.env.dispose(); this.composer?.dispose(); this.bloom?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
