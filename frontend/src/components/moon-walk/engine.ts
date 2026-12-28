// The Moon mission: the loop, the keys, how the astronaut moves, and the eye behind them.
// Part 1 (space.ts): weightless, held by a rope. Part 2 (moon.ts): one sixth of the Earth's gravity.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { gameDrawn } from '@/lib/cell-rescue-store';
import { moonHud, NEW_MOON, VIEWS, type MoonHud, type View } from '@/lib/moon-store';
import { Astronaut, HEEL, STEP, type Bone, type Grip } from './astronaut';
import { clamp, damp, disposeAll, environment, smooth } from './kit';
import { EARTH_G, FLAG, ICE, MOON_G, MOON_GOALS, MoonScene, SPAWN, SUN_MOON, YARD } from './moon';
import { PORCH, SPACE_GOALS, SpaceScene, SUN_SPACE, type Deck } from './space';
import { Hit } from './solids';
import { SuitSound } from './sound';
import { Buggy } from './buggy';
import { Exhibit } from './exhibit';
import { Lesson, MissionVoice } from './lesson';
import { PowerJob } from './power';
import { AirJob } from './air';
import { BaseRoom, DOORSTEP } from './base';
import { IceJob } from './ice';
import { AIR_OPEN, STAGE } from '@/lib/moon-air';
import { ICE_OPEN, ICE_STAGE } from '@/lib/moon-ice';
import { READY_STAGE, WATER_OPEN, WATER_STAGE } from '@/lib/moon-water';
import type { Cabin } from './cabin';
import { ComicPass } from './comic';
import { WaterJob } from './water';
import { DOOR, WaterRoom } from './water-room';

export interface MoonOptions {
  host: HTMLElement; marker: HTMLElement; needle: HTMLElement; blip: HTMLElement; low: boolean;
  onKey: (code: string, down: boolean) => void;
}

