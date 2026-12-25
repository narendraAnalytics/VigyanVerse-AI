// Superbug Survival, job 2 "Drop the medicine": first a guess, then the drop falls, the medicine runs through the dish and the
// student sees who is left. Then the question that matters: did the medicine make them strong, or were they different before?
import * as THREE from 'three';
import { bugHud, type Ask } from '@/lib/superbug-store';
import { clock } from '@/lib/cell-rescue-store';
import { nameTag } from '../cell-rescue/world';
import type { JobTools, Mark } from './odd';
import { DISH, GROUND, makeCurtain, makeDropper, makeGrains, u } from './world';

const GUESS: Omit<Ask, 'at' | 'out'> = { id: 'guess', title: 'A medicine is coming into the dish. Who will be alive after it?', hint: 'Click an answer, or choose with A / D and press Space. A guess is never a wrong move.', options: ['Nobody', 'Only the marked ones', 'Everybody'] };
const WHY: Omit<Ask, 'at' | 'out'> = { id: 'why', title: 'These three are alive. Why?', hint: 'Think of what you did before the medicine came. Click, or choose with A / D and press Space.', options: ['The medicine made them strong', 'They were already different'] };
const HIGH = 9.5, READY = 2.6;

/** Space before a choice: nothing is said yet, but the marker appears. */
export function nudge(ask: Ask, sound: JobTools['sound']): void { sound.tick(); bugHud.set({ ask: { ...ask, at: ask.options.findIndex((_, k) => !ask.out.includes(k)) } }); }

export class MedicineJob {
  state: 'off' | 'guess' | 'ready' | 'fall' | 'wave' | 'look' | 'why' | 'done' = 'off';
  wrong = 0;
  /** Space was pressed away from the dropper: the probe flies there by itself */
  auto = false;
  private second: { line: string; done: () => void } | null = null;
  private readonly dropper: ReturnType<typeof makeDropper>;
  private readonly curtain = makeCurtain();
  readonly grains: THREE.Points;
  private readonly tags: { s: THREE.Sprite; m: Mark; row: number }[] = [];
  /** where the drop falls, and how far the medicine runs (job 4: one sample) */
  readonly center = new THREE.Vector3();
  private reach = 0;
  private t0 = 0;
  private y = HIGH + 8;
  private fall = 0;
  private guessed = -1;
  private pops = 0;
  private at = 0;
  private readonly spot = new THREE.Vector3();

  constructor(private readonly t: JobTools, glow: THREE.Texture, low: boolean, private readonly marks: Mark[], private readonly changed: () => void, private readonly finish: () => void) {
    this.dropper = makeDropper(glow); this.grains = makeGrains(low); this.grains.visible = false;
    t.scene.add(this.dropper.group, this.curtain, this.grains);
  }

  start(): void { this.state = 'guess'; this.t0 = 0; }
  /** Job 3: the same dropper and the same medicine a second time. `line` = what is said while it runs, `done` = when it has passed. */
  again(line: string, done: () => void, at?: { x: number; z: number }, reach?: number): void {
    if (at && reach) { this.center.set(at.x, 0, at.z); this.reach = reach; u.uWaveAt.value.set(at.x, at.z); u.uReach.value = reach; }
    this.second = { line, done }; this.state = 'ready'; this.auto = !!at; this.t0 = 0; this.y = HIGH + 8; u.uWave.value = u.uMist.value = 0;
    const { group, drop, light } = this.dropper; group.visible = drop.visible = light.visible = true; drop.position.y = 0;
  }
  /** Job 3 begins: the times over the three go away. */
  hideTimes(): void { for (const { s } of this.tags) s.visible = false; }
  /** the camera sees the whole dish while the medicine works */
  get asking(): boolean { return this.state === 'look' || this.state === 'why'; }
  get wide(): number { return this.state === 'wave' ? 1 : this.asking ? 1 : 0; }
  goal(): THREE.Vector3 | null { return this.state === 'ready' ? this.spot.copy(this.center) : null; }
  /** Wherever Space does something here, its label says so. */
  prompt(p: THREE.Vector3): { text: string; at: THREE.Vector3 } | null {
    if (this.waiting) return { text: 'Go on', at: this.spot.copy(p) };
    return this.state === 'ready' && !this.auto ? { text: 'Drop the medicine', at: this.spot.copy(this.near(p) ? this.center : p) } : null;
  }
  /** all three are marked, the question is about to come */
  private get waiting(): boolean { return this.state === 'guess' && !bugHud.get().ask && this.t0 > 0.5; }
  private near(p: THREE.Vector3): boolean { return this.state === 'ready' && Math.hypot(p.x - this.center.x, p.z - this.center.z) < 3.4; }

