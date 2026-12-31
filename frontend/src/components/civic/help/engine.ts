// Community Helper: the game itself (three.js, one class, no React inside the loop). Who does what and where everybody is: story.ts (no
// three.js, played by scripts/check-help.ts). This file draws it: people, hands, things, light and camera. Prompts say what a key does, never what is right.
import * as THREE from 'three';
import { gameDrawn, saveResult } from '@/lib/cell-rescue-store';
import { HELP_GAME, NEW_HELP, helpHud } from '@/lib/help-store';
import { disposeAll } from '../../moon-walk/kit';
import { clamp, damp, lerp, loadFont, smooth, u } from '../city/paint';
import { Person, type Look, type Pose } from '../city/person';
import { clothBag } from '../city/shop';
import { Street } from '../road/street';
import { Traffic } from '../road/traffic';
import { Fleet } from '../road/vehicles';
import { Folk, GRAN, LOOKS, faced } from '../space/folk';
import { ROW, STOP, groundAt } from './places';
import { HelpSound } from './sound';
import { Story, type Act, type Body, type Out, type Who } from './story';
import { RIM, Town } from './town';

export interface HelpOptions { host: HTMLElement; promptEl: HTMLElement; low: boolean; reduced: boolean; onKey: (code: string, down: boolean) => void }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), KEYS = /^(Key[WASDQEFPM]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Escape|Enter)$/, INTRO = 4.4, UP = V(0, 1, 0), DOWN = V(0, -1, 0);
const pupil = (skin: string, legs: string, o: Partial<Look> = {}): Look => ({ shirt: '#cfe0ee', legs, skin, tall: 1.5, tee: true, hairdo: 'quiff', lite: true, ...o }), girl = (skin: string, tall: number): Look => ({ shirt: '#cfe0ee', legs: '#f2ead8', kurta: true, scarf: '#8e1d3f', hairdo: 'braid', skin, tall, lite: true });
const CAST: Record<Who, [Look, number, 'smile' | 'calm' | 'worry']> = {
  gran: [{ ...GRAN, drape: true }, 3, 'smile'], lady: [{ shirt: '#d98a2b', legs: '#6b2a4a', kurta: true, scarf: '#6b2a4a', hairdo: 'bun', skin: '#a8683f', tall: 1.55 }, 4, 'calm'], owner: [{ ...LOOKS[5], shirt: '#8a4a6a', legs: '#4a3a30' }, 5, 'calm'], seller: [{ ...LOOKS[12], tall: 1.66 }, 11, 'smile'],
  guru: [{ shirt: '#efe4cc', legs: '#8a7455', kurta: true, hair: '#a9a49c', skin: '#94603a', tall: 1.7 }, 6, 'calm'], boy: [pupil('#8f5733', '#2f3a5a', { tall: 1.42 }), 7, 'worry'], t0: [pupil('#a8683f', '#2f3a5a', { tall: 1.56 }), 1, 'smile'], t1: [pupil('#b87a4e', '#2f3a5a', { tall: 1.62 }), 4, 'smile'], t2: [pupil('#8f5733', '#2f3a5a', { tall: 1.55 }), 9, 'smile'],
  p0: [girl('#a8683f', 1.5), 2, 'worry'], p1: [pupil('#94603a', '#2f3a5a'), 8, 'worry'], p2: [girl('#8f5733', 1.46), 5, 'calm'], p3: [pupil('#b87a4e', '#2f3a5a', { tall: 1.47 }), 12, 'calm'], p4: [girl('#b87a4e', 1.53), 8, 'calm'], teacher: [{ shirt: '#24544f', legs: '#24544f', sari: '#c23b62', skin: '#94603a', tall: 1.6, drape: true }, 9, 'calm'],
};

