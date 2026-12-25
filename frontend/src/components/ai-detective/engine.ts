// The AI Detective, mission 4: the game itself (three.js, one class, no React inside the loop). So far: the opening (a leopard of
// light walks over the town while its video jumps from phone to phone), flying the drone over the roofs, the town that turns red
// with the clock, job 1 (follow.ts), the way into the school, job 2 (corridor.ts), job 3 (sources.ts), and the dive through the first
// phone into the hall of job 4 (machine.ts; on another night the paw prints behind the school, trail.ts), and the message at the town
// tower, job 5 (tell.ts).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { NEW_HUD, TOWN_STAR_LEFT, TOWN_STAR_WRONG, TOWN_TIME, detectiveHud, type AnyFact, type DetectiveHud } from '@/lib/detective-store';
import { gameDrawn, saveResult } from '@/lib/cell-rescue-store';
import { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { CorridorJob } from './corridor';
import { makeDrone } from './drone';
import { FollowJob } from './follow';
import { Leopard } from './leopard';
import { MachineJob, type FarJob } from './machine';
import type { Night } from './nights';
import { FILMED, School } from './school';
import { SITES, SourcesJob, sizeTag } from './sources';
import { TOWER_SITE, TellJob } from './tell';
import { Outside } from './tell-world';
import { FOG, SCHOOL, TOWER, Town, u } from './town';
import { TrailJob } from './trail';

const LINE = {
  corridor: 'Now we know where the video started. Next, the place it shows: fly to the school and go in.',
  search: 'This is the corridor in the video, and only one lamp is on. Compare what you find here with the video.',
  hall: 'We are inside a machine that makes videos. The order is: “A leopard walks in a school corridor.” Which two sets of pictures does it need?',
  trail: 'The paw prints go on behind the school. Follow them to the stones.',
  tell: 'You have your clues. Now tell the town what you know, and how sure you are. Fly to the tower in the middle of the town.',
};
/** The opening in seconds: the leopard and the title, the video on its way, down to the drone. */
const SHOTS = [3.8, 6.9, 8.4];
const CRUISE = 5.5, SCALE = 0.6;
/** Where the drone may fly. */
const FIELD = { x0: -25, x1: 25, back: 5, front: -36 }, ROOM = { x0: -2.1, x1: 2.1, back: 5.5, front: -31 };
/** Before the school's door, and how high and how large the drone is in the corridor. */
const DOOR = new THREE.Vector3(SCHOOL.x, 2.6, SCHOOL.z + 2.6), LOW = 1.9, SMALL = 0.3, MIDDLE = 0.42;
/** Behind the school: the way to the paw prints (job 4 of another night). */
const BACK = new THREE.Vector3(SCHOOL.x, 2.6, SCHOOL.z - 3.1);

export interface DetectiveOptions { night: Night; host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; opening: boolean; onKey: (code: string, down: boolean) => void }
const { clamp, damp, lerp } = THREE.MathUtils;
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

export class DetectiveEngine {
  readonly sound = new Sound();
  private readonly o: DetectiveOptions;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1, 0.3, 260);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private pass: RenderPass | null = null;
  private readonly ro: ResizeObserver;
  private raf = 0;
  private last = 0;
  private dead = false;
  private ratio = 1;
  private slow = 0;

  private readonly keys = new Set<string>();
  private pointer: { x: number; y: number } | null = null;

  private readonly town: Town;
  private readonly leopard: Leopard;
  private readonly aura: THREE.Sprite;
  private readonly drone = makeDrone();
  private readonly lamp = new THREE.PointLight('#ffb877', 9, 9);
  private readonly job: FollowJob;
  private readonly school: School;
  private readonly room: CorridorJob;
  private readonly ask: SourcesJob;
  private readonly tell: TellJob;
  /** built only when the student dives in: it needs a moment, and nobody else needs it */
  private machine: FarJob | null = null;
  /** hall = the world of job 4, whichever it is tonight */
  private where: 'town' | 'school' | 'hall' = 'town';
  /** seconds in the dark on the way in or out; the scenes change in the middle */
  private way = 0;
  private readonly spray: THREE.Points;
  private readonly ring: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private readonly sign: THREE.Sprite;
  private readonly first: THREE.Sprite;
  private readonly sparks: { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color }[] = [];
  private readonly sparkGeo = new THREE.BufferGeometry();

  private readonly pos = new THREE.Vector3(2, CRUISE, 4.4);
  private readonly vel = new THREE.Vector3();
  private readonly aim = new THREE.Vector3(0, 3, -4);
  private yaw = Math.PI;
  private dashWait = 0;
  private time = 0;
  private show = 0;
  private clock = 0;
  private clockOn = false;
  private noteId = 0;
  private noteOff = 0;
  private pings = 0;
  private readonly focus = new THREE.Vector3();
  /** how much lower the eye looks at a place of job 3; 0-1 = back to see the whole picture, and what it sees */
  private dip = 0;
  private wide = 0;
  /** 0-1 = the eye rests on the tower, or on the whole town at the end */
  private held = 0;
  private readonly pose = { eye: new THREE.Vector3(), look: new THREE.Vector3() };
  private seen = { x: 0, z: 0, half: 15 };
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();

  constructor(o: DetectiveOptions) {
    this.o = o;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: o.low, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.98;
    r.setClearColor(FOG); r.domElement.className = 'cr-canvas';
    this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5);
    o.host.appendChild(r.domElement);

    u.uCalm.value = 0; u.uRed.value = 0; u.uSafe.value = 0; u.uTold.value = 0; u.uEase.value = 0;
    this.town = new Town(o.low, o.night.phones, [...SITES, TOWER_SITE]);
    this.leopard = new Leopard(o.low ? 14000 : 32000);
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.town.glow, color: '#ff6a12', transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.drone.group.scale.setScalar(SCALE);
    const moon = new THREE.DirectionalLight('#9cc8ff', 1.1); moon.position.set(-8, 12, 6);
    this.scene.add(moon, new THREE.HemisphereLight('#5b88c8', '#3a1a18', 0.75), this.lamp, this.town.group, this.aura, this.leopard.points, this.drone.group, this.drone.beam);

    const flat = (geo: THREE.BufferGeometry, color: THREE.Color, opacity: number) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 15; m.visible = false; this.scene.add(m); return m; };
    this.ring = flat(new THREE.RingGeometry(1.25, 1.38, 56).rotateX(-Math.PI / 2), new THREE.Color(1.7, 1.2, 0.4), 0.85);
    const tri = new THREE.Shape(); tri.moveTo(0, 0.62); tri.lineTo(0.44, -0.3); tri.lineTo(0, -0.08); tri.lineTo(-0.44, -0.3); tri.closePath();
    this.arrow = flat(new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2), new THREE.Color(1.8, 1.35, 0.45), 1);
    this.sign = nameTag('School', '#fff3dcf2', '#45141d', 0.95); this.sign.position.set(SCHOOL.x, 5.5, SCHOOL.z + 1.5); this.sign.material.opacity = 0; this.scene.add(this.sign);
    this.first = nameTag(o.night.test.sign, '#fff3dcf2', '#45141d', 0.95); this.first.material.opacity = 0; this.scene.add(this.first);

    const max = 300;
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); this.sparkGeo.setDrawRange(0, 0);
    const pts = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({ map: this.town.glow, size: 0.42, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; this.scene.add(pts); this.spray = pts;

    // the corridor first: the video on the phones is a picture of it
    this.school = new School(this.leopard, this.town.glow, r, o.low, o.night.room);
    this.room = new CorridorJob({
      school: this.school, sound: this.sound, night: o.night.room, say: (...a) => this.say(...a), burst: (...a) => this.burst(...a), show: (patch) => detectiveHud.set(patch),
      done: () => { if (!this.way) this.go(); },
    });

    this.job = new FollowJob({
      scene: this.scene, town: this.town, sound: this.sound, low: o.low, night: o.night, say: (...a) => this.say(...a), burst: (...a) => this.burst(...a), show: (patch) => detectiveHud.set(patch),
      done: () => { this.sound.step(); detectiveHud.set({ step: 'corridor', line: LINE.corridor }); },
    });

    const phone = (id: string) => this.job.stands.find((s) => s.p.id === id)!.at;
    this.ask = new SourcesJob({
      scene: this.scene, town: this.town, sound: this.sound, night: o.night.ask, tell: o.night.tell, start: phone(o.night.ask.start), say: (...a) => this.say(...a), burst: (...a) => this.burst(...a), show: (patch) => detectiveHud.set(patch),
      done: () => {
        this.sound.step(); detectiveHud.set({ line: o.night.line.next });
        this.job.call = o.night.id === 'made'; detectiveHud.set({ step: 'machine' });
      },
    });
    this.tell = new TellJob({
      scene: this.scene, town: this.town, sound: this.sound, night: o.night.tell, home: phone(o.night.tell.rumour), others: ['news', 'market', 'gate'].map(phone), helper: this.ask.helper, say: (...a) => this.say(...a), burst: (...a) => this.burst(...a), show: (patch) => detectiveHud.set(patch),
      done: () => this.win(),
    });
    if (o.night.id === 'made') this.first.position.copy(this.job.home).setY(this.job.home.y + 1.7); else this.first.position.copy(BACK).setY(5.2);

    if (!o.low) {
      this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 2 }));
      this.pass = new RenderPass(this.scene, this.camera); this.composer.addPass(this.pass);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 0.95);
      this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    }
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize();
    window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur); document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pointerup', this.onPointerUp); window.addEventListener('pointercancel', this.onPointerUp);
    r.domElement.addEventListener('pointerdown', this.onPointer); r.domElement.addEventListener('pointermove', this.onPointerMove); r.domElement.addEventListener('webglcontextlost', this.onLost);

    const opening = o.opening && !o.reduced;
    detectiveHud.set({ ...NEW_HUD, phase: opening ? 'opening' : 'intro', line: o.night.line.follow });
    if (!opening) this.show = o.reduced ? 99 : SHOTS[1];
    this.sound.muted = detectiveHud.get().muted; this.sound.start(); // the student has just pressed Play
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- input */

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase, muted } = detectiveHud.get(), code = e.code;
    if (!/^(Key[WASDXPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/.test(code) || e.ctrlKey || e.metaKey || e.altKey) return;
    // in a box Space must still press the focused button
    if (code === 'Space' && (phase === 'paused' || phase === 'lost' || phase === 'won') && e.target instanceof HTMLButtonElement) return;
    e.preventDefault(); e.stopPropagation(); // the book behind must not turn its pages with the arrow keys
    if (e.repeat) return;
    this.o.onKey(code, true); this.sound.start();
    if (phase === 'lost' || phase === 'won') return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; }
    if (code === 'KeyM') { this.setMuted(!muted); return; }
    if (phase === 'opening' || phase === 'intro') this.skip();
    if (phase !== 'play' && phase !== 'intro') return;
    this.keys.add(code);
    if (phase !== 'play') return;
    if (this.inside && this.room.busy) {
      if (code === 'KeyA' || code === 'ArrowLeft') this.room.step(-1);
      if (code === 'KeyD' || code === 'ArrowRight') this.room.step(1);
      if (code === 'KeyS' || code === 'ArrowDown') { this.keys.delete(code); this.room.back(); }
    }
    if (this.tell.busy && this.where === 'town') {
      const read = detectiveHud.get().tool?.kind === 'read';
      if (code === 'KeyA' || code === 'ArrowLeft' || (read && (code === 'KeyW' || code === 'ArrowUp'))) this.tell.step(-1);
      if (code === 'KeyD' || code === 'ArrowRight') this.tell.step(1);
      if (code === 'KeyS' || code === 'ArrowDown') { this.keys.delete(code); this.tell.back(); }
    }
    if (code === 'Space') this.act();
    if (code === 'KeyX') this.drop();
    if (code.startsWith('Shift')) this.dash();
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.pointer = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onPointer = (e: PointerEvent) => { this.sound.start(); if (detectiveHud.get().phase !== 'play') { this.skip(); return; } this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerMove = (e: PointerEvent) => { if (this.pointer) this.pointer = { x: e.clientX, y: e.clientY }; };
  private readonly onPointerUp = () => { this.pointer = null; };
  private readonly onLost = (e: Event) => { e.preventDefault(); detectiveHud.set({ phase: 'broken' }); };
  private skip(): void { if (detectiveHud.get().phase === 'opening' || detectiveHud.get().phase === 'intro') this.show = Math.max(this.show, this.show < SHOTS[1] ? SHOTS[1] : SHOTS[2]); }

  /** On-screen buttons (touch, mouse). */
  press(what: 'act' | 'dash' | 'drop'): void { if (detectiveHud.get().phase !== 'play') return; if (what === 'act') this.act(); else if (what === 'dash') this.dash(); else this.drop(); }
  /** A click on the message of job 5. */
  choose(i: number): void { if (detectiveHud.get().phase === 'play') this.tell.choose(i); }
  private drop(): void { if (this.way) return; if (this.inside) this.room.fits(); else if (this.hall) this.machine!.drop(); else if (this.ask.on) this.ask.drop(); }
  private get inside(): boolean { return this.where === 'school'; }
  private get hall(): boolean { return this.where === 'hall'; }
  /** The job that is played over the roofs. */
  private get street(): FollowJob | SourcesJob | TellJob { return this.tell.on ? this.tell : this.ask.on ? this.ask : this.job; }
  private act(): void {
    if (this.way) return;
    if (this.inside) this.room.act(); else if (this.hall) this.machine!.act(); else if (this.atDoor()) this.go(); else this.street.act();
  }
  /** The way out of the town: the school's door in job 2, the first phone or the back door in job 4 (only once). */
  private get door(): THREE.Vector3 | null { const { step } = detectiveHud.get(); return this.where !== 'town' ? null : step === 'corridor' ? DOOR : step === 'machine' && !this.machine?.over ? (this.o.night.id === 'made' ? this.job.home : BACK) : null; }
  private atDoor(): boolean { const d = this.door; return !!d && Math.hypot(this.pos.x - d.x, this.pos.z - d.z) < 3.4; }
  /** Into the school or the world of job 4, or out again: dark, change, light. The way into the machine goes through the phone's screen. */
  private go(): void { this.way = 1; this.sound.dive(); detectiveHud.set({ dark: this.door !== this.job.home, prompt: null }); }
  private change(): void {
    const from = this.where, { step, wrong } = detectiveHud.get();
    this.where = from !== 'town' ? 'town' : step === 'machine' ? 'hall' : 'school';
    if (this.hall && !this.machine) {
      const all = {
        leopard: this.leopard, school: this.school, renderer: this.renderer, glow: this.town.glow, low: this.o.low, sound: this.sound,
        say: this.say.bind(this), burst: this.burst.bind(this), show: (patch: Partial<DetectiveHud>) => detectiveHud.set(patch), done: () => { if (!this.way) this.go(); },
      };
      this.machine = this.o.night.id === 'made' ? new MachineJob(all) : new TrailJob(all);
    }
    const to = this.stage;
    to.add(this.drone.group, this.drone.beam, this.lamp, this.spray, this.ring, this.arrow); this.sparks.length = 0;
    if (this.pass) this.pass.scene = to;
    this.drone.group.scale.setScalar(this.size); this.lamp.intensity = this.inside ? 1.6 : this.hall ? 5 : 9;
    this.ring.scale.setScalar(1); this.vel.set(0, 0, 0); this.yaw = this.inside ? Math.PI : this.hall ? this.machine!.yaw : 0;
    if (this.hall) {
      const far = this.machine!, made = this.o.night.id === 'made'; far.begin(this.pos, this.aim); far.camera(this.pos, this.span, this.eye, this.look);
      if (made) this.eye.z -= 3.5; far.enter(wrong, made ? LINE.hall : LINE.trail); this.renderer.compile(to, this.camera);
      return; // it stays dark until the first pictures are drawn
    }
    if (from === 'hall') {
      const h = this.o.night.id === 'made' ? this.job.home : BACK; this.pos.set(h.x - 2.4, CRUISE, h.z + 1.6); this.focus.set(this.pos.x, 0, this.pos.z); this.sound.step(); detectiveHud.set({ hall: false, trail: null, dark: false });
      this.last5();
      return;
    }
    if (this.inside) { this.pos.set(0.2, LOW, 4.2); this.eye.set(0.2, 3.1, 8.4); this.look.set(0, 1.9, 0); this.aim.set(0, 0.4, 0); } else { this.pos.set(DOOR.x, CRUISE, DOOR.z + 2); this.focus.set(DOOR.x, 0, DOOR.z + 2); }
    this.camera.near = this.inside ? 0.05 : 0.3; this.camera.updateProjectionMatrix();
    if (this.inside) { this.room.enter(); detectiveHud.set({ line: LINE.search, dark: false }); }
    else {
      this.sound.step(); this.job.quiet = true; detectiveHud.set({ inside: false, dark: false, tool: null, phone: null, step: 'sources', line: this.o.night.line.sources });
      this.ask.count(detectiveHud.get().wrong); this.ask.enter();
    }
  }
  /** The last job begins. */
  private last5(): void { this.job.call = false; detectiveHud.set({ step: 'tell', line: LINE.tell }); this.tell.enter(detectiveHud.get().wrong); }
  private win(): void {
    const seconds = Math.floor(this.clock), { wrong } = detectiveHud.get(), stars = 1 + (wrong <= TOWN_STAR_WRONG ? 1 : 0) + (TOWN_TIME - seconds >= TOWN_STAR_LEFT ? 1 : 0);
    this.sound.win(); saveResult(4, { stars, seconds }); this.keys.clear(); this.pointer = null; this.noteOff = 0;
    detectiveHud.set({ phase: 'won', stars, seconds, red: 0, note: null, prompt: null });
  }
  /** The world that is shown now, and how large the drone is in it. */
  private get stage(): THREE.Scene { return this.inside ? this.school.scene : this.hall ? this.machine!.scene : this.scene; }
  private get size(): number { return this.inside ? SMALL : this.hall ? MIDDLE : SCALE; }
  /** A narrow window needs more distance. */
  private get span(): number { return this.camera.aspect < 1.5 ? 1.5 / this.camera.aspect : 1; }
  /** What stands beside the drone. */
  private get beside(): THREE.Vector3 | null { return this.inside ? this.room.focus : this.hall ? this.machine!.focus : this.door === this.job.home && this.atDoor() ? this.job.home : this.street.focus; }
  pause(on: boolean): void {
    const { phase } = detectiveHud.get();
    if (on && (phase === 'play' || phase === 'intro' || phase === 'opening')) { this.keys.clear(); this.pointer = null; this.sound.suspend(); detectiveHud.set({ phase: 'paused' }); }
    if (!on && phase === 'paused') { this.sound.resume(); detectiveHud.set({ phase: this.show < SHOTS[2] ? 'opening' : 'play' }); }
  }
  setMuted(m: boolean): void { this.sound.setMuted(m); detectiveHud.set({ muted: m }); }

  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact): void {
    this.noteOff = this.time + clamp(text.length * 0.075, 5, 9.5);
    detectiveHud.set({ note: { id: ++this.noteId, tone, text, fact } });
  }
  private burst(at: THREE.Vector3, color: string, n: number, speed = 4): void {
    for (let i = 0; i < (this.o.low ? n / 2 : n) && this.sparks.length < 290; i++) {
      const max = 0.5 + Math.random() * 0.8;
      this.sparks.push({ p: at.clone(), v: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.8)), life: max, max, c: new THREE.Color(color) });
    }
  }
  private dash(): void {
    if (this.dashWait > 0 || (this.inside && this.room.busy)) return;
    this.dashWait = 1.1;
    const dir = this.vel.lengthSq() > 1 ? this.vel.clone().normalize() : new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vel.addScaledVector(dir, this.inside ? 8 : this.hall ? 11 : 17); this.sound.dash(); this.burst(this.pos, '#8ff5e4', 12, 3);
  }

  /* ---------------------------------------------------------------- one frame */

  private readonly frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = this.last ? (now - this.last) / 1000 : 0.016;
    this.last = now;
    const { phase } = detectiveHud.get();
    if (phase === 'paused' || phase === 'broken') return;
    this.tick(Math.min(raw, 0.05));
    if (this.composer) this.composer.render(); else this.renderer.render(this.stage, this.camera);
    gameDrawn();
    this.adapt(raw);
  };

  /** Slow computer: fewer pixels first, then no glow. Never touches the game's speed. */
  private adapt(dt: number): void {
    this.slow = dt > 0.2 ? this.slow : this.slow * 0.98 + (dt > 0.036 ? 0.02 : 0);
    if (this.time < 5) this.slow = 0;
    if (this.slow < 0.7) return;
    this.slow = 0;
    if (this.ratio > 1) { this.ratio = 1; this.resize(); }
    else if (this.ratio > 0.85) { this.ratio = 0.85; this.resize(); }
    else if (this.bloom?.enabled) this.bloom.enabled = false;
    else if (this.composer) { this.composer.dispose(); this.bloom?.dispose(); this.composer = this.bloom = this.pass = null; }
  }

  private tick(dt: number): void {
    this.time += dt; u.uTime.value = this.time;
    const h = detectiveHud.get();
    if (h.phase === 'opening' || h.phase === 'intro') {
      this.show += dt;
      const shot = this.show < SHOTS[0] ? 0 : this.show < SHOTS[1] ? 1 : 2;
      if (shot !== h.shot) detectiveHud.set({ shot });
      if (this.show >= SHOTS[2]) detectiveHud.set({ phase: 'play' });
    }
    const playing = detectiveHud.get().phase === 'play';
    // about two hours in the opening, then on with the clock
    const told = smooth((this.show - 1.6) / (SHOTS[1] - 2.0)), run = this.clock / TOWN_TIME;
    this.job.spread(told + run);
    u.uRed.value = told * 17 + run * 86;
    if (h.phase === 'opening' && told > 0.06 && told < 1 && Math.floor(told * 11) > this.pings) { this.pings = Math.floor(told * 11); this.sound.give(this.pings); }
    if (playing) this.runClock(dt);
    if (this.way) {
      const was = this.way, dive = this.door === this.job.home; this.way = Math.max(0, this.way - dt * (dive ? 0.62 : 1.1));
      if (dive && was > 0.78 && this.way <= 0.78) detectiveHud.set({ dark: true });
      if (was > 0.4 && this.way <= 0.4) this.change();
      if (!this.way && this.hall) detectiveHud.set({ dark: false });
    }
    this.moveDrone(dt, playing && !this.way);
    if (this.inside) this.stayInside(dt, playing && !this.way);
    else if (this.hall) {
      const far = this.machine!; far.light?.(this.aim, this.drone.beam.position); far.update(dt, this.time, this.pos, this.camera.position, this.tagSize, playing && !this.way);
      if (far.hides) this.drone.group.visible = this.drone.beam.visible = false;
    }
    else { this.ask.afraid = this.tell.fear; this.job.hush = this.ask.showing; this.job.update(dt, this.time, this.pos, this.camera.position, playing); this.ask.update(dt, this.time, this.pos, this.camera.position, this.tagSize, playing && !this.way); this.tell.update(dt, this.time, this.pos, this.camera.position, this.tagSize, playing && !this.way); this.moveLeopard(); }
    this.moveSparks(dt);
    this.moveCamera(dt);
    if (this.where === 'town') this.town.update(this.camera.position);
    this.guide(playing && !this.way);
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; detectiveHud.set({ note: null }); }
    const patch: Partial<DetectiveHud> = {}, sec = Math.floor(this.clock), red = Math.round((14 + 86 * run - 12 * this.ask.calm) * (1 - clamp(u.uTold.value / 60, 0, 1)));
    if (sec !== h.seconds) patch.seconds = sec;
    if (red !== h.red) patch.red = red;
    if (Object.keys(patch).length) detectiveHud.set(patch);
  }

  private stayInside(dt: number, playing: boolean): void {
    const k = this.keys, mouse = this.pointer ? Math.sign(this.pointer.x - this.o.host.clientWidth / 2) : 0;
    this.room.update(dt, this.time, this.pos, Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft')) || mouse, playing);
    this.room.spot(this.aim, this.school.u.uSpot.value); this.school.u.uTime.value = this.time;
    const l = this.leopard.u; l.uStep.value = 0.02; l.uGone.value = 0; l.uSize.value = 0.03; l.uAlpha.value = 0.34 + 0.05 * Math.sin(this.time * 3);
    this.drone.group.visible = !this.room.busy; this.drone.beam.visible = !this.room.busy;
  }

  private runClock(dt: number): void {
    if (!this.clockOn || (this.ask.over && detectiveHud.get().step === 'sources') || (this.machine?.over && detectiveHud.get().step === 'machine') || this.tell.over) return;
    const before = TOWN_TIME - this.clock;
    this.clock = Math.min(TOWN_TIME, this.clock + dt);
    const left = TOWN_TIME - this.clock;
    if (before > 60 && left <= 60) this.say('info', 'One minute left! Soon the whole town will be sure, and nobody has checked it.');
    if (left < 10 && left > 0 && Math.ceil(before) !== Math.ceil(left)) this.sound.tick();
    if (left > 0) return;
    this.clockOn = false; this.keys.clear(); this.pointer = null; this.noteOff = 0; this.sound.timeUp();
    detectiveHud.set({ phase: 'lost', seconds: TOWN_TIME, red: 100, note: null, prompt: null });
  }

  /** The leopard of light: near in the opening; then far behind the town, always walking, as long as the town talks about it. */
  private moveLeopard(): void {
    const { points, u: k } = this.leopard, near = this.show < SHOTS[0] + 1.3;
    let glow: number;
    if (near) {
      const t = this.show;
      k.uStep.value = t * 0.42; points.scale.setScalar(2.15); points.position.set(-3.4 + t * 1.75, 3.55, -14.3 + t * 0.5); points.rotation.y = -0.30;
      k.uGone.value = Math.max(1 - smooth(t / 1.5), smooth((t - SHOTS[0]) / 1.2)); k.uSize.value = 0.036; glow = 1 - k.uGone.value * 0.75;
    } else {
      const wide = 104, t = this.time * 3.7, x = (t % wide) - wide / 2, edge = 1 - smooth((Math.abs(x) - 40) / 10);
      k.uStep.value = this.time * 0.40; points.scale.setScalar(4.6); points.position.set(x + this.focus.x * 0.5, 4.2, this.focus.z - 54); points.rotation.y = -0.12;
      k.uGone.value = 1 - edge; k.uSize.value = 0.040; glow = edge * smooth((this.show - SHOTS[1] + 0.8) / 1.2) * 0.95;
    }
    // the end: it stands over the town once more, and breaks into dots; on another night it walks back into the forest
    const end = this.tell.end;
    if (end >= 0) {
      glow *= 1 - smooth(end / 0.6);
      if (this.o.night.id === 'real') glow = end > 0.8 ? Outside.walk(end, this.time, points, k) : glow;
      else if (end > 0.8) { k.uStep.value = this.time * 0.40; k.uGone.value = smooth((end - 6.4) / 3.8); points.scale.setScalar(4.4); points.position.set(-7 + end * 0.9, 5.4 + 2 * k.uGone.value, -47); glow = 0.95 * smooth((end - 0.8) / 1.4) * (1 - smooth((end - 9.4) / 2.4)); }
    }
    k.uAlpha.value = glow * 0.62;
    this.aura.position.copy(points.position).add(this.tmp.set(0, 1.25 * points.scale.x, -2)); this.aura.scale.setScalar(points.scale.x * 7); this.aura.material.opacity = 0.11 * glow;
  }

  private moveDrone(dt: number, playing: boolean): void {
    const { inside, hall, size } = this;
    const k = this.keys, dir = this.tmp.set(0, 0, 0), F = inside ? ROOM : hall ? this.machine!.field : FIELD;
    if (playing && !(inside && this.room.busy) && !(this.where === 'town' && this.tell.busy)) {
      if (k.has('KeyA') || k.has('ArrowLeft')) dir.x -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) dir.x += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) dir.z -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) dir.z += 1;
      if (!dir.lengthSq() && this.pointer && (inside || hall)) {
        // towards the finger: from the middle of the corridor, or from where the drone is seen in the hall
        const r = this.o.host, s = hall ? this.tmp2.copy(this.pos).project(this.camera) : null;
        dir.set(this.pointer.x / r.clientWidth - (s ? (s.x + 1) / 2 : 0.5), 0, (this.pointer.y / r.clientHeight - (s ? (1 - s.y) / 2 : 0.56)) * 1.3); if (dir.length() < 0.06) dir.set(0, 0, 0);
      }
      else if (!dir.lengthSq() && this.pointer) { const p = this.toWorld(this.pointer.x, this.pointer.y); if (p && p.sub(this.pos).setY(0).length() > 0.9) dir.copy(p); }
    }
    if (dir.lengthSq()) { dir.normalize(); this.ask.moved(); if (hall) this.machine!.moved(); if (!this.clockOn && !this.clock) this.clockOn = true; }
    if (!(hall && playing && this.machine!.lead(this.pos, this.vel, dt))) { this.vel.addScaledVector(dir, (inside ? 21 : hall ? 27 : 44) * dt); this.vel.multiplyScalar(Math.exp(-3.7 * dt)); }
    this.pos.x = clamp(this.pos.x + this.vel.x * dt, F.x0, F.x1); this.pos.z = clamp(this.pos.z + this.vel.z * dt, F.front, F.back);
    this.dashWait = Math.max(0, this.dashWait - dt);
    // round the tower, never through it
    if (this.where === 'town') { const dx = this.pos.x - TOWER.x, dz = this.pos.z - TOWER.z, d = Math.hypot(dx, dz) || 0.01; if (d < 1.6) { this.pos.x = TOWER.x + (dx / d) * 1.6; this.pos.z = TOWER.z + (dz / d) * 1.6; } }
    // the drone stands beside a phone, never on it
    const at = this.beside;
    if (at && !inside && !(hall && this.machine!.flat)) { const dx = this.pos.x - at.x, dz = this.pos.z - at.z, d = Math.hypot(dx, dz) || 0.01, over = 1.75 - d; if (over > 0) { this.pos.x += (dx / d) * over; this.pos.z += (dz / d) * over; } }
    this.pos.y = damp(this.pos.y, inside ? (at ? clamp(at.y + 0.6, 1.1, 3.7) : LOW) : hall ? (at ? at.y + this.machine!.above : this.machine!.height(this.pos.x)) : at ? at.y + 0.5 : CRUISE, hall ? 5 : 3.2, dt);

    const speed = Math.hypot(this.vel.x, this.vel.z), { group, hull, rotors, beam, light, glass } = this.drone;
    const want = speed > 0.8 ? Math.atan2(this.vel.x, this.vel.z) : at ? Math.atan2(at.x - this.pos.x, at.z - this.pos.z) : this.yaw, turn = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += turn * Math.min(1, dt * 7);
    hull.rotation.z = damp(hull.rotation.z, clamp(-turn * 0.8, -0.55, 0.55), 5, dt); hull.rotation.x = damp(hull.rotation.x, speed * 0.026, 5, dt);
    group.position.set(this.pos.x, this.pos.y + Math.sin(this.time * 2.1) * 0.13 * size, this.pos.z); group.rotation.y = this.yaw;
    group.visible = beam.visible = this.show > SHOTS[0];
    rotors.forEach((r, i) => { r.rotation.y += dt * (26 + speed) * (i ? 1 : -1); });
    // the search light finds the nearest phone by itself
    beam.position.set(Math.sin(this.yaw) * 0.87 * size, 0.02, Math.cos(this.yaw) * 0.87 * size).add(group.position);
    const ahead = inside ? 2.6 : 6, goal = at ?? this.tmp.set(this.pos.x + Math.sin(this.yaw) * ahead, inside ? 0.1 : 2.2, this.pos.z + Math.cos(this.yaw) * ahead); if (hall && !at) this.machine!.shine(this.pos, this.yaw, goal);
    this.aim.x = damp(this.aim.x, goal.x, 7, dt); this.aim.y = damp(this.aim.y, goal.y, 7, dt); this.aim.z = damp(this.aim.z, goal.z, 7, dt);
    const long = Math.max(1.2, beam.position.distanceTo(this.aim) + 0.5), fat = inside ? long * 0.75 : at ? Math.max(long, 3) : long;
    beam.lookAt(this.aim); beam.scale.set(fat, fat, long);
    light.value = damp(light.value, at ? 0.55 : 0.17, 5, dt); glass.color.setRGB(0.5, 1.7, 1.6).multiplyScalar(at ? 1.35 : 0.9);
    this.lamp.position.set(this.pos.x - 1.2, this.pos.y + 1.6, this.pos.z + 2.6);
  }

  private moveSparks(dt: number): void {
    const pos = this.sparkGeo.attributes.position as THREE.BufferAttribute, col = this.sparkGeo.attributes.color as THREE.BufferAttribute;
    let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.v.multiplyScalar(Math.exp(-2.4 * dt)); s.p.addScaledVector(s.v, dt);
      const k = s.life / s.max;
      pos.setXYZ(n, s.p.x, s.p.y, s.p.z); col.setXYZ(n, s.c.r * k, s.c.g * k, s.c.b * k); n += 1;
    }
    this.sparkGeo.setDrawRange(0, n); pos.needsUpdate = col.needsUpdate = true;
  }

  private guide(playing: boolean): void {
    const { inside, hall, door } = this, near = this.atDoor(), school = door === DOOR, phone = !!door && !school;
    const goal = !playing ? null : inside ? this.room.goal(this.pos) : hall ? this.machine!.goal(this.pos) : door ? (near ? null : door) : this.street.goal(this.pos), m = this.sign.material, n = this.first.material, size = inside ? 0.36 : hall ? 0.72 : 1;
    n.opacity = damp(n.opacity, playing && phone && !near ? 1 : 0, 5, 0.016); this.first.visible = n.opacity > 0.02; sizeTag(this.first, this.camera.position, this.tagSize * 1.1);
    m.opacity = damp(m.opacity, playing && (school || (door !== BACK && Math.hypot(this.pos.x - SCHOOL.x, this.pos.z - SCHOOL.z) < 13)) && !this.street.focus ? 1 : 0, 5, 0.016); this.sign.visible = m.opacity > 0.02; sizeTag(this.sign, this.camera.position, this.tagSize * 1.1);
    this.ring.visible = !!goal; this.arrow.visible = false;
    if (goal) {
      const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
      this.ring.position.set(goal.x, inside ? 0.03 : goal.y - 0.7, goal.z); this.ring.scale.setScalar(size + 0.08 * size * Math.sin(this.time * 4));
      this.arrow.visible = d > 3.4 * size; this.arrow.position.set(this.pos.x + (dx / d) * 1.9 * size, this.pos.y + 0.1, this.pos.z + (dz / d) * 1.9 * size); this.arrow.rotation.y = Math.atan2(-dx, -dz); this.arrow.scale.setScalar(0.95 * size + 0.1 * size * Math.sin(this.time * 6));
    }
    const p = !playing ? null : inside ? this.room.prompt() : hall ? this.machine!.prompt() : near ? { text: school ? 'Fly into the school' : this.o.night.test.prompt, at: door! } : this.street.prompt(), text = p?.text ?? null;
    if (detectiveHud.get().prompt !== text) detectiveHud.set({ prompt: text });
    if (p) {
      const s = this.tmp.set(p.at.x, p.at.y - (inside ? 0.25 : 1), p.at.z).project(this.camera), c = this.renderer.domElement;
      this.o.promptEl.style.transform = `translate(${((s.x + 1) / 2) * c.clientWidth}px, ${Math.min(((1 - s.y) / 2) * c.clientHeight, c.clientHeight - 162)}px) translate(-50%, 0)`;
    }
  }

  /** The height of a name on the roofs, seen from one unit away; smaller on a narrow phone. */
  private get tagSize(): number { return 0.036 * clamp(this.camera.aspect, 0.6, 1); }

  private moveCamera(dt: number): void {
    if (this.inside) {
      // behind the drone; with a tool in hand, close to the thing
      const pose = this.room.pose, wide = this.camera.aspect < 1.5 ? 1.5 / this.camera.aspect : 1, e = this.tmp, k = 1 - Math.exp(-dt * (pose ? 4.6 : 3.8));
      if (pose) e.copy(pose.eye).sub(pose.look).multiplyScalar(pose === FILMED ? 1 : wide).add(pose.look); else e.set(this.pos.x * 0.62, this.pos.y + 1.0, this.pos.z + 3.5 * wide);
      this.eye.lerp(e, k); if (pose) e.copy(pose.look); else e.set(this.pos.x * 0.86, this.pos.y - 0.25, this.pos.z - 3);
      this.look.lerp(e, k); this.camera.position.copy(this.eye); this.camera.lookAt(this.look);
      return;
    }
    if (this.hall) {
      const k = 1 - Math.exp(-dt * 3.6); this.machine!.camera(this.pos, this.span, this.tmp, this.tmp2);
      this.eye.lerp(this.tmp, k); this.look.lerp(this.tmp2, k); this.camera.position.copy(this.eye); this.camera.lookAt(this.look);
      return;
    }
    const wide = this.camera.aspect < 1.2 ? 1.2 / this.camera.aspect : 1, at = this.beside;
    // near a phone: a little closer, and a look at both, the drone and the phone
    const x = clamp(at ? (this.pos.x + at.x) / 2 : this.pos.x + this.vel.x * 0.22, -21, 21), z = (at ? (this.pos.z + at.z) / 2 : this.pos.z + this.vel.z * 0.16);
    this.focus.x = damp(this.focus.x, x, 3, dt); this.focus.z = damp(this.focus.z, z, 3, dt); this.focus.y = damp(this.focus.y, at ? 1 : 0, 2.4, dt);
    const f = this.focus, back = lerp(12.2, 10.2, f.y) * wide, up = lerp(10.6, 9.0, f.y) * (0.6 + 0.4 * wide);
    this.dip = damp(this.dip, this.ask.on ? this.ask.dip : 0, 2.6, dt);
    this.eye.set(f.x + Math.sin(this.time * 0.17) * 0.25, up, f.z + back); this.look.set(f.x, up - 4.6 - 1.7 * f.y - this.dip, f.z + back - 18);
    // job 3: back and up for a moment, to see the whole trail or the calm streets
    const held = this.tell.shot(this.camera.aspect, this.pose.eye, this.pose.look); this.held = damp(this.held, held ? 1 : 0, 2.2, dt);
    if (this.held > 0.002) { const k = smooth(this.held); this.eye.lerp(this.pose.eye, k); this.look.lerp(this.pose.look, k); }
    const view = this.tell.on ? this.tell.view : this.ask.on ? this.ask.view : null; if (view) this.seen = view;
    this.wide = damp(this.wide, view ? 1 : 0, 2.2, dt);
    if (this.wide > 0.002) {
      const v = this.seen, d = clamp(v.half / (Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect), 15, 46), k = smooth(this.wide);
      this.eye.lerp(this.tmp.set(v.x, 3 + d * 0.6, v.z + d * 0.8), k); this.look.lerp(this.tmp.set(v.x, 4.5, v.z - 1), k);
    }
    if (this.show < SHOTS[2]) {
      const s = this.show, a = smooth((s - SHOTS[0] + 0.5) / 1.9), b = smooth((s - SHOTS[1] + 0.3) / (SHOTS[2] - SHOTS[1] + 0.3));
      const e = new THREE.Vector3(-1.4 + s * 0.22, 5.2, 9.4 - s * 0.35).lerp(this.tmp.set(-6 + s * 0.5, 17, 6 - s * 0.7), a), l = new THREE.Vector3(0.6, 5.05, -10).lerp(this.tmp.set(-1, 3, -17), a);
      this.eye.lerpVectors(e, this.eye, b); this.look.lerpVectors(l, this.look, b);
    }
    // the dive: straight through the screen of the first phone
    if (this.way > 0.4 && this.door === this.job.home) { const k = smooth((1 - this.way) / 0.56), h = this.job.home; this.eye.lerp(this.tmp.copy(h).add(this.tmp2.copy(this.eye).sub(h).multiplyScalar(0.06)), k); this.look.lerp(h, Math.min(1, k * 1.6)); }
    this.camera.position.copy(this.eye); this.camera.lookAt(this.look);
  }

  private toWorld(x: number, y: number): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -CRUISE), new THREE.Vector3());
  }
  private resize(): void {
    const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight);
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); }
    u.uHigh.value = this.leopard.u.uHigh.value = h * this.ratio;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect();
    window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur); document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pointerup', this.onPointerUp); window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
    this.sound.close();
    for (const s of [this.scene, this.school.scene, ...(this.machine ? [this.machine.scene] : [])]) s.traverse((x) => {
      const m = x as THREE.Mesh;
      m.geometry?.dispose();
      if (m instanceof THREE.InstancedMesh) m.dispose();
      for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) { (mat as THREE.SpriteMaterial).map?.dispose(); mat.dispose(); }
    });
    this.school.dispose(); this.machine?.dispose(); this.town.glow.dispose(); this.composer?.dispose(); this.bloom?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
