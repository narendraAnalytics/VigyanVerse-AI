// The AI Detective, job 2: search the corridor (NCERT's Check 2, Claim type: a specific claim calls for a specific check). In any order:
// measure the paw print with a ruler of light and compare it with the chart on the wall; hold the clock in the video against the real
// one; turn the shadow to where the lamp must throw it. While a tool is out the drone stands still and A / D work the tool.
import * as THREE from 'three';
import { detectiveHud, type AnyFact, type Clues, type DetectiveHud, type ToolKind } from '@/lib/detective-store';
import type { Sound } from '../cell-rescue/sound';
import { CHART, CM, FILMED, LAMP, ODD, PLACE, PRINTS, type School } from './school';

export interface Pose { eye: THREE.Vector3; look: THREE.Vector3 }
interface RoomContext {
  school: School; sound: Sound;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  show: (patch: Partial<DetectiveHud>) => void;
  /** all three clues are found and read */ done: () => void;
}
const { clamp } = THREE.MathUtils;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HEEL = PLACE.print.clone().add(V(-3.5 * CM, 0.012, 0));

/** Where the drone hovers, and where the eye goes while the tool is out. */
const SPOT: Record<ToolKind, { at: THREE.Vector3; reach: number; ask: string; pose: Pose; light: number }> = {
  print: { at: PLACE.print.clone().setY(0.25), reach: 1.7, ask: 'Measure this paw print', pose: { eye: PLACE.print.clone().add(V(0.02, 0.60, 0.24)), look: PLACE.print.clone().add(V(0.02, 0, -0.01)) }, light: 0.42 },
  chart: { at: PLACE.chart.clone(), reach: 2.0, ask: 'Compare your print with the chart', pose: { eye: PLACE.chart.clone().add(V(1.30, 0.075, 0)), look: PLACE.chart.clone().add(V(0, 0.075, 0)) }, light: 1.3 },
  clock: { at: PLACE.clock.clone(), reach: 2.4, ask: 'Hold the video against this clock', pose: { eye: PLACE.clock.clone().add(V(2.45, 0.15, 0)), look: PLACE.clock.clone().add(V(0, 0.15, 0)) }, light: 1.5 },
  shadow: { at: PLACE.leopard.clone().setY(1.1), reach: 2.7, ask: 'Check the leopard’s shadow', pose: FILMED, light: 0.01 },
};
const KEYS: Record<ToolKind, { turn: string; act: string }> = {
  print: { turn: 'Shorter / longer', act: 'Read the ruler' }, chart: { turn: 'Next print', act: 'It is this one' },
  clock: { turn: 'Next number', act: 'Wrong in the video' }, shadow: { turn: 'Turn the shadow', act: 'It must fall here' },
};

export class CorridorJob {
  private readonly c: RoomContext;
  private readonly clues: Clues = { print: null, clock: null, shadow: null };
  private near: ToolKind | null = null;
  private tool: ToolKind | null = null;
  private value = 0;
  private cm = 0;
  /** seconds until the tool is put away after a find */ private rest = -1;
  private bad = 0;
  private again = 0;
  private idle = 0;
  private party = -1;
  private time = 0;

  constructor(c: RoomContext) { this.c = c; }

  enter(): void {
    this.c.show({ inside: true, clues: { ...this.clues } });
    this.c.say('info', '“A leopard walked in this corridor” is a claim that we can check. Search for things you can measure or compare here.', 'specificCheck');
  }
  get busy(): boolean { return !!this.tool; }
  get pose(): Pose | null { return this.tool ? SPOT[this.tool].pose : null; }
  /** What the search light looks at. */
  get focus(): THREE.Vector3 | null { return this.near ? SPOT[this.near].at : null; }
  private open(k: ToolKind): boolean { return k === 'print' ? !this.cm : k === 'chart' ? !this.clues.print : !this.clues[k]; }
  private find(pos: THREE.Vector3): ToolKind | null {
    let best: ToolKind | null = null, d = 9;
    for (const k of Object.keys(SPOT) as ToolKind[]) { const s = SPOT[k], far = Math.hypot(s.at.x - pos.x, s.at.z - pos.z) / s.reach; if (this.open(k) && far < 1 && far < d) { d = far; best = k; } }
    return best;
  }
  /** The arrow only leads to a place when the student has found nothing for a while. It never tells what is true there. */
  goal(pos: THREE.Vector3): THREE.Vector3 | null {
    if (this.tool || this.near || this.party >= 0 || this.idle < 13) return null;
    const left = (['print', 'chart', 'shadow', 'clock'] as const).filter((k) => this.open(k) && (k !== 'chart' || this.cm));
    return left.map((k) => SPOT[k].at).sort((a, b) => a.distanceTo(pos) - b.distanceTo(pos))[0] ?? null;
  }
  prompt(): { text: string; at: THREE.Vector3 } | null {
    if (this.tool || !this.near || this.party >= 0) return null;
    return { text: this.near === 'chart' && !this.cm ? 'Read the chart' : SPOT[this.near].ask, at: SPOT[this.near].at };
  }

