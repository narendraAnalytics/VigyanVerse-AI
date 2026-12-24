// The race, mission 3: the game itself (three.js, one class, no React inside the loop). So far: the opening (shoes.ts), the
// muscle cell (world.ts), swimming in it, and the runner's steps: with every step the fibres shorten and the whole cell with
// them. Job 1 (blood.ts): swim into the blood vessel, take food and oxygen from the stream, bring them into the cell. A wrong
// load is sent back and the reason is told. The arrow shows the way, never which load is right. Job 2 (glucose.ts): break the glucose in the right place,
// into two equal pieces. Job 3 (mito.ts): feed the big mitochondrion and start it. Job 4
// (atp.ts): join ADP and phosphate with that energy. Job 5 (win.ts): ATP to
// the fibres, carbon dioxide to the blood; then the last sprint, the stars and the result.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RACE_STAR_LEFT, RACE_STAR_WRONG, RACE_TIME, raceHud, type RaceHud } from '@/lib/race-store';
import { gameDrawn, saveResult, type FactId } from '@/lib/cell-rescue-store';
import { Sound } from '../cell-rescue/sound';
import { KEEP, glowTexture, makeProbe, nameTag, shared } from '../cell-rescue/world';
import { BloodJob, HOLD, LOAD_NAME } from './blood';
import { GlucoseJob } from './glucose';
import { MitoJob } from './mito';
import { AtpJob } from './atp';
import { WinJob } from './win';
import { SHOES_SECONDS, ShoesOpening } from './shoes';
import { BLOOD_Z, Blood, CELL, FOG_COLOR, HERO, NUCLEI, RODS, SHORTER, makeCell, makeFibres, makeGround, makeHero, makeMitochondria, makeNeighbours, makeNuclei, makeTendons, noiseTexture, profile, u } from './world';

const LINE = {
  blood: 'The race has started, and this muscle cell needs energy. Swim into the blood vessel. Bring the food and the gas it needs into the cell.',
  glucose: 'Glucose is too big to use as it is. Pick it up and take it to the part of the cell where it is broken down. Which ring is right?',
  cut: 'The ring is open. Count its carbon atoms, and cut it into two equal pieces.',
  mito: 'One glucose became two pyruvates. The big mitochondrion can get much more energy out of them. Take there what it needs, then start it.',
  again: 'One pyruvate is broken down completely. Now the second one.',
  atp: 'The muscle can use this energy only when it is stored in ATP. Find the parts of ATP in the cell, and charge them where the energy is.',
  more: 'One ATP is charged, like a full battery. The muscle needs two more.',
  last: 'Two are charged. One more!',
  win: 'The last part of the race! Use the ATP to make the muscle pull, and clear the waste gas out of the cell.',
  finish: 'Everything is where it belongs. Here comes the finish line!',
};
/** Behind this line the probe is in the blood stream; in front of the second one it is well inside the cell. */
const IN_BLOOD = -11.3, IN_CELL = -8.4;
const VESSEL_SPOT = new THREE.Vector3(-3, 0, -13.4), CELL_SPOT = new THREE.Vector3(-2.3, 0, -5.2);
export interface RaceOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; opening: boolean; onKey: (code: string, down: boolean) => void }

const V = () => new THREE.Vector3();
const { clamp, damp } = THREE.MathUtils;
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