const KEYS = /^(Key[WASDCXVPMFEBQ]|Enter|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/;
/** The push of a jump, m/s. The same push on Earth and on the Moon. */
const PUSH = 2.05;
/** Before a jump: the knees bend for BEND seconds, then the legs push until LEAP. */
const BEND = 0.36, LEAP = 0.52;
/** The middle of the body is this far above the soles. */
const MID = 1.05;
const UP = new THREE.Vector3(0, 1, 0);
/** How far round the astronaut the eye stands, for each view. */
const ROUND: Record<View, number> = { behind: 0, eyes: 0, front: Math.PI, side: Math.PI / 2 };
/** the turn at which the Earth is in front; a little less = beside the helmet, not behind it (its place in the sky: moon.ts, heavens) */
const EARTH_YAW = Math.atan2(0.34, 1);
const LINES = {
  space: 'Mission Control: you stand on the porch of the station, and your rope is clipped beside the hatch. Press Space to push off, then fly to the light.',
  stand: 'Your boots hold the station. Real astronauts lock their boots into a foot holder, or hold a handrail.',
  rail: 'You hold the handrail, and it stops you. Real astronauts move along a station like this, hand over hand.',
  drift: 'You keep moving after you let go. Nothing here slows you. Press X to stop with your jets.',
  tug: 'The rope is tight! It pulls you back. Without it you would drift away and never stop.',
  antenna: 'Good. Now check the antenna above you. Space goes up, C goes down.',
  back: 'The antenna is fine. Come back to the hatch. It is time to go to the Moon.',
  moon: 'Walk to the yellow light. Feel how slowly you stop.',
  jump: 'Now stand in the light and press Space to jump.',
  high: 'Look at that! The Moon pulls you six times less than the Earth does.',
  buggy: 'Now walk to the Moon buggy and press E to get on.',
  ride: 'W drives, S goes back, A and D steer, Space brakes. Astronauts drove a buggy like this on the Moon in 1971 and 1972. Drive to the research module.',
  done: 'You reached the module. But its windows are dark: the base has no power.',
  ready: 'Mission Control: we read you. The Moon base is ready! New astronauts can come now.',
  flag: 'Our flag. It does not flutter: there is no wind on the Moon, so a rod along the top holds it open.',
};

const TO_MOON = 'Going down to the Moon…';

export class MoonEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 2400);
  private composer: EffectComposer | null = null;
  private pass: RenderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  /** the comic look of the opening page; gone once the mission has started */
  private comic: ComicPass | null = null;
  private readonly envs: THREE.WebGLRenderTarget[];
  private readonly space: SpaceScene;
  private readonly moon: MoonScene;
  private readonly man: Astronaut;
  private readonly buggy: Buggy;
  /** getting on (0 to 1), driving (1), getting off (1 to 0); null = on foot */
  private ride: { k: number; on: boolean; from: THREE.Vector3; turn: THREE.Quaternion; to: THREE.Vector3 } | null = null;
  private readonly sound = new SuitSound();
  private readonly lesson = new Lesson();
  /** her first and last words in a mission */
  private readonly words = new MissionVoice();
  private readonly exhibit: Exhibit;
  private readonly job: PowerJob;
  /** inside the base: built when the student goes in for the first time */
  private cabin: BaseRoom | null = null;
  /** the water room of the base, mission 4: built when it is needed */
  private wash: WaterRoom | null = null;
  private water: WaterJob | null = null;
  private air: AirJob | null = null;
  /** the ice yard: built when the student goes there for the first time */
  private ice: IceJob | null = null;
  /** 0 to 1: how near the eye has come to see the plug */
  private lens = 0;
  /** the view shakes after a short circuit: seconds that are left */
  private shake = 0;
  private odd = false;
  /** in the base: an even 30 pictures a second, once 60 turned out to be too many */
  private even = false;
  private pace60 = 0.016;
  private readonly lensAt = new THREE.Vector3();
  /** where the dark moment leads: a mission, the flag at the very end, or null = down to the Moon */
  private to: 'power' | 'air' | 'ice' | 'water' | 'flag' | null = null;
  private filming = false;
  /** the eye turns to what she speaks about, and where it was before */
  private gaze: { yaw: number; pitch: number } | null = null;
  private readonly ro: ResizeObserver;
  private readonly keys = new Set<string>();
  private raf = 0;
  private last = 0;
  private time = 0;
  private slow = 0;
  private ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  private dead = false;

  private readonly pos = PORCH.clone().addScaledVector(UP, MID);
  private readonly vel = new THREE.Vector3();
  private heading = Math.PI;
  private lean = 0;
  private yaw = 0.34;
  private pitch = 0.2;
  private far = 5.4;
  private drag: { x: number; y: number } | null = null;
  private dragged = 99;
  private readonly eye = new THREE.Vector3(2.4, 0.9, 9);
  private readonly look = new THREE.Vector3(0.2, 0, 3);
  private readonly tmp = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly clipAt = new THREE.Vector3();
  /** outside the station: the place under the boots while they hold on, or null when floating */
  private stood: Deck | null = { at: PORCH.clone(), up: UP.clone(), flat: true };
  private readonly deck: Deck = { at: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), flat: true };
  /** the way from the boots to the helmet */
  private readonly up = UP.clone();
  private noHold = 0;
  private tread = 0;
  private readonly was = new THREE.Vector3();
  private readonly pull = new THREE.Vector3();
  private readonly grips: (Grip & { on: boolean; wait: number })[] = [0, 1].map(() => ({ at: new THREE.Vector3(), n: new THREE.Vector3(0, 0, 1), dir: new THREE.Vector3(0, 1, 0), k: 0, rail: false, on: false, wait: 0 }));
  private readonly hit = new Hit();
  private readonly att = new THREE.Quaternion();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private waveTill = 0;
  private still = 0;
  /** 1 floating, 0 standing: how much the body sways */
  private near = 0;
  /** how far from the astronaut the eye may be */
  private roomy = 9;
  /** the eye steps round a wall by this angle */
  private dodge = 0;
  private dodgeTo = 0;
  private seek = 0;

  private grounded = true;
  private crouch = 0;
  private winding = 0;
  private landing = 0;
  /** how fast the knees give way: a landing is a soft spring */
  private give = 0;
  private hop = 0;
  private hopTime = 0;
  private steps = 0;
  private jumping: { from: number; peak: number; t: number } | null = null;
  private jumpShown = 0;
  private effort = 0;
  private radioOff = 0;
  private readonly said = new Set<string>();
  private leaving = 0;
  private camY = 0;
  /** on the opening page the astronaut stands to the right of the words */
  private shift = 0.22;
  /** the next step may start after this moment: the boot stays down for a while */
  private restTill = 0;
  private tip = 0;
  private pace = 0;

  constructor(private readonly o: MoonOptions) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    o.host.appendChild(r.domElement);
    this.envs = [environment(r, '#2d5ea8', SUN_SPACE), environment(r, '#57534d', SUN_MOON)];
    this.space = new SpaceScene(this.envs[0].texture, o.low, () => {});
    this.moon = new MoonScene(this.envs[1].texture, o.low);
    this.buggy = new Buggy(this.moon, MOON_GOALS[2].at.x, MOON_GOALS[2].at.z, Math.PI - 0.12); this.park(); this.exhibit = new Exhibit(this.moon.scene); this.job = new PowerJob(this.moon, this.sound, this.buggy.reels, o.low);
    this.man = new Astronaut(this.envs[0].texture);
    this.space.scene.add(this.man.root);

    if (!o.low) {
      this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 2 }));
      this.pass = new RenderPass(this.space.scene, this.camera); this.composer.addPass(this.pass);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.55, 0.96);
      this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
      this.comic = new ComicPass(); this.composer.addPass(this.comic);
    } else o.host.dataset.plain = '';
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize();
    window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur); document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pointerup', this.onUp); window.addEventListener('pointercancel', this.onUp); window.addEventListener('pointermove', this.onMove);
    const c = r.domElement;
    c.addEventListener('pointerdown', this.onDown); c.addEventListener('wheel', this.onWheel, { passive: true }); c.addEventListener('webglcontextlost', this.onLost);
    moonHud.set(NEW_MOON);
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- what the screen asks for */

  /** The start button is clicked: a browser allows sound only from here. */
  wake(): void { this.sound.start(); }
  /** The drop hits the comic page, its wave runs, or (no motion) the colours simply come: see drop.ts. */
  plop(): void { this.sound.plop(); }
  wave(x: number, y: number, reach: number, age: number): void { this.comic?.wave(x, y, reach, age, this.ratio); }
  colour(k: number): void { if (this.comic) this.comic.uniforms.all.value = k; }
  start(): void { this.sound.start(); moonHud.set({ phase: 'play' }); this.say(LINES.space); }
  pause(on: boolean): void {
    const { phase } = moonHud.get();
    if (on && phase === 'play') { this.keys.clear(); this.sound.hush(true); this.lesson.hold(true); this.words.hold(true); moonHud.set({ phase: 'paused' }); }
    if (!on && phase === 'paused') { this.sound.hush(false); this.lesson.hold(false); this.words.hold(false); moonHud.set({ phase: 'play' }); }
  }
  /** Stop or play the teacher's voice. */
  toggleVoice(): void { this.lesson.toggle(); }
  setMuted(on: boolean): void { this.sound.setMuted(on); this.lesson.mute(on); this.words.mute(on); moonHud.set({ muted: on }); }
  setView(view: View): void {
    if (view === moonHud.get().view) return;
    if (view === 'eyes') this.pitch = 0.24; // a little down, so the hands are seen
    this.man.firstPerson(view === 'eyes'); moonHud.set({ view });
  }
  nextView(): void { this.setView(VIEWS[(VIEWS.indexOf(moonHud.get().view) + 1) % VIEWS.length]); }
  /** Keep walking after the last place. */
  explore(): void { moonHud.set({ phase: 'play', goal: -1 }); }
  /** Straight to the Moon, without the station. */
  skip(): void { if (moonHud.get().part === 'space' && !this.leaving) { this.leaving = 0.001; moonHud.set({ fade: TO_MOON }); } }
  /** Job 1: from anywhere, also from the opening page. */
  startJob(): void {
    if (this.leaving) return;
    if (moonHud.get().phase === 'ready') this.sound.start();
    this.keys.clear(); this.lesson.stop(); this.to = 'power'; this.leaving = 0.001; moonHud.set({ phase: 'play', goal: -1, radio: null, jump: null, fade: 'The Sun goes down behind the hills…' });
  }
  /** Job 2: into the base, from anywhere. */
  startAir(): void {
    if (this.leaving || !AIR_OPEN) return;
    if (moonHud.get().phase === 'ready') this.sound.start();
    this.keys.clear(); this.lesson.stop(); const won = moonHud.get().part === 'moon' && moonHud.get().job?.step === 'done'; // Mission 1 is just done: time to read the message
    this.to = 'air'; this.leaving = won ? -3.2 : 0.001; moonHud.set({ phase: 'play', goal: -1, radio: null, jump: null, stage: won ? STAGE : null, fade: 'Going inside the base…' }); if (won) this.sound.chime();
  }
  /** Mission 3: to the ice yard near the pole, from anywhere. */
  startIce(): void {
    if (this.leaving || !ICE_OPEN) return;
    if (moonHud.get().phase === 'ready') this.sound.start();
    this.keys.clear(); this.lesson.stop(); const won = moonHud.get().part === 'base' && moonHud.get().air?.step === 'done';
    this.to = 'ice'; this.leaving = won ? -3.2 : 0.001; moonHud.set({ phase: 'play', goal: -1, radio: null, jump: null, stage: won ? ICE_STAGE : null, fade: 'To the ice yard near the pole…' }); if (won) this.sound.chime();
  }
  /** Mission 4: into the water room, from anywhere. */
  startWater(): void {
    if (this.leaving || !WATER_OPEN) return;
    if (moonHud.get().phase === 'ready') this.sound.start();
    this.keys.clear(); this.lesson.stop(); const won = moonHud.get().part === 'moon' && moonHud.get().ice?.step === 'done';
    this.to = 'water'; this.leaving = won ? -3.2 : 0.001; moonHud.set({ phase: 'play', goal: -1, radio: null, jump: null, stage: won ? WATER_STAGE : null, fade: 'To the water room of the base…' }); if (won) this.sound.chime();
  }
  /** All four missions are done: the message goes to the Earth, and he stands outside beside our flag. */
  sendReady(): void {
    if (this.leaving) return;
    this.keys.clear(); this.to = 'flag'; this.leaving = -3.2; moonHud.set({ phase: 'play', goal: -1, radio: null, jump: null, stage: READY_STAGE, fade: 'Message sent' }); this.sound.chime();
  }
  /** the room the student is in now */
  private get hall(): Cabin | null { return this.water?.active ? this.wash : this.cabin; }
  /** the job on the ground of the Moon */
  private get yard(): PowerJob | IceJob { return this.ice?.active ? this.ice : this.job; }
  /** the job the student is in now */
  private get work(): PowerJob | AirJob | IceJob | WaterJob { return moonHud.get().part !== 'base' ? this.yard : this.water?.active ? this.water : this.air ?? this.yard; }
  /** Bindu Ma'am's words that belong to this moment: a mission begins, or it is complete. */
  private mission(): string | null {
    const j = this.work; if (this.leaving || !j.active) return null;
    return `${j instanceof AirJob ? 2 : j instanceof IceJob ? 3 : j instanceof WaterJob ? 4 : 1}-${j.step === 'done' ? 'end' : 'start'}`;
  }
  /** a wheel is in the hand: A and D turn it, the feet stand still */
  private get tied(): boolean { return !!this.ice?.active && this.ice.tied; }
  power(): void { this.work.toggle(); }
  next(): void { this.work.next(); }
  hint(): void { this.work.hint(); }
  clearCables(): void { this.job.clear(); }

  /* ---------------------------------------------------------------- input */

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase, muted } = moonHud.get(), code = e.code;
    if (!KEYS.test(code) || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((code === 'Space' || code === 'Escape' || code === 'Enter') && e.target instanceof HTMLButtonElement && phase !== 'play') return;
    e.preventDefault(); e.stopPropagation(); // the book behind must not turn its pages with the arrow keys
    if (e.repeat) return;
    this.o.onKey(code, true);
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; }
    if (code === 'KeyM') { this.setMuted(!muted); return; }
    if (phase !== 'play') return;
    this.sound.start();
    this.keys.add(code);
    if (code === 'KeyV') this.nextView();
    if (this.tied) { if (/^(Key[WS]|ArrowUp|ArrowDown)$/.test(code)) this.ice!.leave(); } else if (/^(Key[WASDV]|Arrow|Space|Shift)/.test(code)) this.work.shot = false;
    if (this.work.active && !this.leaving) {
      if (code === 'KeyQ') this.work.toggle();
      if (code === 'Enter') this.work.next();
      if (code === 'KeyX' && !this.ride) this.work.take();
    }
    if (code === 'KeyE' && (this.ride || !this.grounded || !this.work.press(this.pos)) && (this.ride || !this.work.busy)) this.board();
    if (code === 'KeyB') { if (this.words.open) this.words.toggle(); else if (moonHud.get().part !== 'base') this.toggleVoice(); } // her Moon lesson is for outside
    if (code === 'KeyF') this.waveTill = this.time + 2.6;
    if (code === 'Space' && moonHud.get().part === 'moon' && !this.ride && this.grounded && !this.winding && !this.jumping && !this.tied) this.winding = 0.001;
    if (code === 'Space' && this.stood && !this.winding && moonHud.get().part === 'space') this.winding = 0.001;
  };
  private readonly onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); this.o.onKey(e.code, false); };
  private readonly onBlur = () => { this.keys.clear(); this.drag = null; };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onDown = (e: PointerEvent) => { this.drag = { x: e.clientX, y: e.clientY }; this.sound.start(); };
  private readonly onUp = () => { this.drag = null; };
  private readonly onMove = (e: PointerEvent) => {
    if (!this.drag) return;
    this.yaw -= (e.clientX - this.drag.x) * 0.006;
    this.pitch = clamp(this.pitch + (e.clientY - this.drag.y) * 0.004, -0.9, 1.15);
    this.drag = { x: e.clientX, y: e.clientY }; this.dragged = 0; if (!this.tied) this.work.shot = false;
  };
  private readonly onWheel = (e: WheelEvent) => { this.far = clamp(this.far + Math.sign(e.deltaY) * 0.5, 3.2, 9); };
  private readonly onLost = (e: Event) => { e.preventDefault(); moonHud.set({ phase: 'broken' }); };

  private held(a: string, b: string): number { return this.keys.has(a) || this.keys.has(b) ? 1 : 0; }

  private say(line: string, once?: string): void {
    if (once) { if (this.said.has(once)) return; this.said.add(once); }
    if (!this.lesson.speaking && !this.words.speaking) this.sound.radio(); // no beeps over her voice
    this.radioOff = this.time + 8; moonHud.set({ radio: line });
  }

  /* ---------------------------------------------------------------- one frame */

  private readonly frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const { phase, part } = moonHud.get(), raw = this.last ? (now - this.last) / 1000 : 0.016;
    // inside the base a small laptop draws an even 30 pictures a second: calmer to look at than 35 to 50, and the chip stays cool
    if (part === 'base' && this.even && raw < 0.029) return;
    this.last = now;
    if (part === 'base' && !this.even && raw < 0.2) { this.pace60 = this.pace60 * 0.97 + raw * 0.03; if (this.pace60 > 0.021) this.even = true; }
    if (phase === 'paused' || phase === 'broken') return;
    this.tick(Math.min(raw, 0.05), phase === 'play');
    // the long shadows of the dark yard hardly move: every second picture is enough for them
    const still = moonHud.get().part !== 'space' && this.work.active;
    this.renderer.shadowMap.autoUpdate = !still; if (still && (this.odd = !this.odd)) this.renderer.shadowMap.needsUpdate = true;
    this.paint(Math.min(raw, 0.05), phase === 'ready');
    if (this.composer && part !== 'base') this.composer.render(); else this.renderer.render(this.scene, this.camera);
    if (this.comic && this.bloom && phase === 'ready') this.bloom.enabled = false; // the comic has no glow; the first picture had it, so that it is ready later
    gameDrawn(); this.adapt(raw);
  };

  /** The mission has started: the ink of the comic melts away, then the effect is thrown out and costs nothing. */
  private paint(dt: number, ready: boolean): void {
    const c = this.comic;
    if (!c || ready) return;
    if (this.bloom) this.bloom.enabled = true;
    c.uniforms.amount.value -= dt / 0.7;
    if (c.uniforms.amount.value <= 0) { this.composer?.removePass(c); c.dispose(); this.comic = null; }
  }
  /** No glow and no comic any more: the page (moon.css) then makes the opening black and white by itself. */
  private plain(): void {
    this.composer?.dispose(); this.bloom?.dispose(); this.comic?.dispose(); this.composer = this.bloom = this.pass = this.comic = null;
    this.o.host.dataset.plain = '';
  }

  private get scene(): THREE.Scene { const { part } = moonHud.get(); return part === 'space' ? this.space.scene : part === 'base' && this.hall ? this.hall.scene : this.moon.scene; }
  /** what is under the boots: the Moon, or the floor of the base */
  private get ground(): MoonScene | Cabin { return moonHud.get().part === 'base' && this.hall ? this.hall : this.moon; }

  /** Slow computer: fewer pixels first, then no glow. */
  private adapt(dt: number): void {
    this.slow = dt > 0.2 ? this.slow : this.slow * 0.98 + (dt > 0.036 ? 0.02 : 0);
    if (this.time < 5) this.slow = 0;
    const job = moonHud.get().part !== 'space' && this.work.active; // in the dark yard the glow costs most and is missed least
    if (this.slow < (job ? 0.45 : 0.7)) return;
    this.slow = 0;
    if (job && this.composer) this.plain();
    else if (this.ratio > 1) { this.ratio = 1; this.resize(); }
    else if (this.ratio > 0.8) { this.ratio = 0.8; this.resize(); }
    else if (this.composer) this.plain();
  }

  private tick(dt: number, playing: boolean): void {
    this.time += dt; this.dragged += dt;
    const part = moonHud.get().part;
    if (part === 'space') this.float(dt, playing); else if (this.ride) this.drive(dt, playing); else this.walk(dt, playing);
    if (this.words.tell(this.mission(), this.work.step ?? '', dt)) this.lesson.stop(); // one voice at a time
    this.lesson.update(dt); this.sound.duck(this.lesson.speaking || this.words.speaking);
    if (part === 'moon') this.watch(dt);
    this.camera3(dt, part);
    if (this.work.hit) this.jolted(part);
    if (this.shake > 0) { this.shake -= dt; const k = Math.max(0, this.shake / 0.5) ** 2, t = this.time; this.camera.position.x += Math.sin(t * 71) * 0.07 * k; this.camera.position.y += Math.sin(t * 89 + 1) * 0.06 * k; this.camera.rotateZ(Math.sin(t * 63) * 0.012 * k); }
    this.frameView(dt);
    const hud = moonHud.get();
    this.man.root.updateMatrixWorld();
    if (part === 'space') { this.man.clip.getWorldPosition(this.clipAt); this.space.update(dt, this.time, this.clipAt, this.pos, this.up, this.man.bones, hud.goal); }
    else if (part === 'base') { this.serve(dt, playing); this.hall?.update(dt, this.time, this.camera.position, !!this.air?.alarm); }
    else {
      this.moon.fill.intensity = damp(this.moon.fill.intensity, hud.view === 'front' ? 1.1 : hud.view === 'side' ? Math.max(0.45, this.moon.front) : this.moon.front, 5, dt);
      if (this.yard.active) this.moon.hemi.intensity = this.moon.soft + this.moon.fill.intensity * 0.5;
      this.moon.update(dt, this.time, this.camera.position, this.pos, this.target('moon', hud.goal)?.at ?? null);
      if (this.yard.active) this.serve(dt, playing);
      this.exhibit.update(dt, this.camera, hud.talk?.away || (this.yard.active && !hud.talk?.on) ? -1 : this.lesson.now, this.lesson.time); // her picture goes with her card
    }
    this.guide(part, hud.goal);
    if (!playing) return;
    this.arrive(part, hud.goal);
    this.sound.breathe(dt, this.effort);
    if (this.radioOff && this.time > this.radioOff) { this.radioOff = 0; moonHud.set({ radio: null }); }
    if (this.jumpShown && this.time > this.jumpShown) { this.jumpShown = 0; moonHud.set({ jump: null }); }
    // the suit: air and power go down slowly, faster with hard work
    const patch: Partial<MoonHud> = {}, oxygen = Math.max(60, Math.round(98 - this.time * 0.03 - this.steps * 0.02)), co2 = Math.round(6 + this.effort * 14), battery = Math.max(70, Math.round(96 - this.time * 0.02));
    if (oxygen !== hud.oxygen) patch.oxygen = oxygen;
    if (co2 !== hud.co2) patch.co2 = co2;
    if (battery !== hud.battery) patch.battery = battery;
    if (Object.keys(patch).length) moonHud.set(patch);
    if (this.leaving) this.travel(dt);
  }

  /** The next place, or null. */
  private target(part: MoonHud['part'], goal: number): { at: THREE.Vector3; name: string } | null {
    if (this.leaving) return null;
    if (part === 'base') return (this.water?.active ? this.water : this.air)?.place() ?? null;
    if (part === 'moon' && this.yard.active) return this.yard.place(this.pos);
    return goal < 0 ? null : part === 'space' ? SPACE_GOALS[goal] : MOON_GOALS[goal];
  }

  /** A job: the glove that carries something or reaches for it, the lamp on the helmet, and the machines. */
  private serve(dt: number, playing: boolean): void {
    const j = this.work, root = this.man.root, left = j instanceof IceJob && !!j.act?.left, g = this.grips[left ? 1 : 0], free = this.grips[left ? 0 : 1], eyes = moonHud.get().view === 'eyes';
    j.look(this.pos, !this.ride && this.grounded);
    const way = this.v1.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    if (!this.ride) {
      const to = j.act ? this.v2.copy(j.act.at) : j.carry ? root.localToWorld(j instanceof PowerJob ? this.v2.set(eyes ? -0.27 : -0.31, eyes ? 1.29 : 1.13, eyes ? 0.58 : 0.53) /* a cable: clear of the chest when he leans into a step */ : this.v2.set(-0.24, eyes ? 1.3 : 1.14, eyes ? 0.52 : 0.46)) : null;
      if (to) { if (g.k < 0.05) g.at.copy(to); else g.at.lerp(to, Math.min(1, dt * (j.act?.plug ? 26 : j.act ? 9 : 22))); }
      if (free.k) free.k = damp(free.k, 0, 9, dt); // the other hand lets go
      g.k = damp(g.k, to ? 1 : 0, 9, dt); g.rail = true; g.n.set(0, 1, 0); g.dir.copy(way);
      if (j.act?.roll) g.n.applyAxisAngle(way, j.act.roll); // the wrist turns the locking ring
    }
    if (j instanceof AirJob) { j.update(dt, g.at, this.heading, playing); return; }
    if (j instanceof WaterJob) { j.update(dt, playing); return; }
    if (j instanceof IceJob) { j.steer(this.held('KeyD', 'ArrowRight') - this.held('KeyA', 'ArrowLeft')); j.update(dt, playing); return; }
    const h = j.helmet; h.position.copy(this.pos).addScaledVector(way, 0.3); h.position.y += 1.85; h.target.position.copy(h.position).addScaledVector(way, 4); h.target.position.y -= 1.5;
    j.update(dt, g.at, this.heading);
  }

  /** Weightless: a jet gives a push, and the push stays. */
  private float(dt: number, playing: boolean): void {
    const F = this.tmp.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), push = this.want.set(0, 0, 0);
    if (playing && !this.leaving) {
      const ahead = this.held('KeyW', 'ArrowUp') - this.held('KeyS', 'ArrowDown'), side = this.held('KeyD', 'ArrowRight') - this.held('KeyA', 'ArrowLeft');
      push.set(F.x * ahead - F.z * side, this.held('Space', 'Space') - this.held('KeyC', 'KeyC'), F.z * ahead + F.x * side);
    }
    this.was.copy(this.vel);
    const S = this.space, eyes = moonHud.get().view === 'eyes';
    const deck = this.stood;
    let knock = 0, jet = false, brake = false;
    if (deck) this.stand(dt, push, deck);
    else {
      jet = push.lengthSq() > 0;
      if (jet) this.vel.addScaledVector(push.normalize(), 1.35 * dt);
      brake = playing && this.keys.has('KeyX') && this.vel.lengthSq() > 0.0004;
      if (brake) this.vel.multiplyScalar(Math.exp(-2.2 * dt));
      // a hand on a rail stops the body; a hand on a wall takes the speed out before the body arrives
      const [a, b] = this.grips;
      if (!jet && ((a.on && a.rail) || (b.on && b.rail))) this.vel.multiplyScalar(Math.exp(-2.6 * dt));
      // the arms keep the chest away from the rail
      this.grips.forEach((g, i) => { if (g.on && g.rail && !jet) this.vel.addScaledVector(g.n, clamp(0.5 - this.man.shoulder(i, this.v1).sub(g.at).dot(g.n), -0.2, 0.4) * 3 * dt); });
      for (const g of this.grips) if (g.on && !g.rail) { const into = this.vel.dot(g.n); if (into < 0) this.vel.addScaledVector(g.n, -into * Math.min(1, dt * 5)); }
      this.vel.clampLength(0, 2.6);

      // near a place to stand the boots turn to it, and hold on when they touch
      const far = S.deck(this.v1.copy(this.pos).addScaledVector(this.up, -MID), this.deck), free = this.time > this.noHold && !this.keys.has('Space');
      const down = this.vel.dot(this.deck.up), close = far < 1.4 && down < 0.4 && free ? smooth(1 - far / 1.4) : 0;
      this.up.lerp(this.v2.copy(UP).lerp(this.deck.up, close), Math.min(1, dt * 3.2)).normalize();
      if (close && far < 0.6 && down > -0.35 && down < 0.12) this.vel.addScaledVector(this.deck.up, -0.7 * dt);
      this.pos.addScaledVector(this.vel, dt);
      this.lean = damp(this.lean, clamp(this.vel.length() * 0.14, 0, 0.3) * (1 - close), 1.5 + close * 3, dt);
      if (close && far < 0.14 && this.up.dot(this.deck.up) > 0.93) {
        this.stood = { at: this.deck.at.clone(), up: this.deck.up.clone(), flat: this.deck.flat };
        this.sound.thud(0.5); this.landing = 0.5; this.vel.addScaledVector(this.deck.up, -down); this.say(LINES.stand, 'stand');
      }
    }

    // the body turns lazily to where the eye looks; standing, it turns the way it walks
    const slow = Math.hypot(this.vel.x, this.vel.z) < 0.15, to = this.stood && !eyes ? (slow ? this.heading : Math.atan2(this.vel.x, this.vel.z)) : this.yaw + Math.PI;
    const turn = Math.atan2(Math.sin(to - this.heading), Math.cos(to - this.heading)), loose = this.stood ? 0 : 1;
    this.heading += turn * Math.min(1, dt * (eyes ? 9 : this.stood ? 5 : 1.8));
    if (this.stood) this.lean = damp(this.lean, 0, 5, dt);
    const root = this.man.root, spin = this.man.spin;
    root.quaternion.setFromUnitVectors(UP, this.up).multiply(this.att.setFromAxisAngle(UP, this.heading));
    this.near = damp(this.near, loose, 4, dt);
    spin.rotation.set(this.lean + Math.sin(this.time * 0.43) * 0.07 * this.near, 0, (Math.sin(this.time * 0.31) * 0.08 - turn * 0.25) * this.near);

    // nothing goes through anything: the body stops at every surface
    const wasAt = this.v1.copy(this.pos), tug = S.hold(this.pos, this.vel);
    knock = S.block(this.pos, this.vel, this.att.copy(root.quaternion).multiply(spin.quaternion), this.man.bones, this.loose);
    if (this.stood) {
      const back = wasAt.sub(this.pos).negate();
      if (back.lengthSq() > 1e-9) { this.stood.at.add(back.addScaledVector(this.up, -back.dot(this.up))); this.pos.copy(this.stood.at).addScaledVector(this.up, MID); }
    }
    if (knock > 0.3) this.sound.thud(Math.min(0.9, knock * 0.6));
    if (tug > 0.25) { this.sound.thud(Math.min(1, tug / 2)); this.say(LINES.tug, 'tug'); }
    if (!this.stood && !jet && this.vel.length() > 0.7 && this.time > 9) this.say(LINES.drift, 'drift');
    this.sound.jet(jet || brake ? 1 : 0);
    const speed = this.vel.length();
    this.effort = damp(this.effort, jet || (this.stood && speed > 0.2) ? 0.3 : 0.05, 0.8, dt);
    root.position.copy(this.pos).addScaledVector(this.up, -MID);
    this.feel(dt, playing);
    this.landing = damp(this.landing, 0, 4.5, dt);
    this.crouch = this.winding ? Math.min(1, this.winding / 0.2) * 0.8 : this.stood ? this.landing : 0;
    const walk = this.stood && speed > 0.08 ? clamp(speed / 0.7, 0.3, 1) : 0;
    this.tread += (speed * dt) / (0.46 * Math.max(0.4, walk)) * (walk ? 1 : 0);
    if (walk && Math.floor(this.tread) !== Math.floor(this.tread - (speed * dt) / (0.46 * Math.max(0.4, walk)))) this.sound.thud(0.2);
    const goal = moonHud.get().goal, g = goal >= 0 ? SPACE_GOALS[goal].at : null;
    this.man.pose({
      step: this.tread, walk, way: this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading) < -0.1 ? -1 : 1, long: false, air: 0, rise: 0, crouch: this.crouch, tip: 0,
      float: this.stood ? 0 : 1, stood: !!this.stood, eyes, time: this.time, salute: 0, ...this.gesture(dt, g), grips: this.grips, clear: this.clearHand,
    }, dt);
    this.man.trace();
    // arms and legs have moved: once more, now with the body as it is drawn
    this.grips.forEach((h, i) => { if (!h.on && S.touch(this.man.bones, i, this.v2)) this.man.fold(i, this.v2); });
    if (!this.stood) { const at = this.v2.copy(this.pos); S.block(this.pos, this.vel, this.att, this.man.bones, this.bare); if (at.sub(this.pos).lengthSq() > 1e-8) { root.position.sub(at); this.man.trace(); } }
    const sunk = this.stood ? S.sunk(this.man.bones) : 0;
    if (sunk > 0) { root.position.addScaledVector(this.up, sunk); this.man.trace(); }
    if (moonHud.get().stood !== !!this.stood) moonHud.set({ stood: !!this.stood });
  }

  /** how high each boot stands on a cable */
  private readonly over = [0, 0];
  private readonly feet = [new THREE.Vector3(), new THREE.Vector3()];

  /** a hand that holds on touches the wall, and boots stand on the floor: these do not push the body away */
  private readonly loose = (b: Bone) => (b.hand >= 0 && this.grips[b.hand].k > 0.02) || (b.foot && !!this.stood);

  private readonly bare = (b: Bone) => b.hand >= 0;

  private readonly clearHand = (p: THREE.Vector3) => { this.space.solids.push(p, 0.09); };

  private readonly clearIn = (p: THREE.Vector3) => { this.hall?.solids.push(p, 0.1); };

  /** Boots on the station. They hold by themselves; Space pushes off. */
  private stand(dt: number, push: THREE.Vector3, deck: Deck): void {
    const v = this.vel, n = deck.up;
    push.y = 0; push.addScaledVector(n, -push.dot(n));
    if (push.lengthSq() > 0.0001) push.normalize().multiplyScalar(0.8);
    v.addScaledVector(n, -v.dot(n));
    const gap = this.v1.copy(push).sub(v), len = gap.length();
    if (len > 0) v.addScaledVector(gap, Math.min(1, (3 * dt) / len));
    if (this.winding) {
      this.winding += dt;
      if (this.winding > 0.24) { this.winding = 0; this.stood = null; this.noHold = this.time + 1.2; v.addScaledVector(n, 0.8); this.sound.thud(0.4); return; }
    }
    this.v2.copy(deck.at); deck.at.addScaledVector(v, dt);
    const flat = deck.flat, far = this.space.deck(deck.at, this.deck);
    if (far > 0.4) {
      if (flat) { this.stood = null; this.noHold = this.time + 0.6; return; } // over the edge: floating again
      deck.at.copy(this.v2); v.set(0, 0, 0); // the side of a module: too steep to go on
    } else {
      const step = this.v1.copy(this.deck.at).sub(deck.at); deck.at.addScaledVector(step, Math.min(1, dt * 14));
      deck.up.copy(this.deck.up); deck.flat = this.deck.flat;
    }
    this.up.lerp(deck.up, Math.min(1, dt * 9)).normalize();
    this.pos.copy(deck.at).addScaledVector(this.up, MID);
  }

  /** Gloves that find a rail or a wall: they reach for it, hold it, and let go when it is too far away. */
  private feel(dt: number, playing: boolean): void {
    const S = this.space.solids, root = this.man.root, busy = this.waveTill > this.time, facing = this.v2.set(0, 0, 1).applyQuaternion(root.quaternion);
    root.updateMatrixWorld(true);
    this.grips.forEach((g, i) => {
      const from = this.man.shoulder(i, this.v1), hit = this.hit;
      g.wait -= dt;
      const reach = this.tmp.copy(g.at).sub(from), out = this.want.set(i ? 1 : -1, 0, 0).applyQuaternion(root.quaternion);
      if (g.on && (reach.length() > 0.74 || reach.dot(facing) < -0.12 || reach.dot(out) < -0.3 || (busy && !i))) { g.on = false; g.wait = 0.35; }
      if (!g.on && g.wait <= 0 && playing && !(busy && !i)) {
        // look a little ahead: in front of the shoulder and the way the body moves
        const probe = this.tmp.copy(from).addScaledVector(facing, 0.3).addScaledVector(out, 0.06).addScaledVector(this.vel, 0.32);
        const rail = S.near(probe, hit, true) < 0.5;
        if (!rail) S.near(probe, hit);
        const to = this.want.copy(hit.at).sub(from), far = to.length();
        if (far < (rail ? 0.66 : 0.6) && to.dot(facing) > 0.08 && hit.n.dot(facing) < 0.35) {
          g.on = true; g.rail = rail; g.at.copy(hit.at);
          // the palm meets the near side of the bar
          if (rail) { g.at.addScaledVector(hit.n, -0.036); g.n.copy(from).sub(g.at); g.n.addScaledVector(hit.along, -g.n.dot(hit.along)).normalize(); g.at.addScaledVector(g.n, 0.036); g.dir.crossVectors(hit.along, g.n).normalize(); if (g.dir.dot(this.up) < 0) g.dir.negate(); }
          else { g.n.copy(hit.n); g.dir.copy(this.up).addScaledVector(facing, 0.6); g.dir.addScaledVector(g.n, -g.dir.dot(g.n)).normalize(); }
          if (rail) { this.sound.grip(); this.say(LINES.rail, 'rail'); }
        }
      }
      g.k = clamp(g.k + (g.on ? dt * 3.6 : -dt * 3), 0, 1);
    });
  }

  /** What the body does by itself: arms and legs that lag behind a push, a wave, a look at the next place. */
  private gesture(dt: number, goal: THREE.Vector3 | null): { pull: THREE.Vector3; wave: number; glance: number } {
    const a = this.v1.copy(this.vel).sub(this.was).divideScalar(Math.max(dt, 0.004)), k = 1 - Math.exp(-12 * dt);
    this.pull.lerp(a.clampLength(0, 40), k);
    let glance = 0;
    if (goal) { const to = Math.atan2(goal.x - this.pos.x, goal.z - this.pos.z) - this.heading; glance = clamp(Math.atan2(Math.sin(to), Math.cos(to)), -0.6, 0.6); }
    return { pull: this.pull, wave: this.waveTill > this.time ? 1 : 0, glance };
  }

  /** The fuse has gone: the view shakes, and the astronaut jumps one step back from the machines. Startled, not hurt. */
  private jolted(part: MoonHud['part']): void {
    this.job.hit = false;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.shake = 0.5;
    if (part !== 'moon' || this.ride || !this.grounded || Math.abs(this.pos.z - YARD.z) > 6 || Math.abs(this.pos.x - YARD.x) > 12) return;
    this.vel.z = 1.35; this.give = 4;
  }

  /** On the Moon: weak grip, so slow to start and slow to stop. Walking goes heel to toe; Shift = long slow hops. */
  private walk(dt: number, playing: boolean): void {
    const job = this.work, inside = moonHud.get().part === 'base';
    if (job.act || this.leaving) playing = false; // the hand is busy at a socket
    const M = this.ground, v = this.vel, p = this.pos;
    this.was.copy(v);
    const F = this.tmp.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    let ahead = 0, side = 0;
    if (playing) { ahead = this.held('KeyW', 'ArrowUp') - this.held('KeyS', 'ArrowDown'); side = this.held('KeyD', 'ArrowRight') - this.held('KeyA', 'ArrowLeft'); }
    const move = this.want.set(F.x * ahead - F.z * side, 0, F.z * ahead + F.x * side);
    const moving = move.lengthSq() > 0, lope = !inside && this.held('ShiftLeft', 'ShiftRight') === 1, top = lope ? 2.8 : 1.15;
    if (moving) move.normalize();

    const watch = job instanceof WaterJob ? job.watch : null; // the pump runs: he steps back and looks at the machine
    const spot = job.act?.stand ?? watch;
    if (this.grounded && spot) {
      // a step up to the socket, so that the hand can reach it
      const dx = spot.x - p.x, dz = spot.z - p.z, d = Math.hypot(dx, dz), go = d > 0.03 ? Math.min(1.6, d * 7) / d : 0;
      v.x = damp(v.x, dx * go, 14, dt); v.z = damp(v.z, dz * go, 14, dt);
    } else if (this.grounded) {
      const gx = (moving ? move.x * top : 0) - v.x, gz = (moving ? move.z * top : 0) - v.z, gap = Math.hypot(gx, gz), can = (moving ? 2.8 : 2.1) * dt;
      if (gap > 0) { const k = Math.min(1, can / gap); v.x += gx * k; v.z += gz * k; }
    } else if (moving) {
      v.x += move.x * 0.22 * dt; v.z += move.z * 0.22 * dt; // in the air there is nothing to push against
    }

    // the jump: knees bend, then push
    if (this.winding) {
      this.winding += dt;
      if (this.winding > LEAP) {
        this.winding = 0; this.grounded = false; v.y = PUSH; this.hop = 0;
        this.jumping = { from: p.y, peak: p.y, t: 0 };
        this.moon.kick(p, 34, 0.75, v.x, v.z); this.sound.thud(0.6);
      }
    } else if (this.grounded && lope && moving && this.time > this.restTill && Math.hypot(v.x, v.z) > 0.45) {
      this.grounded = false; v.y = 0.84; this.hop = 0.001; this.hopTime = (2 * v.y) / MOON_G;
    }

    if (!this.grounded) { v.y -= MOON_G * dt; p.y += v.y * dt; }
    p.x += v.x * dt; p.z += v.z * dt;
    if (M.collide(p, v)) this.sound.thud(0.5);
    if (inside && !job.act) this.hall?.settle(p, this.heading, !!this.air?.load, dt);
    const floor = M.height(p.x, p.z);
    if (this.jumping) { this.jumping.t += dt; this.jumping.peak = Math.max(this.jumping.peak, p.y); }
    if (this.hop) this.hop += dt;
    if (!this.grounded && p.y <= floor && v.y <= 0) this.land(floor, -v.y);
    else if (this.grounded) { if (p.y - floor > 0.22) this.grounded = false; else { p.y = floor; v.y = 0; } }
    else if (p.y < floor) p.y = floor;

    this.give += (-70 * this.landing - 9.5 * this.give) * dt; this.landing += this.give * dt;
    // the knees bend, the arms go back; then legs and arms push up together
    const w = this.winding, press = smooth((w - BEND) / (LEAP - BEND));
    this.crouch = w ? smooth(w / (BEND * 0.85)) * (1 - press) : Math.max(0, this.landing);
    const speed = Math.hypot(v.x, v.z), gait = this.grounded && !lope && !w;
    if (gait && speed > 0.12) {
      const was = Math.floor(this.tread);
      this.tread += ((v.x * Math.sin(this.heading) + v.z * Math.cos(this.heading) < -0.2 ? -1 : 1) * speed * dt) / STEP;
      if (Math.floor(this.tread) !== was) this.heel(Math.floor(this.tread));
    }
    // the body turns the way it walks; seen from the eyes, it turns with the eyes
    const eyes = moonHud.get().view === 'eyes', to = eyes ? this.yaw + Math.PI : Math.atan2(v.x, v.z);
    if (eyes || (moving && speed > 0.3)) this.heading += Math.atan2(Math.sin(to - this.heading), Math.cos(to - this.heading)) * Math.min(1, dt * (eyes ? 9 : 6));
    if (job.act && spot && eyes) this.yaw -= Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * Math.min(1, dt * 6);
    if (job.act) { const q = job.act.at, a = (spot ? Math.PI : Math.atan2(q.x - p.x, q.z - p.z)) - this.heading; this.heading += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 9); }
    if (watch && !job.act) {
      // a long way to the side: he walks there. Else he steps back with his eyes on the machine
      const dx = watch.x - p.x, dz = watch.z - p.z, f = (job as WaterJob).view.focus, a = (Math.abs(dx) > 0.6 && Math.abs(dx) > Math.abs(dz) ? Math.atan2(dx, dz) : Math.atan2(f.x - p.x, f.z - p.z)) - this.heading;
      if (!eyes) this.heading += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 6);
    }
    if ((this.ice?.active || this.job.active) && !inside && !job.act) this.moon.settle(p, v, this.heading); // after the turn: the backpack has moved with it
    if (this.job.active && !inside && !job.act) this.job.aside(p, this.heading, dt);
    this.tip = damp(this.tip, clamp((speed - this.pace) / Math.max(dt, 0.001) * 0.055, -0.14, 0.14), 4, dt);
    this.pace = speed;
    this.effort = damp(this.effort, clamp(speed / 3.3 + (this.jumping ? 0.4 : 0), 0, 1), 0.7, dt);
    const stride = this.hop ? Math.min(1, this.hop / this.hopTime) : 0;
    this.man.root.position.copy(p);
    this.man.root.rotation.set(0, this.heading, 0);
    this.man.spin.rotation.set(0, 0, 0);
    // standing still beside the flag: a salute, once by itself and then with F
    const flagAt = inside ? 99 : Math.hypot(p.x - FLAG.x, p.z - FLAG.z), hud = moonHud.get(), next = this.target(hud.part, hud.goal)?.at ?? null;
    this.still = speed < 0.12 && this.grounded ? this.still + dt : 0;
    if (flagAt < 3.6 && this.still > 0.7 && !this.said.has('salute')) { this.said.add('salute'); this.waveTill = this.time + 3.2; }
    const greets = this.waveTill > this.time, salute = greets && flagAt < 3.6 ? 1 : 0;
    if (salute && !eyes) this.heading += Math.atan2(Math.sin(Math.atan2(FLAG.x + 0.5 - p.x, FLAG.z - p.z) - this.heading), Math.cos(Math.atan2(FLAG.x + 0.5 - p.x, FLAG.z - p.z) - this.heading)) * Math.min(1, dt * 3);
    const way = v.x * Math.sin(this.heading) + v.z * Math.cos(this.heading) < -0.2 ? -1 : 1;
    // cables on the ground: the boot steps on them
    this.over.forEach((was, i) => { if (inside) { this.over[i] = 0; return; } const at = this.man.ankle(i, this.v1), next = this.v2.copy(at).multiplyScalar(2).sub(this.feet[i]); this.feet[i].copy(at); /* and where it will be in the next picture */ const to = Math.max(0, Math.max(this.job.over(at, this.heading), this.job.over(next, this.heading)) - Math.max(0, p.y - floor)); this.over[i] = to > was ? to : damp(was, to, 10, dt); });
    this.man.pose({ step: gait ? this.tread : this.steps + stride, gait, over: this.over, ...(this.job.active && !inside ? { room: this.job.room(p, this.heading) } : {}), wind: w ? (press > 0 ? -press : smooth(w / BEND)) : 0,
      walk: speed > 0.12 && !this.jumping && !w ? clamp(speed / 0.95, 0.1, 1) : 0, way, long: lope, air: this.jumping ? 1 : 0, rise: v.y / PUSH, crouch: this.crouch, tip: this.tip * way, float: 0, eyes, time: this.time, salute, ...this.gesture(dt, next), ...(job.active ? { grips: this.grips } : {}), ...(inside ? { clear: this.clearIn } : this.ice?.active ? { clear: this.moon.clear } : {}) }, dt);
    if (flagAt < 5) this.say(LINES.flag, 'flag');
    const near = !this.leaving && !inside && Math.hypot(p.x - this.buggy.pos.x, p.z - this.buggy.pos.z) < 2.9;
    if (near !== hud.near) moonHud.set({ near });
  }

  /** For a walker the parked buggy is solid. */
  private park(): void { const b = this.buggy; Object.assign(this.moon.parked, { x: b.pos.x, z: b.pos.z, r: 0, hx: 0.96, hz: 1.55, turn: b.heading }); MOON_GOALS[2].at.set(b.pos.x, 0, b.pos.z); }

  /** E: a slow Moon hop into the seat, or out of it. */
  private board(): void {
    const b = this.buggy, root = this.man.root, p = this.pos;
    if (moonHud.get().part !== 'moon' || this.leaving) return;
    if (!this.ride) {
      if (!this.grounded && !this.hop) return;
      if (this.jumping || this.winding || Math.hypot(p.x - b.pos.x, p.z - b.pos.z) > 2.9) return;
      this.ride = { k: 0, on: true, from: p.clone(), turn: root.quaternion.clone(), to: p.clone() };
      this.moon.parked.r = -9; this.moon.parked.hx = undefined; this.hop = 0; this.vel.set(0, 0, 0); this.waveTill = 0;
      return;
    }
    if (!this.ride.on || this.ride.k < 1 || Math.abs(b.speed) > 0.6) return;
    // off to the side that is free
    for (const [x, z] of [[1.75, -0.3], [-1.75, -0.3], [0, -2.5], [0, 2.6]]) {
      const to = b.at(x, 0, z, this.v1), tx = to.x, tz = to.z;
      this.moon.collide(to, this.v2.set(0, 0, 0));
      if (Math.hypot(to.x - tx, to.z - tz) > 0.12) continue;
      // he lands upright and looks the way the buggy points (not the way he looked when he got on)
      Object.assign(this.ride, { on: false, to: new THREE.Vector3(tx, this.moon.height(tx, tz), tz), turn: new THREE.Quaternion().setFromAxisAngle(UP, b.heading) });
      b.vel.set(0, 0, 0); this.sound.motor(-1);
      return;
    }
  }

  private drive(dt: number, playing: boolean): void {
    const r = this.ride!, b = this.buggy, eyes = moonHud.get().view === 'eyes', root = this.man.root, was = b.heading;
    r.k = clamp(r.k + (r.on ? dt : -dt) / 1.15, 0, 1);
    const seated = r.k >= 1, can = playing && seated && r.on, go = can ? this.held('KeyW', 'ArrowUp') - this.held('KeyS', 'ArrowDown') : 0, turn = can ? this.held('KeyA', 'ArrowLeft') - this.held('KeyD', 'ArrowRight') : 0;
    this.was.copy(b.vel);
    const knock = b.drive(dt, go, turn, !seated || (can && this.keys.has('Space')));
    if (knock > 0.35) this.sound.thud(Math.min(1, knock * 0.5));
    this.yaw += b.heading - was; // the eye turns with the buggy
    const fast = Math.min(1, Math.abs(b.speed) / 4.4);
    if (seated) this.sound.motor(fast);
    const sit = smooth((r.k - 0.45) / 0.5), seat = b.seat(this.v1);
    if (seated) { root.position.copy(seat); root.quaternion.copy(b.root.quaternion); }
    else {
      const end = r.on ? r.from : r.to, k = smooth(r.k);
      root.position.lerpVectors(end, seat, k); root.position.y += Math.sin(Math.PI * k) * 0.75;
      root.quaternion.copy(r.turn).slerp(b.root.quaternion, smooth(r.k * 1.25));
    }
    this.man.spin.rotation.set(0, 0, 0);
    this.pos.copy(root.position); this.vel.copy(b.vel);
    this.grips.forEach((g, i) => {
      b.hold(i, g.at, g.n, g.dir); g.rail = true;
      g.k = damp(g.k, r.k > 0.85 && !(this.waveTill > this.time && !i) ? 1 : 0, 6, dt);
    });
    this.effort = damp(this.effort, seated ? 0.08 + fast * 0.15 : 0.3, 0.7, dt);
    this.heading = b.heading;
    const glance = clamp(Math.atan2(Math.sin(this.yaw + Math.PI - b.heading), Math.cos(this.yaw + Math.PI - b.heading)), -0.7, 0.7) * 0.5 + turn * 0.25;
    this.man.pose({ step: 0, walk: 0, way: 1, long: false, air: seated ? 0 : Math.sin(Math.PI * r.k) * 0.8, rise: 0, crouch: 0, tip: 0, float: 0, eyes, time: this.time, sit, salute: 0, ...this.gesture(dt, null), glance, grips: this.grips }, dt);
    const hud = moonHud.get(), slow = Math.abs(b.speed) < 0.6;
    if (hud.ride !== r.on || hud.near !== slow) moonHud.set({ ride: r.on, near: slow });
    if (r.on && seated && hud.goal === 2) { this.sound.chime(); this.say(LINES.ride); moonHud.set({ goal: 3 }); }
    if (!r.on && r.k <= 0) {
      this.pos.copy(r.to); this.vel.set(0, 0, 0); this.grounded = true; this.jumping = null; this.hop = this.winding = 0; this.give = 5; this.camY = this.pos.y;
      this.grips.forEach((g) => { g.k = 0; }); this.sound.thud(0.5); this.moon.kick(this.pos, 24, 0.5); this.ride = null; this.park();
    }
  }

  /** Walking: a heel comes down in front of the body. It leaves its print exactly there. */
  private heel(n: number): void {
    const p = this.pos, s = ((n % 2) + 2) % 2 ? 1 : -1, sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const x = p.x + cos * s * 0.14 + sin * (HEEL + 0.05), z = p.z - sin * s * 0.14 + cos * (HEEL + 0.05);
    this.steps += 1; this.sound.thud(0.24);
    if (moonHud.get().part === 'base') return; // a clean floor
    this.moon.print(x, z, this.heading); this.moon.kick(this.tmp.set(x, this.moon.height(x, z), z), 6, 0.24, this.vel.x, this.vel.z);
  }

  private land(floor: number, speed: number): void {
    const p = this.pos, v = this.vel;
    p.y = floor; v.y = 0; this.grounded = true;
    const hard = clamp(speed / PUSH, 0, 1);
    if (this.jumping) {
      const j = this.jumping;
      this.jumping = null; this.give = 13 * hard; this.jumpShown = this.time + 7;
      this.moon.kick(p, 70, 0.9 * hard, v.x, v.z); this.sound.thud(1);
      moonHud.set({ jump: { height: j.peak - j.from, seconds: j.t, earth: (PUSH * PUSH) / (2 * EARTH_G) } });
      if (moonHud.get().goal === 1 && Math.hypot(p.x - MOON_GOALS[1].at.x, p.z - MOON_GOALS[1].at.z) < 4) { this.sound.chime(); this.say(`${LINES.high} ${LINES.buggy}`); moonHud.set({ goal: 2 }); }
      // both boots
      for (const s of [-1, 1]) this.moon.print(p.x + Math.cos(this.heading) * s * 0.15, p.z - Math.sin(this.heading) * s * 0.15, this.heading);
    } else if (this.hop) {
      this.steps += 1;
      const s = this.steps % 2 ? 1 : -1, x = p.x + Math.cos(this.heading) * s * 0.15, z = p.z - Math.sin(this.heading) * s * 0.15;
      this.moon.print(x, z, this.heading);
      this.moon.kick(this.tmp.set(x, floor, z), 9, 0.28 + hard * 0.3, v.x, v.z);
      this.sound.thud(0.22 + hard * 0.4); this.give = 3.5 + hard * 5; this.restTill = this.time + 0.11;
    }
    this.hop = 0;
  }

  private arrive(part: MoonHud['part'], goal: number): void {
    if (goal < 0 || this.leaving) return;
    if (part === 'space') {
      if (this.pos.distanceTo(SPACE_GOALS[goal].at) > 1.25) return;
      this.sound.chime();
      if (goal === 0) { this.say(LINES.antenna); moonHud.set({ goal: 1 }); }
      else if (goal === 1) { this.say(LINES.back); moonHud.set({ goal: 2 }); }
      else { this.leaving = 0.001; moonHud.set({ fade: TO_MOON, goal: -1 }); }
      return;
    }
    const q = MOON_GOALS[goal].at, d = Math.hypot(this.pos.x - q.x, this.pos.z - q.z);
    if (goal === 0 && d < 1.3) { this.sound.chime(); this.say(LINES.jump); moonHud.set({ goal: 1 }); }
    if (goal === 3 && d < (this.ride ? 3.4 : 1.8) && this.grounded) { this.sound.chime(); this.say(LINES.done); this.keys.clear(); moonHud.set({ goal: -1, phase: 'done' }); }
  }

  /** Dark, change, light: from the station to the ground of the Moon. */
  private travel(dt: number): void {
    const was = this.leaving;
    this.leaving += dt;
    if (was < 1.4 && this.leaving >= 1.4) {
      const go = this.to;
      if (go === 'air' && !this.cabin) { this.cabin = new BaseRoom(this.renderer, this.o.low); this.air = new AirJob(this.cabin, this.sound); }
      if (go === 'water' && !this.wash) { this.wash = new WaterRoom(this.renderer, this.o.low); this.water = new WaterJob(this.wash, this.sound); }
      if (go !== 'water') this.water?.end();
      if (go === 'water' || go === 'flag') this.job.end();
      if (go !== 'air') this.air?.end();
      if (go !== 'ice') this.ice?.end(); else { this.job.end(); this.ice ??= new IceJob(this.moon, this.sound); }
      const to: Cabin | null = go === 'air' ? this.cabin : go === 'water' ? this.wash : null, scene = to ? to.scene : this.moon.scene;
      scene.add(this.man.root); this.man.visor.envMap = (to ? to.env : this.envs[1]).texture;
      if (this.pass) this.pass.scene = scene;
      this.keys.clear(); this.sound.jet(0); this.sound.motor(-1);
      const at = to ? (go === 'water' ? DOOR : DOORSTEP) : go === 'flag' ? this.tmp.set(FLAG.x - 1.1, 0, FLAG.z + 2.9) : go === 'power' ? this.tmp.set(YARD.x + 0.6, 0, YARD.z + 8.4) : go === 'ice' ? this.tmp.set(ICE.x - 0.6, 0, ICE.z + 6.2) : SPAWN;
      this.pos.set(at.x, to ? 0 : this.moon.height(at.x, at.z), at.z); this.vel.set(0, 0, 0);
      this.ride = null; this.grounded = true; this.jumping = null; this.hop = this.crouch = 0; this.gaze = null;
      this.stood = null; this.winding = this.landing = this.give = this.waveTill = this.tread = 0; this.pull.set(0, 0, 0); this.grips.forEach((g) => { g.k = 0; g.on = false; }); this.up.copy(UP); this.camera.up.copy(UP); this.dodge = this.dodgeTo = 0;
      this.heading = Math.PI; this.yaw = 0.12; this.pitch = 0.1; this.far = 5; this.camY = this.pos.y;
      this.eye.set(1, this.pos.y + 2.1, this.pos.z + 6); this.look.set(0, this.pos.y + 1.4, this.pos.z);
      moonHud.set({ part: to ? 'base' : 'moon', goal: go ? -1 : 0, home: go === 'flag', fade: null, radio: null, ride: false, near: false, stood: false, jump: null });
      if (to) { this.even = false; this.pace60 = 0.016; if (this.ratio > 1) { this.ratio = 1; this.resize(); } this.far = 4; this.pitch = 0.16; (go === 'water' ? this.water! : this.air!).begin(); this.sound.radio(); }
      if (go === 'flag') { this.buggy.put(FLAG.x + 5, FLAG.z + 1.5, 1.1); this.park(); this.moon.dusk(false); this.moon.wake(1); this.said.delete('salute'); this.said.add('flag'); }
      if (go === 'power') { this.buggy.put(YARD.x + 8, YARD.z + 6.2, 1.1); this.park(); this.moon.dusk(true); this.job.begin(); this.sound.radio(); }
      if (go === 'ice') { this.buggy.put(ICE.x + 8.5, ICE.z + 5.5, 1.1); this.park(); this.moon.pole(); this.moon.wake(1); this.ice!.begin(); this.sound.radio(); }
    }
    if (this.leaving >= 2.4) { this.leaving = 0; if (moonHud.get().stage) moonHud.set({ stage: null }); if (this.to) { if (this.to === 'flag') this.say(LINES.ready); this.to = null; } else { this.lesson.begin(); this.say(LINES.moon); } }
  }

  /** She speaks about the Earth or the sky: the eye turns there slowly, then back. Only while the astronaut stands still and the mouse is free. */
  private watch(dt: number): void {
    const part = this.lesson.now, t = this.lesson.time, up = this.lesson.speaking && ((part === 0 && t > 7 && t < 12.5) || (part === 1 && t > 0.4 && t < 6));
    const busy = this.dragged < 2 || this.keys.size > 0 || !!this.jumping || !!this.winding || Math.hypot(this.vel.x, this.vel.z) > 0.4;
    if (busy) { this.gaze = null; return; }
    if (up && !this.gaze) this.gaze = { yaw: this.yaw, pitch: this.pitch };
    if (!this.gaze) return;
    const yaw = up ? EARTH_YAW - (moonHud.get().view === 'eyes' ? 0 : 0.27) - ROUND[moonHud.get().view] : this.gaze.yaw, pitch = up ? (part ? -0.34 : -0.16) : this.gaze.pitch, k = 1 - Math.exp(-1.5 * dt);
    const turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += turn * k; this.pitch += (pitch - this.pitch) * k;
    if (!up && Math.abs(turn) < 0.01 && Math.abs(pitch - this.pitch) < 0.01) this.gaze = null;
  }

  /** The eye: behind the astronaut, or inside the helmet. */
  private camera3(dt: number, part: MoonHud['part']): void {
    const { view, phase } = moonHud.get(), eyes = view === 'eyes';
    const job = this.work;
    const watch = job instanceof WaterJob ? job.watch : null, shot = job.shot && !(watch && eyes); // from his own eyes the student simply looks at the machine
    if (shot !== this.filming) { this.filming = shot; this.man.firstPerson(eyes && !this.filming); }
    if (watch) {
      // afterwards the eye is behind him again, or his own eyes look at the machine
      const f = (job as WaterJob).view.focus, to = (eyes ? Math.atan2(this.pos.x - f.x, this.pos.z - f.z) : 0) - this.yaw;
      this.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * Math.min(1, dt * 3); this.pitch = damp(this.pitch, eyes ? Math.atan2(1.74 - f.y, Math.hypot(this.pos.x - f.x, this.pos.z - f.z)) : 0.1, 3, dt);
    }
    if (this.filming) {
      this.eye.lerp(job.view.eye, 1 - Math.exp(-2.6 * dt)); this.look.lerp(job.view.look, 1 - Math.exp(-3.2 * dt)); this.camY = this.pos.y;
      if (Math.abs(this.camera.fov - 52) > 0.1) { this.camera.fov = damp(this.camera.fov, 52, 8, dt); this.camera.updateProjectionMatrix(); }
      this.camera.position.copy(this.eye); this.camera.up.copy(UP); this.camera.lookAt(this.look); return;
    }
    if (part !== 'space') {
      // the eye follows a walker, but lags behind a jumper, so the jump is seen
      this.camY = damp(this.camY, this.pos.y, this.jumping ? 1.4 : 5, dt);
      const speed = Math.hypot(this.vel.x, this.vel.z);
      if ((!eyes || this.ride) && this.dragged > 2.5 && speed > 0.6 && !this.held('KeyS', 'ArrowDown')) {
        const turn = Math.atan2(Math.sin(this.heading + Math.PI - this.yaw), Math.cos(this.heading + Math.PI - this.yaw));
        this.yaw += turn * Math.min(1, dt * 0.55);
      }
    }
    // while a plug goes in, the eye comes a little nearer and looks at the socket from the side of that arm
    this.lens = damp(this.lens, !eyes && job.act?.plug ? 1 : 0, job.act?.plug ? 4.5 : 2.4, dt);
    const side = this.yaw + ROUND[view], over = clamp(Math.atan2(Math.sin(1.12 - side), Math.cos(1.12 - side)), -1.15, 1.15) * this.lens;
    const round = side + (eyes ? 0 : this.dodge * (1 - this.lens * 0.6) + over), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), f = this.tmp.set(-Math.sin(round) * cp, -sp, -Math.cos(round) * cp);
    const fov = eyes ? 72 : 52;
    if (Math.abs(this.camera.fov - fov) > 0.1) { this.camera.fov = damp(this.camera.fov, fov, 8, dt); this.camera.updateProjectionMatrix(); }
    if (eyes) {
      // the eyes ride on the body: they dip with the knees and bob with each step
      this.man.root.updateMatrixWorld();
      this.man.eye(this.camera.position); this.camera.up.copy(part === 'space' ? this.up : UP);
      this.camera.lookAt(this.want.copy(this.camera.position).add(f));
      this.eye.copy(this.camera.position); this.look.copy(this.want);
      return;
    }
    // before the start, a slow turn round the astronaut
    if (phase === 'ready') this.yaw = 0.34 + Math.sin(this.time * 0.18) * 0.5;
    const aim = this.want.set(this.pos.x, part === 'space' ? this.pos.y + 0.25 : this.camY + 1.35 + (this.pos.y - this.camY) * 0.55, this.pos.z);
    if (job.act?.plug) this.lensAt.copy(job.act.at);
    if (this.lens > 0.01) aim.lerp(this.lensAt, this.lens * 0.7);
    this.look.x = damp(this.look.x, aim.x, 9, dt); this.look.y = damp(this.look.y, aim.y, 9, dt); this.look.z = damp(this.look.z, aim.z, 9, dt);
    const goal = this.tmp.multiplyScalar(-this.far * (1 - 0.5 * this.lens) - (this.ride ? 1.9 : 0)).add(aim);
    goal.y += 0.35;
    if (part !== 'space') goal.y = Math.max(goal.y, this.ground.height(goal.x, goal.z) + 0.45);
    this.eye.x = damp(this.eye.x, goal.x, 5, dt); this.eye.y = damp(this.eye.y, goal.y, 5, dt); this.eye.z = damp(this.eye.z, goal.z, 5, dt);
    this.camera.position.copy(this.eye); this.camera.up.copy(UP);
    this.outside(dt);
    this.camera.lookAt(this.look);
  }

  /** How far the eye can go from here before it meets a wall. */
  private room(from: THREE.Vector3, way: THREE.Vector3, len: number): number {
    for (let t = 0.5; t < len; t += 0.18) if (this.walls.near(this.v2.copy(from).addScaledVector(way, t), this.hit) < 0.16) return t - 0.18;
    return len;
  }

  private get walls() { return moonHud.get().part === 'space' ? this.space.solids : this.ground.solids; }

  /** The eye stays outside the station and the machines too: it comes nearer when a wall is between it and the astronaut. */
  private outside(dt: number): void {
    const from = this.look, way = this.v1;
    // a wall in the way: is there room a little to one side? The smallest step that is enough wins
    if ((this.seek -= dt) < 0) {
      this.seek = 0.2;
      const round = this.yaw + ROUND[moonHud.get().view], cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), enough = Math.min(this.far, 4), moon = moonHud.get().part === 'moon', full = this.far + (this.ride ? 1.9 : 0);
      let best = -1;
      for (const a of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75]) {
        const room = Math.min(enough, this.room(from, way.set(Math.sin(round + a) * cp, sp, Math.cos(round + a) * cp), enough)) - Math.abs(a) * 0.02 - Math.abs(a - this.dodgeTo) * 0.1
          - (moon && this.moon.veiled(from, this.v2.copy(from).addScaledVector(way.set(Math.sin(round + a) * cp, sp, Math.cos(round + a) * cp), full).setY(from.y + sp * full + 0.35)) ? 2.5 : 0); // never behind our flag, if there is room beside it
        if (room > best + 0.3) { best = room; this.dodgeTo = a; }
        if (best > enough - 0.3) break;
      }
    }
    this.dodge = damp(this.dodge, this.dodgeTo, 2.2, dt);
    const len = way.copy(this.eye).sub(from).length();
    way.divideScalar(len || 1);
    const free = Math.max(0.9, this.room(from, way, len));
    this.roomy = free < this.roomy ? damp(this.roomy, free, 14, dt) : damp(this.roomy, free, 2.5, dt);
    this.camera.position.copy(from).addScaledVector(way, Math.min(len, this.roomy));
    this.walls.push(this.camera.position, 0.16);
    if (moonHud.get().part === 'moon') this.moon.offCloth(this.camera.position, 0.2);
  }

  private frameView(dt: number): void {
    const w = this.o.host.clientWidth, h = this.o.host.clientHeight;
    this.shift = damp(this.shift, moonHud.get().phase === 'ready' && w > 1000 ? 0.22 : 0, 2.2, dt);
    if (this.shift > 0.002) this.camera.setViewOffset(w, h, -w * this.shift, 0, w, h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }

  /** The panels on the screen, measured now and then, so that the label never covers their words. */
  private panels: { l: number; r: number; t: number; b: number }[] = [];
  private measured = -1;
  private clearOf(x: number, y: number, w: number, h: number): [number, number] {
    if (this.time - this.measured > 0.4 || this.time < this.measured) {
      this.measured = this.time;
      const o = this.o.host.getBoundingClientRect();
      this.panels = [...(this.o.host.parentElement?.querySelectorAll('.mw-title, .mw-side > *, .mw-suit, .mw-tools, .mw-views, .mw-talk, .mw-radio, .mw-press, .mw-keys, .mw-map') ?? [])].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => ({ l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }));
    }
    for (const q of this.panels) {
      if (x + 78 < q.l || x - 78 > q.r || y < q.t || y - 36 > q.b) continue;
      const mid = (q.l + q.r) / 2;
      if (q.b + 44 < h - 170) y = q.b + 44; else if (mid < w * 0.36) x = q.r + 84; else if (mid > w * 0.64) x = q.l - 84; else if (q.t > h / 2) y = q.t - 8; else y = q.b + 44;
    }
    return [x, y];
  }

  /** The little label over the next place, and the round map. */
  private guide(part: MoonHud['part'], goal: number): void {
    const m = this.o.marker, q = this.target(part, goal);
    m.style.display = this.o.blip.style.display = q ? '' : 'none';
    if (!q) return;
    const at = this.tmp.copy(q.at);
    if (part === 'moon') at.y = this.moon.height(at.x, at.z) + 2.7; else if (part === 'space') at.y += 0.8;
    const d = Math.round(this.pos.distanceTo(part !== 'space' ? this.want.set(q.at.x, this.pos.y, q.at.z) : q.at));
    const rel = Math.atan2(q.at.x - this.pos.x, -(q.at.z - this.pos.z)) + this.yaw, seen = rel + ROUND[moonHud.get().view];
    const s = at.project(this.camera), c = this.renderer.domElement, w = c.clientWidth, h = c.clientHeight;
    let x = ((s.x + 1) / 2) * w, y = ((1 - s.y) / 2) * h;
    if (s.z > 1) { x = Math.sin(seen) > 0 ? w : 0; y = h / 2; }
    const real = x;
    [x, y] = this.clearOf(clamp(x, 85, w - 85), clamp(y, this.work.active ? 60 : 140, h - 170), w, h);
    m.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    // inside the base: the place is out of sight or behind a panel, so an arrow says which way
    const side = part !== 'base' || Math.abs(real - x) < 70 ? 0 : Math.sign(real - x), text = `${side < 0 ? '◀ ' : ''}${q.name} · ${d} m${side > 0 ? ' ▶' : ''}`;
    if (m.textContent !== text) m.textContent = text;
    const reach = Math.min(1, d / 40) * 34 + 8;
    this.o.blip.style.transform = `translate(${Math.sin(rel) * reach}px, ${-Math.cos(rel) * reach}px)`;
    this.o.needle.style.transform = `rotate(${this.yaw}rad)`;
  }

  private resize(): void {
    const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight);
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h);
    if (this.composer) { this.composer.setPixelRatio(this.ratio); this.composer.setSize(w, h); }
    if (this.comic) this.comic.uniforms.ratio.value = this.ratio;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.dead = true;
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost); // letting go of the picture below is not a fault
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.dispose(); this.lesson.dispose(); this.words.dispose(); this.job.dispose();
    window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur); document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pointerup', this.onUp); window.removeEventListener('pointercancel', this.onUp); window.removeEventListener('pointermove', this.onMove);
    disposeAll(this.space.scene); disposeAll(this.moon.scene); disposeAll(this.man.root); for (const room of [this.cabin, this.wash]) if (room) { disposeAll(room.scene); room.env.dispose(); }
    this.envs.forEach((e) => e.dispose());
    this.composer?.dispose(); this.bloom?.dispose(); this.comic?.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