  act(p: THREE.Vector3): void {
    if (this.waiting) { this.t0 = 99; return; }
    if (this.state !== 'ready') return;
    if (!this.near(p)) { if (!this.auto) { this.auto = true; this.t.sound.dash(); bugHud.set({ line: 'Your probe flies to the dropper. Watch the drop!' }); } return; }
    this.auto = false; this.state = 'fall'; this.fall = 0; this.at = this.t.clock(); this.t.sound.drip();
  }

  /** The student's answer to the question on the screen. */
  answer(i: number): void {
    const ask = bugHud.get().ask, { t } = this;
    if (!ask || ask.out.includes(i)) return;
    if (i < 0) { nudge(ask, t.sound); return; }
    if (ask.id === 'guess') {
      this.guessed = i; this.state = 'ready'; this.dropper.group.visible = true;
      t.sound.grab(0); bugHud.set({ ask: null, line: 'You will soon see it. Press Space to let one drop fall. Your probe flies to the dropper by itself.' });
      return;
    }
    if (i === 0) {
      this.wrong += 1; t.sound.wrong(); bugHud.set({ ask: { ...ask, at: 1, out: [0] } });
      this.showTimes();
      t.say('wrong', `Look at the times. You marked the last one at ${clock(Math.max(...this.marks.map((m) => m.at)))}, and the medicine came at ${clock(this.at)}. They already had their pumps.`, 'bugDiffer');
      this.changed(); return;
    }
    this.state = 'done'; bugHud.set({ ask: null });
    t.sound.step(); this.showTimes();
    t.say('good', 'Right! The medicine did not make them strong. Most bacteria died, and the few that were different lived on.', 'fewLive');
    this.finish();
  }
  /** Over each mark: when it was set, and when the medicine came. */
  private showTimes(): void {
    if (this.tags.length) return;
    this.marks.forEach((m) => [`Marked at ${clock(m.at)}`, `Medicine at ${clock(this.at)}`].forEach((text, row) => { const s = nameTag(text, row ? '#dcd2fff5' : '#ffe0a6f5', row ? '#2c1a63' : '#4a2504', 1); s.material.color.setScalar(0.66); this.t.scene.add(s); this.tags.push({ s, m, row }); }));
  }

