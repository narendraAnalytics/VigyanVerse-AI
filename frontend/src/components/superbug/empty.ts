// Superbug Survival, job 3 "The empty dish": the three that lived have all the food and all the space. They split again and again,
// the student catches as many as possible (nobody can be fast enough: that is the point), and then the same medicine comes again
// and does nothing. The dropper and the wave are the ones of job 2 (MedicineJob.again).
import * as THREE from 'three';
import { bugHud, type Ask } from '@/lib/superbug-store';
import { clock } from '@/lib/cell-rescue-store';
import type { Bug, Colony } from './colony';
import { nudge, type MedicineJob } from './medicine';
import type { JobTools } from './odd';
import { GROUND, glass, makeRing } from './world';

const AGAIN: Omit<Ask, 'at' | 'out'> = { id: 'again', title: 'The same medicine comes once more. What will it do now?', hint: 'Click an answer, or choose with A / D and press Space. A guess is never a wrong move.', options: ['Kill most of them again', 'Almost nothing'] };
/** How far the net reaches, how long one catch takes, how long the student may catch. */
const REACH = 2.7, PULL = 0.5, REST = 0.35, CATCH = 40;

export class EmptyJob {
  state: 'off' | 'rest' | 'grow' | 'catch' | 'full' | 'guess' | 'medicine' | 'after' | 'done' = 'off';
  caught = 0;
  private target: Bug | null = null;
  private readonly aim = makeRing(new THREE.Color(0.34, 0.95, 0.86), 1.29, 1.38, 0.9);
  private readonly net = makeRing(new THREE.Color(0.4, 1.0, 0.9), 0.95, 1.0, 0);
  private readonly bubbles: { mesh: THREE.Mesh; bug: Bug | null }[] = [];
  private t0 = 0;
  private wait = 0;
  private told = false;
  private hintAt = -9;
  private popAt = 0;
  private shown = -1;
  private guessed = -1;
  /** the dish counts as full with this many */
  private readonly full: number;
  private readonly spot = new THREE.Vector3();

  constructor(private readonly t: JobTools, private readonly med: MedicineJob, low: boolean, private readonly hideMarks: () => void, private readonly finish: () => void) {
    this.full = low ? 170 : 280;
    const ball = new THREE.SphereGeometry(1, 28, 18);
    for (let i = 0; i < 3; i++) { const mesh = new THREE.Mesh(ball, glass(7, '#a8fff0')); mesh.visible = false; mesh.renderOrder = 12; this.bubbles.push({ mesh, bug: null }); t.scene.add(mesh); }
    t.scene.add(this.aim, this.net);
  }

  start(): void { this.state = 'rest'; this.t0 = 0; }
  get on(): boolean { return this.state !== 'off'; }
  get asking(): boolean { return this.state === 'guess' && !!bugHud.get().ask; }
  /** 1 = the camera sees the whole dish (and the probe rests), a little = it steps back while the student hunts */
  get wide(): number { return this.state === 'catch' ? 0.24 : this.state === 'medicine' ? this.med.wide : this.state === 'done' ? 0 : 1; }
  get locked(): boolean { return this.wide === 1; }

  /** Where the next one is, if none is near: the arrow shows the way. */
  goal(p: THREE.Vector3): THREE.Vector3 | null {
    if (this.state !== 'catch' || this.target) return null;
    const b = this.t.colony.nearStrong(p.x, p.z, 99, null);
    return b && Math.hypot(b.x - p.x, b.z - p.z) > 6 ? this.spot.set(b.x, 0, b.z) : null;
  }
  prompt(p: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (this.state === 'medicine') return this.med.prompt(p);
    if (this.state === 'rest' && this.t0 > 1) return { text: 'Go on', at: this.spot.copy(p) };
    return this.state === 'catch' && this.target ? { text: 'Catch it', at: this.spot.set(this.target.x, 0, this.target.z) } : null;
  }

  act(p: THREE.Vector3): void {
    const { t } = this;
    if (this.state === 'medicine') { this.med.act(p); return; }
    if (this.state === 'rest') { if (this.t0 > 1) this.t0 = 99; return; }
    if (this.state !== 'catch' || this.wait > 0) return;
    this.wait = REST; this.net.position.set(p.x, GROUND + 0.5, p.z); this.net.visible = true; this.net.material.opacity = 0.9; this.net.scale.setScalar(0.4);
    const b = this.target, free = this.bubbles.find((x) => !x.bug);
    if (!b || !free) {
      t.sound.bump();
      if (!b && t.clock() - this.hintAt > 6) { this.hintAt = t.clock(); t.say('info', 'The net is empty. Fly closer: when one has a ring round it, press Space.'); }
      return;
    }
    b.lift = 0.001; free.bug = b; this.target = null; this.caught += 1;
    t.sound.give(this.caught - 1); t.burst(this.spot.set(b.x, 0.4, b.z), '#8ff5e4', 12, 4);
    this.show(true);
  }

  answer(i: number): void {
    const ask = bugHud.get().ask; if (!ask || ask.out.includes(i)) return;
    if (i < 0) { nudge(ask, this.t.sound); return; }
    this.guessed = i; this.state = 'medicine'; this.t.sound.grab(0);
    bugHud.set({ ask: null, line: 'Let us see. Press Space: the same medicine falls once more.' });
    this.med.again('The same medicine in the same dish. Watch what it does this time!', () => this.result());
  }