export class HelpEngine {
  readonly sound = new HelpSound(); private readonly renderer: THREE.WebGLRenderer; private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.06, 420); private street!: Street; private town!: Town; private folk!: Folk; private readonly traffic = new Traffic(); private fleet!: Fleet; private story!: Story;
  private me!: Person; private readonly people = {} as Record<Who, Person>; private glad!: Person; private bags: THREE.Group[] = []; private halo!: THREE.Mesh; private arrow!: THREE.Mesh; private readonly tall = new Map<Person, number>(); private lean = 0;
  private readonly keys = new Set<string>(); private readonly eye = V(); private readonly look = V(); private cut = true; private yaw = 0; private way = -Math.PI / 2; private intro = 0; private noteId = 0; private noteOff = 0; private saysOff = 0; private acts: { a: Act | null; b: Act | null } = { a: null, b: null }; private readonly tmp = V(); private roll = 0; /** her hands on the push rings: how far to the front (0 = on top), how far off the ring */ private readonly push = { a: 0.15, off: 0 }; private happy = false; private lit = -999;
  private raf = 0; private last = 0; private time = 0; private seconds = 0; private dead = false; private ratio: number; private slow = 0; private readonly ro: ResizeObserver;

  constructor(private readonly o: HelpOptions) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.domElement.className = 'cr-canvas'; this.ratio = Math.min(window.devicePixelRatio || 1, o.low ? 1 : 1.5); o.host.appendChild(r.domElement);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(o.host); this.resize(); window.addEventListener('keydown', this.onKeyDown, true); window.addEventListener('keyup', this.onKeyUp, true); window.addEventListener('blur', this.onBlur); document.addEventListener('visibilitychange', this.onHide); r.domElement.addEventListener('webglcontextlost', this.onLost); r.domElement.addEventListener('pointerdown', this.onDown);
    helpHud.set({ ...NEW_HELP, muted: helpHud.get().muted }); this.sound.muted = helpHud.get().muted; this.sound.start();
    void Promise.race([loadFont(o.host), new Promise((ok) => setTimeout(ok, 1500))]).then(() => { if (!this.dead) { try { this.build(); this.raf = requestAnimationFrame(this.frame); } catch (e) { console.error('[help] the street could not be built', e); helpHud.set({ phase: 'broken' }); gameDrawn(); } } });
  }
  private build(): void {
    const street = (this.street = new Street(this.o.low, this.renderer, () => { this.renderer.shadowMap.needsUpdate = true; }, ROW)), { scene, paints, shadow } = street; this.folk = new Folk(paints, shadow); this.town = new Town(paints, street.shiny, shadow, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.35 })); scene.add(this.town.root); this.fleet = new Fleet({ toy: street.shiny } as typeof paints, shadow); scene.add(this.fleet.root); this.traffic.flow({ path: 'D0', mix: 'school', gap: [5, 11] });
    const cloth = this.folk.cloth, person = (k: Look, n: number, mood: 'smile' | 'calm' | 'worry') => { const p = new Person(paints, faced(k, n, mood), shadow, cloth); p.root.visible = false; scene.add(p.root); return p; }; for (const [id, [k, n, m]] of Object.entries(CAST) as [Who, (typeof CAST)[Who]][]) this.people[id] = person(k, n, m); this.glad = person(CAST.boy[0], CAST.boy[1], 'smile');
    this.me = person({ shirt: '#e8b04a', legs: '#33506e', skin: '#9c6239', hair: '#1d1412', tee: true, hairdo: 'quiff', tall: 1.6, pack: '#c2453a' }, 2, 'smile'); this.me.root.visible = true; const bags = ['#f0d49a', '#e6c6a0', '#f0d49a'].map((c, i) => clothBag(paints, c, i === 1 ? '#2f7a72' : '#8e1d3f').root); this.bags = bags; this.people.gran.hand.add(bags[0]); scene.add(bags[1]); this.me.hand.add(bags[2]); bags[1].scale.setScalar(0.97);
    this.halo = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, depthWrite: false })); this.halo.renderOrder = 4; const tri = new THREE.Shape(); tri.moveTo(0, 0.5); tri.lineTo(0.36, -0.24); tri.lineTo(0, -0.06); tri.lineTo(-0.36, -0.24); tri.closePath(); this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23e', transparent: true, opacity: 0.95, depthTest: false })); this.arrow.renderOrder = 9; this.halo.visible = this.arrow.visible = false; scene.add(this.halo, this.arrow);
    this.story = new Story(this.tell); this.renderer.shadowMap.needsUpdate = true; if (this.o.reduced) this.intro = 99; void this.renderer.compileAsync(scene, this.camera).catch(() => {});
  }
  /** What the story wants to show, say or play. */
  private readonly tell = (e: Out): void => {
    if (e.sound === 'engine') this.sound.engine(); else if (e.sound) this.sound[e.sound](); if (e.step) { const eve = e.step === 'papers'; this.street.evening(eve); if (e.step !== 'gran' && e.step !== 'ramp') this.cut = true; this.lit = -999; this.onBlur(); helpHud.set({ step: e.step, note: null, meter: null }); } if (e.line) helpHud.set({ line: e.line }); if (e.film !== undefined) { helpHud.set({ film: e.film }); this.cut = true; }
    if (e.says !== undefined) { helpHud.set({ says: e.says }); this.saysOff = this.time + 7.5; } if (e.note) { this.noteOff = this.time + (e.note.tone === 'good' ? 9 : 8); helpHud.set({ note: { id: ++this.noteId, ...e.note } }); }
  };

  /* ---------------------------------------------------------------- input */
  private readonly onKeyDown = (e: KeyboardEvent) => { const { phase } = helpHud.get(), code = e.code; if (!KEYS.test(code) || e.ctrlKey || e.metaKey || e.altKey) return; if ((code === 'Space' || code === 'Enter') && phase !== 'play' && phase !== 'intro' && e.target instanceof HTMLButtonElement) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.key(code, true); };
  private readonly onKeyUp = (e: KeyboardEvent) => this.key(e.code, false);
  key(code: string, on: boolean): void {
    this.o.onKey(code, on); if (!on) { this.keys.delete(code); return; } const { phase, muted } = helpHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'won' || phase === 'broken' || !this.story) return;
    if (code === 'Escape' || code === 'KeyP') { this.pause(phase !== 'paused'); return; } if (code === 'KeyM') { this.setMuted(!muted); return; } if (phase === 'intro') { this.intro = 99; return; } if (phase === 'paused') return; this.keys.add(code); if (code === 'Enter') this.skip(); if (code === 'Space') this.acts.a?.go(); if (code === 'KeyF') this.acts.b?.go(); if (code === 'Space' || code === 'KeyF') this.acts = { a: null, b: null };
  }
  /** On with the story: only a scene without play can be skipped. */
  skip(): void { if (this.story.film > 0) this.story.subT = 98; }
  private readonly onBlur = () => { for (const k of this.keys) this.o.onKey(k, false); this.keys.clear(); };
  private readonly onHide = () => { if (document.hidden) this.pause(true); };
  private readonly onLost = (e: Event) => { e.preventDefault(); helpHud.set({ phase: 'broken' }); };
  private readonly onDown = () => { const { phase } = helpHud.get(); if (phase !== 'paused') this.sound.start(); if (phase === 'intro') this.intro = 99; };
  pause(on: boolean): void { const { phase } = helpHud.get(); if (on && (phase === 'play' || phase === 'intro')) { this.onBlur(); this.sound.hush(true); helpHud.set({ phase: 'paused' }); } if (!on && phase === 'paused') { this.sound.hush(false); helpHud.set({ phase: this.intro < INTRO ? 'intro' : 'play' }); } }
  setMuted(m: boolean): void { this.sound.setMuted(m); helpHud.set({ muted: m }); }
  private down(...c: string[]): boolean { return c.some((k) => this.keys.has(k)); }

  /* ---------------------------------------------------------------- people and things */
  /** A place near a person, in metres: x to the side of the right hand, y up, z to the front. */
  private at(p: Person, x: number, y: number, z: number, out = V()): THREE.Vector3 { const a = p.root.rotation.y, s = Math.sin(a), c = Math.cos(a), r = p.root.position; return out.set(r.x + c * x + s * z, r.y + y, r.z - s * x + c * z); }
  private stand(p: Person, b: { x: number; z: number; yaw: number }, dt: number, seat = 0): void { const g = groundAt(b.x, b.z) + seat, y = this.tall.get(p); const h = y === undefined || dt <= 0 || Math.abs(g - y) > 0.6 ? g : damp(y, g, 16, dt); this.tall.set(p, h); p.root.position.set(b.x, h, b.z); p.root.rotation.y = b.yaw; }
  private hold(p: Person, i: 0 | 1, x: number, y: number, z: number, soft = 0): void { p.grip = 1; p.use[i] = 1; p.soft[i] = soft; this.at(p, x, y, z, p.reach[i]); }
  private draw(dt: number): void {
    const s = this.story, m = s.me, L = s.all, me = this.me, T = this.town, says = helpHud.get().says?.[0], bright = s.step === 'gate' && s.book === 'his'; if (bright !== this.happy) { this.happy = bright; this.people.boy.mood(this.glad); }
    for (const [id, p] of Object.entries(this.people) as [Who, Person][]) { const b = L[id]; p.root.visible = b.here; if (!p.root.visible) { this.tall.delete(p); continue; } p.grip = 0; p.use[0] = p.use[1] = 0; p.soft[0] = p.soft[1] = 0; p.bend = 0; p.nod = 0; this.stand(p, b, dt, id === 'lady' ? 0.06 : 0); const f = smooth(b.flinch * 1.6); if (f > 0) { p.root.position.x -= Math.sin(b.yaw) * 0.09 * f; p.root.position.z -= Math.cos(b.yaw) * 0.09 * f; p.bend = 0.12 * f; } p.pose = 'free'; this.person(id, p, b, says); }
    // he himself
    this.stand(me, m, dt); me.grip = 0; me.use[0] = me.use[1] = 0; me.soft[0] = me.soft[1] = 0; me.bag = damp(me.bag, s.carry === 'bag' ? 1 : 0, 9, dt); me.pose = 'free'; me.speak = says === 'You' && this.saysOff - this.time > 6 ? 0.7 : 0; if (me.speak || s.standing) me.pose = s.standing ? 'fold' : 'ask'; if (s.standing) me.pose = 'free';
    if (typeof s.carry === 'number') { this.hold(me, 0, -0.27, 0.9, 0.42); this.hold(me, 1, 0.27, 0.9, 0.42); } if (s.follow === 'guru') this.hold(me, 0, -0.17, 0.98, 0.27); const mine = s.papers.filter((p) => p.taken === 'me').length; if (s.step === 'papers' && mine) { this.hold(me, 0, -0.1, 0.98, 0.32); this.hold(me, 1, 0.1, 0.98, 0.32); } this.lean = damp(this.lean, 0, 5, dt); me.bend = this.lean; me.update(dt, m.v); if (me.step) this.sound.foot(0.2, 0, true); for (const id of Object.keys(L) as Who[]) if (L[id].here) this.people[id].update(dt, id === 'lady' ? 0 : L[id].v);
    // the bags of the grandmother
    const early = s.step === 'gran' || s.step === 'ramp'; this.bags[0].visible = early && s.carry !== 'bag'; this.bags[1].visible = early || s.step === 'papers'; this.bags[2].visible = s.carry === 'bag'; if (this.bags[1].visible) { this.bags[1].position.copy(this.people[early ? 'gran' : 'guru'].reach[0]); this.bags[1].rotation.y = (early ? L.gran : L.guru).yaw; }
    // crates, scooter, chair, cane, book
    T.crates.forEach((c, i) => { c.visible = early; if (s.carry === i) { this.at(me, 0, 0.72, 0.44, c.position); c.rotation.y = m.yaw; } else { const q = s.crates[i]; c.position.set(q.x, groundAt(q.x, q.z), q.z); c.rotation.set(0, 0.08 * (i ? -1 : 1), !q.free ? 0.083 : 0); } }); const sc = s.scooter; T.scooter.visible = sc.here; T.scooter.position.set(sc.x, sc.z > -134.6 ? lerp(0.15, 0, smooth((sc.z + 134.6) / 0.6)) : 0.15, sc.z); T.scooter.rotation.y = sc.yaw;
    const w = L.lady; T.chair.visible = w.here; if (w.here) { const fx = Math.sin(w.yaw) * 0.3, fz = Math.cos(w.yaw) * 0.3, a = groundAt(w.x + fx, w.z + fz), b = groundAt(w.x - fx, w.z - fz), y = (a + b) / 2, tilt = -Math.atan2(clamp(a - b, -0.06, 0.06), 0.6); T.chair.position.set(w.x, y, w.z); T.chair.rotation.set(tilt, w.yaw, 0, 'YXZ'); const p = this.people.lady; p.root.rotation.set(tilt, w.yaw, 0, 'YXZ'); this.drive(w.v, dt); for (const q of T.wheels) q.rotation.x = this.roll; }
    const g = L.guru; T.cane.visible = g.here; if (g.here) { const p = this.people.guru, h = p.hand.getWorldPosition(V()), move = clamp(g.v / 0.8, 0, 1), sweep = Math.sin(this.time * 4.4) * 0.3 * move, tip = this.at(p, 0.1 + sweep, 0.02, lerp(0.42, 0.98, move)); if (s.follow === 'guru') { tip.lerp(this.at(p, 0.42 + sweep * 0.35, 0.02, 0.6), 0.85); } const d = tip.sub(h); T.cane.position.copy(h); T.cane.scale.y = d.length(); T.cane.quaternion.setFromUnitVectors(DOWN, d.normalize()); }
    T.book.visible = s.step === 'gate' && L.boy.here; if (T.book.visible) { if (s.book === 'theirs') { const p = this.people.t1; p.hand.getWorldPosition(T.book.position); T.book.position.y += s.sub === 'give' ? 0.02 : 0.1; T.book.rotation.set(s.sub === 'give' ? 0 : 1.2, p.root.rotation.y, 0); } else { this.at(this.people.boy, 0, 0.93, 0.27, T.book.position); T.book.rotation.set(-0.5, L.boy.yaw, 0); } }
    this.sheets(); const bus = s.bus; T.bus.visible = s.step === 'bus' && bus.phase !== 'away'; T.bus.position.x = bus.x; T.number(bus.no); if (T.bus.visible && bus.v > 0.3 && Math.floor(this.time * 5) !== Math.floor((this.time - dt) * 5)) this.sound.engine(clamp(1 - Math.abs(bus.x - m.x) / 50, 0.1, 1));
  }
  /** She drives: her hands go to the front WITH the ring, let go, come back above it and take hold again. When she stops they rest on it. */
  private drive(v: number, dt: number): void {
    this.roll += (v * dt) / 0.306; const P = this.push, FROM = -0.42, PUSH = 1.2, ALL = 2.75, c = this.roll % ALL, go = v > 0.12, k = clamp((c - PUSH) / (ALL - PUSH), 0, 1);
    const a = !go ? 0.12 : c < PUSH ? FROM + c : lerp(FROM + PUSH, FROM, smooth(k)), off = go && c >= PUSH ? Math.sin(k * Math.PI) : 0; P.a = damp(P.a, a, go ? 30 : 5, dt); P.off = damp(P.off, off, 24, dt);
  }
  /** What one of them does with the hands and the face. */
  private person(id: Who, p: Person, b: Body, says: string | undefined): void {
    const s = this.story, talks = ({ gran: 'The grandmother', lady: 'The woman', owner: 'The scooter’s owner', guru: 'The man', boy: 'The new boy', teacher: 'The teacher' } as Partial<Record<Who, string>>)[id] === says && !!says; p.speak = talks && this.saysOff - this.time > 3.6 ? 0.6 : 0; if (id === 'boy' && s.step === 'papers') p.speak = 0; const calm = b.v < 0.2, pick = s.step === 'papers' && s.sub !== 'end' ? s.picks(id) : 0;
    const have = s.step === 'papers' ? s.papers.filter((q) => q.taken === id).length : 0; if (have && id !== 'lady') { this.hold(p, 0, -0.1, p.size * 0.93, 0.29); this.hold(p, 1, 0.1, p.size * 0.93, 0.29); } if (pick && b.look && id !== 'lady') { p.bend = Math.max(p.bend, pick * 0.75); p.nod = 0.3 * pick; p.use[1] = 1; p.grip = 1; const l = b.look; if (l !== 'me') p.reach[1].set(l[0], 0.2, l[1]); }
    if (id === 'gran') { if (s.step === 'gran' || s.step === 'ramp') { this.hold(p, 0, -0.25, 0.66, 0.05); p.bag = s.carry === 'bag' ? 0 : 1; if (s.sub === 'bye' && s.step === 'gran') p.nod = 0.12; } else p.bag = 0; }
    if (id === 'lady') { p.sit = 1; p.feet[0] = 0.38; p.feet[1] = 0.46; if (have) { this.hold(p, 0, -0.1, 0.74, 0.12); this.hold(p, 1, 0.1, 0.74, 0.12); } else { const { a, off } = this.push, R = RIM.r + 0.04 + off * 0.07; for (const i of [0, 1] as const) this.hold(p, i, (i ? 1 : -1) * (RIM.x + 0.032 + off * 0.03), RIM.y - 0.06 + Math.cos(a) * R, RIM.z + Math.sin(a) * R, 0.55); p.bend = Math.max(p.bend, 0.16 + a * 0.22); if (talks) { p.use[1] = 0; p.pose = 'ask'; } } if (pick) p.nod = 0.35; }
    if (id === 'guru') { this.hold(p, 1, 0.2, 0.93, 0.27); if (s.follow === 'guru') { this.at(this.me, -0.2, 0.99, -0.1, p.reach[0]); p.use[0] = 1; p.soft[0] = 0.35; } if (s.step === 'papers') this.hold(p, 0, -0.27, 0.78, 0.12); p.nod = -0.04; }
    if (id === 'owner' && s.scooter.k > 0 && s.scooter.k < 1 && !b.way.length) { const c = s.scooter, a = c.yaw; p.grip = 1; p.use[0] = 1; p.reach[0].set(c.x + Math.cos(a) * 0.29 + Math.sin(a) * 0.36, 1.1, c.z - Math.sin(a) * 0.29 + Math.cos(a) * 0.36); } if (id === 'seller' && calm) { p.grip = 1; p.use[1] = 1; this.at(p, 0.16, 1.16 + Math.sin(this.time * 2.2) * 0.04, 0.46, p.reach[1]); }
    if (s.step !== 'gate') return; const quiet = s.joined >= 3 || s.sub !== 'stand' && s.sub !== 'meet';
    if (id === 't1' && s.book === 'theirs') { if (s.sub === 'give') { p.grip = 1; p.use[1] = 1; const B = s.all.boy, k = smooth(s.subT / 1.2); p.reach[1].set(lerp(b.x, B.x, 0.5 * k + 0.1), lerp(1.4, 1.05, k), lerp(b.z, B.z, 0.5 * k + 0.1)); } else p.pose = quiet ? 'ask' : 'high'; } if ((id === 't0' || id === 't2') && calm && !quiet) { p.pose = id === 't0' ? 'cheer' : 'ask'; p.speak = 0.7; }
    if (id === 'boy') { if (s.book === 'his') { this.hold(p, 0, -0.08, 0.9, 0.25); this.hold(p, 1, 0.08, 0.9, 0.25); } else if (s.sub === 'meet' || s.sub === 'stand') { p.nod = s.joined ? 0 : 0.24; p.pose = s.talk === 'none' ? 'fold' : 'free'; } } if (id === 'teacher' && s.sub === 'told') p.pose = 'ask'; if (id[0] === 'p' && calm && !b.way.length && s.joined <= +id[1]) p.pose = +id[1] % 2 ? 'fold' : ('free' as Pose);
  }
  /** The pages: they fly, they lie on the footpath, they are in somebody's hands. */
  private sheets(): void {
    const s = this.story, fly = clamp(s.t / 2.3, 0, 1), n = new Map<string, number>(); this.town.papers.forEach((q, i) => {
      const p = s.papers[i]; q.visible = s.step === 'papers' && !!p; if (!p) return; if (p.taken) { const k = n.get(p.taken) ?? 0; n.set(p.taken, k + 1); const h = p.taken === 'me' ? this.me : this.people[p.taken as Who], sits = p.taken === 'lady'; this.at(h, 0, (sits ? 0.76 : p.taken === 'me' ? 1.0 : h.size * 0.95) + k * 0.007, sits ? 0.16 : 0.33, q.position); q.rotation.set(-0.35, h.root.rotation.y + (k - 1) * 0.06, 0); return; }
      const k = smooth(clamp(fly * 1.4 - (i % 5) * 0.09, 0, 1)), a = i * 1.9; q.position.set(lerp(10.25, p.x, k), 0.158 + (1 - k) * 1.0 + Math.sin(k * Math.PI) * (1.1 + (i % 3) * 0.4), lerp(-136, p.z, k)); q.rotation.set(Math.sin(k * 9 + a) * (1 - k) * 1.2, a + (1 - k) * 5, Math.cos(k * 8 + a) * (1 - k) * 1.1); });
  }

  /* ---------------------------------------------------------------- one frame */
  private readonly frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const raw = this.last ? (now - this.last) / 1000 : 0.016; this.last = now; const { phase } = helpHud.get(); if (phase === 'paused' || phase === 'broken') return; this.tick(Math.min(raw, 0.05)); this.renderer.render(this.street.scene, this.camera); gameDrawn();
    this.slow = raw > 0.2 || this.time < 4 ? 0 : this.slow * 0.98 + (raw > 0.04 ? 0.02 : 0); if (this.slow > 0.7 && this.ratio > 0.8) { this.slow = 0; this.ratio = this.ratio > 1 ? 1 : 0.8; this.resize(); }
  };
  tick(dt: number): void {
    this.time += dt; u.uTime.value = this.time; const s = this.story, m = s.me; if (helpHud.get().phase === 'intro') { this.intro += dt; if (this.intro >= INTRO) helpHud.set({ phase: 'play' }); } const play = helpHud.get().phase === 'play'; this.yaw = damp(this.yaw, play ? (this.down('KeyQ') ? 1.1 : 0) - (this.down('KeyE') ? 1.1 : 0) : 0, 7, dt);
    if (play) { this.seconds += dt; let x = 0, y = 0; if (this.down('KeyA', 'ArrowLeft')) x--; if (this.down('KeyD', 'ArrowRight')) x++; if (this.down('KeyW', 'ArrowUp')) y++; if (this.down('KeyS', 'ArrowDown')) y--; if (!x && !y) this.way = this.heading; // while he walks, the keys keep their direction, also when the camera turns
      const a = this.way + this.yaw * 0.9, fx = Math.sin(a), fz = Math.cos(a); const had = s.papers.filter((p) => p.taken === 'me').length; s.update(dt, fx * y - fz * x, fz * y + fx * x, this.down('ShiftLeft', 'ShiftRight'), this.down('Space')); if (s.papers.filter((p) => p.taken === 'me').length !== had) this.lean = 0.9; if (s.done) { this.end(); } }
    this.traffic.update(dt, []); this.fleet.draw(this.traffic.all, dt, this.time); this.draw(dt); this.street.update(dt, this.time, m.x, m.z, this.traffic.signal); if (Math.abs(this.lit - m.x) > 9) { this.lit = m.x; this.street.light(-136, m.x); this.renderer.shadowMap.needsUpdate = true; }
    if (this.noteOff && this.time > this.noteOff) { this.noteOff = 0; helpHud.set({ note: null }); } if (this.saysOff && this.time > this.saysOff && s.film <= 0) { this.saysOff = 0; helpHud.set({ says: null }); } this.view(dt); this.guide(play);
  }
  private get side(): boolean { const s = this.story; return s.step === 'ramp' || s.step === 'papers' || (s.step === 'gate' && (s.talk !== 'none' || s.me.x < 7.6) && s.sub !== 'go' && s.sub !== 'quiet'); }
  /** Where the camera looks when he walks: along the street, or from the road at the houses; into the school at the end of part 4. */
  private get heading(): number { const s = this.story; return this.side || (s.step === 'gate' && (s.sub === 'go' || s.sub === 'quiet')) ? Math.PI : -Math.PI / 2; }
  private view(dt: number): void {
    const s = this.story, m = s.me, w = s.who, c = this.camera, intro = helpHud.get().phase === 'intro' || (helpHud.get().phase === 'paused' && this.intro < INTRO), sub = s.sub, fov = 50 + (c.aspect < 1.3 ? 14 : 0); if (Math.abs(c.fov - fov) > 0.1) { c.fov = fov; c.updateProjectionMatrix(); } let e: THREE.Vector3, l: THREE.Vector3, k = 3.4; const a = this.heading + this.yaw, fx = Math.sin(a), fz = Math.cos(a);
    if (intro) { const q = smooth(this.intro / INTRO); e = V(lerp(56, 51, q), lerp(5.4, 2.7, q), lerp(-131.5, -134, q)); l = V(lerp(36, 43, q), lerp(2.2, 1.1, q), -136.4); k = 9; }
    else if (sub === 'end') { e = V(10.1, 1.8, -131.7); l = V(10.1, 1.02, -137); k = 2; } else if (sub === 'told') { e = V(-1.35, 1.72, -145.4); l = V(0.2, 1.12, -142.1); } else if (s.step === 'bus' && sub === 'bye') { e = V(STOP.x + 2.9, 1.75, -136.7); l = V(STOP.x + 0.1, 1.42, -134.2); } else if (sub === 'give') { e = V(4.9, 1.75, -133.1); l = V(4.1, 1.12, -137); k = 2.6; }
    else if (s.talk === 'asked' || (s.talk === 'ok' && s.subT < 2.2 && s.step !== 'papers' && Math.hypot(w.x - m.x, w.z - m.z) < 2)) { // two people, seen from the side, so that nobody hides the other one; at the gate from above, between the three others
      const x = (m.x + w.x) / 2, z = (m.z + w.z) / 2, dx = w.x - m.x, dz = w.z - m.z, d = Math.hypot(dx, dz) || 1; let px = -dz / d, pz = dx / d; if (pz < 0) { px = -px; pz = -pz; } if (pz < 0.5) { px = s.step === 'ramp' ? -0.87 : 0.87; pz = 0.5; }
      e = s.step === 'gate' ? V(6.5, 2.9, -134.4) : V(x + px * 3, 1.72, Math.min(-131.9, z + pz * 3)); l = V(x, w.id === 'lady' ? 1.0 : s.step === 'gate' ? 0.95 : 1.18, z); k = 2.8; }
    else if (s.step === 'gate' && (sub === 'go' || sub === 'quiet')) { e = V(m.x - fx * 4 , 2.5, m.z - fz * 4); l = V(m.x * 0.7 + fx * 2, 1.0, m.z + fz * 2.5); }
    else if (sub === 'stand' && Math.hypot(w.x - m.x, w.z - m.z) < 1.5) { e = V(6.9, 3.1, -133.5); l = V(4.3, 1, -137); k = 2.4; } // near him, so that nobody hides the boy
    else if (this.side) { const d = s.step === 'papers' ? 5.2 : 6.1; e = V(m.x - fx * d, d * 0.49, Math.min(-130.6, m.z - fz * d)); l = V(m.x + fx * 1.2, 1.0, m.z + fz * 1.2); }
    else if (s.step === 'bus' && (sub === 'wait' || sub === 'board' || sub === 'wrongBus')) { e = V(-15.4 + fz * 1.5, 2.3, -135.7); l = V(-21.6, 1.5, -133.7); k = 2; } // the number over its front window must be easy to read
    else { const z0 = s.step === 'bus' ? -135.35 : s.step === 'gran' && m.x > 39.6 ? -136.5 : -133.1; // beside the tea stall, never through it
      e = V(m.x - fx * 4.3, 2.55, this.yaw ? clamp(m.z - fz * 4.3 + 1.2, -137.4, -132.6) : lerp(m.z, z0, s.step === 'gran' ? 1 : 0.8)); l = V(m.x + fx * 2.6, 1.15, m.z + fz * 2.6); }
    if (this.cut) { this.cut = false; this.eye.copy(e); this.look.copy(l); this.way = this.heading; } else for (const q of ['x', 'y', 'z'] as const) { this.eye[q] = damp(this.eye[q], e[q], k, dt); this.look[q] = damp(this.look[q], l[q], k + 0.8, dt); } c.position.copy(this.eye); c.up.copy(UP); c.lookAt(this.look);
  }
  /** The arrow shows where somebody is, the ring what the key belongs to. */
  private guide(on: boolean): void {
    const s = this.story, m = s.me, L = s.all; this.acts = on ? s.acts() : { a: null, b: null }; const { a, b } = this.acts, at = a?.at ?? b?.at ?? null; let to: [number, number] | null = null; const w = s.who; if (on && s.film <= 0 && !a) { if (s.talk === 'none' && s.step !== 'papers') to = [w.x, w.z]; if (s.sub === 'walk' && Math.hypot(w.x - m.x, w.z - m.z) > 2.4) to = [w.x, w.z]; if (typeof s.carry === 'number') to = [30.05, -137.4]; if (s.sub === 'lead') to = [-21.6, -135.5]; if (s.sub === 'quiet' || s.sub === 'stand') to = [L.boy.x, L.boy.z]; if (s.sub === 'go') to = m.z > -138 && Math.abs(m.x) > 1 ? [0, -136.8] : [0, -143]; if (s.sub === 'pick') { const p = s.papers.filter((q) => q.by === 'me' && !q.taken).sort((p, q) => Math.hypot(p.x - m.x, p.z - m.z) - Math.hypot(q.x - m.x, q.z - m.z))[0]; if (p) to = [p.x, p.z]; } }
    const g = groundAt(m.x, m.z); this.halo.visible = !!at && s.film <= 0; if (at) { this.halo.position.set(at[0], groundAt(at[0], at[1]) + 0.03, at[1]); this.halo.scale.setScalar((w.id === 'lady' && at[0] === w.x ? 1.35 : 1) + Math.sin(this.time * 5) * 0.05); } const far = to ? Math.hypot(to[0] - m.x, to[1] - m.z) : 0; this.arrow.visible = !!to && far > 1.2; if (to) { const x = (to[0] - m.x) / (far || 1), z = (to[1] - m.z) / (far || 1); this.arrow.position.set(m.x + x * 1.05, g + 0.2, m.z + z * 1.05); this.arrow.rotation.y = Math.atan2(-x, -z); }
    const h = helpHud.get(), ta = a?.text ?? null, tb = b?.text ?? null, wait = s.talk === 'asked', meter = s.step === 'gate' && s.sub === 'stand' ? { name: 'They stand with him', k: s.joined / 5 } : s.step === 'papers' && s.sub === 'pick' ? { name: 'Your project', k: s.papers.filter((p) => p.taken).length / s.papers.length } : null; if (h.a !== ta || h.b !== tb || h.waiting !== wait || h.touched !== s.touched || h.hasty !== s.hasty) helpHud.set({ a: ta, b: tb, waiting: wait, touched: s.touched, hasty: s.hasty }); if (h.meter?.k !== meter?.k || h.meter?.name !== meter?.name) helpHud.set({ meter });
    if (!ta && !tb) return; const q = this.tmp.set(at?.[0] ?? m.x, g + 0.05, at?.[1] ?? m.z).project(this.camera), d = this.renderer.domElement; this.o.promptEl.style.transform = `translate(${clamp(((q.x + 1) / 2) * d.clientWidth, 230, Math.max(231, d.clientWidth - 230))}px, ${clamp(((1 - q.y) / 2) * d.clientHeight + 20, 80, d.clientHeight - (d.clientWidth < 900 ? 170 : 74))}px) translate(-50%, 0)`;
  }
  private end(): void { const { touched, hasty } = this.story, seconds = Math.floor(this.seconds), stars = 1 + (touched ? 0 : 1) + (hasty ? 0 : 1); saveResult(HELP_GAME, { stars, seconds }); helpHud.set({ phase: 'won', film: null, stars, seconds, note: null, a: null, b: null, says: null }); this.sound.win(); }
  private resize(): void { const w = Math.max(1, this.o.host.clientWidth), h = Math.max(1, this.o.host.clientHeight); this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  /** For tests on localhost only: straight to a part, and the story itself. */
  skipTo(step: 'gran' | 'ramp' | 'bus' | 'gate' | 'papers'): Story { this.intro = 99; helpHud.set({ phase: 'play' }); if (process.env.NODE_ENV !== 'production') { this.story.begin(step); this.cut = true; } return this.story; }
  dispose(): void {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.sound.close(); window.removeEventListener('keydown', this.onKeyDown, true); window.removeEventListener('keyup', this.onKeyUp, true); window.removeEventListener('blur', this.onBlur); document.removeEventListener('visibilitychange', this.onHide); this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost); this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    if (this.street) { disposeAll(this.street.scene); this.town?.dispose(); this.folk?.dispose(); this.street.dispose(); } this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