  update(dt: number, time: number, playing: boolean, far: number): void {
    const { t } = this, { group, drop, light } = this.dropper;
    this.t0 += dt;
    if (this.state === 'guess' && playing && !bugHud.get().ask && this.t0 > 3.2) bugHud.set({ ask: { ...GUESS, at: -1, out: [] }, line: 'All three are marked. Now think ahead: what will the medicine do to them, and to the others?' });
    if (group.visible) {
      const up = this.state === 'ready' || this.state === 'fall' ? READY : HIGH + 14;
      this.y = THREE.MathUtils.damp(this.y, up, this.state === 'ready' ? 2.2 : 1.1, dt); group.position.set(this.center.x, this.y + Math.sin(time * 1.2) * 0.08, this.center.z);
      if (this.state !== 'ready' && this.state !== 'fall' && this.y > HIGH + 12) group.visible = false;
      const k = 1 + 0.05 * Math.sin(time * 3.1); drop.scale.set(1 / k, k, 1 / k); light.material.opacity = 0.42 + 0.12 * Math.sin(time * 3.1);
    }
    if (this.state === 'fall') {
      this.fall += dt; const s = this.fall - 0.35;
      if (s < 0) drop.scale.set(1 - this.fall * 0.5, 1 + this.fall * 1.5, 1 - this.fall * 0.5); else drop.position.y = -7 * s * s - 0.3;
      if (group.position.y + drop.position.y < GROUND + 0.4) this.splash();
    }
    if (this.state === 'wave') {
      const was = u.uWave.value, r = (u.uWave.value = was + dt * (this.reach ? 3.4 : 5.2 + was * 0.12)), edge = this.reach || DISH;
      this.curtain.scale.set(r, 3.4, r); this.curtain.position.set(this.center.x, GROUND + 1.7, this.center.z); this.curtain.visible = !this.reach || r < this.reach; u.uMist.value = 1 - 0.35 * THREE.MathUtils.smoothstep(r, edge * 0.8, edge * 1.4);
      for (const b of t.colony.bugs) {
        const d = Math.hypot(b.x - this.center.x, b.z - this.center.z); if (d >= r - 0.6 || (this.reach && d > this.reach) || b.dead || b.fuse >= 0) continue;
        if (b.strong) { if (d >= was - 0.6) b.busy = 1; continue; }
        b.fuse = 0.05 + Math.random() * 0.5;
        if (Math.random() < 0.4) { t.burst(this.spot.set(b.x, 0.4, b.z), '#b9a4ff', 3, 3.4); if (++this.pops % 5 === 0) t.sound.pop(this.pops); }
      }
      if (r > (this.reach ? this.reach + 3 : DISH + 9)) { this.state = 'look'; this.t0 = 0; this.curtain.visible = false; }
    }
    if (this.state === 'look' || this.state === 'why' || this.state === 'done') u.uMist.value = Math.max(0, u.uMist.value - dt * 0.055);
    // the pumps throw the medicine out again: violet sparks, away from the wall
    const crowd = this.second ? t.colony.bugs : null, every = this.reach ? 6 : crowd ? 0.45 : 16; // in the full dish all of them work, each one shows less
    for (const b of crowd ?? this.marks.map((m) => m.bug)) {
      b.busy = Math.max(0, b.busy - dt * 0.05);
      if (b.busy > 0.05 && u.uMist.value > 0.05 && Math.random() < dt * every) { const k = (Math.random() - 0.5) * 1.8 * b.half; t.burst(this.spot.set(b.x + Math.cos(b.way) * k, 0.5, b.z - Math.sin(b.way) * k), '#a78bff', 2, 4.5); }
    }
    if (this.second && this.state === 'look' && this.t0 > 1.4) { this.state = 'done'; this.second.done(); }
    if (this.state === 'look' && this.t0 > 2.4) {
      this.state = 'why'; this.t0 = 0;
      const g = this.guessed === 1 ? 'Your guess was right: only the marked ones are alive.' : `You guessed “${GUESS.options[this.guessed].toLowerCase()}”. Look: only your three marked ones are alive.`;
      t.say('info', `${g} Their pumps threw the medicine out.`, 'pumps');
      bugHud.set({ ask: { ...WHY, at: -1, out: [] }, line: 'The dish is almost empty, and three are still swimming. Where does their strength come from?' });
    }
    // the times stay clear of the question on the right (superbug.css .is-why): about 48 units of the dish fit into the height
    const w = window.innerWidth, right = w > 1080 ? ((w / 2 - 18 - Math.min(300, w * 0.23)) * 48) / window.innerHeight - 5.8 : 19;
    for (const { s, m, row } of this.tags) {
      const h = 0.62 + far * 1.5, away = 2.3 + far * 3.6; s.scale.set((s.scale.x / s.scale.y) * h, h, 1);
      s.position.set(far > 0.5 ? Math.min(m.bug.x, right) : m.bug.x, 1.2 + far, m.under ? m.bug.z + away + 1.2 + row * h * 1.12 : m.bug.z - away - (1 - row) * h * 1.12);
    }
  }

  private splash(): void {
    const { t } = this;
    this.dropper.drop.visible = false; this.dropper.light.visible = false;
    this.state = 'wave'; this.t0 = 0; u.uWave.value = 0.05; u.uMist.value = 1; this.curtain.visible = true; this.grains.visible = true;
    t.sound.wash(); t.burst(this.spot.copy(this.center), '#c9b8ff', 60, this.reach ? 6 : 11);
    bugHud.set({ line: this.second?.line ?? 'The medicine runs through the whole dish. Watch what it does!', prompt: null });
  }
}
