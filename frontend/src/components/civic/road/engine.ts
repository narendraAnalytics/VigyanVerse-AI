// Road Safety Hero: the game itself (three.js, one class, no React inside the loop). The map and the drivers are traffic.ts, the world is
// street.ts. Nobody is ever hit: a vehicle that cannot stop in time makes the tyres squeal, he jumps back, and one line says why.
// Prompts and arrows show places (Mini, the gate), never when or where it is safe to cross.
import * as THREE from 'three';
import { gameDrawn, saveResult } from '@/lib/cell-rescue-store';
import { DANGERS, NEW_ROAD, ROAD, ROAD_LINE, ROAD_STAR_WRONG, SLIPS, TEST, metres, roadHud, type RoadFact, type RoadStep, type Slip } from '@/lib/road-store';
import { disposeAll } from '../../moon-walk/kit';
import { Person, type Look } from '../city/person';
import { clamp, damp, lerp, loadFont, smooth, u } from '../city/paint';
import { closeRoad, openRoad, steppedOnRed, watchHidden } from './roads';
import { Events, Petals, manAt } from './events';
import { RoadSound } from './sound';
import { BLOCKS, PAVE, Street, airAt, floorAt } from './street';
import { PATHS, ROADS, SIZE, Traffic, openAt, type Ped, type RoadId, type Vehicle } from './traffic';
import { Fleet } from './vehicles';

