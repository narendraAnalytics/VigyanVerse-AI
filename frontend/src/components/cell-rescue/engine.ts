// Cell Rescue, mission 1 "First light": the game itself (three.js, one class, no React inside the loop). It moves the probe,
// carries molecules, checks every move and writes what the screen should say into `cellHud`; GameScreen.tsx draws that.
// Rules follow NCERT Ch 5: guard cells swell with water and the pore opens; CO2 comes in through the pore, water comes from
// the xylem; chlorophyll absorbs light, water is split, carbon dioxide is reduced. A wrong move shows what happens and why.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TIME_LIMIT, cellHud, gameDrawn, saveResult, type FactId, type Hud, type Step } from '@/lib/cell-rescue-store';
import { LEAF_SECONDS, LeafOpening } from './leaf';
import { Sound } from './sound';
import {
  CELL, CHLOROPLAST_HOME, GuardCell, KEEP, PORE_Z, SUN_SPOT, glowTexture, makeCell, makeChloroplast, makeFloor, makeGlucose, makeMitochondrion,
  makeMolecule, makeNucleus, makeProbe, makeSkin, makeVacuole, makeXylem, nameTag, shared, type Chloroplast, type Kind,
} from './world';

const NEED = 6;
const HOLD = 3;
/** Below this the two guard cells touch again and the pore is shut. */
const SHUT = 0.35;
const MOL_NAME: Record<Kind, string> = { co2: 'CO₂', water: '2 H₂O', o2: 'O₂' };
const MOL_LOOK: Record<Kind, { paper: string; ink: string; glow: string }> = {
  co2: { paper: '#ffe3b8', ink: '#5a2f0c', glow: '#ffb45e' },
  water: { paper: '#c9f1ff', ink: '#0d3f5c', glow: '#62cfff' },
  o2: { paper: '#ffd0c8', ink: '#6b1710', glow: '#ff7a6a' },
};

const LINES: Record<Step, string> = {
  swim: 'You are inside a leaf cell, just before sunrise. Swim to the ring of light.',
  pore: 'The pore is shut. Its two guard cells are limp. Take water from the xylem and fill both of them.',
  materials: 'The pore is open! Bring 6 CO₂ from the air outside and 6 loads of water from the xylem to the big chloroplast.',
  light: 'The sun is up, but this chloroplast sits in the shade. Hook it and pull it into the sunlight.',
  reaction: 'Watch closely. Three things happen now.',
  done: 'The cell is alive again. Well done!',
};

const EVENTS = [
  'Chlorophyll absorbs the light energy.',
  'The energy splits water into hydrogen and oxygen. The oxygen leaves through the pore.',
  'Carbon dioxide is reduced to a carbohydrate: glucose!',
];

interface Mol {
  kind: Kind; g: THREE.Group; glow: THREE.Sprite; tag: THREE.Sprite;
  state: 'free' | 'held' | 'flying' | 'fading';
  home: THREE.Vector3; seed: number; age: number;
  from: THREE.Vector3; to: THREE.Vector3; t: number; then: (() => void) | null;
}
interface Target { kind: 'guard' | 'chloroplast' | 'hook'; index?: 0 | 1; at: THREE.Vector3 }

export interface EngineOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; /** show the leaf first (once per visit to the game) */ opening: boolean; onKey: (code: string, down: boolean) => void }

const V = () => new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;
const smooth = (t: number) => t * t * (3 - 2 * t);