  private result(): void {
    this.state = 'after'; this.t0 = 0; this.t.sound.step();
    this.t.say('good', `${this.guessed === 1 ? 'Your guess was right: not one of them died.' : 'Look: this time not one of them died.'} The first drop killed the ones without pumps. Only the ones with pumps were left to split.`, 'selection');
    this.finish();
  }

  /** What the card on the left shows: caught against swimming. */
  private show(now = false): void {
    const left = Math.max(0, Math.ceil(CATCH - this.t0)), here = this.t.colony.strong;
    if (!now && here === this.shown) return;
    this.shown = here; bugHud.set({ race: { caught: this.caught, here, left: this.state === 'catch' ? clock(left) : null, full: this.full } });
  }

  update(dt: number, time: number, playing: boolean, probe: THREE.Vector3, lift: THREE.Vector3): void {
    this.lifts(dt, lift);
    if (this.state === 'off' || this.state === 'done') return;
    const { t } = this, c: Colony = t.colony, n = c.strong;
    if (playing) this.t0 += dt;
    this.wait = Math.max(0, this.wait - dt);
    // each split: a soft pop and a few sparks
    if (c.fresh.length && time > this.popAt) { this.popAt = time + 0.13; t.sound.pop(n); }
    if (n < 90) for (const b of c.fresh) t.burst(this.spot.set(b.x, 0.4, b.z), '#ffb84a', 4, 3);

    if (this.state === 'rest' && this.t0 > 4.5) {
      this.state = 'grow'; this.t0 = 0; this.hideMarks();
      c.strongGrow = true; c.growth = 1; c.haste = 2.3; c.lively = 2.6; c.room = Math.round(this.full * 1.35);
      bugHud.set({ line: 'All the food and all the space belong to these three. We let time run faster now: watch them!' });
    }
    if (this.state === 'grow') {
      if (!this.told && n > 3 && this.t0 > 1.5) { this.told = true; t.say('info', 'One splits into two equal halves, and each half has pumps like the first one.', 'bugSplit'); }
      this.tick(dt);
      if (n >= 22 || this.t0 > 14) {
        this.state = 'catch'; this.t0 = 0; t.sound.go();
        bugHud.set({ line: 'They split again and again! Catch as many as you can: fly to them and press Space.' }); this.show(true);
      }
    }
    if (this.state === 'catch') {
      c.haste = n < 14 ? 3 : 1.15; // they are always faster than one probe
      const old = this.target; this.target = playing ? c.nearStrong(probe.x, probe.z, REACH, old) : null;
      this.tick(dt);
      if (n >= this.full || this.t0 >= CATCH) {
        this.state = 'full'; this.t0 = 0; this.target = null; c.haste = 2.4; bugHud.set({ prompt: null });
        bugHud.set({ line: 'Stop! Look at the whole dish. It is full again, and this time every one of them has pumps.' }); this.show(true);
      }
    }
    if (this.state === 'full') {
      if (n >= this.full) c.growth = 0;
      this.tick(dt);
      if (!this.said && this.t0 > 1.6) { this.said = true; t.say('info', `You caught ${this.caught}, and still about ${Math.round(n / 10) * 10} are swimming. They split faster than anybody can catch them.`); }
      if (this.t0 > 6.5) { c.growth = 0; this.state = 'guess'; this.show(true); bugHud.set({ ask: { ...AGAIN, at: -1, out: [] }, line: 'Before the medicine, only three had pumps. Now all of them have. What will the same medicine do?' }); }
    }
    if (this.state === 'after' && this.t0 > 6) { this.state = 'done'; bugHud.set({ race: null }); }

    const b = this.target; this.aim.visible = !!b;
    if (b) { this.aim.position.set(b.x, GROUND + 0.4, b.z); this.aim.scale.setScalar((b.half + 0.55) * 0.92 * (1 + 0.04 * Math.sin(time * 9))); }
    if (this.net.visible) { const m = this.net.material; this.net.scale.setScalar(THREE.MathUtils.damp(this.net.scale.x, REACH, 12, dt)); m.opacity = Math.max(0, m.opacity - dt * 2.4); this.net.visible = m.opacity > 0.01; }
  }
  private said = false;
  private every = 0;
  private tick(dt: number): void { this.every -= dt; if (this.every < 0) { this.every = 0.25; this.show(this.state === 'catch'); } }

  /** A caught one rises to the probe in a bubble, gets small and is gone. */
  private lifts(dt: number, to: THREE.Vector3): void {
    for (const x of this.bubbles) {
      const b = x.bug; if (!b) continue;
      b.lift = Math.min(1, b.lift + dt / PULL); const k = b.lift * b.lift, near = Math.min(1, k * dt * 22);
      b.x += (to.x - b.x) * near; b.z += (to.z - b.z) * near; b.y += (to.y - b.y) * near;
      x.mesh.visible = true; x.mesh.position.set(b.x, b.y, b.z); x.mesh.scale.setScalar(Math.max(0.05, (b.half + 0.75) * Math.min(1, b.lift * 6) * (1 - 0.85 * k)));
      if (b.lift >= 1) { x.bug = null; x.mesh.visible = false; this.t.burst(this.spot.copy(to), '#ffce7a', 5, 3); }
    }
  }
}