export interface RoadOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; onKey: (code: string, down: boolean) => void }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), IDS: RoadId[] = ['A', 'B', 'C', 'D'], KEYS = /^(Key[WASDQEFPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape)$/;
const INTRO = 5.6, MINI = { x: 0.1, z: -125.5 }, EYE = 1.2;
/** People on the footpaths: they walk up and down along one line and stop for him. [look, along x?, fixed line, from, to] */
const LOOKS: Look[] = [{ shirt: '#e58a4a', legs: '#33506e', tall: 1.7 }, { shirt: '#8e1d3f', legs: '#8e1d3f', sari: '#e4572e', tall: 1.62 }, { shirt: '#f3e3b8', legs: '#efe4cc', hair: '#d9d5ca', kurta: true, tall: 1.72 }, { shirt: '#4fb0a5', legs: '#4a4046', tall: 1.74 }, { shirt: '#f2efe2', legs: '#8e1d3f', shorts: true, tall: 1.42, skin: '#b87a4e', pack: '#33665f' }, { shirt: '#6a3b86', legs: '#6a3b86', sari: '#2f8f86', skin: '#9c6239', tall: 1.61 }, { shirt: '#f2efe2', legs: '#2f5f9a', shorts: true, tall: 1.5, pack: '#b8431f' }, { shirt: '#7f9fd6', legs: '#3d3a45', skin: '#8f5733', tall: 1.76 }];
const ROUTES: [number, boolean, number, number, number][] = [[0, false, 2.4, -8.5, 2], [1, true, -24.2, -14, 15], [2, false, -2.2, -41.5, -26.5], [3, true, -44, -13.5, 13], [5, false, -2.2, -86, -66], [7, true, -108.1, -13.5, 13.5], [4, false, 2.3, -122.5, -111], [6, true, -136.4, -20, -3.2], [1, true, -125.9, -21, -11.5]];
interface Walker { p: Person; along: boolean; line: number; a: number; b: number; at: number; dir: 1 | -1; v: number }
interface Drive { n: number; state: 'go' | 'ball' | 'brake' | 'stop' | 'show'; v: number; x: number; t: number; when: number; ball: number; reaction: number; bump: boolean; from: number; /** seconds since the danger came, below 0 = before it */ seen: number }

export class RoadEngine {
  readonly sound = new RoadSound(); readonly traffic = new Traffic();
  private readonly renderer: THREE.WebGLRenderer; private readonly camera = new THREE.PerspectiveCamera(52, 1, 0.12, 420);
  private street!: Street; private fleet!: Fleet; private me!: Person; private mini!: Person; private readonly walkers: Walker[] = []; private events!: Events; private readonly petals = new Petals(); private arrived = false; private letGo = 1; private arrow!: THREE.Mesh; private readonly cell = new THREE.Group(); private cellK = 0; private called = false; private halo!: THREE.Mesh;
  private readonly pos = V(0, PAVE, 1.4); private readonly vel = V(); private readonly home = V(0, PAVE, 1.4); private jump = 0; private readonly girl = V(MINI.x, PAVE, MINI.z); private girlV = 0; private held = 0; private bus: Vehicle | null = null; private busT = -1;
  private readonly keys = new Set<string>(); private yaw = 0; private near = 0; private under = 0; private handT = 0; private waveT = 0; private runT = 0; private busy = 0; private sentT = 0;
  private readonly seen: [number, number] = [-99, -99]; private looked = false; private readonly done = new Set<RoadId>(); private lastPhase = ''; private drive: Drive | null = null; private lastBus = 0;
  private readonly eye = V(0, 34, 46); private readonly look = V(0, 0, -90); private intro = 0; private shake = 0; private lightAt = V(0, 0, -8); private won = 0;
  private raf = 0; private last = 0; private time = 0; private seconds = 0; private dead = false; private ratio: number; private slow = 0; private even = false; private pace = 0.016; private readonly ro: ResizeObserver;
  private noteId = 0; private noteOff = 0; private readonly tmp = V(); private aim: { at: THREE.Vector3; text: string; act: () => void } | null = null;

  constructor(private readonly o: RoadOptions) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.domElement.className = 'cr-canvas'; this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5); o.host.appendChild(r.domElement);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize();
    window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true); window.addEventListener('blur', this.onBlur); document.addEventListener('visibilitychange', this.onHide); r.domElement.addEventListener('webglcontextlost', this.onLost); r.domElement.addEventListener('pointerdown', this.onDown);
    roadHud.set({ ...NEW_ROAD, muted: roadHud.get().muted }); this.sound.muted = roadHud.get().muted; this.sound.start();
    this.traffic.onHonk = (v, long) => { const d = Math.hypot(v.x - this.pos.x, v.z - this.pos.z); if (d < 45 && !this.drive) this.sound.horn(v.kind, (1 - d / 45) ** 1.5, (v.x - this.pos.x) / 14, long); };
    void Promise.race([loadFont(o.host), new Promise((ok) => setTimeout(ok, 1500))]).then(() => { if (!this.dead) { try { this.build(); this.raf = requestAnimationFrame(this.frame); } catch (e) { console.error('[road] the street could not be built', e); roadHud.set({ phase: 'broken' }); gameDrawn(); } } });
  }

  private build(): void {
    const street = (this.street = new Street(this.o.low, this.renderer, () => { this.renderer.shadowMap.needsUpdate = true; })), { scene, paints } = street; this.fleet = new Fleet({ toy: street.shiny } as typeof paints, street.shadow); scene.add(this.fleet.root); this.events = new Events(paints, street.shiny, street.shadow); scene.add(this.events.root, this.petals.mesh);
    const person = (k: Look, x: number, z: number, turn: number) => { const p = new Person(paints, k, street.shadow); p.root.position.set(x, floorAt(x, z), z); p.root.rotation.y = turn; scene.add(p.root); return p; };
    this.me = person({ shirt: '#86bfe4', legs: '#2c3a63', skin: '#8f5733', hair: '#1d1412', shorts: true, tall: 1.6, pack: '#e8702a' }, this.pos.x, this.pos.z, Math.PI); this.mini = person({ shirt: '#f07fb0', legs: '#8e1d3f', shorts: true, tall: 1.12, skin: '#b87a4e', pack: '#ffc832' }, MINI.x, MINI.z, 0.3);
    ROUTES.slice(0, this.o.low ? 5 : 9).forEach(([k, along, line, a, b], i) => { const at = lerp(a, b, ((i * 0.37) % 1) * 0.8 + 0.1); this.walkers.push({ p: person(LOOKS[k], along ? at : line, along ? line : at, 0), along, line, a, b, at, dir: i % 2 ? 1 : -1, v: 0 }); });
    const tri = new THREE.Shape(); tri.moveTo(0, 0.5); tri.lineTo(0.36, -0.24); tri.lineTo(0, -0.06); tri.lineTo(-0.36, -0.24); tri.closePath(); this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23e', transparent: true, opacity: 0.95, depthTest: false })); this.arrow.renderOrder = 9; this.arrow.visible = false;
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, depthWrite: false })); this.halo.renderOrder = 4; this.halo.visible = false; scene.add(this.arrow, this.halo);
    // his phone: the screen is on the side he looks at
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.19, 0.014), new THREE.MeshStandardMaterial({ color: '#3a1420', roughness: 0.35 })), lit = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 0.166).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: '#dff3c4' })); lit.position.z = -0.0075;
    for (const [y, w, x] of [[0.045, 0.056, 0.008], [0.015, 0.05, -0.011], [-0.015, 0.056, 0.008]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.02).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: '#2b7a34' })); q.position.set(x, y, -0.0082); this.cell.add(q); } this.cell.add(slab, lit); this.cell.scale.setScalar(1.25); this.cell.rotation.order = 'YXZ'; this.cell.visible = false; scene.add(this.cell);
    openRoad(this.traffic, 'A'); openRoad(this.traffic, 'B'); for (let i = 0; i < 90; i++) this.traffic.update(1 / 30, []); this.renderer.shadowMap.needsUpdate = true; if (this.o.reduced) this.intro = 99; void this.renderer.compileAsync(scene, this.camera).catch(() => {});
  }

  /* ---------------------------------------------------------------- input */
  private readonly onKeyDown = (e: KeyboardEvent) => {
    const { phase } = roadHud.get(), code = e.code; if (!KEYS.test(code) || e.ctrlKey || e.metaKey || e.altKey) return; if (code === 'Space' && phase !== 'play' && phase !== 'intro' && e.target instanceof HTMLButtonElement) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.key(code, true);
  };
  private readonly onKeyUp = (e: KeyboardEvent) => this.key(e.code, false);
  /** A key of the keyboard or a button on the screen. */
  key(code: string, on: boolean): void {
    this.o.onKey(code, on); if (!on) { this.keys.delete(code); return; } const { phase, muted } = roadHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'won' || phase === 'broken') return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; } if (code === 'KeyM') { this.setMuted(!muted); return; } if (phase === 'intro') this.intro = 99; if (phase === 'paused') return; this.keys.add(code); if (phase !== 'play') return; if (code === 'Space') this.act(); if (code === 'KeyF') this.phone();
  }
  private readonly onBlur = () => { for (const k of this.keys) this.o.onKey(k, false); this.keys.clear(); };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onLost = (e: Event) => { e.preventDefault(); roadHud.set({ phase: 'broken' }); };
  private readonly onDown = () => { const { phase } = roadHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'intro') this.intro = 99; else if (phase === 'play' && this.drive) this.act(); };
  pause(on: boolean): void { const { phase } = roadHud.get(); if (on && (phase === 'play' || phase === 'intro')) { this.onBlur(); this.sound.hush(true); roadHud.set({ phase: 'paused' }); } if (!on && phase === 'paused') { this.sound.hush(false); roadHud.set({ phase: this.intro < INTRO ? 'intro' : 'play' }); } }
  setMuted(m: boolean): void { this.sound.setMuted(m); roadHud.set({ muted: m }); }
  private down(...c: string[]): boolean { return c.some((k) => this.keys.has(k)); }

  /* ---------------------------------------------------------------- small helpers */
  private say(tone: 'good' | 'wrong' | 'info', text: string, fact?: RoadFact, long = 7.5): void { this.noteOff = this.time + long; roadHud.set({ note: { id: ++this.noteId, tone, text, fact } }); }
  private go(step: RoadStep): void { this.sound.step(); roadHud.set({ step, line: ROAD_LINE[step], prompt: null }); }
  /** The road he is at: from its near footpath to the other kerb. */
  private at(): RoadId | null { const z = this.pos.z; return IDS.find((id) => z < ROADS[id].kerb + 3 && z > ROADS[id].end - 1.2) ?? null; }
  /** Is he where vehicles drive? */
  private inLane(z = this.pos.z): boolean { return IDS.some((id) => { const r = ROADS[id]; return z < r.kerb && z > r.end && !(r.median && z < r.median[0] && z > r.median[1]); }); }
  private ped(): Ped { return { x: this.pos.x, z: this.pos.z, vx: this.vel.x, vz: this.vel.z, hand: this.handT > 0 }; }
  private pedMini(): Ped { return { x: this.girl.x, z: this.girl.z, vx: this.vel.x, vz: this.vel.z, hand: false }; }

  /* ---------------------------------------------------------------- what Space and F do */
  private act(): void {
    if (this.drive) { this.brake(); return; } if (this.jump > 0 || this.busy > 0 || this.won) return; if (this.aim) { this.aim.act(); return; }
    this.handT = 5; roadHud.set({ hand: true }); this.sound.pick(2);
  }
  private takeHand(): void { this.held = 0.001; this.busT = 6; this.sound.good(); roadHud.set({ line: ROAD_LINE.hand }); }
  private phone(): void {
    const { phone, step } = roadHud.get(); if (phone === 'open') { this.sound.pick(0); roadHud.set({ phone: 'off' }); if (step === 'signal') { roadHud.set({ line: ROAD_LINE.signal }); this.say('good', 'The phone is away. Now your eyes and ears are free for the road.'); } return; } if (phone !== 'buzz') return;
    if (this.inLane()) { roadHud.set({ phone: 'open' }); this.busy = 0.5; this.slip('phone'); return; }
    roadHud.set({ phone: 'open' }); this.sound.pick(1); this.say('good', 'You read it on the footpath. The message waited, and nothing was lost.');
  }
  private slip(kind: Slip): void {
    if (this.jump > 0) return; const s = SLIPS[kind]; this.jump = 1.5; this.traffic.panic = 2.4; this.shake = 1; this.handT = 0; this.runT = 0; this.sound.screech(); this.sound.wrong(); const near = this.nearest(); if (near) this.sound.horn(near.kind, 0.8, (near.x - this.pos.x) / 12, true);
    roadHud.set((h) => ({ wrong: h.wrong + 1, hand: false, phone: h.phone === 'open' ? 'buzz' : h.phone, line: h.step === 'signal' ? ROAD_LINE.signal : h.line })); this.say('wrong', s.text, s.fact, 9);
  }
  private nearest(): Vehicle | null { let best: Vehicle | null = null, d = 30; for (const v of this.traffic.all) { const q = Math.hypot(v.x - this.pos.x, v.z - this.pos.z); if (q < d) { d = q; best = v; } } return best; }
  private why(id: RoadId, v: Vehicle): Slip {
    const { x } = this.pos, z = ROADS[id].zebra, off = !!z && (x < z[0] - 0.7 || x > z[1] + 0.7), hidden = this.sentT > 0; if (id === 'A') return hidden ? 'hidden' : 'close'; if (id === 'D') return this.bus?.parked ? 'busfront' : off ? 'nozebra' : 'slow'; if (off) return 'nozebra'; if (id === 'B') return hidden || v.path === PATHS.B1 ? 'behind' : 'close';
    return v.path === PATHS.up || v.path === PATHS.down ? 'turning' : this.traffic.signal.walk ? 'close' : 'late';
  }

  /* ---------------------------------------------------------------- walking */
  private walk(dt: number, on: boolean): void {
    const t = this.traffic, P = this.pos, id = this.at(), { step } = roadHud.get(), holding = this.held > 0, before = P.z; this.sentT = Math.max(0, this.sentT - dt); let speed = 0;
    if (this.jump > 0) { // back to where he was safe
      this.jump -= dt; const dz = this.home.z - P.z, dx = this.home.x - P.x, l = Math.hypot(dx, dz); if (l > 0.12) { const v = Math.min(6.5, l / dt); this.vel.set((dx / l) * v, 0, (dz / l) * v); } else this.vel.set(0, 0, 0); if (t.walled(this.ped(), dt)) this.vel.set(0, 0, 0); P.addScaledVector(this.vel, dt); speed = Math.min(2.5, this.vel.length()); if (l < 0.12) this.jump = Math.min(this.jump, 0.45);
    } else {
      let x = 0, z = 0; if (on && this.busy <= 0) { if (this.down('KeyA', 'ArrowLeft')) x--; if (this.down('KeyD', 'ArrowRight')) x++; if (this.down('KeyW', 'ArrowUp')) z--; if (this.down('KeyS', 'ArrowDown')) z++; }
      if (this.won) { const dx = -0.25 - P.x, dz = -141.5 - P.z; if (Math.hypot(dx, dz) < 0.12) this.arrived = true; if (!this.arrived) { x = dx; z = dz; } }
      // the gate is narrow for two: near it he goes to the middle
      else if (holding && P.z < -134.6 && Math.abs(P.x) < 2.4 && z < 0) { P.x = damp(P.x, clamp(P.x, -0.95, 0.75), 5, dt); }
      const l = Math.hypot(x, z) || 1, lane = this.inLane(), shift = this.down('ShiftLeft', 'ShiftRight') && !holding && (x !== 0 || z !== 0), want = holding ? (lane ? 1.5 : 1.9) : lane ? (shift ? 4.2 : 2.3) : shift ? 5.5 : 3.4, k = 1 - Math.exp(-14 * dt); this.vel.x += ((x / l) * want - this.vel.x) * k; this.vel.z += ((z / l) * want - this.vel.z) * k; if (Math.abs(this.vel.x) < 0.03) this.vel.x = 0; if (Math.abs(this.vel.z) < 0.03) this.vel.z = 0;
      // near the big signal his friend writes, and he has the phone in his hand: he must put it away before the road
      if (step === 'signal' && !this.called && P.z < -78) { this.called = true; this.sound.buzz(); roadHud.set({ phone: 'open', line: ROAD_LINE.phone }); }
      if (lane && id && !this.done.has(id) && roadHud.get().phone === 'open') this.slip('phone');
      if (id && !this.done.has(id) && this.jump <= 0) {
        const me = this.ped(), r = ROADS[id]; if (watchHidden(t, id, me, { bus: !!this.bus?.parked })) this.sentT = 2.5;
        const hit = P.z < r.kerb + 0.3 && P.z > r.end ? t.danger(me) ?? (holding ? t.danger(this.pedMini()) : null) : null, refuge = !!r.median && P.z < r.median[1] && P.z > r.median[1] - 0.9 && this.home.z < r.median[0];
        if (hit) this.slip(this.why(id, hit)); else if (steppedOnRed(t, id, me) || (id === 'C' && refuge && !t.signal.walk && me.vz < -0.3)) this.slip('red'); else if (id === 'C' && lane && t.signal.phase === 'go') this.slip('late');
        this.runT = lane && shift && Math.hypot(this.vel.x, this.vel.z) > 3 ? this.runT + dt : 0; if (this.runT > 0.35) this.slip('run');
      }
      if (this.jump <= 0) {
        if (t.walled(this.ped(), dt) || (holding && t.walled(this.pedMini(), dt))) this.vel.set(0, 0, 0);
        const nx = P.x + this.vel.x * dt, nz = P.z + this.vel.z * dt, free = (a: number, b: number) => b < 4.4 && openAt(a, b, 0.36) && !IDS.some((q) => this.done.has(q) && b > ROADS[q].end - 0.24 && P.z <= ROADS[q].end - 0.24);
        if (free(nx, nz)) { P.x = nx; P.z = nz; } else if (free(nx, P.z)) P.x = nx; else if (free(P.x, nz)) P.z = nz;
        for (const b of BLOCKS) { const dx = P.x - clamp(P.x, b.x - b.w / 2, b.x + b.w / 2), dz = P.z - clamp(P.z, b.z - b.d / 2, b.z + b.d / 2), d = Math.hypot(dx, dz); if (d < 0.33 && d > 1e-5) { P.x += (dx / d) * (0.33 - d); P.z += (dz / d) * (0.33 - d); } else if (d <= 1e-5) P.z = before; }
        for (const w of this.walkers) { const q = w.p.root.position, dx = P.x - q.x, dz = P.z - q.z, d = Math.hypot(dx, dz); if (d < 0.56 && d > 1e-4) { const a = P.x + (dx / d) * (0.56 - d), b = P.z + (dz / d) * (0.56 - d); if (openAt(a, b, 0.3) && this.inLane(b) === this.inLane()) { P.x = a; P.z = b; } } }
        if (!holding && P.z < -120) { const dx = P.x - this.girl.x, dz = P.z - this.girl.z, d = Math.hypot(dx, dz); if (d < 0.6 && d > 1e-4) { P.x += (dx / d) * (0.6 - d); P.z += (dz / d) * (0.6 - d); } if (P.z < ROADS.D.kerb + 0.35) { P.z = ROADS.D.kerb + 0.35; if (z < 0 && this.time > this.noteOff - 5) this.say('info', 'Mini is still standing beside the bus. The two of you go together.'); } }
      }
      speed = Math.min(7, Math.hypot(P.x - this.me.root.position.x, P.z - this.me.root.position.z) / dt);
      // the place he jumps back to
      if (id) { const r = ROADS[id]; if (P.z > r.kerb) this.home.set(P.x, 0, r.kerb + 0.6); else if (r.median && P.z < r.median[0] - 0.3 && P.z > r.median[1] + 0.1) this.home.set(clamp(P.x, -1.6, 1.6), 0, (r.median[0] + r.median[1]) / 2); if (before > r.kerb && P.z <= r.kerb) this.steps(id); if (P.z < r.end - 0.25 && !this.done.has(id)) this.crossed(id); }
    }
    // looks to the left and to the right at the edge of this road; the next road needs its own
    if (id && !this.inLane()) { if (this.yaw > 0.8) this.seen[0] = this.time; if (this.yaw < -0.8) this.seen[1] = this.time; }
    this.handT = this.handT > 0 && this.inLane() && this.jump <= 0 ? Math.max(this.handT, 0.6) : Math.max(0, this.handT - dt); if (roadHud.get().hand !== this.handT > 0) roadHud.set({ hand: this.handT > 0 }); this.waveT = Math.max(0, this.waveT - dt);
    P.y = damp(P.y, floorAt(P.x, P.z), 16, dt); const m = this.me, R = m.root; R.position.copy(P); if (this.jump > 0) R.position.y += Math.sin(clamp(this.jump / 1.5, 0, 1) * Math.PI) * 0.12; if (this.jump <= 0 && speed > 0.25) m.face(this.vel.x, this.vel.z, dt, 12); else if (this.arrived) m.face(0, 1, dt, 4); else if (Math.abs(this.yaw) > 0.3) m.face(-Math.sin(this.yaw * 0.45), -Math.cos(this.yaw * 0.45), dt, 5); else m.face(0, -1, dt, 3);
    m.pose = this.arrived || this.waveT > 0 ? 'wave' : this.handT > 0 ? 'show' : 'free'; this.child(dt, speed, step === 'girl'); this.holdPhone(dt); m.update(dt, speed); if (this.cell.visible) { m.hand.getWorldPosition(this.cell.position); this.cell.position.y += 0.05; this.cell.rotation.set(0.5, R.rotation.y, 0); } if (m.step) this.sound.foot(0.3 + speed * 0.03, 0, !this.inLane());
  }
  /** He holds the phone beside the shoulder, so that the player sees it too. With Mini at his other hand it works the same way. */
  private holdPhone(dt: number): void {
    const m = this.me, on = roadHud.get().phone === 'open' && this.handT <= 0 && !this.won; this.cellK = damp(this.cellK, on ? 1 : 0, 9, dt); this.cell.visible = this.cellK > 0.35; if (this.cellK < 0.01) return;
    const a = m.root.rotation.y, fx = Math.sin(a), fz = Math.cos(a), k = m.size, side = 0.27 * k, front = 0.3 * k; m.reach[1].set(this.pos.x + fz * side + fx * front, this.pos.y + 1.16 * k, this.pos.z - fx * side + fz * front);
    if (this.held) { m.use[1] = this.cellK; return; } m.use[0] = 0; m.use[1] = 1; m.grip = this.cellK;
  }
  private steps(id: RoadId): void { this.looked = this.seen[0] > 0 && this.seen[1] > 0; if (id === 'C' && roadHud.get().phone === 'off') { roadHud.set({ phone: 'buzz' }); this.sound.buzz(); } }
  private crossed(id: RoadId): void {
    this.done.add(id); this.seen[0] = this.seen[1] = -99; const t = this.traffic; if (this.looked) roadHud.set((h) => ({ looked: h.looked + 1 })); this.handT = 0;
    if (id === 'A') { t.stop('A0'); t.stop('A1'); openRoad(t, 'C'); this.go('zebra'); this.say('good', this.looked ? 'Across! You looked both ways, and the drivers could see you.' : 'Across! Next time turn your head to both sides before you step down.'); }
    if (id === 'B') { for (const p of ['B0', 'B1', 'B2', 'B3'] as const) t.stop(p); openRoad(t, 'D'); t.stop('D0', true); this.bus = t.add('bus', 'D0', 88 - 4.2, { parked: true, v: 0, look: 0 }); t.flow({ path: 'Dover', mix: 'two', gap: [5, 8] }, false); this.waveT = 1.3; this.sound.good(); this.startDrive(); }
    if (id === 'C') { for (const p of ['C0', 'C1', 'C2', 'C3', 'down', 'up'] as const) t.stop(p); this.go('girl'); this.say('good', roadHud.get().phone === 'buzz' ? 'Over the big junction! Your phone still buzzes: press F here if you like.' : 'Over the big junction!'); }
    if (id === 'D') { this.waveT = 1.2; this.sound.good(); this.say('good', 'Across, both of you. The gate is right there.'); }
  }
  /** Mini: she hops beside the bus until he takes her hand. Then she stays at his side, and their hands really meet. */
  private child(dt: number, speed: number, here: boolean): void {
    const g = this.mini, G = this.girl, m = this.me; g.root.visible = this.done.has('B') || here; if (!g.root.visible) return;
    if (!this.held) { m.grip = 0; g.pose = here && Math.sin(this.time * 0.9) > 0 ? 'wave' : 'free'; if (here) g.face(this.pos.x - G.x, this.pos.z - G.z, dt, 5); g.root.position.set(G.x, PAVE + (here ? Math.abs(Math.sin(this.time * 5.4)) * 0.07 : 0), G.z); g.update(dt, 0); return; }
    this.held = Math.min(1, this.held + dt * 2.4); const a = m.root.rotation.y, tx = this.pos.x - Math.cos(a) * 0.45, tz = this.pos.z + Math.sin(a) * 0.45, k = this.jump > 0 ? 30 : 9, ox = G.x, oz = G.z; if (!this.arrived) { G.x = damp(G.x, tx, k, dt); G.z = damp(G.z, tz, k, dt); this.besideWalls(G); } this.girlV = damp(this.girlV, Math.min(6, Math.hypot(G.x - ox, G.z - oz) / dt), 12, dt); g.root.position.set(G.x, damp(g.root.position.y, floorAt(G.x, G.z), 16, dt), G.z);
    const dx = G.x - ox, dz = G.z - oz; if (this.arrived) g.face(0, 1, dt, 4); else if (this.girlV > 0.3 && speed > 0.25 && this.jump <= 0) g.face(dx, dz, dt, 9); else if (this.jump <= 0) g.face(Math.sin(a), Math.cos(a), dt, 5); g.pose = this.arrived ? 'wave' : 'free'; if (this.arrived) this.letGo = damp(this.letGo, 0, 8, dt); const hold = smooth(this.held) * this.letGo, hx = (this.pos.x + G.x) / 2, hz = (this.pos.z + G.z) / 2, hy = (this.pos.y + g.root.position.y) / 2 + 0.66;
    m.use[0] = 1; m.use[1] = 0; m.grip = hold; m.reach[0].set(hx, hy, hz); g.use[0] = 0; g.use[1] = 1; g.grip = hold; g.reach[1].set(hx, hy, hz); g.update(dt, this.girlV);
  }
  /** Mini never goes into the houses, the school wall, the gate or the bus stop. */
  private besideWalls(G: THREE.Vector3): void {
    if (G.z < -137.55) { if (Math.abs(G.x) < 1.75) G.x = clamp(G.x, -1.36, 1.36); else G.z = -137.55; } if (G.z > -124.3 && Math.abs(G.x) > 3.9) G.z = -124.3;
    for (const b of BLOCKS) { const dx = G.x - clamp(G.x, b.x - b.w / 2, b.x + b.w / 2), dz = G.z - clamp(G.z, b.z - b.d / 2, b.z + b.d / 2), d = Math.hypot(dx, dz); if (d < 0.26 && d > 1e-5) { G.x += (dx / d) * (0.26 - d); G.z += (dz / d) * (0.26 - d); } }
  }
  private crowd(dt: number): void {
    for (const w of this.walkers) { const p = w.p.root.position, dx = this.pos.x - p.x, dz = this.pos.z - p.z, ahead = (w.along ? dx : dz) * w.dir, side = Math.abs(w.along ? dz : dx), stop = this.walkers.some((o) => o !== w && o.p.root.visible && Math.hypot(o.p.root.position.x - p.x, o.p.root.position.z - p.z) < 0.9 && (w.along ? o.p.root.position.x - p.x : o.p.root.position.z - p.z) * w.dir > 0), far = Math.hypot(dx, dz); w.p.root.visible = far < 60; if (!w.p.root.visible) continue;
      w.v = damp(w.v, (ahead > -0.2 && ahead < 1.5 && side < 0.75) || stop ? 0 : 1.15, 7, dt); w.at += w.dir * w.v * dt; if (w.at > w.b) { w.at = w.b; w.dir = -1; } if (w.at < w.a) { w.at = w.a; w.dir = 1; } p.set(w.along ? w.at : w.line, floorAt(w.along ? w.at : w.line, w.along ? w.line : w.at), w.along ? w.line : w.at); w.p.face(w.along ? w.dir : 0, w.along ? 0 : w.dir, dt, 6); w.p.update(dt, w.v); if (w.p.step && far < 12) this.sound.foot(0.25 * (1 - far / 12), dx / -10, true); }
  }

  /* ---------------------------------------------------------------- with a driver's eyes */
  private startDrive(): void { closeRoad(this.traffic, 'A'); this.traffic.flow({ path: 'A0', mix: 'small', gap: [5, 9] }); this.vel.set(0, 0, 0); this.onBlur(); this.sound.step(); this.sentT = 0; this.waveT = 0; roadHud.set({ step: 'driver', line: ROAD_LINE.driver, film: 'With a driver’s eyes', prompt: null, note: null, runs: [], hand: false }); this.nextRun(0); }
  private nextRun(n: number): void {
    const v = TEST.speeds[n] / 3.6, x = [-52, -64, -72][n], AHEAD = 1.9 + TEST.ball; let when = 2.4 + Math.random() * [2.6, 1.6, 1.1][n], place = x + v * when + AHEAD; if (n === 1) { place = manAt(place); when = (place - AHEAD - x) / v; } if (n === 2) this.traffic.stop('A0', true); // the bike needs the other lane
    this.events.set(n, place); this.drive = { n, state: 'go', v, x, t: 0, when, ball: place, reaction: 0, bump: false, from: 0, seen: -9 }; this.street.ball.visible = false; roadHud.set({ film: `Test ${n + 1}: ${TEST.speeds[n]} km an hour`, speed: TEST.speeds[n] }); }
  private brake(): void { const d = this.drive!; if (d.state === 'show') { if (d.t > 1.2) this.endDrive(); return; } if (d.state === 'go') { this.say('info', 'Nothing is on the road yet. Keep your eyes open.', undefined, 2.4); return; } if (d.state !== 'ball') return; d.reaction = d.t; d.state = 'brake'; d.from = d.x; this.sound.screech(d.n ? 1.7 : 0.8); }
  private driving(dt: number): void {
    const d = this.drive!, s = this.street, b = s.ball, FRONT = 1.9; d.t += dt; if (d.state === 'show') return; if (d.state === 'go' && d.t > d.when) { d.state = 'ball'; d.t = 0; d.ball = d.x + FRONT + TEST.ball; if (!d.n) { b.visible = true; this.sound.bounce(); } if (d.n === 1) this.sound.whoosh(); if (d.n === 2) this.sound.roar(); }
    d.seen = d.state === 'go' ? d.t - d.when : Math.max(0, d.seen) + (d.state === 'ball' && !d.t ? 0 : dt); if (d.n) this.events.update(d.n, d.seen, dt, this.time); if (d.state === 'ball' && d.t > 1.6) this.brake();
    const was = d.v; if (d.state === 'brake') d.v = Math.max(0, d.v - TEST.brake * dt); d.x += ((was + d.v) / 2) * dt;
    if (!d.n && d.state !== 'go') { const q = d.state === 'ball' ? d.t : d.reaction + (d.state === 'brake' ? d.t - d.reaction : 9), z = Math.min(-19.6, -23.2 + q * 2.6); if (!d.bump) { b.position.set(d.ball, 0.13 + (z < -22 ? PAVE : 0) + Math.abs(Math.sin(q * 6)) * 0.3 * Math.max(0, 1 - q * 0.5), z); b.rotation.x = q * 9; if (d.x + FRONT > d.ball - 0.2 && d.v > 0.3) { d.bump = true; d.t = d.state === 'brake' ? d.t : 0; this.sound.thud(); } } else { b.position.x += (was + 5) * dt * 0.9; b.position.z += dt * 3.4; b.position.y = 0.13 + Math.abs(Math.sin(this.time * 5)) * 0.5; } }
    if (d.state === 'brake' && d.v <= 0) { d.state = 'stop'; d.t = 0; const kmh = TEST.speeds[d.n], m = metres(kmh, d.reaction), rest = TEST.ball - m.think - m.brake; roadHud.set((h) => ({ speed: 0, runs: [...h.runs, { kmh, reaction: d.reaction, ...m }] })); this.say(rest > 0 ? 'good' : 'info', rest > 0 ? `You stopped ${rest.toFixed(1)} metres before ${DANGERS[d.n].name}. ${DANGERS[d.n].text}` : `The car stopped ${(-rest).toFixed(1)} metres behind ${DANGERS[d.n].name}. ${DANGERS[d.n].text} Your foot was not slow: the car was fast.`, undefined, 7); }
    if (d.state === 'stop' && d.t > 5.4) { if (d.n < TEST.speeds.length - 1) this.nextRun(d.n + 1); else { this.events.root.visible = false; d.state = 'show'; d.t = 0; b.visible = false; roadHud.set({ film: 'What the three tests show', speed: null, note: null }); } }
    if (this.drive && (d.state === 'go' || d.state === 'ball' || d.state === 'brake')) { const k = Math.round(d.v * 3.6); if (roadHud.get().speed !== k) roadHud.set({ speed: k }); }
  }
  private endDrive(): void { this.drive = null; this.events.root.visible = false; this.waveT = this.handT = 0; this.street.cabin.visible = false; this.traffic.stop('A0', true); roadHud.set({ film: null, speed: null }); this.go('signal'); this.traffic.stop('up'); this.eye.set(this.pos.x, 3.4, this.pos.z + 5.5); }

  /* ---------------------------------------------------------------- one frame */
  private readonly frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const raw = this.last ? (now - this.last) / 1000 : 0.016; if (this.even && raw < 0.029) return; this.last = now; const { phase } = roadHud.get(); if (phase === 'paused' || phase === 'broken') return;
    if (!this.even && raw < 0.2 && this.time > 3) { this.pace = this.pace * 0.97 + raw * 0.03; if (this.pace > 0.021) this.even = true; }
    this.tick(Math.min(raw, 0.05)); this.renderer.render(this.street.scene, this.camera); gameDrawn();
    this.slow = raw > 0.2 || this.time < 4 ? 0 : this.slow * 0.98 + (raw > 0.04 ? 0.02 : 0); if (this.slow > 0.7 && this.ratio > 0.8) { this.slow = 0; this.ratio = this.ratio > 1 ? 1 : 0.8; this.resize(); }
  };
  tick(dt: number): void {
    this.time += dt; u.uTime.value = this.time; this.busy = Math.max(0, this.busy - dt); this.shake = Math.max(0, this.shake - dt * 2.2); const t = this.traffic, s = roadHud.get(); if (s.phase === 'intro') { this.intro += dt; if (this.intro >= INTRO) roadHud.set({ phase: 'play' }); }
    const play = roadHud.get().phase === 'play'; if (play && !this.drive && !this.won) this.seconds += dt;
    const want = (this.down('KeyQ') ? 1.3 : 0) - (this.down('KeyE') ? 1.3 : 0); this.yaw = damp(this.yaw, play && !this.drive && !this.won ? want : 0, 8, dt); this.near = damp(this.near, want && play ? 1 : 0, 7, dt);
    if (this.drive) this.driving(dt); else this.walk(dt, play && !this.won);
    this.busLeaves(dt); this.lights(); const peds = this.held ? [this.ped(), this.pedMini()] : [this.ped()], n = Math.ceil(dt / 0.034); for (let i = 0; i < n; i++) t.update(dt / n, peds);
    this.crowd(dt); this.fleet.draw(t.all, dt, this.time); const d = this.drive, fx = d ? d.x : this.pos.x, fz = d ? -20.5 : this.pos.z; this.street.update(dt, this.time, fx, fz, t.signal);
    if (Math.abs(fz - 7 - this.lightAt.z) > 13 || Math.abs((d ? fx + 14 : 0) - this.lightAt.x) > 20) { this.lightAt.set(d ? fx + 14 : 0, 0, fz - 7); this.street.light(this.lightAt.z, this.lightAt.x); this.renderer.shadowMap.needsUpdate = true; }
    if (d) this.sound.own(d.v); else this.sound.engines(t.all, this.pos.x, this.pos.z, this.yaw); if (!d && s.step === 'signal') this.sound.signal(t.signal.walk, this.time, clamp(1 - Math.abs(this.pos.z + 99) / 22, 0, 1));
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; roadHud.set({ note: null }); } if (play && !d && this.held > 0 && this.pos.z < -139.4 && !this.won) this.finish(); if (this.won && this.time > this.won) this.end();
    if (this.arrived) this.petals.update(dt);
    this.view(dt); this.guide(play && !d && !this.won);
  }
  /** Six seconds after he took her hand the bus drives off, and the first lane is a normal lane again. */
  private busLeaves(dt: number): void { if (this.busT > 0 && (this.busT -= dt) <= 0 && this.bus) { this.bus.parked = false; this.traffic.stop('Dover'); this.lastBus = this.time; } if (this.lastBus && this.time > this.lastBus + 5) { this.lastBus = 0; this.traffic.flow({ path: 'D0', mix: 'school', gap: [6, 10] }, false); } }
  /** At the big signal a careless driver comes round the corner exactly when the walking man turns green. */
  private lights(): void { const t = this.traffic, p = t.signal.phase; if (p !== this.lastPhase) { this.lastPhase = p; if (p === 'amber' && !this.drive && roadHud.get().step === 'signal' && this.pos.z > -98 && !t.all.some((v) => v.path === PATHS.up && v.z < -62 && v.z > -90)) t.add('auto', 'up', PATHS.up.o.stop! - 27, { careless: true, v: 5.5 }); } }
  private finish(): void { this.won = this.time + 6; this.held = 1; this.sound.win(); this.vel.set(0, 0, 0); roadHud.set({ film: 'Safe at the gate', line: ROAD_LINE.won, prompt: null, note: null }); }
  private end(): void { this.won = this.time + 1e6; const { wrong, looked } = roadHud.get(), seconds = Math.floor(this.seconds), stars = 1 + (wrong <= ROAD_STAR_WRONG ? 1 : 0) + (looked >= 4 ? 1 : 0); saveResult(ROAD, { stars, seconds }); roadHud.set({ phase: 'won', film: null, stars, seconds, note: null, prompt: null }); }

  /** The ring and the arrow show Mini and the gate, never a safe moment or a safe place. */
  private guide(on: boolean): void {
    const { step } = roadHud.get(), P = this.pos, G = this.girl, far = Math.hypot(P.x - G.x, P.z - G.z); this.aim = null; let to: [number, number] | null = null;
    if (on && step === 'girl') { if (!this.held) { if (far < 1.9) this.aim = { at: V(G.x, PAVE, G.z), text: 'Take Mini’s hand', act: () => this.takeHand() }; else to = [G.x, G.z]; } else if (this.done.has('D')) to = [0, -140]; }
    this.halo.visible = !!this.aim; if (this.aim) { this.halo.position.copy(this.aim.at).setY(PAVE + 0.03); this.halo.scale.setScalar(1 + Math.sin(this.time * 6) * 0.08); } this.arrow.visible = !!to; if (to) { const dx = to[0] - P.x, dz = to[1] - P.z, l = Math.hypot(dx, dz) || 1; this.arrow.position.set(P.x + (dx / l) * 1.15, 0.36, P.z + (dz / l) * 1.15); this.arrow.rotation.y = Math.atan2(-dx, -dz); }
    const id = this.at(), kerb = on && id && !this.done.has(id) && (id === 'B' || (id === 'D' && this.held > 0)) && !this.inLane() && this.handT <= 0 && this.jump <= 0, text = this.aim?.text ?? (kerb ? 'Show your hand' : null); if (roadHud.get().prompt !== text) roadHud.set({ prompt: text }); if (!text) return;
    const q = this.tmp.copy(this.aim?.at ?? P).project(this.camera), c = this.renderer.domElement; this.o.promptEl.style.transform = `translate(${clamp(((q.x + 1) / 2) * c.clientWidth, 150, c.clientWidth - 150)}px, ${clamp(((1 - q.y) / 2) * c.clientHeight + 18, 80, c.clientHeight - (c.clientWidth < 900 ? 170 : 74))}px) translate(-50%, 0)`;
  }
  /** Is there room for the camera: no house, no truck, no bus? */
  private open(x: number, y: number, z: number): boolean { return (y > 12 || airAt(x, z, 0.45)) && !BLOCKS.some((b) => b.h > y - 0.4 && b.w > 1.2 && Math.abs(x - b.x) < b.w / 2 + 0.3 && Math.abs(z - b.z) < b.d / 2 + 0.3) && !this.traffic.all.some((v) => { const q = SIZE[v.kind]; return q.h > y - 0.3 && Math.abs((x - v.x) * v.dx + (z - v.z) * v.dz) < q.l / 2 + 0.35 && Math.abs((x - v.x) * v.dz - (z - v.z) * v.dx) < q.w / 2 + 0.35; }); }
  private view(dt: number): void {
    const P = this.pos, c = this.camera, d = this.drive, slim = c.aspect < 1.3 ? 14 : 0, fov = (d ? 58 : 52) + slim; if (Math.abs(c.fov - fov) > 0.1) { c.fov = fov; c.updateProjectionMatrix(); }
    if (d) { const dip = d.state === 'brake' ? -0.03 : 0, bob = Math.sin(this.time * 11) * 0.004 * Math.min(1, d.v / 5); this.street.cabin.visible = true; this.street.cabin.position.set(d.x, EYE + bob, -20.5 + 0.34); this.street.cabin.rotation.z = dip; this.street.wheel.rotation.z = Math.sin(this.time * 1.3) * 0.03; c.position.set(d.x, EYE + bob, -20.5 + 0.34); c.lookAt(d.x + 10, EYE - 0.55 + dip * 12, -20.5 + 0.1); this.me.root.visible = false; return; }
    this.me.root.visible = true; const y = this.yaw; this.under = damp(this.under, airAt(P.x, P.z + 4, 0.45) ? 0 : 1, 7, dt); /* in front of the shops the camera comes close and stays below the awnings */ const k = Math.max(this.near, this.under), dx = -Math.sin(y), dz = -Math.cos(y), h = lerp(2.6, 1.85, k); let room = lerp(4.8, 2.3, k); const side = k * 0.35;
    const spot = (r: number): [number, number] => [P.x - dx * r - dz * side, P.z - dz * r + dx * side]; while (room > 0.7 && !this.open(spot(room)[0], P.y + h, spot(room)[1])) room -= 0.25; let e = V(spot(room)[0], P.y + h, spot(room)[1]), l = V(P.x + dx * 7, P.y + lerp(0.95, 1.25, k), P.z + dz * 7), s = 9;
    if (this.won) { e = V(0.05, 1.75, -138.2); l = V(0, 1.42, -143); s = 2; }
    if (roadHud.get().phase === 'intro') { const q = smooth(this.intro / INTRO); this.eye.set(lerp(0, e.x, q), lerp(34, e.y, q), lerp(46, e.z, q)); this.look.set(lerp(0, l.x, q), lerp(0, l.y, q), lerp(-95, l.z, q)); } else for (const a of ['x', 'y', 'z'] as const) { this.eye[a] = damp(this.eye[a], e[a], s, dt); this.look[a] = damp(this.look[a], l[a], s + 1, dt); }
    c.position.copy(this.eye); if (this.shake > 0 && !this.o.reduced) c.position.add(this.tmp.set(Math.sin(this.time * 47), Math.sin(this.time * 61), 0).multiplyScalar(this.shake * 0.05)); c.lookAt(this.look); this.me.root.visible = this.eye.distanceTo(this.tmp.set(P.x, P.y + 1.2, P.z)) > 0.75;
  }
  private resize(): void { const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  /** For tests on localhost only: straight to a part. */
  skipTo(step: RoadStep): void {
    if (process.env.NODE_ENV === 'production') return; this.intro = 99; roadHud.set({ phase: 'play' }); if (step === 'truck') return; this.pos.set(0, PAVE, -24); this.crossed('A'); if (step === 'zebra') { this.pos.set(0, PAVE, -43.6); return; } this.pos.set(0, PAVE, -62.4); this.crossed('B'); if (step === 'driver') return; this.endDrive(); if (step === 'signal') { this.pos.set(0, PAVE, -88.8); return; } this.pos.set(0, PAVE, -107.4); this.crossed('C'); this.pos.set(-1.5, PAVE, -122);
  }
  dispose(): void {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.close(); window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true); window.removeEventListener('blur', this.onBlur); document.removeEventListener('visibilitychange', this.onHide); this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost); this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    if (this.street) { disposeAll(this.street.scene); this.street.dispose(); } this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
