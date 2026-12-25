// Superbug Survival, mission 5: the game itself (three.js, one class, no React inside the loop): the opening (opening.ts),
// the living dish (colony.ts, world.ts), job 1 "Find the odd ones" (odd.ts), job 2 "Drop the medicine" (medicine.ts), job 3
// "The empty dish" (empty.ts), job 4 "Right medicine, right enemy" (enemy.ts) and job 5 "Break the chain" (chain.ts).
// The arrow shows the way to the dropper, never which bacterium is odd and never which answer is right.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BUG_STAR_LEFT, BUG_STAR_WRONG, BUG_TIME, NEW_BUG_HUD, ODD_ONES, bugHud, type AnyFact } from '@/lib/superbug-store';
import { gameDrawn, saveResult } from '@/lib/cell-rescue-store';
import { Sound } from '../cell-rescue/sound';
import { KEEP, glowTexture, makeProbe } from '../cell-rescue/world';
import { noiseTexture } from '../the-race/world';
import { ChainJob } from './chain';
import { Colony } from './colony';
import { EmptyJob } from './empty';
import { EnemyJob } from './enemy';
import { MedicineJob } from './medicine';
import { OddJob, type JobTools } from './odd';
import { DishOpening, OPENING_SECONDS } from './opening';
import { DISH, FOG, GROUND, makeGround, makeLights, makeRim, makeRing, u } from './world';

const LINE = {
  odd: 'Three of these bacteria are different. Fly over them with your lamp and look closely at their walls.',
  medicine: 'Remember these three. Now let us see what a medicine does in this dish.',
  empty: 'The medicine is gone, and the dish is almost empty. Three bacteria have all the food and all the space for themselves.',
  enemy: 'Now this medicine is useless in this dish. This is how bacteria become superbugs.',
  chain: 'The right medicine, for the right enemy, as the doctor says: then it helps, and it stays strong for the next time.',
};
/** How high the probe flies over the bacteria. */
const FLY = 1.5;
/** The probe flies a little behind the spot its lamp shines on, so that it never covers the bacterium one looks at. */
const BEHIND = 2.3;

export interface BugOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; opening: boolean; onKey: (code: string, down: boolean) => void }

const V = () => new THREE.Vector3();
const { clamp, damp, lerp } = THREE.MathUtils;
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