  act(): void {
    if (this.party >= 0 || this.rest >= 0) return;
    if (this.tool) { this.fix(this.tool); return; }
    if (!this.near) return;
    if (this.near === 'chart' && !this.cm) { this.c.sound.bump(); this.c.say('info', 'Paw prints in their real size. You have nothing to compare yet: find a print in the corridor and measure it.'); return; }
    this.take(this.near);
  }
  private take(k: ToolKind): void {
    const s = this.c.school;
    this.tool = k; this.idle = 0; this.c.sound.grab(1);
    this.value = k === 'print' ? 3 : k === 'chart' ? 1 : k === 'clock' ? 12 : Math.PI; // the shadow starts where the video has it
    s.cat.visible = s.shade.visible = k === 'shadow'; s.ring.visible = k === 'clock';
    this.draw();
    if (k === 'print') this.c.say('info', 'Stretch the light from the heel to the tip of the longest toe.');
    if (k === 'chart') this.c.say('info', `Hold your ${this.cm} cm of light against each print. Which animal fits?`);
    if (k === 'clock') this.c.say('info', 'The video was filmed earlier, so the hands may differ. Compare the numbers, one by one.');
    if (k === 'shadow') this.c.say('info', 'This is where it stood. Now it has the shadow from the video. Where must the shadow fall in this corridor?');
  }
  /** S or the down arrow: step back without an answer. */
  back(): void { if (this.tool && this.rest < 0) this.close(); }
  private close(): void {
    const s = this.c.school;
    this.tool = null; this.near = null; this.rest = -1; this.idle = 0;
    s.cat.visible = s.shade.visible = s.ring.visible = s.ruler.visible = false; (s.rays.material as THREE.LineBasicMaterial).opacity = 0;
    this.c.show({ tool: null });
    if (this.clues.print && this.clues.clock && this.clues.shadow && this.party < 0) this.party = 0;
  }
  /** One step of a tool that jumps: the next print, the next number. */
  step(by: number): void {
    if (this.rest >= 0) return;
    if (this.tool === 'chart') this.value = clamp(this.value + by, 0, PRINTS.length - 1); else if (this.tool === 'clock') this.value = ((this.value - 1 + by + 12) % 12) + 1; else return;
    this.again = 0.34; this.c.sound.tick(); this.draw();
  }

  /** Shows the tool as it stands now. */
  private draw(): void {
    const s = this.c.school, k = this.tool!;
    if (k === 'print') s.lay(HEEL, this.value, true);
    if (k === 'chart') s.lay(PLACE.chart.clone().add(V(0.012, CHART.y, -((this.value - 1) * CHART.step - (PRINTS[this.value].cm * CM) / 2))), this.cm, false);
    if (k === 'clock') { const a = (this.value * Math.PI) / 6; s.ring.rotation.y = Math.PI / 2; s.ring.position.copy(PLACE.clock).add(V(0.02, Math.cos(a) * 0.368, -Math.sin(a) * 0.368)); }
    if (k === 'shadow') { const o = LAMP.clone().sub(PLACE.leopard); s.turned.value.copy(PLACE.leopard).add(V(o.x * Math.cos(this.value) + o.z * Math.sin(this.value), o.y, -o.x * Math.sin(this.value) + o.z * Math.cos(this.value))); }
    this.c.show({ tool: { kind: k, value: k === 'print' ? Math.round(this.value * 10) / 10 : k === 'shadow' ? 0 : this.value, ...KEYS[k] } });
  }