export class CellRescueEngine {
  readonly sound = new Sound();
  private readonly o: EngineOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 220);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private stage: RenderPass | null = null;
  private leaf: LeafOpening | null = null;
  private leafTime = 0;
  private raf = 0;
  private last = 0;
  private dead = false;
  private ratio = 1;
  private slow = 0;
  private readonly ro: ResizeObserver;

  // input
  private readonly keys = new Set<string>();
  private pointer: { x: number; y: number } | null = null;
  private actAgain = 0;

  // world
  private readonly glowMap = glowTexture();
  private readonly probe = makeProbe();
  private readonly pos = new THREE.Vector3(3, 0, 8);
  private readonly vel = V();
  private yaw = Math.PI;
  private dashWait = 0;
  private readonly guards: [GuardCell, GuardCell] = [new GuardCell(-1), new GuardCell(1)];
  private readonly turgor: [number, number] = [0, 0];
  private readonly turgorShown: [number, number] = [0, 0];
  private readonly hero: Chloroplast = makeChloroplast(3.1);
  private readonly heroVel = V();
  private heroGlow = 0;
  private readonly nucleus = makeNucleus();
  private readonly vacuole = makeVacuole();
  private readonly drifters: { g: THREE.Object3D; at: THREE.Vector3; seed: number }[] = [];
  private readonly floor: THREE.Mesh;
  private readonly pattern: THREE.WebGLRenderTarget;
  private readonly shafts = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly column: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly tether: THREE.Line;
  private readonly lamp = new THREE.PointLight('#ffe6b0', 14, 16, 1.6);
  private readonly hemi = new THREE.HemisphereLight('#8ea2ff', '#16305a', 1.1);
  private readonly sun = new THREE.DirectionalLight('#aab8ff', 0.9);
  private readonly mols: Mol[] = [];
  private readonly held: Mol[] = [];
  private readonly spawns: { kind: Kind; wait: number }[] = [];
  private readonly glucose = makeGlucose();
  private readonly names: { tag: THREE.Sprite; at: () => THREE.Vector3; reach: number }[] = [];

  // sparks: one pool, drawn in one call
  private readonly sparks: { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color; size: number }[] = [];
  private readonly sparkGeo = new THREE.BufferGeometry();
  private readonly dust: THREE.Points;

  // game state
  private step: Step = 'swim';
  private hooked = false;
  private co2 = 0;
  private water = 0;
  private starch = 100;
  private time = 0;
  private wrong = 0;
  private clockOn = false;
  /** time is up: nothing counts any more */
  private over = false;
  private intro = 0;
  /** Seconds the camera needs to come down to the probe; shorter after the leaf, which already showed the title. */
  private introLen = 5;
  private shake = 0;
  private show = 0; // seconds into the reaction
  private showDone = -1;
  private dawnTo = 0;
  private sunTo = 0;
  private sunNow = 0;
  private noteId = 0;
  private noteOff = 0;
  private lastSaid = '';
  private lastSaidAt = -9;
  private wasShut = true;
  private trail = 0;
  private readonly focus = new THREE.Vector3(0, 0, -2);
  private view = 1;
  private readonly tmp = V();

  constructor(o: EngineOptions) {
    this.o = o;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setClearColor('#0d1033');
    this.renderer.domElement.className = 'cr-canvas';
    this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5);
    o.host.appendChild(this.renderer.domElement);

    shared.uDawn.value = 0;
    shared.uTime.value = 0;
    const floor = makeFloor(this.renderer);
    this.floor = floor.mesh; this.pattern = floor.pattern;

    const add = (mesh: THREE.Mesh) => { this.scene.add(mesh); return mesh; };
    const light = (color: string, k: number, opacity: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.ring = add(new THREE.Mesh(new THREE.RingGeometry(1.8, 1.98, 64), light('#ffb62e', 1.0, 0.8)));
    this.ring.rotation.x = -Math.PI / 2;
    this.column = add(new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 7, 40, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; void main() { float a = pow(1.0 - vUv.y, 2.2) * 0.38 * (0.8 + 0.2 * sin(vUv.x * 50.0 + uTime * 2.0)); gl_FragColor = vec4(vec3(1.0, 0.78, 0.32) * a, a); }',
    })));
    const tri = new THREE.Shape();
    tri.moveTo(0, 0.62); tri.lineTo(0.44, -0.3); tri.lineTo(0, -0.08); tri.lineTo(-0.44, -0.3); tri.closePath();
    this.arrow = add(new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.35, 0.45), transparent: true, depthTest: false, side: THREE.DoubleSide })));
    this.arrow.renderOrder = 15;
    this.tether = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, V)), new THREE.LineBasicMaterial({ color: new THREE.Color(1.8, 1.4, 0.6), transparent: true, opacity: 0.9 }));
    this.tether.visible = false; this.tether.frustumCulled = false;

    // scenery
    this.scene.add(this.floor, makeSkin(), makeXylem(), makeCell(), this.probe.group, this.lamp, this.hemi, this.sun, this.tether, this.shafts);
    this.sun.position.set(-8, 16, 7);
    for (const g of this.guards) this.scene.add(g.mesh);
    this.nucleus.position.set(11.6, -0.4, -4.6);
    this.vacuole.position.set(-0.6, -0.6, -0.6);
    this.hero.group.position.copy(CHLOROPLAST_HOME);
    this.scene.add(this.nucleus, this.vacuole, this.hero.group);
    const drift = (g: THREE.Object3D, x: number, y: number, z: number, turn: number) => {
      g.position.set(x, y, z); g.rotation.set(0.2 * Math.sin(turn * 3), turn, 0.15 * Math.cos(turn * 5));
      this.drifters.push({ g, at: new THREE.Vector3(x, y, z), seed: turn * 7 }); this.scene.add(g);
    };
    ([[-13.2, -1.2, -5.2, 1.3, 1.5], [-13.6, -1.4, 0.6, 1.7, 1.35], [-3.8, -1.6, -7.3, 0.15, 1.4], [3.4, -1.7, -7.4, -0.1, 1.3], [14.1, -1.5, 1.2, 1.5, 1.35], [0.8, -1.8, 7.7, 0.1, 1.45]] as const)
      .forEach(([x, y, z, r, s]) => drift(makeChloroplast(s, false).group, x, y, z, r));
    drift(makeMitochondrion(), 5.4, -1.8, -3.9, 0.6);
    drift(makeMitochondrion(), -7.6, -1.9, 1.2, -0.7);
    drift(makeMitochondrion(), 13.6, -1.9, 7.2, 0.3);

    // sunlight: slanting shafts that land on the sun spot
    const shaftMat = () => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uK: { value: 0 }, uSeed: { value: Math.random() * 9 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime, uK, uSeed; varying vec2 vUv; void main() { float e = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x); float a = e * smoothstep(0.0, 0.18, vUv.y) * (0.75 + 0.25 * sin(uTime * 0.7 + uSeed)) * uK * 0.17; gl_FragColor = vec4(vec3(1.0, 0.86, 0.45) * a, a); }',
    });
    const down = new THREE.Vector3(0.34, -1, 0.5).normalize();
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.9 + (i % 3), 34), shaftMat());
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), down);
      s.position.copy(SUN_SPOT).add(new THREE.Vector3((i - 2.5) * 1.25, -3, Math.sin(i * 2) * 1.4)).addScaledVector(down, -16);
      this.shafts.add(s);
    }

    // drifting dust in the cell sap
    const n = o.low ? 160 : 420, dustPos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) dustPos.set([(Math.random() - 0.5) * 60, Math.random() * 8 - 4, Math.random() * 48 - 34], i * 3);
    const dustGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: this.glowMap, color: '#bfe8d8', size: 0.24, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    const max = 420;
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.sparkGeo.setDrawRange(0, 0);
    const sparkPts = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({ map: this.glowMap, size: 0.62, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sparkPts.frustumCulled = false;
    this.scene.add(sparkPts);

    this.glucose.visible = false;
    this.scene.add(this.glucose);
    const gTag = nameTag('Glucose C₆H₁₂O₆', '#ffe9a8', '#5a3a06', 0.62);
    gTag.position.y = 2.1;
    this.glucose.add(gTag);

    // names of the parts: they fade in when the probe comes near
    const name = (text: string, at: () => THREE.Vector3, up: number, reach: number) => {
      const tag = nameTag(text, '#fff6dfee', '#2c2413', 0.92);
      (tag.material as THREE.SpriteMaterial).opacity = 0;
      this.scene.add(tag);
      this.names.push({ tag, at: () => this.tmp.copy(at()).add(new THREE.Vector3(0, up, 0)), reach });
    };
    name('Nucleus', () => this.nucleus.position, 3.4, 6.5);
    name('Vacuole', () => this.vacuole.position, 3.2, 6.4);
    name('Chloroplast', () => this.hero.group.position, 2.7, 9);
    name('Xylem', () => new THREE.Vector3(-22.5, 0, clamp(this.pos.z, -11, 9)), 3.6, 9);
    name('Guard cell', () => new THREE.Vector3(-3.4, 0, PORE_Z), 4.1, 9);
    name('Guard cell', () => new THREE.Vector3(3.4, 0, PORE_Z), 4.1, 9);
    for (const d of this.drifters.slice(6)) name('Mitochondrion', () => d.g.position, 1.7, 4.2);

    for (let i = 0; i < 6; i++) { this.spawn('water', i / 6); this.spawn('co2', i / 6); }
    for (let i = 0; i < 3; i++) this.spawn('o2', i / 3);

    if (!o.low) {
      const size = new THREE.Vector2(256, 256);
      this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 2 }));
      this.stage = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.stage);
      this.bloom = new UnrealBloomPass(size, 0.42, 0.6, 0.86);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }

    if (o.opening && !o.reduced) this.openLeaf();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(o.host);
    this.resize();
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onHide);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointer);
    el.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('webglcontextlost', this.onLost);

    cellHud.set({
      phase: this.leaf ? 'leaf' : 'intro', shot: 0, step: 'swim', line: '', poreLeft: 0, poreRight: 0, co2: 0, water: 0, starch: 100, cargo: [], prompt: null, near: null,
      note: null, event: 0, seconds: 0, wrong: 0, stars: 0,
    });
    this.sound.muted = cellHud.get().muted;
    if (this.leaf) this.sound.start(); // the student has just pressed Play
    if (o.reduced) this.intro = 99;
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- the opening on the leaf */

  private openLeaf(): void {
    this.leaf = new LeafOpening(this.renderer, this.o.low);
    if (this.stage) { this.stage.scene = this.leaf.scene; this.stage.camera = this.leaf.camera; }
    // get the cell ready meanwhile, for the same kind of target it will be drawn into: no stop when the camera slips in
    if (this.composer) this.renderer.setRenderTarget(this.composer.renderTarget1);
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    this.renderer.setRenderTarget(null);
  }

  private leafTick(dt: number): void {
    this.leafTime += dt;
    const shot = this.leaf!.update(this.leafTime), was = cellHud.get().shot;
    if (shot !== was) { cellHud.set({ shot }); if (was === 0) this.sound.dive(); }
    if (this.leafTime >= LEAF_SECONDS) { this.closeLeaf(); this.introLen = 2.6; cellHud.set({ phase: 'intro' }); }
  }

  private closeLeaf(): void {
    if (!this.leaf) return;
    if (this.stage) { this.stage.scene = this.scene; this.stage.camera = this.camera; }
    this.leaf.dispose();
    this.leaf = null;
  }

  /* ---------------------------------------------------------------- input */

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const phase = cellHud.get().phase;
    const code = e.code;
    const mine = /^(Key[WASDXPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/.test(code);
    if (!mine || e.ctrlKey || e.metaKey || e.altKey) return;
    // in the pause box and on the result page Space must still press the focused button
    if (code === 'Space' && (phase === 'paused' || phase === 'won' || phase === 'lost') && e.target instanceof HTMLButtonElement) return;
    // the book behind must not turn its pages with the arrow keys
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    this.o.onKey(code, true);
    this.sound.start();
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; }
    if (code === 'KeyM') { this.setMuted(!cellHud.get().muted); return; }
    if (phase === 'leaf' || phase === 'intro') { this.endIntro(); }
    if (phase !== 'play' && phase !== 'intro') return;
    this.keys.add(code);
    if (code === 'Space') this.act();
    if (code === 'KeyX') this.drop();
    if (code.startsWith('Shift')) this.dash();
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.pointer = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onPointer = (e: PointerEvent) => {
    this.sound.start();
    const phase = cellHud.get().phase;
    if (phase === 'leaf' || phase === 'intro') this.endIntro();
    if (phase !== 'leaf') this.pointer = { x: e.clientX, y: e.clientY };
  };
  private readonly onPointerMove = (e: PointerEvent) => { if (this.pointer) this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerUp = () => { this.pointer = null; };
  private readonly onLost = (e: Event) => { e.preventDefault(); cellHud.set({ phase: 'broken' }); };

  /** On-screen buttons (touch, mouse). */
  press(what: 'act' | 'dash' | 'drop'): void {
    this.sound.start();
    if (cellHud.get().phase !== 'play') return;
    if (what === 'act') this.act(); else if (what === 'dash') this.dash(); else this.drop();
  }

  pause(on: boolean): void {
    const phase = cellHud.get().phase;
    if (on && (phase === 'play' || phase === 'intro' || phase === 'leaf')) { this.keys.clear(); this.pointer = null; this.sound.suspend(); cellHud.set({ phase: 'paused' }); }
    if (!on && phase === 'paused') { this.sound.resume(); cellHud.set({ phase: this.leaf ? 'leaf' : this.intro < this.introLen ? 'intro' : 'play' }); }
  }
  setMuted(m: boolean): void { this.sound.setMuted(m); cellHud.set({ muted: m }); }

  /* ---------------------------------------------------------------- telling the student */

  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId): void {
    if (this.over) return;
    // holding the key down must not count one mistake many times
    if (text === this.lastSaid && this.time - this.lastSaidAt < 3) return;
    this.lastSaid = text; this.lastSaidAt = this.time;
    this.noteOff = this.time + (tone === 'good' ? 4 : 6.5);
    cellHud.set({ note: { id: ++this.noteId, tone, text, fact } });
    if (tone === 'wrong') { this.wrong += 1; this.sound.wrong(); this.shake = 0.35; cellHud.set({ wrong: this.wrong }); }
  }

  private go(step: Step): void {
    if (this.over) return;
    this.step = step;
    if (step === 'pore') this.clockOn = true;
    if (step === 'materials') this.dawnTo = 0.3;
    if (step === 'light') { this.dawnTo = 0.72; this.sunTo = 1; }
    this.sound.step();
    cellHud.set({ step, line: LINES[step] });
  }

  private endIntro(): void {
    if (this.leaf) { this.closeLeaf(); cellHud.set({ phase: 'intro' }); }
    this.intro = Math.max(this.intro, this.introLen);
  }

  /* ---------------------------------------------------------------- molecules */

  private spawnPlace(kind: Kind): THREE.Vector3 {
    if (kind === 'water') return new THREE.Vector3(-19.6 + Math.random() * 1.3, 0, -9 + Math.random() * 17);
    // apart from each other, so the name tags can be read
    let best = V(), far = -1;
    for (let i = 0; i < 10; i++) {
      const p = new THREE.Vector3((Math.random() - 0.5) * 27, 0, -19 - Math.random() * 7.5);
      const d = Math.min(99, ...this.mols.filter((m) => m.state === 'free' && m.kind !== 'water').map((m) => m.home.distanceTo(p)));
      if (d > far) { far = d; best = p; }
    }
    return best;
  }

  private spawn(kind: Kind, spread = Math.random()): void {
    const g = new THREE.Group(), look = MOL_LOOK[kind], inner = makeMolecule(kind);
    g.add(inner);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: look.glow, transparent: true, opacity: 0.36, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(4.2);
    const tag = nameTag(MOL_NAME[kind], look.paper, look.ink, 0.72);
    tag.position.y = 1.35;
    g.add(glow, tag);
    const home = this.spawnPlace(kind);
    if (kind === 'water') home.z = -9 + spread * 17 + Math.random() * 2;
    g.position.copy(home);
    if (kind === 'water') g.position.x = -22.5; // comes out of the xylem tube
    this.scene.add(g);
    this.mols.push({ kind, g, glow, tag, state: 'free', home, seed: Math.random() * 100, age: 0, from: V(), to: V(), t: 0, then: null });
  }

  private remove(m: Mol): void {
    this.scene.remove(m.g);
    m.glow.material.dispose();
    m.tag.material.map?.dispose(); m.tag.material.dispose();
    const i = this.mols.indexOf(m);
    if (i >= 0) this.mols.splice(i, 1);
  }

  private fly(m: Mol, to: THREE.Vector3, then: () => void): void {
    m.state = 'flying'; m.t = 0; m.from.copy(m.g.position); m.to.copy(to); m.then = then;
  }

  private cargo(): void { cellHud.set({ cargo: this.held.map((m) => m.kind) }); }

  /** The molecule bounces off and floats away: the visible result of a wrong move. */
  private bounce(m: Mol, from: THREE.Vector3): void {
    this.held.splice(this.held.indexOf(m), 1);
    this.cargo();
    const away = this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(7).add(from);
    this.fly(m, away.setY(1.5), () => { this.burst(m.g.position, MOL_LOOK[m.kind].glow, 12); this.remove(m); });
    this.burst(from.clone().lerp(this.pos, 0.6), '#ff8a5c', 18);
    this.spawns.push({ kind: m.kind, wait: 1.5 });
  }

  private burst(at: THREE.Vector3, color: string, n: number, speed = 5): void {
    if (this.o.low) n = Math.ceil(n / 2);
    for (let i = 0; i < n && this.sparks.length < 420; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.35 + Math.random() * 0.8));
      const max = 0.5 + Math.random() * 0.7;
      this.sparks.push({ p: at.clone(), v, life: max, max, c: new THREE.Color(color), size: 1 });
    }
  }

  /* ---------------------------------------------------------------- the Space key */

  private open(): boolean { return Math.min(...this.turgor) > SHUT; }
  private guardAt(i: 0 | 1): THREE.Vector3 { return new THREE.Vector3((i ? 1 : -1) * (GuardCell.gap(this.turgorShown[i]) + 1.2), 0, PORE_Z); }

  private target(): Target | null {
    if (this.step === 'light') return !this.hooked && this.pos.distanceTo(this.hero.group.position) < 5.6 ? { kind: 'hook', at: this.hero.group.position } : null;
    if (!this.held.length) return null;
    // before the pore is open the probe comes from inside; choose the guard cell it stands at
    const d = ([0, 1] as const).map((i) => this.guardAt(i).setZ(PORE_Z).distanceTo(this.pos));
    const i: 0 | 1 = d[0] <= d[1] ? 0 : 1;
    if (d[i] < 4.1) {
      // passing through the open pore with CO2 on board: do not offer the guard cells
      const useful = this.held.some((m) => m.kind === 'water') || !this.open();
      if (useful) return { kind: 'guard', index: i, at: this.guardAt(i) };
    }
    if (this.pos.distanceTo(this.hero.group.position) < 5.6) return { kind: 'chloroplast', at: this.hero.group.position };
    return null;
  }

  private nearest(): Mol | null {
    let best: Mol | null = null, d = 3.1;
    for (const m of this.mols) {
      if (m.state !== 'free' || m.age < 0.5) continue;
      const k = m.g.position.distanceTo(this.pos);
      if (k < d) { d = k; best = m; }
    }
    return best;
  }

  private act(): void {
    this.actAgain = 0.24;
    if (this.step === 'reaction' || this.step === 'done') return;
    const t = this.target();
    if (t?.kind === 'hook') { this.hooked = true; this.sound.grab(2); this.burst(this.hero.group.position, '#ffe08a', 16); return; }
    if (t?.kind === 'guard') { this.giveGuard(t.index!); return; }
    if (t?.kind === 'chloroplast') { this.giveChloroplast(); return; }
    const m = this.nearest();
    if (!m || this.step === 'swim' || this.step === 'light') return;
    if (this.held.length >= HOLD) { this.say('info', 'The probe is full: 3 loads at a time. Deliver these first.'); return; }
    m.state = 'held'; m.t = 0;
    this.held.push(m);
    this.sound.grab(this.held.length - 1);
    this.burst(m.g.position, MOL_LOOK[m.kind].glow, 10, 3);
    this.spawns.push({ kind: m.kind, wait: 1.6 });
    this.cargo();
  }

  private drop(): void {
    const m = this.held.pop();
    if (!m) return;
    this.cargo();
    this.fly(m, m.g.position.clone().setY(2.5), () => this.remove(m));
  }

  private giveGuard(i: 0 | 1): void {
    const at = this.guardAt(i);
    const m = this.held.find((x) => x.kind === 'water');
    if (!m) {
      const wrong = this.held[this.held.length - 1];
      this.bounce(wrong, at);
      this.say('wrong', `${MOL_NAME[wrong.kind]} cannot open the pore. Guard cells swell when water flows into them.`, 'guardSwell');
      return;
    }
    if (this.turgor[i] > 0.92) { this.say('info', this.turgor[1 - i] > 0.92 ? 'Both guard cells are full. The pore is wide open.' : 'This guard cell is full. Now fill the other one.'); return; }
    this.held.splice(this.held.indexOf(m), 1);
    this.cargo();
    this.fly(m, at, () => {
      this.remove(m);
      this.turgor[i] = Math.min(1, this.turgor[i] + 0.5);
      this.burst(at, '#7fe0ff', 22);
      this.sound.give(Math.round(this.turgor[i] * 2));
      if (this.step !== 'pore') return;
      if (this.turgor[0] > 0.9 && this.turgor[1] > 0.9) {
        this.say('good', 'Water flowed in, both guard cells swelled, and the pore opened.', 'guardSwell');
        this.go('materials');
      }
    });
  }

  private giveChloroplast(): void {
    const at = this.hero.group.position;
    if (this.step === 'pore') { this.say('info', 'Fill the guard cells first. Without an open pore, no carbon dioxide can come in.', 'poreGas'); return; }
    const o2 = this.held.find((x) => x.kind === 'o2');
    if (o2) {
      this.bounce(o2, at);
      this.say('wrong', 'Oxygen is not a raw material here. Photosynthesis needs carbon dioxide and water, and gives oxygen out.', 'rawMaterials');
      return;
    }
    const m = this.held.find((x) => (x.kind === 'co2' ? this.co2 < NEED : this.water < NEED));
    if (!m) {
      const k = this.held[0].kind;
      this.bounce(this.held[0], at);
      this.say('info', k === 'co2' ? 'It has all the CO₂ it needs. Now bring water.' : 'It has all the water it needs. Now bring CO₂ from outside.');
      return;
    }
    if (m.kind === 'co2') this.co2 += 1; else this.water += 1;
    const total = this.co2 + this.water, kind = m.kind;
    this.held.splice(this.held.indexOf(m), 1);
    this.cargo();
    cellHud.set({ co2: this.co2, water: this.water });
    this.fly(m, at, () => {
      this.remove(m);
      this.heroGlow = 1;
      this.burst(at, MOL_LOOK[kind].glow, 20);
      this.sound.give(total);
      if (kind === 'co2' && this.co2 === NEED && this.water < NEED) this.say('good', 'Enough carbon dioxide. Water is next.', 'rawMaterials');
      if (kind === 'water' && this.water === NEED && this.co2 < NEED) this.say('good', 'Enough water. Now carbon dioxide from the air outside.', 'rawMaterials');
      if (this.co2 === NEED && this.water === NEED && this.step === 'materials') {
        this.say('good', 'All raw materials are in. But nothing happens without light energy.', 'absorbLight');
        for (const h of [...this.held]) { this.held.splice(this.held.indexOf(h), 1); this.fly(h, h.g.position.clone().setY(3), () => this.remove(h)); }
        this.cargo();
        this.go('light');
      }
    });
  }

  private dash(): void {
    if (this.dashWait > 0 || this.step === 'reaction' || this.step === 'done') return;
    this.dashWait = 1.1;
    const dir = this.vel.lengthSq() > 1 ? this.vel.clone().normalize() : new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vel.addScaledVector(dir, this.hooked ? 7 : 17);
    this.sound.dash();
    this.burst(this.pos, '#8ff5e4', 12, 3);
  }

  /* ---------------------------------------------------------------- one frame */

  private readonly frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (now - this.last) / 1000 : 0.016;
    this.last = now;
    const phase = cellHud.get().phase;
    if (phase === 'paused' || phase === 'broken') return;
    if (this.leaf) this.leafTick(Math.min(raw, 0.05)); else this.tick(Math.min(raw, 0.05));
    this.draw();
    gameDrawn();
    this.adapt(raw);
  };

  private draw(): void { if (this.composer) this.composer.render(); else this.renderer.render(this.leaf?.scene ?? this.scene, this.leaf?.camera ?? this.camera); }

  /** Slow computer: fewer pixels first, then no bloom. Never touches the game's speed. */
  private adapt(dt: number): void {
    this.slow = dt > 0.2 ? this.slow : this.slow * 0.98 + (dt > 0.03 ? 0.02 : 0);
    if (this.time < 6) this.slow = 0; // the first seconds always stutter: shaders are still loading
    if (this.slow < 0.7) return;
    this.slow = 0;
    if (this.ratio > 1) { this.ratio = 1; this.resize(); }
    else if (this.composer && this.bloom?.enabled) this.bloom.enabled = false;
    else if (this.ratio > 0.8) { this.ratio = 0.8; this.resize(); }
  }

  private tick(dt: number): void {
    this.time += dt;
    shared.uTime.value = this.time;
    const dawn = (shared.uDawn.value = damp(shared.uDawn.value, this.dawnTo, 0.7, dt));
    this.sunNow = damp(this.sunNow, this.sunTo, 0.9, dt);
    this.sound.dawn(dawn);

    if (this.intro < this.introLen) {
      this.intro += dt;
    } else if (cellHud.get().phase === 'intro') {
      cellHud.set({ phase: 'play', line: LINES.swim });
    }
    const playing = cellHud.get().phase === 'play' && this.step !== 'reaction' && this.step !== 'done';

    this.moveProbe(dt, playing);
    this.moveCells(dt);
    this.moveMolecules(dt);
    this.moveSparks(dt);
    if (playing) this.rules(dt);
    if (this.step === 'reaction' || this.step === 'done') this.reaction(dt);
    this.guide(playing);
    this.moveCamera(dt);

    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; cellHud.set({ note: null }); }
    if (this.keys.has('Space') && playing) { this.actAgain -= dt; if (this.actAgain <= 0) this.act(); }

    const h = cellHud.get(), patch: Partial<Hud> = {};
    const l = Math.round(this.turgorShown[0] * 100), r = Math.round(this.turgorShown[1] * 100), st = Math.ceil(this.starch), sec = Math.floor(this.clock);
    if (l !== h.poreLeft) patch.poreLeft = l;
    if (r !== h.poreRight) patch.poreRight = r;
    if (st !== h.starch) patch.starch = st;
    if (sec !== h.seconds) patch.seconds = sec;
    if (Object.keys(patch).length) cellHud.set(patch);
  }

  private clock = 0;

  private rules(dt: number): void {
    if (this.clockOn) {
      const before = TIME_LIMIT - this.clock;
      this.clock = Math.min(TIME_LIMIT, this.clock + dt);
      const left = TIME_LIMIT - this.clock, passed = (s: number) => before > s && left <= s;
      // the cell lives on its stored starch until it can make food again
      this.starch = (left / TIME_LIMIT) * 100;
      if (passed(60)) this.say('info', 'One minute left! The stored starch is running out.', 'starch');
      if (left < 10 && left > 0 && Math.ceil(before) !== Math.ceil(left)) this.sound.tick();
      if (left <= 0) { this.timeUp(); return; }
    }
    if (this.step === 'swim' && this.pos.distanceTo(this.swimTo) < 2) {
      this.burst(this.swimTo, '#ffd76a', 30);
      this.say('good', 'You can swim! Hold Shift for a burst of speed.');
      this.go('pore');
    }
    // an open pore loses water all the time, so the guard cells slowly go limp
    if (this.step === 'materials') {
      const outside = this.pos.z < PORE_Z + 2.4;
      for (const i of [0, 1] as const) this.turgor[i] = Math.max(outside ? SHUT + 0.02 : 0, this.turgor[i] - dt * 0.0072);
      const shut = !this.open();
      if (shut && !this.wasShut) this.say('info', 'Water escaped through the pore, so the guard cells shrank and closed it. Fill them with water again.', 'guardShrink');
      this.wasShut = shut;
    }
    if (this.step === 'light' && this.hooked && this.hero.group.position.distanceTo(SUN_SPOT) < 4.4) {
      this.hooked = false;
      this.go('reaction');
      this.show = 0;
      this.dawnTo = 0.85;
      this.burst(SUN_SPOT, '#ffe08a', 40, 7);
      this.wasShut = false;
      this.turgor[0] = this.turgor[1] = 1; // daylight: the pore stands open for the oxygen
    }
  }

  private readonly swimTo = new THREE.Vector3(-9.5, 0, 5);

  private moveProbe(dt: number, playing: boolean): void {
    const k = this.keys, dir = this.tmp.set(0, 0, 0);
    if (playing) {
      if (k.has('KeyA') || k.has('ArrowLeft')) dir.x -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dir.x += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dir.z -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dir.z += 1;
      if (!dir.lengthSq() && this.pointer) {
        const p = this.toWorld(this.pointer.x, this.pointer.y);
        if (p && p.sub(this.pos).setY(0).length() > 0.9) dir.copy(p);
      }
    }
    if (dir.lengthSq()) dir.normalize();
    const pull = this.hooked ? 24 : 46 - this.held.length * 2.5;
    this.vel.addScaledVector(dir, pull * dt);
    this.vel.multiplyScalar(Math.exp(-3.9 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.dashWait = Math.max(0, this.dashWait - dt);

    // solid things push the probe out softly
    const out = (x: number, z: number, r: number, soft = false) => {
      const dx = this.pos.x - x, dz = this.pos.z - z, d = Math.hypot(dx, dz) || 0.001, over = r + 0.72 - d;
      if (over <= 0) return;
      const hit = -(this.vel.x * dx + this.vel.z * dz) / d;
      this.pos.x += (dx / d) * over * (soft ? 0.25 : 1); this.pos.z += (dz / d) * over * (soft ? 0.25 : 1);
      if (hit > 0) { this.vel.x += (dx / d) * hit * 1.35; this.vel.z += (dz / d) * hit * 1.35; if (hit > 5) { this.sound.bump(); this.shake = Math.max(this.shake, 0.12); } }
    };
    out(this.nucleus.position.x, this.nucleus.position.z, 2.5);
    out(this.vacuole.position.x, this.vacuole.position.z, 3.7, true);
    const h = this.hero.group.position;
    out(h.x, h.z, 2.1, this.hooked);
    for (const i of [0, 1] as const) {
      const r = GuardCell.radius(this.turgorShown[i]);
      out((i ? 1 : -1) * (GuardCell.gap(this.turgorShown[i]) + r), PORE_Z, r);
    }
    // the leaf's skin: only the pore lets anything through
    if (Math.abs(this.pos.x) > 3.4 || !this.open()) {
      const inside = this.pos.z - PORE_Z > 0;
      if (Math.abs(this.pos.z - PORE_Z) < 2.1) {
        this.pos.z = PORE_Z + (inside ? 2.1 : -2.1);
        if (inside === this.vel.z < 0) this.vel.z *= -0.25;
      }
    }
    this.pos.x = clamp(this.pos.x, -20.2, 19); this.pos.z = clamp(this.pos.z, -29, 9.6);

    const speed = this.vel.length();
    if (speed > 0.6) {
      const want = Math.atan2(this.vel.x, this.vel.z), turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += turn * Math.min(1, dt * 9);
      this.probe.hull.rotation.z = damp(this.probe.hull.rotation.z, clamp(-turn * 0.9, -0.6, 0.6), 6, dt);
    } else this.probe.hull.rotation.z = damp(this.probe.hull.rotation.z, 0, 4, dt);
    this.probe.hull.rotation.x = 0.02 * speed;
    this.probe.group.position.set(this.pos.x, Math.sin(this.time * 1.9) * 0.14, this.pos.z);
    this.probe.group.rotation.y = this.yaw;
    this.probe.prop.rotation.z += dt * (4 + speed * 3.5);
    this.probe.flame.visible = speed > 0.8;
    this.probe.flame.scale.set(1, 0.25 + speed * 0.11 + Math.sin(this.time * 40) * 0.05, 1);
    this.lamp.position.set(this.pos.x, 3.2, this.pos.z);
    shared.uProbe.value.copy(this.probe.group.position);

    this.trail -= dt * speed;
    if (this.trail < 0 && speed > 3 && this.sparks.length < 380) {
      this.trail = 1.1;
      const back = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.sparks.push({ p: this.pos.clone().addScaledVector(back, 1.3), v: back.multiplyScalar(1.2).setY(0.9), life: 0.9, max: 0.9, c: new THREE.Color('#6fd6d0'), size: 0.7 });
    }

    // the rope between probe and chloroplast
    this.tether.visible = this.hooked;
    if (this.hooked) {
      const gap = this.tmp.copy(this.pos).sub(h).setY(0), d = gap.length();
      if (d > 3.9) this.heroVel.addScaledVector(gap.normalize(), (d - 3.9) * 26 * dt);
      const a = this.probe.group.position, line = this.tether.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        line.setXYZ(i, a.x + (h.x - a.x) * t, a.y + (h.y + 0.6 - a.y) * t - Math.sin(t * Math.PI) * Math.max(0, 0.9 - d * 0.12), a.z + (h.z - a.z) * t);
      }
      line.needsUpdate = true;
    }
    this.heroVel.multiplyScalar(Math.exp(-3.2 * dt));
    if (this.step === 'reaction' || this.step === 'done') { h.x = damp(h.x, SUN_SPOT.x, 3, dt); h.z = damp(h.z, SUN_SPOT.z, 3, dt); }
    else h.addScaledVector(this.heroVel, dt);
    h.x = clamp(h.x, -13.5, 13); h.z = clamp(h.z, -6.6, 6.9);
    // it slides round the vacuole and the nucleus
    for (const [o, r] of [[this.vacuole.position, 5.6], [this.nucleus.position, 5]] as const) {
      const dx = h.x - o.x, dz = h.z - o.z, d = Math.hypot(dx, dz) || 0.001;
      if (d < r) { h.x += (dx / d) * (r - d) * 0.3; h.z += (dz / d) * (r - d) * 0.3; }
    }
  }

  private moveCells(dt: number): void {
    for (const i of [0, 1] as const) {
      this.turgorShown[i] = damp(this.turgorShown[i], this.turgor[i], 2.6, dt);
      this.guards[i].shape(this.turgorShown[i]);
      this.guards[i].mat.uniforms.uGlow.value = 0.05 + 0.2 * this.turgorShown[i];
    }
    this.heroGlow = damp(this.heroGlow, 0, 2, dt);
    this.hero.group.position.y = Math.sin(this.time * 0.8) * 0.12;
    this.hero.group.rotation.y = 0.25 + Math.sin(this.time * 0.25) * 0.15;
    this.hero.shell.uniforms.uGlow.value = this.heroGlow * 0.6 + (this.step === 'reaction' ? 0.1 : 0);
    this.nucleus.rotation.y += dt * 0.08;
    for (const d of this.drifters) {
      d.g.position.x = d.at.x + Math.sin(this.time * 0.3 + d.seed) * 0.35;
      d.g.position.z = d.at.z + Math.cos(this.time * 0.26 + d.seed) * 0.35;
      d.g.position.y = d.at.y + Math.sin(this.time * 0.5 + d.seed) * 0.2;
    }
    this.shafts.children.forEach((s) => { ((s as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uK.value = this.sunNow; });
    this.shafts.visible = this.sunNow > 0.01;
    (this.floor.material as THREE.ShaderMaterial).uniforms.uSun.value = this.sunNow;
    const dawn = shared.uDawn.value;
    this.hemi.color.set('#8ea2ff').lerp(new THREE.Color('#fff3cf'), dawn); this.hemi.groundColor.set('#16305a').lerp(new THREE.Color('#4a7a3a'), dawn);
    this.hemi.intensity = 1.1 + dawn * 0.9;
    this.sun.color.set('#aab8ff').lerp(new THREE.Color('#ffdf9a'), dawn); this.sun.intensity = 0.9 + dawn * 1.8;
    this.lamp.intensity = 14 * (1 - dawn * 0.6);
    // dust streams slowly round the cell
    this.dust.position.set(Math.sin(this.time * 0.07) * 2, Math.sin(this.time * 0.2) * 0.4, Math.cos(this.time * 0.06) * 2);
  }

  private moveMolecules(dt: number): void {
    for (let i = this.spawns.length - 1; i >= 0; i--) {
      this.spawns[i].wait -= dt;
      if (this.spawns[i].wait <= 0) {
        const { kind } = this.spawns.splice(i, 1)[0];
        const most = kind === 'o2' ? 3 : 6;
        if (this.mols.filter((m) => m.kind === kind && m.state === 'free').length < most) this.spawn(kind);
      }
    }
    for (const m of [...this.mols]) {
      m.age += dt;
      const s = m.seed + this.time, p = m.g.position;
      m.g.children[0].rotation.set(s * 0.35, s * 0.5, s * 0.2);
      if (m.state === 'free') {
        const want = this.tmp.set(m.home.x + Math.sin(s * 0.5) * 0.7, Math.sin(s * 1.3) * 0.25, m.home.z + Math.cos(s * 0.42) * 0.7);
        p.lerp(want, 1 - Math.exp(-1.6 * dt));
        m.g.scale.setScalar(smooth(Math.min(1, m.age * 1.6)));
        const dim = this.wanted(m.kind) ? 1 : 0.55;
        m.glow.material.opacity = damp(m.glow.material.opacity, 0.36 * dim, 4, dt);
        m.tag.material.opacity = damp(m.tag.material.opacity, dim, 4, dt);
      } else if (m.state === 'held') {
        const i = this.held.indexOf(m), lead = i ? this.held[i - 1].g.position : this.probe.group.position, gap = i ? 1.55 : 1.9;
        const v = this.tmp.copy(p).sub(lead);
        if (v.length() < 0.01) v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        const spot = v.normalize().multiplyScalar(gap).add(lead);
        p.lerp(spot, 1 - Math.exp(-13 * dt));
        p.y = Math.sin(s * 2) * 0.15;
        m.g.scale.setScalar(damp(m.g.scale.x, 0.82, 6, dt));
      } else {
        m.t += dt / 0.55;
        const k = smooth(Math.min(1, m.t));
        p.lerpVectors(m.from, m.to, k); p.y += Math.sin(k * Math.PI) * 1.6;
        m.g.scale.setScalar(0.82 * (1 - k * 0.75));
        if (m.t >= 1) { const then = m.then; m.then = null; then?.(); }
      }
    }
  }

  private wanted(kind: Kind): boolean {
    if (this.step === 'pore') return kind === 'water';
    if (this.step === 'materials') return kind === 'o2' ? false : kind === 'co2' ? this.co2 < NEED : this.water < NEED || !this.open();
    return false;
  }

  private moveSparks(dt: number): void {
    const pos = this.sparkGeo.attributes.position as THREE.BufferAttribute, col = this.sparkGeo.attributes.color as THREE.BufferAttribute;
    let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.v.multiplyScalar(Math.exp(-2.4 * dt));
      s.p.addScaledVector(s.v, dt);
      const k = (s.life / s.max) * s.size;
      pos.setXYZ(n, s.p.x, s.p.y, s.p.z); col.setXYZ(n, s.c.r * k, s.c.g * k, s.c.b * k);
      n += 1;
    }
    this.sparkGeo.setDrawRange(0, n);
    pos.needsUpdate = true; col.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- the reaction: the three NCERT events, one by one */

  private readonly actors: { g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; at: number; len: number; hide: boolean }[] = [];

  private cast(kind: Kind, from: THREE.Vector3, to: THREE.Vector3, at: number, len: number, hide = true): void {
    const g = makeMolecule(kind);
    g.visible = false;
    this.scene.add(g);
    this.actors.push({ g, from: from.clone(), to: to.clone(), at, len, hide });
  }

  private reaction(dt: number): void {
    const c = this.hero.group.position;
    const t = (this.show += dt);
    const entered = (s: number) => this.showDone < s && t >= s;
    if (this.showDone < 0) {
      this.showDone = 0;
      const door = new THREE.Vector3(0, 0, PORE_Z);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, round = new THREE.Vector3(Math.cos(a) * 4.6, 0.6, Math.sin(a) * 3.8).add(SUN_SPOT);
        this.cast('water', round, SUN_SPOT, 4.4 + i * 0.22, 1.3);
        this.cast('o2', SUN_SPOT.clone(), i % 2 ? door.clone().setX(0.5) : door, 6.0 + i * 0.32, 3.4);
        this.cast('co2', round.clone().setY(1.1), SUN_SPOT, 9.6 + i * 0.24, 1.4);
      }
    }
    if (entered(0.6)) { cellHud.set({ event: 1, line: EVENTS[0], note: { id: ++this.noteId, tone: 'good', text: EVENTS[0], fact: 'absorbLight' } }); this.sound.give(1); }
    if (entered(4.4)) { cellHud.set({ event: 2, line: EVENTS[1], note: { id: ++this.noteId, tone: 'good', text: EVENTS[1], fact: 'splitWater' } }); this.sound.give(3); }
    if (entered(9.6)) { cellHud.set({ event: 3, line: EVENTS[2], note: { id: ++this.noteId, tone: 'good', text: EVENTS[2], fact: 'reduceCo2' } }); this.sound.give(5); }
    if (entered(12.2)) {
      this.glucose.visible = true; this.dawnTo = 1;
      this.sound.win(); this.burst(c, '#ffe08a', 70, 9); this.burst(c, '#c8ff7a', 50, 6);
    }
    if (entered(16.4)) this.finish();
    for (const s of [0.6, 4.4, 9.6, 12.2, 16.4]) if (t >= s && this.showDone < s) this.showDone = s;
    this.noteOff = 0;

    // light rains on the chloroplast, which begins to glow
    if (t < 12 && this.sparks.length < 400 && Math.random() < dt * 26) {
      const p = new THREE.Vector3((Math.random() - 0.5) * 4 - 3.4, 9, (Math.random() - 0.5) * 3 - 5).add(c);
      this.sparks.push({ p, v: c.clone().sub(p).multiplyScalar(2.6), life: 0.75, max: 0.75, c: new THREE.Color('#ffe37a'), size: 1.6 });
    }
    const charge = clamp(t / 4, 0, 1);
    this.hero.discs.uniforms.uGlow.value = 0.12 + charge * (0.5 + 0.14 * Math.sin(this.time * 5)) * (t > 13 ? 0.5 : 1);

    for (const a of this.actors) {
      const k = (t - a.at) / a.len;
      a.g.visible = k > 0 && k < 1;
      if (!a.g.visible) continue;
      const e = smooth(k);
      a.g.position.lerpVectors(a.from, a.to, e); a.g.position.y += Math.sin(k * Math.PI) * 1.4;
      a.g.rotation.set(this.time, this.time * 1.3, 0);
      a.g.scale.setScalar(Math.min(1, k * 6) * (a.hide ? 1 - e * 0.55 : 1));
    }
    if (this.glucose.visible) {
      const k = clamp((t - 12.2) / 1.6, 0, 1), pop = 1 + Math.sin(k * Math.PI) * 0.25;
      this.glucose.position.set(c.x, 1 + smooth(k) * 2.6, c.z);
      this.glucose.scale.setScalar(smooth(k) * pop);
      this.glucose.children.forEach((m) => { if (!(m instanceof THREE.Sprite)) m.matrixAutoUpdate = true; });
      this.glucose.rotation.y += dt * 0.7;
      this.starch = Math.min(100, this.starch + dt * 12);
    }
  }

  private finish(): void {
    const left = this.starchAtEnd;
    const stars = 1 + (this.wrong <= 1 ? 1 : 0) + (left >= 40 ? 1 : 0);
    this.step = 'done';
    const seconds = Math.round(this.clock);
    saveResult(1, { stars, seconds });
    cellHud.set({ phase: 'won', step: 'done', line: LINES.done, stars, seconds, note: null, event: 0 });
  }
  private get starchAtEnd(): number { return (1 - this.clock / TIME_LIMIT) * 100; }

  /** The starch is finished: the game stops and shows how far the student came. Nothing is saved. */
  private timeUp(): void {
    this.over = true;
    this.keys.clear(); this.pointer = null; this.hooked = false; this.noteOff = 0;
    this.dawnTo = 0; this.sunTo = 0;
    this.sound.timeUp();
    cellHud.set({ phase: 'lost', seconds: TIME_LIMIT, starch: 0, note: null, prompt: null });
  }

  /* ---------------------------------------------------------------- where to go next */

  private goal(): THREE.Vector3 | null {
    const near = (kind: Kind) => this.mols.filter((m) => m.kind === kind && m.state === 'free').sort((a, b) => a.g.position.distanceTo(this.pos) - b.g.position.distanceTo(this.pos))[0]?.g.position ?? null;
    const has = (k: Kind) => this.held.some((m) => m.kind === k);
    const guard = () => this.guardAt(this.turgor[0] <= this.turgor[1] ? 0 : 1);
    if (this.step === 'swim') return this.swimTo;
    if (this.step === 'pore') {
      const load = this.held.filter((m) => m.kind === 'water').length;
      return load >= 2 || (load && this.pos.distanceTo(guard()) < 9) ? guard() : near('water');
    }
    if (this.step === 'materials') {
      if (!this.open()) return has('water') ? guard() : near('water');
      const useful = this.held.filter((m) => (m.kind === 'co2' ? this.co2 < NEED : m.kind === 'water' && this.water < NEED)).length;
      const left = NEED * 2 - this.co2 - this.water;
      if (useful >= Math.min(HOLD, left) || (useful && this.pos.distanceTo(this.hero.group.position) < 8)) return this.hero.group.position;
      if (this.co2 + this.held.filter((m) => m.kind === 'co2').length < NEED) return near('co2');
      return this.water + this.held.filter((m) => m.kind === 'water').length < NEED ? near('water') : this.hero.group.position;
    }
    if (this.step === 'light') return this.hooked ? SUN_SPOT : this.hero.group.position;
    return null;
  }

  /** The arrow leads through the pore, never into the leaf's skin, and round the big cell parts. */
  private way(goal: THREE.Vector3): THREE.Vector3 {
    const side = this.pos.z > PORE_Z ? 1 : -1;
    const through = (goal.z > PORE_Z ? 1 : -1) !== side && goal.z !== PORE_Z;
    return this.round(through ? new THREE.Vector3(0, 0, Math.abs(this.pos.x) < 0.9 ? PORE_Z - side * 3 : PORE_Z + side * 3) : goal);
  }

  /** A part that stands between the probe and `to`: go to the spot beside it first (the vacuole pushes the probe back). */
  private round(to: THREE.Vector3): THREE.Vector3 {
    const far = Math.hypot(to.x - this.pos.x, to.z - this.pos.z) || 0.001, ux = (to.x - this.pos.x) / far, uz = (to.z - this.pos.z) / far;
    let first = to, near = far;
    for (const [part, r] of [[this.vacuole.position, 5], [this.nucleus.position, 3.7], [this.hero.group.position, 3.4]] as const) {
      if (this.hooked && part === this.hero.group.position) continue;
      if (Math.hypot(to.x - part.x, to.z - part.z) < r) continue; // the goal itself is there
      const dx = part.x - this.pos.x, dz = part.z - this.pos.z, along = dx * ux + dz * uz, off = dx * uz - dz * ux;
      if (along <= 0 || along >= near || Math.abs(off) >= r) continue;
      // the shorter side: the one the straight line already leans to
      const s = off > 0 ? -1 : 1, wide = r + 0.6;
      first = new THREE.Vector3(part.x + uz * s * wide, 0, part.z - ux * s * wide); near = along;
    }
    return first;
  }

  private guide(playing: boolean): void {
    const goal = playing ? this.goal() : null, mark = !!goal;
    this.ring.visible = this.column.visible = mark;
    let dist = 0;
    if (goal) {
      const big = goal === this.hero.group.position || goal === SUN_SPOT ? 2 : goal.z === PORE_Z ? 1.3 : 0.95;
      this.ring.position.set(goal.x, -1.4, goal.z); this.column.position.set(goal.x, 1.9, goal.z);
      this.ring.scale.setScalar(big * (1 + 0.08 * Math.sin(this.time * 4)));
      this.column.scale.set(big, 1, big);
      const v = this.tmp.copy(goal).sub(this.pos).setY(0);
      dist = v.length();
      v.copy(this.way(goal)).sub(this.pos).setY(0).normalize();
      this.arrow.position.set(this.pos.x + v.x * 2.1, 0.5, this.pos.z + v.z * 2.1);
      this.arrow.rotation.set(-Math.PI / 2, 0, Math.atan2(-v.x, -v.z));
      this.arrow.scale.setScalar(1 + 0.1 * Math.sin(this.time * 6));
    }
    this.arrow.visible = mark && dist > 5;

    // names of parts
    for (const n of this.names) {
      const at = n.at(), d = Math.hypot(at.x - this.pos.x, at.z - this.pos.z);
      n.tag.position.copy(at);
      const m = n.tag.material as THREE.SpriteMaterial;
      m.opacity = damp(m.opacity, d < n.reach && playing ? 1 : 0, 6, 0.016);
      n.tag.visible = m.opacity > 0.02;
    }

    // the floating "Space" hint over whatever Space would act on now
    let text: string | null = null, at: THREE.Vector3 | null = null;
    if (playing && this.step !== 'swim') {
      const t = this.target();
      if (t) {
        at = t.at;
        text = t.kind === 'hook' ? 'Hook the chloroplast' : t.kind === 'guard' ? (this.held.some((m) => m.kind === 'water') ? 'Give water' : `Give ${MOL_NAME[this.held[this.held.length - 1].kind]}`) : 'Give to the chloroplast';
      } else if (this.step !== 'light') {
        const m = this.nearest();
        if (m) { at = m.g.position; text = this.held.length >= HOLD ? 'Full: deliver first' : `Grab ${MOL_NAME[m.kind]}`; }
      }
    }
    if (cellHud.get().prompt !== text) cellHud.set({ prompt: text });
    if (at) {
      const p = this.tmp.set(at.x, at.y - 0.4, at.z + 1.6).project(this.camera), r = this.renderer.domElement;
      this.o.promptEl.style.transform = `translate(${((p.x + 1) / 2) * r.clientWidth}px, ${((1 - p.y) / 2) * r.clientHeight}px) translate(-50%, 0)`;
    }
  }

  /* ---------------------------------------------------------------- camera */

  private moveCamera(dt: number): void {
    const show = this.step === 'reaction' || this.step === 'done';
    const aspect = this.camera.aspect, wide = aspect < 1.2 ? 1.2 / aspect : 1;
    this.view = damp(this.view, show ? 0.62 : this.hooked ? 1.12 : 1, 1.6, dt);
    const aim = show ? this.tmp.copy(SUN_SPOT).setY(1.4) : this.tmp.copy(this.pos).addScaledVector(this.vel, 0.24);
    // keep the edge of the world out of sight
    if (!show) { aim.x = clamp(aim.x, -14.5, 14); aim.z = clamp(aim.z, -24, 5.5); }
    this.focus.x = damp(this.focus.x, aim.x, 3.4, dt); this.focus.y = damp(this.focus.y, aim.y, 2, dt); this.focus.z = damp(this.focus.z, aim.z, 3.4, dt);
    let up = 18.5 * this.view * wide, back = 15.5 * this.view * wide, side = 0;
    if (show && !this.o.reduced) { const a = Math.sin(this.show * 0.16) * 0.55; side = Math.sin(a) * back; back *= Math.cos(a); }
    if (this.intro < this.introLen) { const k = 1 - smooth(clamp(this.intro / (this.introLen - 0.4), 0, 1)); up += k * 26; back += k * 9; side += k * 13; }
    this.shake = Math.max(0, this.shake - dt);
    const sh = this.o.reduced ? 0 : this.shake * 0.7;
    this.camera.position.set(this.focus.x + side + (Math.random() - 0.5) * sh, this.focus.y + up, this.focus.z + back + (Math.random() - 0.5) * sh);
    this.camera.lookAt(this.focus.x, this.focus.y, this.focus.z - 0.8);
  }

  private toWorld(x: number, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), V());
  }

  private resize(): void {
    const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.leaf) this.leaf.camera.aspect = w / h;
  }

  dispose(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.closeLeaf();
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
      if (m.geometry && !KEEP.has(m.geometry)) m.geometry.dispose();
      for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
        if (KEEP.has(mat)) continue;
        (mat as THREE.SpriteMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.pattern.dispose();
    this.composer?.dispose();
    this.bloom?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