export class RaceEngine {
  readonly sound = new Sound();
  private readonly o: RaceOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 160);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private stage: RenderPass | null = null;
  private shoes: ShoesOpening | null = null;
  private shoesTime = 0;
  private raf = 0;
  private last = 0;
  private dead = false;
  private ratio = 1;
  private slow = 0;
  private readonly ro: ResizeObserver;

  private readonly keys = new Set<string>();
  private pointer: { x: number; y: number } | null = null;

  private readonly glowMap = glowTexture();
  private readonly noise = noiseTexture();
  private readonly probe = makeProbe();
  private readonly lamp = new THREE.PointLight('#ffe0b0', 5, 15, 1.6);
  private readonly hero = makeHero();
  private readonly halo: THREE.Sprite;
  private readonly nuclei = makeNuclei();
  private readonly tendons = makeTendons();
  private readonly blood: Blood;
  private readonly dust: THREE.Points;
  private readonly motes: { s: THREE.Sprite; at: THREE.Vector3; seed: number }[] = [];
  private readonly names: { tag: THREE.Sprite; at: () => THREE.Vector3; reach: number }[] = [];
  private readonly sparks: { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color; size: number }[] = [];
  private readonly sparkGeo = new THREE.BufferGeometry();

  private readonly pos = new THREE.Vector3(-4, 0, 0.6);
  private readonly vel = V();
  private yaw = Math.PI * 0.6;
  private dashWait = 0;
  private trail = 0;

  private time = 0;
  private intro = 0;
  private introLen = 5;
  /** the runner's step: 0-1 through one step, how strong the pull is, and the pull now */
  private stepAt = 0;
  private strong = 0;
  private pull = 0;
  private beatAt = 0;
  private flow = 0;
  private stream = 8;
  private pace = 0.3;
  private far = 0;
  private noteId = 0;
  private noteOff = 0;
  private pulls = 0;
  private readonly job: BloodJob;
  private readonly job2: GlucoseJob;
  private readonly job3: MitoJob;
  private readonly job4: AtpJob;
  private readonly job5: WinJob;
  /** the last sprint: seconds since it began, or -1, and where the runner was */
  private sprint = -1;
  private sprintFrom = 0;
  private actAgain = 0;
  /** seconds since the first move */
  private clock = 0;
  private clockOn = false;
  private wasIn = false;
  /** the camera steps back while the student chooses a ring */
  private wide = 1;
  private readonly ring: THREE.Mesh;
  private readonly column: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly focus = new THREE.Vector3(0, 0, 0);
  private readonly tmp = V();

  constructor(o: RaceOptions) {
    this.o = o;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: o.low, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.setClearColor(FOG_COLOR);
    r.domElement.className = 'cr-canvas';
    this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5);
    o.host.appendChild(r.domElement);

    u.uNoise.value = this.noise; u.uPull.value = 0; u.uBeat.value = 0; u.uFlow.value = 0;
    shared.uDawn.value = 0.45; // the soft parts shared with mission 1: not full day
    this.blood = new Blood(o.low);
    const sun = new THREE.DirectionalLight('#fff0dc', 1.7);
    sun.position.set(-8, 15, 7);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: '#ff8a30', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.halo.scale.set(15, 9, 1); this.halo.position.copy(HERO).setY(-1.6); this.halo.renderOrder = 2;
    this.scene.add(sun, new THREE.HemisphereLight('#ffe9dc', '#7a1f30', 0.8), this.lamp, this.probe.group,
      makeCell(), makeFibres(), makeMitochondria(o.low).mesh, this.hero.group, this.halo, this.nuclei, this.tendons, makeNeighbours(), makeGround(), this.blood.group);

    // fine grains in the cell fluid, and a few large soft ones close to the eye: they give depth
    const n = o.low ? 120 : 320, dustPos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) dustPos.set([(Math.random() - 0.5) * 62, Math.random() * 7 - 3, (Math.random() - 0.5) * 26], i * 3);
    this.dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustPos, 3)), new THREE.PointsMaterial({ map: this.glowMap, color: '#ffc9a0', size: 0.22, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);
    for (let i = 0; i < (o.low ? 0 : 9); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: i % 3 ? '#ff7a58' : '#ffc27a', transparent: true, opacity: 0.022, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(1.6 + (i % 4) * 0.7); s.renderOrder = 12; this.scene.add(s);
      this.motes.push({ s, at: new THREE.Vector3((i - 4) * 3.6, 9 + (i % 3) * 1.6, 5 + ((i * 5) % 7) - 3), seed: i * 1.7 });
    }

    // where to go: a ring of light, and the golden arrow beside the probe
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.98, 64), new THREE.MeshBasicMaterial({ color: '#ffb62e', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.renderOrder = 6;
    this.column = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 7, 40, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; void main() { float a = pow(1.0 - vUv.y, 2.2) * 0.38 * (0.8 + 0.2 * sin(vUv.x * 50.0 + uTime * 2.0)); gl_FragColor = vec4(vec3(1.0, 0.78, 0.32) * a, a); }',
    }));
    const tri = new THREE.Shape();
    tri.moveTo(0, 0.62); tri.lineTo(0.44, -0.3); tri.lineTo(0, -0.08); tri.lineTo(-0.44, -0.3); tri.closePath();
    this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.35, 0.45), transparent: true, depthTest: false, side: THREE.DoubleSide }));
    this.arrow.renderOrder = 15;
    this.ring.visible = this.column.visible = this.arrow.visible = false;
    this.scene.add(this.ring, this.column, this.arrow);

    this.job = new BloodJob({
      scene: this.scene, glowMap: this.glowMap, blood: this.blood, sound: this.sound,
      say: (tone, text, fact) => this.say(tone, text, fact), burst: (at, color, k, speed) => this.burst(at, color, k, speed),
      changed: () => { const j = this.job; raceHud.set({ cargo: j.held.map((m) => m.kind), glucose: j.glucose, o2: j.o2, wrong: j.wrong }); },
    });
    this.job2 = new GlucoseJob({
      scene: this.scene, sound: this.sound, quiet: () => this.quiet(), handOver: () => this.job.handOver('glucose'),
      say: (tone, text, fact) => this.say(tone, text, fact), burst: (at, color, k, speed) => this.burst(at, color, k, speed),
      changed: () => raceHud.set({ cargo: this.job2.carrying ? ['glucose'] : [], wrong: this.wrong, line: this.job2.state === 'cut' ? LINE.cut : LINE.glucose }),
      done: () => {
        this.sound.step();
        raceHud.set({ step: 'mito', line: LINE.mito });
        this.job3.start();
        this.say('good', 'Glucose, with six carbon atoms, became two pyruvates with three each.', 'glucoseBreak');
      },
    });

    this.job3 = new MitoJob({
      scene: this.scene, glowMap: this.glowMap, sound: this.sound, takeO2: () => this.job.handOver('o2'), takePyruvates: () => this.job2.giveAway(),
      say: (tone, text, fact) => this.say(tone, text, fact), burst: (at, color, k, speed) => this.burst(at, color, k, speed),
      changed: () => raceHud.set({ cargo: this.job3.cargo, mito: this.job3.hud, wrong: this.wrong, line: this.job3.broken ? LINE.again : LINE.mito }),
      done: () => {
        this.sound.step();
        raceHud.set({ step: 'atp', line: LINE.atp });
        this.job4.start();
        this.say('good', 'All six carbon atoms of the glucose have left as carbon dioxide. With oxygen, much more energy comes out than without it.', 'oxygenMore');
      },
    });

    this.job4 = new AtpJob({
      scene: this.scene, glowMap: this.glowMap, sound: this.sound, mito: this.job3, quiet: () => this.quiet(),
      say: (tone, text, fact) => this.say(tone, text, fact), burst: (at, color, k, speed) => this.burst(at, color, k, speed),
      changed: () => raceHud.set({ cargo: this.job4.cargo, atp: this.job4.charged, wrong: this.wrong, line: [LINE.atp, LINE.more, LINE.last, LINE.win][this.job4.charged] }),
      done: () => {
        this.sound.step();
        raceHud.set({ step: 'win', line: LINE.win });
        const { atp, parts } = this.job4.giveAway();
        this.job5.start(atp, parts, this.job3.giveAway());
        this.say('good', 'Three ATP are ready. A real cell never stops making them: ATP fuels all its other work.', 'atpFuel');
      },
    });

    this.job5 = new WinJob({
      scene: this.scene, sound: this.sound, pull: () => this.fullPull(), pulling: () => this.strong > 0.5,
      say: (tone, text, fact) => this.say(tone, text, fact), burst: (at, color, k, speed) => this.burst(at, color, k, speed),
      changed: () => raceHud.set({ cargo: this.job5.cargo, used: this.job5.used, out: this.job5.out, wrong: this.wrong }),
      done: () => {
        this.clockOn = false; this.keys.clear(); this.pointer = null;
        this.sprint = 0; this.sprintFrom = this.far;
        this.sound.crowd();
        raceHud.set({ phase: 'finish', line: LINE.finish, prompt: null, seconds: Math.floor(this.clock) });
      },
    });

    const max = 300;
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    this.sparkGeo.setDrawRange(0, 0);
    const pts = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({ map: this.glowMap, size: 0.6, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; this.scene.add(pts);

    const name = (text: string, at: () => THREE.Vector3, reach: number) => { const tag = nameTag(text, '#fff3dcf2', '#45141d', 0.92); tag.material.opacity = 0; this.scene.add(tag); this.names.push({ tag, at, reach }); };
    name('Mitochondrion', () => this.tmp.copy(HERO).setY(3), 6.4);
    name('Blood vessel', () => this.tmp.set(clamp(this.pos.x, -20, 20), 1.6, BLOOD_Z - 3.6), 12.5);
    name('Protein fibres', () => this.tmp.set(clamp(this.pos.x + 4.6, -17, 17), -1.4, 4.6), 6.2);
    NUCLEI.forEach(([x, , z], i) => name('Nucleus', () => this.tmp.set(this.nuclei.children[i].position.x, 1.9, z + 0.2), 5.2 + x * 0));

    if (!o.low) {
      this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 2 }));
      this.stage = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.stage);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.6, 0.9);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    if (o.opening && !o.reduced) this.openShoes();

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

    raceHud.set({ phase: this.shoes ? 'shoes' : 'intro', shot: 0, step: 'blood', line: LINE.blood, pace: 0.3, far: 0, cargo: [], glucose: 0, o2: 0, mito: { pyruvate: 0, o2: 0, broken: 0, gas: 0 }, atp: 0, used: 0, out: 0, stars: 0, wrong: 0, prompt: null, note: null, seconds: 0 });
    this.sound.muted = raceHud.get().muted;
    this.sound.start(); // the student has just pressed Play
    if (this.shoes) this.sound.crowd();
    if (o.reduced) this.intro = 99;
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- the opening on the track */

  private openShoes(): void {
    this.shoes = new ShoesOpening(this.o.low);
    if (this.stage) { this.stage.scene = this.shoes.scene; this.stage.camera = this.shoes.camera; }
    // get the cell ready meanwhile, for the same kind of target: no stop when the camera slips in
    if (this.composer) this.renderer.setRenderTarget(this.composer.renderTarget1);
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    this.renderer.setRenderTarget(null);
  }
  private shoesTick(dt: number): void {
    this.shoesTime += dt;
    const shot = this.shoes!.update(this.shoesTime), was = raceHud.get().shot;
    if (shot !== was) { raceHud.set({ shot }); if (was === 0) { this.sound.go(); this.sound.dive(); } }
    if (this.shoesTime >= SHOES_SECONDS) { this.closeShoes(); this.introLen = 2.6; raceHud.set({ phase: 'intro' }); }
  }
  private closeShoes(): void {
    if (!this.shoes) return;
    if (this.stage) { this.stage.scene = this.scene; this.stage.camera = this.camera; }
    this.shoes.dispose(); this.shoes = null;
  }
  private endIntro(): void {
    if (this.shoes) { this.closeShoes(); raceHud.set({ phase: 'intro' }); }
    this.intro = Math.max(this.intro, this.introLen);
  }

  /* ---------------------------------------------------------------- input */

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase, muted } = raceHud.get(), code = e.code;
    if (!/^(Key[WASDXPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/.test(code) || e.ctrlKey || e.metaKey || e.altKey) return;
    // in a box Space must still press the focused button
    if (code === 'Space' && (phase === 'paused' || phase === 'lost' || phase === 'won') && e.target instanceof HTMLButtonElement) return;
    e.preventDefault(); e.stopPropagation(); // the book behind must not turn its pages with the arrow keys
    if (e.repeat) return;
    this.o.onKey(code, true);
    this.sound.start();
    if (phase === 'lost' || phase === 'won' || phase === 'finish') return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; }
    if (code === 'KeyM') { this.setMuted(!muted); return; }
    if (phase === 'shoes' || phase === 'intro') this.endIntro();
    if (phase !== 'play' && phase !== 'intro') return;
    this.keys.add(code);
    if (phase !== 'play') return;
    if (code === 'Space') this.act();
    if (code === 'KeyX') this.letGo();
    if (code.startsWith('Shift')) this.dash();
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.pointer = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onPointer = (e: PointerEvent) => {
    this.sound.start();
    const { phase } = raceHud.get();
    if (phase === 'shoes' || phase === 'intro') this.endIntro();
    if (phase !== 'shoes') this.pointer = { x: e.clientX, y: e.clientY };
  };
  private readonly onPointerMove = (e: PointerEvent) => { if (this.pointer) this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerUp = () => { this.pointer = null; };
  private readonly onLost = (e: Event) => { e.preventDefault(); raceHud.set({ phase: 'broken' }); };

  /** On-screen buttons (touch, mouse). */
  press(what: 'act' | 'dash' | 'drop'): void {
    if (raceHud.get().phase !== 'play') return;
    if (what === 'act') this.act(); else if (what === 'drop') this.letGo(); else this.dash();
  }
  pause(on: boolean): void {
    const { phase } = raceHud.get();
    if (on && (phase === 'play' || phase === 'intro' || phase === 'shoes')) { this.keys.clear(); this.pointer = null; this.sound.suspend(); raceHud.set({ phase: 'paused' }); }
    if (!on && phase === 'paused') { this.sound.resume(); raceHud.set({ phase: this.shoes ? 'shoes' : this.intro < this.introLen ? 'intro' : 'play' }); }
  }
  setMuted(m: boolean): void { this.sound.setMuted(m); raceHud.set({ muted: m }); }

  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId): void {
    this.noteOff = this.time + (tone === 'info' ? 5.5 : 8);
    raceHud.set({ note: { id: ++this.noteId, tone, text, fact } });
  }
  private quiet(): void { this.noteOff = 0; raceHud.set({ note: null }); }
  private burst(at: THREE.Vector3, color: string, n: number, speed = 5): void { for (let i = 0; i < (this.o.low ? n / 2 : n); i++) this.spark(at.clone(), speed, color); }

  private get wrong(): number { return this.job.wrong + this.job2.wrong + this.job3.wrong + this.job4.wrong + this.job5.wrong; }
  private get inBlood(): boolean { return this.pos.z < IN_BLOOD; }
  private get canGive(): boolean { return this.job.held.length > 0 && this.pos.z > IN_CELL; }

  private letGo(): void { const { step } = raceHud.get(); if (step === 'blood') this.job.drop(); else if (step === 'glucose') this.job2.drop(); else if (step === 'mito') this.job3.drop(); else if (step === 'atp') this.job4.drop(); else this.job5.drop(); }
  private act(): void {
    this.actAgain = 0.26;
    const { step } = raceHud.get();
    if (step === 'glucose') { this.job2.act(this.pos); return; }
    if (step === 'mito') { this.job3.act(this.pos); return; }
    if (step === 'atp') { this.job4.act(this.pos); return; }
    if (step === 'win') { this.job5.act(this.pos); return; }
    if (this.canGive) {
      const wrong = this.job.wrong;
      this.job.give(this.pos);
      if (this.job.wrong > wrong) this.actAgain = 4; // time to read why, before the next one goes
      if (this.job.done) this.finishBlood();
    } else if (this.inBlood) this.job.take(this.pos);
  }
  private finishBlood(): void {
    while (this.job.held.length) this.job.drop();
    this.sound.step();
    raceHud.set({ step: 'glucose', line: LINE.glucose });
    this.job2.start();
    this.say('good', 'Both are in! The plasma carried the food, and the red blood cells carried the oxygen.', 'plasmaCarries');
  }
  /** Five minutes are over: the game stops and shows how far the student came. Nothing is saved. */
  private timeUp(): void {
    this.clockOn = false; this.keys.clear(); this.pointer = null; this.noteOff = 0;
    this.sound.timeUp();
    raceHud.set({ phase: 'lost', seconds: RACE_TIME, note: null, prompt: null });
  }
  private runClock(dt: number): void {
    if (!this.clockOn) return;
    const before = RACE_TIME - this.clock;
    this.clock = Math.min(RACE_TIME, this.clock + dt);
    const left = RACE_TIME - this.clock;
    if (before > 60 && left <= 60) this.say('info', 'One minute left! The finish line is near.');
    if (left < 10 && left > 0 && Math.ceil(before) !== Math.ceil(left)) this.sound.tick();
    if (left <= 0) this.timeUp();
  }

  /** The last sprint: the fibres pull again and again until the runner is over the line. */
  private runSprint(dt: number): void {
    if (this.sprint < 0) return;
    this.sprint += dt;
    this.far = THREE.MathUtils.lerp(this.sprintFrom, 1, smooth(this.sprint / 4.6));
    if (this.strong < 0.5 && this.sprint < 4.4) this.fullPull();
    if (this.sprint < 5.4) return;
    this.sprint = -1;
    const seconds = Math.floor(this.clock), stars = 1 + (this.wrong <= RACE_STAR_WRONG ? 1 : 0) + (RACE_TIME - seconds >= RACE_STAR_LEFT ? 1 : 0);
    this.sound.win(); saveResult(3, { stars, seconds });
    this.noteOff = 0; raceHud.set({ phase: 'won', stars, seconds, note: null, prompt: null });
  }

  /** One full pull of the fibres. */
  private fullPull(): void {
    if (this.strong > 0.5) return;
    this.strong = 1; this.stepAt = 0; this.pulls += 1;
    this.sound.give(this.pulls);
    for (const [z, y, r] of RODS) for (let i = 0; i < 5; i++) this.spark(new THREE.Vector3((Math.random() - 0.5) * 34, y + r, z), 1.6, i % 2 ? '#ffb35c' : '#ff6a4a');
  }
  private dash(): void {
    if (this.dashWait > 0) return;
    this.dashWait = 1.1;
    const dir = this.vel.lengthSq() > 1 ? this.vel.clone().normalize() : new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vel.addScaledVector(dir, 17);
    this.sound.dash();
    for (let i = 0; i < 12; i++) this.spark(this.pos.clone(), 3, '#8ff5e4');
  }
  private spark(p: THREE.Vector3, speed: number, color: string): void {
    if (this.sparks.length >= 280) return;
    const max = 0.5 + Math.random() * 0.8;
    this.sparks.push({ p, v: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8)), life: max, max, c: new THREE.Color(color), size: 1 });
  }

  /* ---------------------------------------------------------------- one frame */

  private readonly frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (now - this.last) / 1000 : 0.016;
    this.last = now;
    const { phase } = raceHud.get();
    if (phase === 'paused' || phase === 'broken') return;
    if (this.shoes) this.shoesTick(Math.min(raw, 0.05)); else this.tick(Math.min(raw, 0.05));
    if (this.composer) this.composer.render(); else this.renderer.render(this.shoes?.scene ?? this.scene, this.shoes?.camera ?? this.camera);
    gameDrawn();
    this.adapt(raw);
  };

  /** Slow computer: fewer pixels first, then no glow. Never touches the game's speed. */
  private adapt(dt: number): void {
    this.slow = dt > 0.2 ? this.slow : this.slow * 0.98 + (dt > 0.03 ? 0.02 : 0);
    if (this.time < 5) this.slow = 0; // the first seconds always stutter: shaders are still loading
    if (this.slow < 0.7) return;
    this.slow = 0;
    if (this.ratio > 1) { this.ratio = 1; this.resize(); }
    else if (this.bloom?.enabled) this.bloom.enabled = false;
    else if (this.ratio > 0.8) { this.ratio = 0.8; this.resize(); }
    else if (this.composer) { this.composer.dispose(); this.bloom?.dispose(); this.composer = this.bloom = this.stage = null; } // straight to the screen
  }

  private tick(dt: number): void {
    this.time += dt;
    shared.uTime.value = u.uTime.value = this.time;
    if (this.intro < this.introLen) this.intro += dt;
    else if (raceHud.get().phase === 'intro') raceHud.set({ phase: 'play' });
    const playing = raceHud.get().phase === 'play';
    this.moveMuscle(dt);
    this.moveProbe(dt, playing);
    this.job.update(dt, this.time, this.stream, this.probe.group, this.yaw, playing && raceHud.get().step === 'blood');
    this.job2.update(dt, this.time, this.probe.group, this.yaw, playing);
    this.job3.update(dt, this.time, this.hero.group, this.probe.group, this.yaw, playing);
    this.job4.update(dt, this.time, this.hero.group, this.probe.group, this.yaw, playing && raceHud.get().step === 'atp');
    this.job5.update(dt, this.time, this.stream, this.probe.group, this.yaw, playing);
    this.runSprint(dt);
    this.moveSparks(dt);
    this.moveCamera(dt);
    if (playing) this.runClock(dt);
    // holding Space gives one load after the other, but takes only one at a time
    const more = raceHud.get().step === 'blood' ? this.canGive : raceHud.get().step === 'mito' ? this.job3.canPut(this.pos) : raceHud.get().step === 'win' && this.job5.canGive(this.pos);
    if (playing && more && this.keys.has('Space') && (this.actAgain -= dt) <= 0) this.act();
    this.guide(raceHud.get().phase === 'play');
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; raceHud.set({ note: null }); }
    if (playing || this.sprint >= 0) { // the last sprint must be seen on the track too
      if (playing) this.far = Math.min(0.9, this.far + (dt * (0.35 + this.pace)) / 420);
      const h = raceHud.get(), pace = Math.round(this.pace * 20) / 20, far = Math.round(this.far * 400) / 400;
      const patch: Partial<RaceHud> = {}, sec = Math.floor(this.clock);
      if (pace !== h.pace) patch.pace = pace;
      if (far !== h.far) patch.far = far;
      if (sec !== h.seconds) patch.seconds = sec;
      if (Object.keys(patch).length) raceHud.set(patch);
    }
  }

  /** The runner's steps: quick pull, slow letting go. The whole cell answers. */
  private moveMuscle(dt: number): void {
    this.pace = damp(this.pace, this.sprint >= 0 ? 1 : this.strong > 0.5 ? 0.95 : 0.3 + 0.17 * this.job5.used, 1.1, dt); // every ATP makes the runner faster
    const before = this.stepAt;
    this.stepAt = (this.stepAt + dt / (this.sprint >= 0 ? 1.05 : this.strong > 0.5 ? 1.7 : 1.35 - 0.5 * this.pace)) % 1;
    if (this.stepAt < before) { this.strong = 0; }
    const shape = smooth(this.stepAt / 0.22) * (1 - smooth((this.stepAt - 0.36) / 0.56));
    const power = this.strong > 0.5 ? 1 : this.o.reduced ? 0.08 : 0.24 + 0.09 * this.job5.used;
    this.pull = shape * power;
    u.uPull.value = this.pull;
    for (const t of this.tendons.children) t.position.x = t.userData.side * CELL.long * (1 - SHORTER * this.pull);
    for (const n of this.nuclei.children) n.position.x = n.userData.x * (1 - SHORTER * this.pull);

    // the heart: two soft beats, and the blood runs faster with each
    const was = this.beatAt; this.beatAt = (this.beatAt + dt / 0.82) % 1;
    if (this.beatAt < was && raceHud.get().phase === 'play') this.sound.beat();
    const beat = Math.exp(-this.beatAt * 7) + 0.6 * Math.exp(-(((this.beatAt - 0.3) * 9) ** 2));
    u.uBeat.value = beat;
    const speed = (this.stream = 6.5 + 10 * beat);
    this.flow += speed * dt; u.uFlow.value = this.flow;
    this.blood.update(dt, this.time, speed);

    const { heat, shake } = this.job3; // job 3 lights it up, or it coughs
    this.hero.group.position.set(HERO.x * (1 - SHORTER * this.pull) + shake, HERO.y + Math.sin(this.time * 0.8) * 0.1, HERO.z);
    this.hero.group.rotation.y = -0.32 + Math.sin(this.time * 0.3) * 0.05;
    this.hero.glow.value = 0.10 + 0.08 * Math.sin(this.time * 2.2) + this.pull * 0.35 + heat * 1.5;
    this.halo.position.x = this.hero.group.position.x;
    this.halo.material.opacity = 0.10 + 0.025 * Math.sin(this.time * 2.2) + this.pull * 0.12 + Math.max(0, heat) * 0.45;
    this.dust.position.set(Math.sin(this.time * 0.09) * 2, Math.sin(this.time * 0.21) * 0.3, Math.cos(this.time * 0.07) * 1.4);
  }

  private moveProbe(dt: number, playing: boolean): void {
    const k = this.keys, dir = this.tmp.set(0, 0, 0);
    if (playing) {
      if (k.has('KeyA') || k.has('ArrowLeft')) dir.x -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dir.x += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dir.z -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dir.z += 1;
      if (!dir.lengthSq() && this.pointer) { const p = this.toWorld(this.pointer.x, this.pointer.y); if (p && p.sub(this.pos).setY(0).length() > 0.9) dir.copy(p); }
    }
    if (dir.lengthSq()) { dir.normalize(); if (!this.clockOn && !this.clock) this.clockOn = true; }
    // the stream takes the probe along, harder with each beat of the heart
    if (this.inBlood && playing) this.vel.x += (8 + this.stream * 0.75) * dt;
    this.vel.addScaledVector(dir, 46 * dt);
    this.vel.multiplyScalar(Math.exp(-3.9 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.dashWait = Math.max(0, this.dashWait - dt);

    // solid things push the probe out softly
    const out = (x: number, z: number, r: number) => {
      const dx = this.pos.x - x, dz = this.pos.z - z, d = Math.hypot(dx, dz) || 0.001, over = r + 0.72 - d;
      if (over <= 0) return;
      const hit = -(this.vel.x * dx + this.vel.z * dz) / d;
      this.pos.x += (dx / d) * over; this.pos.z += (dz / d) * over;
      if (hit > 0) { this.vel.x += (dx / d) * hit * 1.35; this.vel.z += (dz / d) * hit * 1.35; if (hit > 5) this.sound.bump(); }
    };
    // the long mitochondrion: three circles along its length
    const h = this.hero.group;
    for (const s of [-1.9, 0, 1.9]) out(h.position.x + Math.cos(h.rotation.y) * s, h.position.z - Math.sin(h.rotation.y) * s, 1.75);
    for (const n of this.nuclei.children) for (const s of [-1.1, 1.1]) out(n.position.x + s, n.position.z, 1.05);
    // the cell's skin
    const long = CELL.long * (1 - SHORTER * this.pull);
    this.pos.x = clamp(this.pos.x, -long + 3, long - 3);
    const side = CELL.wide * profile(this.pos.x / long) - 1.25;
    // on the side of the blood it is open: over the skin and into the vessel, up to its far wall
    const far = BLOOD_Z - 2.4;
    if (this.pos.z > side) { this.pos.z = side; if (this.vel.z > 0) this.vel.z *= -0.25; }
    if (this.pos.z < far) { this.pos.z = far; if (this.vel.z < 0) this.vel.z *= -0.25; }
    const inside = this.inBlood;
    if (inside) this.pos.x = clamp(this.pos.x, -19, 19);
    if (inside !== this.wasIn) { this.wasIn = inside; if (inside) { this.sound.dash(); this.burst(this.pos, '#ff9a7a', 16, 4); } }
    const lift = 1.7 * smooth((-this.pos.z - side + 0.6) / 1.4) * (1 - smooth((-this.pos.z - 10.9) / 1.3));

    const speed = this.vel.length(), { group, hull, prop, flame } = this.probe;
    let lean = 0;
    if (speed > 0.6) {
      const want = Math.atan2(this.vel.x, this.vel.z), turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += turn * Math.min(1, dt * 9); lean = clamp(-turn * 0.9, -0.6, 0.6);
    }
    hull.rotation.z = damp(hull.rotation.z, lean, 5, dt); hull.rotation.x = 0.02 * speed;
    group.position.set(this.pos.x, Math.sin(this.time * 1.9) * 0.14 + this.pull * 0.25 + lift, this.pos.z); group.rotation.y = this.yaw;
    prop.rotation.z += dt * (4 + speed * 3.5);
    flame.visible = speed > 0.8; flame.scale.set(1, 0.25 + speed * 0.11 + Math.sin(this.time * 40) * 0.05, 1);
    this.lamp.position.set(this.pos.x, 3.2, this.pos.z);
    u.uProbe.value.copy(group.position); shared.uProbe.value.copy(group.position);
    this.trail -= dt * speed;
    if (this.trail < 0 && speed > 3) {
      this.trail = 1.1;
      const back = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.sparks.push({ p: this.pos.clone().addScaledVector(back, 1.3), v: back.multiplyScalar(1.2).setY(0.9), life: 0.9, max: 0.9, c: new THREE.Color('#6fd6d0'), size: 0.7 });
    }
  }

  private moveSparks(dt: number): void {
    const pos = this.sparkGeo.attributes.position as THREE.BufferAttribute, col = this.sparkGeo.attributes.color as THREE.BufferAttribute;
    let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.v.multiplyScalar(Math.exp(-2.4 * dt)); s.p.addScaledVector(s.v, dt);
      if (n >= 300) continue;
      const k = (s.life / s.max) * s.size;
      pos.setXYZ(n, s.p.x, s.p.y, s.p.z); col.setXYZ(n, s.c.r * k, s.c.g * k, s.c.b * k); n += 1;
    }
    this.sparkGeo.setDrawRange(0, n); pos.needsUpdate = col.needsUpdate = true;
  }

  private guide(playing: boolean): void {
    const hush = raceHud.get().step === 'glucose' && this.job2.state !== 'wait'; // job 2 shows its own names
    const feed = raceHud.get().step === 'mito' || raceHud.get().step === 'atp' || raceHud.get().step === 'win'; // the fibres' name would lie under the prompt
    const own = this.job5.carrying || (raceHud.get().step === 'atp' && (this.job4.carrying || this.job4.running)); // jobs 4 and 5 name their two places themselves
    this.names.forEach((n, i) => {
      const at = n.at(), d = Math.hypot(at.x - this.pos.x, at.z - this.pos.z), m = n.tag.material;
      n.tag.position.copy(at);
      m.opacity = damp(m.opacity, d < n.reach && playing && !hush && !own && !(feed && i === 2) ? 1 : 0, 6, 0.016); n.tag.visible = m.opacity > 0.02;
    });
    // the arrow shows the way to the blood and back, never which load to take
    const blood = playing && raceHud.get().step === 'blood', load = this.job.held.length;
    const two = playing && raceHud.get().step === 'glucose' ? this.job2 : null, three = playing && raceHud.get().step === 'mito' ? this.job3 : null, four = playing && raceHud.get().step === 'atp' ? this.job4 : null, five = playing && raceHud.get().step === 'win' ? this.job5 : null;
    const goal = five ? five.goal(this.pos) : four ? four.goal(this.pos, this.hero.group.position) : three ? three.goal(this.pos) : two ? (two.goal && this.pos.distanceTo(two.goal) > 3.4 ? two.goal : null) : !blood ? null : load >= Math.min(HOLD, this.job.left) ? CELL_SPOT : this.inBlood || (load && this.canGive) ? null : VESSEL_SPOT;
    this.ring.visible = this.column.visible = !!goal; this.arrow.visible = false;
    if (goal) {
      this.ring.position.set(goal.x, -0.2, goal.z); this.column.position.set(goal.x, 3.1, goal.z);
      this.ring.scale.setScalar(0.95 * (1 + 0.08 * Math.sin(this.time * 4)));
      const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
      this.arrow.visible = d > 4;
      this.arrow.position.set(this.pos.x + (dx / d) * 2.1, 0.7, this.pos.z + (dz / d) * 2.1);
      this.arrow.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
      this.arrow.scale.setScalar(1 + 0.1 * Math.sin(this.time * 6));
    }

    let text: string | null = null, at = this.pos;
    if (blood) {
      const m = this.inBlood ? this.job.near(this.pos) : null;
      if (this.canGive) text = `Give ${LOAD_NAME[this.job.held[0].kind]} to the cell`;
      else if (m) { at = m.at; text = load >= HOLD ? 'Full: bring these into the cell' : `Take ${LOAD_NAME[m.kind]}`; }
    } else if (two || three || four || five) {
      const p = (two ?? three ?? four ?? five)!.prompt(this.pos);
      if (p) { text = p.text; at = p.at; }
    }
    if (raceHud.get().prompt !== text) raceHud.set({ prompt: text });
    if (text) {
      const p = this.tmp.set(at.x, -0.4, at.z + 1.6).project(this.camera), c = this.renderer.domElement;
      this.o.promptEl.style.transform = `translate(${((p.x + 1) / 2) * c.clientWidth}px, ${Math.min(((1 - p.y) / 2) * c.clientHeight, c.clientHeight - 162)}px) translate(-50%, 0)`;
    }
  }

  private moveCamera(dt: number): void {
    const wide = this.camera.aspect < 1.2 ? 1.2 / this.camera.aspect : 1;
    const aim = this.tmp.copy(this.pos).addScaledVector(this.vel, 0.24);
    aim.x = clamp(aim.x, -13, 13); // in the vessel the camera stands still, high enough that the notes at the top never cover the stream
    // job 2: all three rings must be in the picture
    const choose = this.job2.carrying, chain = raceHud.get().step === 'glucose' && !choose && this.job2.state !== 'wait';
    const work = (this.job3.running || this.job4.running) && this.pos.distanceTo(HERO) < 13; // the breakdown, the charging: a closer look, clear of the notes at the top
    if (work) aim.x = HERO.x - 1.4;
    const end = this.sprint >= 0 || raceHud.get().phase === 'won'; // the whole cell, pulling
    if (end) aim.x = 0;
    if (choose) aim.x = clamp(aim.x, -2.5, 0.5);
    this.wide = damp(this.wide, choose ? 1.2 : end ? 1.3 : work ? 0.84 : 1, 2.4, dt);
    aim.z = end ? -1 : work ? 0.4 : this.inBlood ? -15.2 : (raceHud.get().step === 'mito' || raceHud.get().step === 'atp') && this.job3.atMito(this.pos) ? Math.min(-0.4, aim.z - 2.2) : choose ? -5 : chain ? -1.4 : clamp(aim.z - 2.2, -12, 2.4);
    this.focus.x = damp(this.focus.x, aim.x, 3.2, dt); this.focus.z = damp(this.focus.z, aim.z, 3.2, dt);
    u.uFocus.value.copy(this.focus);
    let up = 17 * wide * this.wide, back = 14.6 * wide * this.wide, side = 0;
    if (this.intro < this.introLen) { const k = 1 - smooth(this.intro / (this.introLen - 0.3)); up += k * -6; back += k * -3; side = k * -15; }
    // a full pull is felt a little
    const push = this.o.reduced ? 0 : this.pull * 0.9;
    this.camera.position.set(this.focus.x + side + Math.sin(this.time * 0.17) * 0.5, up - push, this.focus.z + back - push * 0.7);
    this.camera.lookAt(this.focus.x, 0, this.focus.z - 0.8);
    for (const m of this.motes) m.s.position.set(this.focus.x + m.at.x + Math.sin(this.time * 0.21 + m.seed) * 1.6, m.at.y + Math.sin(this.time * 0.3 + m.seed * 2) * 0.7, this.focus.z + m.at.z + Math.cos(this.time * 0.18 + m.seed) * 1.2);
  }

  private toWorld(x: number, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), V());
  }

  private resize(): void {
    const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight);
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); }
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.shoes) this.shoes.camera.aspect = w / h;
  }

  dispose(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.closeShoes();
    this.job.dispose();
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
      if (m instanceof THREE.InstancedMesh) m.dispose();
      for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) { if (KEEP.has(mat)) continue; (mat as THREE.SpriteMaterial).map?.dispose(); mat.dispose(); }
    });
    this.noise.dispose(); u.uNoise.value = null;
    this.composer?.dispose(); this.bloom?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