  private wrong(text: string, fact: AnyFact): void {
    this.bad = 1; this.c.sound.wrong(); this.c.show({ wrong: detectiveHud.get().wrong + 1 }); this.c.say('wrong', text, fact);
  }
  private right(k: keyof Clues, clue: string, at: THREE.Vector3): void {
    this.clues[k] = clue; this.rest = 3.4; this.c.sound.step(); this.c.burst(at, '#8ff5e4', 26, 1.6); this.c.show({ clues: { ...this.clues } });
  }
  private fix(k: ToolKind): void {
    if (k === 'print') {
      if (Math.abs(this.value - 7) > 0.35) { this.bad = 0.6; this.c.sound.bump(); this.c.say('info', this.value < 7 ? 'Too short. The light must reach the tip of the longest toe.' : 'Too long. The light must stop at the tip of the longest toe.'); return; }
      this.value = this.cm = 7; this.draw(); this.rest = 2.6; this.c.sound.step(); this.c.show({ cm: 7 });
      this.c.say('good', '7 cm from the heel to the longest toe. Which animal has such a print? Something on the wall can help.');
    } else if (k === 'chart') {
      const p = PRINTS[this.value];
      if (p.name === 'Leopard') this.wrong('Your print is 7 cm and shows claws. A grown leopard’s is 10 to 11 cm, with no claws. A look is only the start: measure.', 'lookStart');
      else if (p.name !== 'Dog') this.wrong('A jungle cat’s print is only 3 to 4 cm, with no claws. Yours is 7 cm. A look is only the start: measure.', 'lookStart');
      else { this.right('print', '7 cm: a dog', PLACE.chart); this.c.say('good', 'It fits: 7 cm, and the claws show. A dog walked here. Leopards and cats walk with their claws pulled in.'); }
    } else if (k === 'clock') {
      if (!ODD[this.value]) { this.wrong(`Both clocks have ${this.value} here, so this part fits. Look at the other parts.`, 'lookParts'); return; }
      this.right('clock', 'a wrong number', PLACE.clock); this.c.say('good', `The real clock has ${this.value} here, the video has ${ODD[this.value]}. A camera does not change numbers. The parts tell more than the whole.`, 'lookParts');
    } else {
      const off = Math.abs(Math.atan2(Math.sin(this.value), Math.cos(this.value)));
      if (off > 0.42) { this.c.school.shine(false); this.wrong('Look at the lamp and its rays. Light travels in straight lines, so a shadow falls on the side away from the lamp.', 'sharpShadow'); return; }
      this.value = 0; this.draw(); this.c.school.shine(true);
      this.right('shadow', 'on the wrong side', PLACE.leopard.clone().setY(1)); this.c.say('good', 'Yes, away from the lamp. In the video the shadow falls towards the lamp. This lamp cannot do that.', 'sharpShadow');
    }
  }

  update(dt: number, time: number, pos: THREE.Vector3, turn: number, playing: boolean): void {
    this.time = time;
    const s = this.c.school, k = this.tool;
    if (playing && !k) { this.near = this.party < 0 ? this.find(pos) : null; this.idle += dt; }
    if (playing && k && this.rest < 0 && turn) {
      if (k === 'print') { this.value = clamp(this.value + turn * 3.4 * dt, 1, 13); this.draw(); }
      else if (k === 'shadow') { this.value += turn * 1.5 * dt; this.draw(); }
      else if ((this.again -= dt) < 0) this.step(turn);
    }
    if (this.rest >= 0 && (this.rest -= dt) < 0) this.close();
    if (this.party >= 0) {
      const was = this.party; this.party += dt;
      if (was < 1.2 && this.party >= 1.2) this.c.say('good', 'The print, the clock and the shadow do not fit. That is strong. But a good detective also asks people who really know.');
      if (was < 8 && this.party >= 8) this.c.done();
    }
    // red for a moment after a wrong move
    this.bad = Math.max(0, this.bad - dt * 0.7);
    s.tint.value.setRGB(0.004 + 0.75 * this.bad, 0.006, 0.012);
    const line = s.rays.material as THREE.LineBasicMaterial; if (this.rest < 0) line.opacity = Math.max(0, line.opacity - dt * 0.45);
    const glow = (s.ring.material as THREE.MeshBasicMaterial).color.setRGB(0.35 + 2 * this.bad, 1.9 - 1.6 * this.bad, 1.7 - 1.4 * this.bad); s.ruler.children.forEach((x) => ((x as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(glow));
    s.ring.scale.setScalar(1 + 0.07 * Math.sin(time * 5));
    for (const [id, m] of Object.entries(s.marks) as ['print' | 'chart' | 'clock', THREE.Sprite][]) { m.visible = !k && this.open(id); m.scale.setScalar((id === 'print' ? 0.7 : 0.95) * (1 + 0.14 * Math.sin(this.time * 2.6 + m.position.z))); m.material.opacity = this.near === id ? 0.12 : 0.5; }
    s.outline.visible = !k && this.open('shadow'); s.outline.material.opacity = this.near === 'shadow' ? 1 : 0.78 + 0.22 * Math.sin(time * 2.6);
  }
  /** The place that the search light lights, and how wide. */
  spot(aim: THREE.Vector3, out: THREE.Vector4): void { if (this.tool) { const p = SPOT[this.tool]; out.set(p.at.x, p.at.y, p.at.z, p.light); } else out.set(aim.x, aim.y, aim.z, this.near === 'print' ? 1.0 : 1.5); }
}