export class SuperbugEngine {
  readonly sound = new Sound();
  private readonly o: BugOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 260);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private stage: RenderPass | null = null;
  private opening: DishOpening | null = null;
  private openTime = 0;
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
  private readonly lamp = new THREE.PointLight('#d9fff4', 5, 16, 1.5);
  private readonly beam: THREE.Mesh;
  private readonly colony: Colony;
  private readonly odd: OddJob;
  private readonly med: MedicineJob;
  private readonly empty: EmptyJob;
  private readonly enemy: EnemyJob;
  private readonly chain: ChainJob;
  private tried = false;
  private readonly dust: THREE.Points;
  private readonly sparks: { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color }[] = [];
  private readonly sparkGeo = new THREE.BufferGeometry();
  private readonly ring = makeRing('#ffb62e', 1.9, 2.08, 0.85);
  private readonly arrow: THREE.Mesh;

  private readonly pos = new THREE.Vector3(0, 0, 3);
  private readonly vel = V();
  private yaw = Math.PI;
  private dashWait = 0;
  private trail = 0;

  private time = 0;
  private intro = 0;
  private introLen = 4.6;
  private noteId = 0;
  private noteOff = 0;
  private clock = 0;
  private clockOn = false;
  private countAt = 0;
  /** 0 = near the probe, 1 = the whole dish */
  private wide = 0;
  /** 1 = a question lies over the lower part: the dish moves up and stays in sight */
  private aside = 0;
  private hinted = false;
  private readonly focus = V();
  private readonly tmp = V();

  constructor(o: BugOptions) {
    this.o = o;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: o.low, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.setClearColor(FOG);
    r.domElement.className = 'cr-canvas';
    this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5);
    o.host.appendChild(r.domElement);

    u.uNoise.value = this.noise; u.uWave.value = u.uMist.value = u.uWide.value = 0; u.uWaveAt.value.set(0, 0); u.uReach.value = 99;
    this.colony = new Colony(DISH, o.low ? 240 : 380, ODD_ONES, o.low);
    const key = new THREE.DirectionalLight('#e6fffa', 1.5); key.position.set(-6, 14, 6);
    // the probe's light as a soft cone down to the bacteria
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 3.3, FLY - GROUND, 40, 1, true).translate(0, -(FLY - GROUND) / 2, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; void main() { float a = pow(vUv.y, 1.5) * 0.045; gl_FragColor = vec4(vec3(0.55, 1.0, 0.9) * a, 1.0); }' }));
    this.beam.renderOrder = 9;
    this.scene.add(key, new THREE.HemisphereLight('#c9fff4', '#04252a', 0.75), this.lamp, this.probe.group, this.beam, makeLights(o.low), makeGround(), makeRim(), this.colony.mesh);

    const n = o.low ? 110 : 300, dust = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * DISH; dust.set([Math.cos(a) * q, Math.random() * 6 - 0.6, Math.sin(a) * q], i * 3); }
    this.dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dust, 3)), new THREE.PointsMaterial({ map: this.glowMap, color: '#7fe9d8', size: 0.17, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.dust.frustumCulled = false; this.scene.add(this.dust);

    const tri = new THREE.Shape(); tri.moveTo(0, 0.62); tri.lineTo(0.44, -0.3); tri.lineTo(0, -0.08); tri.lineTo(-0.44, -0.3); tri.closePath();
    this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.35, 0.45), transparent: true, depthTest: false, side: THREE.DoubleSide }));
    this.arrow.renderOrder = 15; this.arrow.visible = false; this.scene.add(this.ring, this.arrow);

    const max = 420;
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); this.sparkGeo.setDrawRange(0, 0);
    const pts = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({ map: this.glowMap, size: 0.55, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; pts.renderOrder = 12; this.scene.add(pts);

    const tools: JobTools = { scene: this.scene, colony: this.colony, sound: this.sound, say: (tone, text, fact) => this.say(tone, text, fact), burst: (at, color, k, speed) => this.burst(at, color, k, speed), clock: () => this.clock };
    const changed = () => bugHud.set({ marked: this.odd.marks.length, wrong: this.odd.wrong + this.med.wrong + this.enemy.wrong + this.chain.wrong });
    this.odd = new OddJob(tools, changed, () => {
      this.sound.step(); this.colony.growth = 0;
      bugHud.set({ step: 'medicine', line: LINE.medicine, prompt: null }); this.count(true);
      this.say('good', 'All three are marked! Every bacterium in this dish was born here, when an older one split into two equal halves.', 'bugSplit');
      this.med.start();
    });
    this.med = new MedicineJob(tools, this.glowMap, o.low, this.odd.marks, changed, () => { bugHud.set({ step: 'empty', line: LINE.empty }); this.empty.start(); });
    this.empty = new EmptyJob(tools, this.med, o.low, () => { this.odd.hideMarks(); this.med.hideTimes(); }, () => { bugHud.set({ step: 'enemy', line: LINE.enemy }); this.enemy.start(); });
    this.enemy = new EnemyJob(tools, this.med, o.low, changed, () => { bugHud.set({ step: 'chain', line: LINE.chain }); this.chain.start(); });
    this.chain = new ChainJob(tools, this.med, o.low, changed, () => this.enemy.close(), () => { this.clockOn = false; }, () => this.win());

    if (!o.low) {
      this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 2 }));
      this.stage = new RenderPass(this.scene, this.camera);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.7, 0.72);
      this.composer.addPass(this.stage); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    }
    if (o.opening && !o.reduced) this.openDish();

    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize();
    window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true); window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pointerup', this.onPointerUp); window.addEventListener('pointercancel', this.onPointerUp);
    r.domElement.addEventListener('pointerdown', this.onPointer); r.domElement.addEventListener('pointermove', this.onPointerMove); r.domElement.addEventListener('webglcontextlost', this.onLost);

    bugHud.set({ ...NEW_BUG_HUD, phase: this.opening ? 'opening' : 'intro', line: LINE.odd });
    this.count(true);
    this.sound.muted = bugHud.get().muted; this.sound.start(); // the student has just pressed Play
    if (o.reduced) this.intro = 99;
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- the opening over the dish */

  private openDish(): void {
    this.opening = new DishOpening(this.o.low);
    if (this.stage) { this.stage.scene = this.opening.scene; this.stage.camera = this.opening.camera; }
    // get the dish ready meanwhile, for the same kind of target: no stop when the camera comes in
    if (this.composer) this.renderer.setRenderTarget(this.composer.renderTarget1);
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    this.renderer.setRenderTarget(null);
  }
  private openTick(dt: number): void {
    this.openTime += dt; u.uTime.value = this.openTime;
    const shot = this.opening!.update(this.openTime, this.renderer.domElement.clientHeight * this.ratio), was = bugHud.get().shot;
    if (shot !== was) { bugHud.set({ shot }); if (was === 0) this.sound.dive(); }
    if (this.openTime >= OPENING_SECONDS) { this.closeOpening(); this.introLen = 3; bugHud.set({ phase: 'intro' }); }
  }
  private closeOpening(): void {
    if (!this.opening) return;
    if (this.stage) { this.stage.scene = this.scene; this.stage.camera = this.camera; }
    this.opening.dispose(); this.opening = null;
  }
  private endIntro(): void {
    if (this.opening) { this.closeOpening(); bugHud.set({ phase: 'intro' }); }
    this.intro = Math.max(this.intro, this.introLen);
  }

  /* ---------------------------------------------------------------- input */

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase, muted, ask } = bugHud.get(), code = e.code;
    if (!/^(Key[WASDPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/.test(code) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (code === 'Space' && (phase === 'paused' || phase === 'lost' || phase === 'won') && e.target instanceof HTMLButtonElement) return; // in a box Space presses the button
    e.preventDefault(); e.stopPropagation(); // the book behind must not turn its pages with the arrow keys
    if (e.repeat) return;
    this.o.onKey(code, true); this.sound.start();
    if (phase === 'lost' || phase === 'won') return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; }
    if (code === 'KeyM') { this.setMuted(!muted); return; }
    if (phase === 'opening' || phase === 'intro') this.endIntro();
    if (phase !== 'play' && phase !== 'intro') return;
    if (ask) {
      const by = /^(KeyA|KeyW|ArrowLeft|ArrowUp)$/.test(code) ? -1 : /^(KeyD|KeyS|ArrowRight|ArrowDown)$/.test(code) ? 1 : 0;
      if (by) { let at = ask.at; if (at < 0) at = by > 0 ? -1 : ask.options.length; do at = (at + by + ask.options.length) % ask.options.length; while (ask.out.includes(at)); bugHud.set({ ask: { ...ask, at } }); this.sound.tick(); }
      if (code === 'Space') this.answer(ask.at);
      return;
    }
    this.keys.add(code);
    if (phase !== 'play') return;
    if (code === 'Space') this.act();
    if (code.startsWith('Shift')) this.dash();
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.pointer = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onPointer = (e: PointerEvent) => {
    this.sound.start();
    const { phase } = bugHud.get(), was = !!this.opening;
    if (phase === 'opening' || phase === 'intro') this.endIntro();
    if (!was) this.pointer = { x: e.clientX, y: e.clientY };
  };
  private readonly onPointerMove = (e: PointerEvent) => { if (this.pointer) this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerUp = () => { this.pointer = null; };
  private readonly onLost = (e: Event) => { e.preventDefault(); bugHud.set({ phase: 'broken' }); };

  /** On-screen buttons (touch, mouse). */
  press(what: 'act' | 'dash'): void {
    const { phase, ask } = bugHud.get(); if (phase !== 'play') return;
    if (what === 'dash') { if (!ask) this.dash(); } else if (ask) this.answer(ask.at); else this.act();
  }
  answer(i: number): void { if (bugHud.get().phase === 'play') { this.keys.clear(); this.pointer = null; (this.empty.on ? this.empty : this.med).answer(i); } }
  pause(on: boolean): void {
    const { phase } = bugHud.get();
    if (on && (phase === 'play' || phase === 'intro' || phase === 'opening')) { this.keys.clear(); this.pointer = null; this.sound.suspend(); bugHud.set({ phase: 'paused' }); }
    if (!on && phase === 'paused') { this.sound.resume(); bugHud.set({ phase: this.opening ? 'opening' : this.intro < this.introLen ? 'intro' : 'play' }); }
  }
  setMuted(m: boolean): void { this.sound.setMuted(m); bugHud.set({ muted: m }); }

  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact): void {
    this.noteOff = this.time + (tone === 'info' ? 7.5 : 8.5);
    bugHud.set({ note: { id: ++this.noteId, tone, text, fact } });
  }
  private act(): void { const { step } = bugHud.get(); if (step === 'odd') this.odd.act(); else if (step === 'medicine') this.med.act(this.pos); else if (step === 'empty') this.empty.act(this.pos); else if (step === 'enemy') this.enemy.act(); else this.chain.act(this.pos); }
  private dash(): void {
    if (this.dashWait > 0) return;
    this.dashWait = 1.1;
    this.vel.addScaledVector(this.vel.lengthSq() > 1 ? this.vel.clone().normalize() : V().set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), 17);
    this.sound.dash(); this.burst(this.probe.group.position, '#8ff5e4', 12, 3);
  }
  private burst(at: THREE.Vector3, color: string, n: number, speed = 5): void {
    for (let i = 0; i < (this.o.low ? n / 2 : n) && this.sparks.length < 400; i++) {
      const max = 0.5 + Math.random() * 0.8;
      this.sparks.push({ p: at.clone(), v: V().set(Math.random() - 0.5, Math.random() * 0.7 - 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8)), life: max, max, c: new THREE.Color(color) });
    }
  }

  /** The chain is broken: the clock stood still when the last way was closed. */
  private win(): void {
    const seconds = Math.floor(this.clock), { wrong } = bugHud.get(), stars = 1 + (wrong <= BUG_STAR_WRONG ? 1 : 0) + (BUG_TIME - seconds >= BUG_STAR_LEFT ? 1 : 0);
    this.sound.win(); saveResult(5, { stars, seconds }); this.keys.clear(); this.pointer = null; this.noteOff = 0;
    bugHud.set({ phase: 'won', stars, seconds, note: null, prompt: null });
  }
  /** The clock is over: the game stops and shows how far the student came. Nothing is saved. */
  private runClock(dt: number): void {
    if (!this.clockOn) return;
    const before = BUG_TIME - this.clock; this.clock = Math.min(BUG_TIME, this.clock + dt); const left = BUG_TIME - this.clock;
    if (before > 60 && left <= 60) this.say('info', 'One minute left!');
    if (left < 10 && left > 0 && Math.ceil(before) !== Math.ceil(left)) this.sound.tick();
    if (left > 0) return;
    this.clockOn = false; this.keys.clear(); this.pointer = null; this.noteOff = 0; this.sound.timeUp();
    bugHud.set({ phase: 'lost', seconds: BUG_TIME, note: null, prompt: null, ask: null });
  }
  /** The live chart: a point every second, and at once when something big happens. */
  private count(now = false): void {
    const live = this.med?.state === 'wave';
    if (!now && this.time < this.countAt) return;
    this.countAt = this.time + (live ? 0.25 : 1);
    const c = { ordinary: this.colony.ordinary, strong: this.colony.strong }, all = c.ordinary + c.strong; if (u.uWave.value > 0) this.tried = true;
    const open = this.empty?.on && bugHud.get().step === 'empty' && !(this.empty.state === 'medicine' && u.uWave.value > 0); // job 3 asks what it will do: the chart must not tell
    bugHud.set((h) => ({ now: c, past: [...h.past, c].slice(-90), works: open ? 'open' : this.tried && all ? Math.round((100 * c.ordinary) / all) : null }));
  }

  /* ---------------------------------------------------------------- one frame */

  private readonly frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (now - this.last) / 1000 : 0.016; this.last = now;
    const { phase } = bugHud.get();
    if (phase === 'paused' || phase === 'broken') return;
    if (this.opening) this.openTick(Math.min(raw, 0.05)); else this.tick(Math.min(raw, 0.05));
    if (this.composer) this.composer.render(); else this.renderer.render(this.opening?.scene ?? this.scene, this.opening?.camera ?? this.camera);
    gameDrawn(); this.adapt(raw);
  };

  /** Slow computer: fewer pixels first, then no glow. Never touches the game's speed. */
  private adapt(dt: number): void {
    this.slow = dt > 0.2 ? this.slow : this.slow * 0.98 + (dt > 0.036 ? 0.02 : 0);
    if (this.time < 4) this.slow = 0; // the first seconds always stutter: shaders are still loading
    if (this.slow < 0.7) return;
    this.slow = 0;
    if (this.ratio > 1) { this.ratio = 1; this.resize(); }
    else if (this.bloom?.enabled) this.bloom.enabled = false;
    else if (this.ratio > 0.8) { this.ratio = 0.8; this.resize(); }
    else if (this.composer) { this.composer.dispose(); this.bloom?.dispose(); this.composer = this.bloom = this.stage = null; }
  }

  private tick(dt: number): void {
    this.time += dt; u.uTime.value = this.time;
    if (this.intro < this.introLen) this.intro += dt; else if (bugHud.get().phase === 'intro') bugHud.set({ phase: 'play' });
    const { phase, step, ask } = bugHud.get(), playing = phase === 'play';
    const job = this.chain.on ? this.chain : this.enemy.on ? this.enemy : this.empty.on ? this.empty : null, far = job ? job.wide : this.med.wide, rest = job ? job.locked : !!far;
    this.wide = damp(this.wide, far, far > this.wide ? 1.5 : 1.1, dt); u.uWide.value = smooth(this.wide);
    this.moveProbe(dt, playing && !ask && !rest);
    this.colony.update(dt, this.pos);
    this.odd.update(dt, this.time, this.pos, playing && step === 'odd', this.wide);
    this.med.update(dt, this.time, playing, this.wide);
    this.empty.update(dt, this.time, playing, this.pos, this.probe.group.position);
    this.enemy.update(dt, this.time, playing, this.pos);
    this.chain.update(dt, this.time, playing, this.pos);
    // the pumps are never still: now and then something is thrown out (only in the light of the lamp)
    for (const b of this.colony.bugs) if (b.strong && !b.dead && Math.random() < dt * 2.2 && Math.hypot(b.x - this.pos.x, b.z - this.pos.z) < 4.4) { const k = (Math.random() - 0.5) * 1.7 * b.half; this.burst(this.tmp.set(b.x + Math.cos(b.way) * k, 0.45, b.z - Math.sin(b.way) * k), '#a8641c', 1, 1.8); }
    this.moveSparks(dt); this.moveCamera(dt);
    if (playing) { this.runClock(dt); this.count(); }
    if (playing && !this.hinted && step === 'odd' && this.clock > 75 && !this.odd.marks.length) { this.hinted = true; this.say('info', 'Search in rows, from one side of the dish to the other. Only in the light of your lamp can you see their walls.'); }
    this.guide(playing && !ask);
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; bugHud.set({ note: null }); }
    const sec = Math.floor(this.clock); if (playing && sec !== bugHud.get().seconds) bugHud.set({ seconds: sec });
  }

  private moveProbe(dt: number, on: boolean): void {
    const k = this.keys, dir = this.tmp.set(0, 0, 0);
    if (on) {
      if (k.has('KeyA') || k.has('ArrowLeft')) dir.x -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dir.x += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dir.z -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dir.z += 1;
      if (!dir.lengthSq() && this.pointer) { const p = this.toWorld(this.pointer.x, this.pointer.y); if (p && p.sub(this.pos).setY(0).length() > 0.9) dir.copy(p); }
    }
    if (on && this.med.auto) { dir.copy(this.med.center).sub(this.pos).setY(0); if (dir.length() < 1.6) { dir.set(0, 0, 0); this.med.act(this.pos); } } // to the dropper, and the drop falls
    if (dir.lengthSq()) { dir.normalize(); if (!this.clockOn && !this.clock) this.clockOn = true; }
    this.vel.addScaledVector(dir, 40 * dt).multiplyScalar(Math.exp(-4.2 * dt)); this.pos.addScaledVector(this.vel, dt);
    this.dashWait = Math.max(0, this.dashWait - dt);
    const r = Math.hypot(this.pos.x, this.pos.z), far = DISH - 1.3;
    if (r > far) { this.pos.multiplyScalar(far / r); const hit = (this.vel.x * this.pos.x + this.vel.z * this.pos.z) / far; if (hit > 0) { this.vel.addScaledVector(this.pos, (-1.2 * hit) / far); if (hit > 5) this.sound.bump(); } }
    const speed = this.vel.length(), { group, hull, prop, flame } = this.probe; let lean = 0;
    if (speed > 0.6) { const t = Math.atan2(this.vel.x, this.vel.z) - this.yaw, turn = Math.atan2(Math.sin(t), Math.cos(t)); this.yaw += turn * Math.min(1, dt * 9); lean = clamp(-turn * 0.9, -0.6, 0.6); }
    hull.rotation.z = damp(hull.rotation.z, lean, 5, dt); hull.rotation.x = 0.02 * speed;
    group.position.set(this.pos.x, FLY + Math.sin(this.time * 1.9) * 0.12, this.pos.z - BEHIND); group.rotation.y = this.yaw;
    prop.rotation.z += dt * (4 + speed * 3.5); flame.visible = speed > 0.8; flame.scale.set(1, 0.25 + speed * 0.11 + Math.sin(this.time * 40) * 0.05, 1);
    this.lamp.position.set(this.pos.x, 4.4, this.pos.z + 1); this.beam.position.copy(group.position); this.beam.rotation.x = -Math.atan2(BEHIND, FLY - GROUND); this.beam.scale.y = Math.hypot(1, BEHIND / (FLY - GROUND)); u.uProbe.value.copy(this.pos);
    this.trail -= dt * speed;
    if (this.trail < 0 && speed > 3) { this.trail = 1.2; this.burst(this.tmp.set(this.pos.x - Math.sin(this.yaw) * 1.3, FLY, this.pos.z - BEHIND - Math.cos(this.yaw) * 1.3), '#4fbfb4', 1, 0.8); }
  }

  private moveSparks(dt: number): void {
    const pos = this.sparkGeo.attributes.position as THREE.BufferAttribute, col = this.sparkGeo.attributes.color as THREE.BufferAttribute; let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]; s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.v.multiplyScalar(Math.exp(-2.4 * dt)); s.p.addScaledVector(s.v, dt); const k = s.life / s.max;
      pos.setXYZ(n, s.p.x, s.p.y, s.p.z); col.setXYZ(n, s.c.r * k, s.c.g * k, s.c.b * k); n += 1;
    }
    this.sparkGeo.setDrawRange(0, n); pos.needsUpdate = col.needsUpdate = true;
  }

  private guide(on: boolean): void {
    const drop = on ? this.med.goal() : null, goal = drop ?? (on ? this.empty.goal(this.pos) ?? this.enemy.goal(this.pos) ?? this.chain.goal(this.pos) : null), k = this.time;
    this.ring.visible = !!drop; this.arrow.visible = false;
    if (goal) {
      this.ring.position.set(goal.x, GROUND + 0.4, goal.z); this.ring.scale.setScalar(1 + 0.07 * Math.sin(k * 4));
      const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
      this.arrow.visible = d > 4; this.arrow.position.set(this.pos.x + (dx / d) * 2.2, FLY, this.pos.z - BEHIND + (dz / d) * 2.2); this.arrow.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz)); this.arrow.scale.setScalar(1 + 0.1 * Math.sin(k * 6));
    }
    const step = bugHud.get().step, p = !on ? null : step === 'odd' ? this.odd.prompt() : step === 'empty' ? this.empty.prompt(this.pos) : step === 'enemy' ? this.enemy.prompt(this.pos) : step === 'chain' ? this.chain.prompt(this.pos) : this.med.prompt(this.pos), text = p?.text ?? null;
    if (bugHud.get().prompt !== text) bugHud.set({ prompt: text });
    if (!p) return;
    const q = this.tmp.set(p.at.x, -0.4, p.at.z + 1.9).project(this.camera), c = this.renderer.domElement;
    this.o.promptEl.style.transform = `translate(${((q.x + 1) / 2) * c.clientWidth}px, ${Math.min(((1 - q.y) / 2) * c.clientHeight, c.clientHeight - 162)}px) translate(-50%, 0)`;
  }

  private moveCamera(dt: number): void {
    const slim = this.camera.aspect < 1.2 ? 1.2 / this.camera.aspect : 1, k = smooth(this.wide), aim = this.tmp.copy(this.pos).addScaledVector(this.vel, 0.22);
    const near = this.med.state === 'ready' && Math.hypot(this.pos.x - this.med.center.x, this.pos.z - this.med.center.z) < 7 ? 0.8 : 0; // the dropper needs room above it
    this.focus.x = damp(this.focus.x, aim.x, 3.2, dt); this.focus.z = damp(this.focus.z, aim.z - 1.6 - near * 1.4, 3.2, dt);
    const fx = this.focus.x * (1 - k), q = smooth((this.aside = damp(this.aside, this.med.asking || this.empty.asking ? 1 : 0, 1.6, dt))), low = window.innerWidth <= 1080, fz = lerp(this.focus.z, 1.5 + (window.innerWidth <= 720 ? -2 : low ? 11 : 0) * q, k); // on a small screen the question lies below the dish, else beside it
    u.uFocus.value.set(fx, 0, fz);
    let up = lerp(15.2 + near, 58 + (low ? 24 : 5) * q, k) * slim, back = lerp(11.6 + near, 24 + (low ? 6 : 1) * q, k) * slim, turn = 0;
    if (this.intro < this.introLen) { const i = (1 - smooth(this.intro / (this.introLen - 0.2))) ** 1.5; up += i * 46; back += i * 9; turn = i * 0.9; }
    this.camera.position.set(fx + Math.sin(turn) * back + Math.sin(this.time * 0.17) * 0.4, up, fz + Math.cos(turn) * back);
    this.camera.lookAt(fx, 0, fz - 0.6);
    this.dust.rotation.y = this.time * 0.006;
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
    (this.med.grains.material as THREE.ShaderMaterial).uniforms.uPx.value = (h * this.ratio) / Math.tan((this.camera.fov * Math.PI) / 360) * 0.5;
    if (this.opening) this.opening.camera.aspect = w / h;
  }

  dispose(): void {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.closeOpening();
    window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true); window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pointerup', this.onPointerUp); window.removeEventListener('pointercancel', this.onPointerUp);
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
