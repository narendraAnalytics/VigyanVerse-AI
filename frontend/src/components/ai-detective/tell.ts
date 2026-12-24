// The AI Detective, job 5: tell the town (NCERT's Checks 4 and 5, Pause and Confidence). At the tower in the middle of the town the
// student writes a message of three lines and says for each one how sure we are. Then the AI helper offers a "nicer" version with one
// small change, and it has to be read again before it goes out. A wrong move is seen in the town: too sure = a red rumour runs to the
// first phone, not sure enough = the streets turn red again. At the end the message runs along the same red lines, phone by phone.
import * as THREE from 'three';
import { SURE, type AnyFact, type DetectiveHud, type Sure } from '@/lib/detective-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { threads } from './follow';
import { sizeTag } from './sources';
import { SCHOOL, TOWER, lights, u, type Site, type Town } from './town';

/** What the town builds for this job. */
export const TOWER_SITE: Site = { x: TOWER.x, z: TOWER.z, boxes: [
  { x: 0, z: 0, w: 2, h: 0.5, d: 2, c: '#e8cf9f' }, { x: 0, z: 0, y: 0.5, w: 1.5, h: 0.35, d: 1.5, c: '#d2603f' }, { x: 0, z: 0, y: 0.85, w: 1.05, h: 4.7, d: 1.05, c: '#e8cf9f' }, { x: 0, z: 0, y: 5.5, w: 1.75, h: 0.14, d: 1.75, c: '#d2603f' },
  { x: 0, z: 0, y: 5.64, w: 0.95, h: 0.8, d: 0.95, c: '#fff0d2' }, { x: 0, z: 0, y: 6.44, w: 1.5, h: 0.14, d: 1.5, c: '#d2603f' }, { x: 0, z: 0, y: 6.58, w: 0.95, h: 0.25, d: 0.95, c: '#d2603f' }, { x: 0, z: 0, y: 6.83, w: 0.45, h: 0.25, d: 0.45, c: '#d2603f' }, { x: 0, z: 0, y: 7.08, w: 0.06, h: 0.7, d: 0.06, c: '#8a97a8' },
] };

interface Line { claim: string; /** what was found, without a hint how sure that makes us */ found: string; right: Sure; yes: string; fact?: AnyFact; low: string; high: string }
const LINES: Line[] = [
  { claim: 'No leopard was in the school tonight.', found: 'A dog’s paw print. The guard and the forest office looked for themselves.', right: 2,
    yes: 'Yes. You measured it, and two places looked for themselves. This we can say with a full voice.', low: 'You checked this yourself: the paw print, the guard, the forest office. If you sound unsure, the town stays afraid.', high: '' },
  { claim: 'A machine made the video.', found: 'A wrong clock and a wrong shadow. Your machine made a video like it.', right: 1, fact: 'letJudge',
    yes: 'Yes. Strong clues, but no proof. “Very likely” tells the town exactly that.', low: 'You know more than that: the clock is wrong, the shadow is wrong, and a machine can make such a video.', high: 'Strong clues, but nobody saw a machine make it. Say more than you know, and a clue looks like a proof.' },
  { claim: 'The owner of the first phone made it.', found: 'The video started on that phone.', right: 0,
    yes: 'Yes. “We do not know” is not weak. It protects someone who may have done nothing.', low: '', high: 'You know where the video started, not who made it. Look: now a rumour runs to that phone.' },
];
/** The line that the AI helper changes. */
const CHANGED = 1;
const AT = new THREE.Vector3(TOWER.x, 4.9, TOWER.z), TOP = new THREE.Vector3(TOWER.x, 7.85, TOWER.z), REACH = 5, SEE = 5.2, END = 13;
const COLOR = [new THREE.Color(0.85, 0.7, 2.2), new THREE.Color(2.3, 1.35, 0.4), new THREE.Color(0.35, 2.0, 1.35)], OFF = new THREE.Color(0.10, 0.13, 0.2);
const { clamp, damp } = THREE.MathUtils;

interface TellContext {
  scene: THREE.Scene; town: Town; sound: Sound; /** the first phone */ home: THREE.Vector3; /** three other phones that a wrong message reaches */ others: THREE.Vector3[]; /** the AI helper, a ball of light */ helper: THREE.Object3D;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  show: (patch: Partial<DetectiveHud>) => void;
  done: () => void;
}

export class TellJob {
  on = false;
  private readonly c: TellContext;
  private mode: 'fly' | 'write' | 'read' | 'send' = 'fly';
  private near = false;
  private at = 0;
  private pick: Sure | null = null;
  private readonly set: (Sure | null)[] = [null, null, null];
  /** what was tried and is wrong */ private readonly out: Sure[][] = [[], [], []];
  private changed = true;
  /** seconds until the AI helper comes with its version */ private wait = 0;
  /** seconds that the eye still rests on what a wrong move does */ private see = 0;
  private what: 'rumour' | 'many' | 'fear' = 'rumour';
  private t = 0;
  private wrongs = 0;
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  private readonly beacon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Points;
  private readonly tag: THREE.Sprite;
  private readonly rest: THREE.Vector3;
  private readonly lit = new Float32Array(18).fill(-1);
  private readonly lu = { uTime: u.uTime, uTold: { value: 0 }, uCalm: { value: 0 }, uSpread: { value: 0 }, uWide: { value: 2.2 }, uGain: { value: 1.5 }, uLit: { value: this.lit } };

  constructor(c: TellContext) {
    this.c = c; this.rest = c.helper.position.clone();
    const add = <T extends THREE.Object3D>(o: T): T => { c.scene.add(o); return o; }, light = () => new THREE.MeshBasicMaterial({ color: OFF.clone() });
    this.rings = [4.5, 3.6, 2.7].map((y) => { const m = add(new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.055, 10, 64).rotateX(Math.PI / 2), light())); m.position.set(TOWER.x, y, TOWER.z); return m; });
    this.beacon = add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), light())); this.beacon.position.copy(TOP);
    const horn = new THREE.ConeGeometry(0.3, 0.6, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.8), metal = new THREE.MeshStandardMaterial({ color: '#d9b26a', roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide, emissive: '#5a3a12', emissiveIntensity: 0.25 });
    for (let i = 0; i < 4; i++) { const m = add(new THREE.Mesh(horn, metal)); m.position.set(TOWER.x, 6.02, TOWER.z); m.rotation.y = (i * Math.PI) / 2; }
    const dim = () => new THREE.Color(0, 0, 0);
    this.glow = add(lights([{ x: TOP.x, y: TOP.y, z: TOP.z, size: 4.5, c: dim() }, ...this.rings.map((r) => ({ x: TOWER.x, y: r.position.y, z: TOWER.z + 0.9, size: 3, c: dim() }))], c.town.glow));
    this.tag = add(nameTag('Town tower', '#fff3dcf2', '#0f4a55', 0.9)); this.tag.position.set(TOWER.x, 9.1, TOWER.z); this.tag.material.opacity = 0;
    const net = add(threads([c.home, ...c.others].map((b, i) => ({ a: TOP, b, line: i, born: 0 })), this.lu)); net.renderOrder = 6;
  }

  enter(wrong: number): void { this.on = true; this.wrongs = wrong; this.c.say('info', 'The tower in the middle of the town reaches every phone. Fly to it.'); }
  /** The drone waits at the tower, and the keys belong to the message. */
  get busy(): boolean { return this.on && this.mode !== 'fly'; }
  /** It is sent: the clock may stop. */
  get over(): boolean { return this.mode === 'send'; }
  /** Seconds since the message went out, or -1. */
  get end(): number { return this.over ? this.t : -1; }
  get fear(): boolean { return this.see > 0 && this.what === 'fear'; }
  get focus(): THREE.Vector3 | null { return this.on && (this.near || this.busy) ? AT : null; }
  goal(): THREE.Vector3 | null { return this.near || this.busy ? null : AT; }
  prompt(): { text: string; at: THREE.Vector3 } | null { return this.near && !this.busy ? { text: this.set[0] === null ? 'Write the message' : 'Go on with the message', at: AT } : null; }
  /** What a wrong move does in the town: its middle and half its width. */
  get view(): { x: number; z: number; half: number } | null {
    if (this.see <= 0 || this.see > SEE - 0.5) return null;
    return this.what === 'fear' ? { x: SCHOOL.x - 3, z: SCHOOL.z + 3, half: 15 } : this.what === 'many' ? { x: 0, z: -14, half: 16 } : { x: this.c.home.x - 2, z: -7, half: 17 };
  }
  /** The eye while the message is written, and at the end over the whole town. */
  shot(aspect: number, eye: THREE.Vector3, look: THREE.Vector3): boolean {
    if (!this.busy) return false;
    if (this.over && this.t > 1.2) { eye.set(-2.4 + this.t * 0.3, 14.5, aspect < 1 ? 15 : 9); look.set(0, aspect < 1 ? 2.5 : 9.2, -18); return true; }
    if (aspect < 1) { eye.set(TOWER.x, 8, TOWER.z + 15); look.set(TOWER.x, 8.8, TOWER.z); } else { eye.set(TOWER.x + 1.5, 7.3, TOWER.z + 9.4); look.set(TOWER.x + 1.5, 5.2, TOWER.z); }
    return true;
  }

  private card(): void {
    const read = this.mode === 'read', open = this.mode === 'write' || read || (this.over && this.t < 2.4);
    this.c.show({
      said: this.set.filter((s) => s !== null).length, sent: this.over,
      message: !open ? null : {
        mode: this.over ? 'sent' : read ? 'read' : 'write', at: this.over ? -1 : this.at, pick: this.pick,
        lines: LINES.map((l, i) => ({ claim: l.claim, found: l.found, sure: this.set[i], word: read && this.changed && i === CHANGED ? '100% proven' : this.set[i] === null ? null : SURE[this.set[i]!], out: [...this.out[i]] })),
      },
      tool: this.mode === 'write' ? { kind: 'sure', value: this.at, turn: 'How sure?', act: 'Set this line' } : read ? { kind: 'read', value: this.at, turn: 'Choose a line', act: this.at === 3 ? 'Send it' : 'Put it back' } : null,
    });
  }

  /** A / D; while reading also W / S. */
  step(d: number): void {
    if (this.see > 0 || this.wait > 0) return;
    if (this.mode === 'read') { this.at = clamp(this.at + d, 0, 3); this.c.sound.tick(); this.card(); return; }
    if (this.mode !== 'write') return;
    const free = ([0, 1, 2] as Sure[]).filter((k) => !this.out[this.at].includes(k)), now = this.pick;
    const next = now === null ? (free.includes(1) ? 1 : d > 0 ? free[free.length - 1] : free[0]) : d > 0 ? free.find((k) => k > now) : free.filter((k) => k < now).pop();
    if (next === undefined) { this.c.sound.bump(); return; }
    this.pick = next; this.c.sound.tick(); this.card();
  }
  /** S while writing: back to flying; what is set stays. */
  back(): void { if (this.mode === 'read') { this.step(1); return; } if (this.mode !== 'write' || this.see > 0 || this.wait > 0) return; this.mode = 'fly'; this.pick = null; this.c.show({ line: 'The message is not finished. Go back to the tower in the middle of the town.' }); this.card(); }
  /** A click or a touch on the message. */
  choose(i: number): void {
    if (this.see > 0 || this.wait > 0) return;
    if (this.mode === 'read') this.at = clamp(i, 0, 3); else if (this.mode === 'write' && !this.out[this.at].includes(i as Sure)) this.pick = i as Sure; else return;
    this.c.sound.tick(); this.card();
  }

  act(): void {
    if (this.see > 0) { if (this.see < SEE - 1.4) this.see = 0; return; }
    if (this.mode === 'fly') { if (!this.near) { this.c.sound.bump(); this.c.say('info', 'Fly closer to the tower, then press Space.'); return; } this.mode = 'write'; this.at = Math.max(0, this.set.indexOf(null)); this.pick = null; this.c.sound.grab(0); this.c.show({ line: 'How sure are we of each line? A and D choose, Space sets it.' }); this.c.say('info', 'Three lines. For each one: do we have a proof, strong clues, or neither?', 'sayHowSure'); this.card(); return; }
    if (this.wait > 0 || this.over) return;
    if (this.mode === 'read') { this.check(); return; }
    const l = LINES[this.at], k = this.pick, ring = this.rings[this.at].position;
    if (k === null) { this.c.sound.bump(); this.c.say('info', 'First choose how sure we are, with A and D. Then press Space.'); return; }
    if (k !== l.right) {
      this.out[this.at].push(k); this.pick = null;
      this.wrong(k > l.right ? 'rumour' : 'fear', k > l.right ? l.high : l.low, k > l.right ? 'soundSurer' : 'sayHowSure');
      return;
    }
    this.set[this.at] = k; this.pick = null; this.c.sound.give(this.at * 2); this.c.burst(ring, ['#c9b8ff', '#ffd28a', '#8ff5e4'][k], 26, 3); this.c.say('good', l.yes, l.fact);
    if (this.at < 2) this.at += 1; else this.wait = 4.2;
    this.card();
  }
  /** Check 4, Pause: Space on a line puts it back, Space on "Send it" sends. The marker starts on "Send it". */
  private check(): void {
    if (this.at === 3) { if (this.changed) { this.at = 0; this.wrong('many', 'You sent a line that is not yours. Nobody has proved it. Read every line again.', 'rereadFirst'); } else this.send(); return; }
    if (this.at !== CHANGED || !this.changed) { this.c.sound.bump(); this.c.say('info', 'This line is as you wrote it.'); return; }
    this.changed = false; this.at = 3; this.c.sound.step(); this.c.burst(this.rings[CHANGED].position, '#ffd28a', 26, 3);
    this.c.say('good', 'Good eyes! “Very likely” had become “100% proven”. One small change, and a clue looks like a proof. Now you can send it.', 'soundSurer'); this.card();
  }
  private wrong(what: 'rumour' | 'many' | 'fear', text: string, fact: AnyFact): void {
    this.what = what; this.see = SEE; this.wrongs += 1; this.lu.uSpread.value = 0; this.lu.uCalm.value = 0;
    this.lit.fill(-1); if (what === 'rumour') this.lit[0] = 2.9 - 1.5; if (what === 'many') this.lit.fill(1.4, 1, 4);
    this.c.sound.wrong(); this.c.burst(TOP, '#ff5a62', 26, 5); this.c.show({ wrong: this.wrongs }); this.c.say('wrong', text, fact); this.card();
  }
  private send(): void {
    this.c.show({ line: 'Look and listen: the town hears you.' }); this.mode = 'send'; this.t = 0; this.lu.uSpread.value = 0; this.lu.uCalm.value = 1; this.lit.fill(1.4, 0, 4);
    this.c.sound.step(); this.c.burst(TOP, '#8ff5e4', 50, 6); this.card();
    this.c.say('good', 'It goes out along the same lines as the video. Look: phone by phone, the town hears what we know, and what we do not know.');
  }

  update(dt: number, time: number, pos: THREE.Vector3, eye: THREE.Vector3, tag: number, playing: boolean): void {
    if (this.on) {
      this.near = this.mode === 'fly' ? (playing ? Math.hypot(pos.x - TOWER.x, pos.z - TOWER.z) < REACH : this.near) : false;
      // beside the tower, so that it hides nothing
      if (this.busy) { pos.x = damp(pos.x, TOWER.x - 2.0, 2.2, dt); pos.z = damp(pos.z, TOWER.z + 1.3, 2.2, dt); }
      this.see = Math.max(0, this.see - dt);
      if (this.wait > 0 && playing && (this.wait -= dt) <= 0) {
        this.mode = 'read'; this.at = 3; this.c.sound.grab(1); this.card();
        this.c.show({ line: 'Pause before you send it. It goes out in your name: is every line still what you know?' }); this.c.say('info', 'The AI helper: “I made your message nicer. Just send it!”', 'myName');
      }
    }
    if (this.over) {
      const was = this.t; this.t += dt; const t = this.t;
      u.uTold.value = t < 1.4 ? 0 : t < 6.4 ? 5.2 * (t - 1.4) : 26 + 9 * (t - 6.4) ** 2; u.uEase.value = clamp((t - 2) / 6, 0, 1);
      if (was < 2.4 && t >= 2.4) this.card();
      if (was < 8.2 && t >= 8.2) this.c.say('good', 'No phone says “100% true” any more. Each one says how sure we are.', 'sayHowSure');
      if (was < END && t >= END) this.c.done();
    }
    // the AI helper comes to the tower with its version, and goes home again
    const h = this.c.helper.position, here = this.mode === 'read';
    h.x = damp(h.x, here ? TOWER.x + 1.7 : this.rest.x, 2.4, dt); h.z = damp(h.z, here ? TOWER.z + 1.5 : this.rest.z, 2.4, dt); h.y = damp(this.high, here ? 5.9 : this.rest.y, 2.4, dt); this.high = h.y; h.y += 0.08 * Math.sin(time * 1.7);

    this.lu.uSpread.value = Math.min(1, this.lu.uSpread.value + dt * 0.12);
    this.lu.uGain.value = damp(this.lu.uGain.value, this.see > 0 ? 1.7 : this.over ? 1.7 * (1 - clamp((this.t - 4) / 4, 0, 1)) : 0, 3.5, dt);
    const lamp = this.c.town.lampK; lamp.value = damp(lamp.value, !this.on ? 1 : this.over ? 0.45 + 1.25 * u.uEase.value : 0.45, 1.6, dt);
    const m = this.tag.material; m.opacity = damp(m.opacity, this.on && !this.busy && !this.near ? 1 : 0, 5, dt); this.tag.visible = m.opacity > 0.02; sizeTag(this.tag, eye, tag * 1.1);
    const col = this.glow.geometry.attributes.aColor as THREE.BufferAttribute, wink = 0.5 + 0.5 * Math.sin(time * 3);
    this.rings.forEach((r, i) => {
      r.visible = this.on;
      const s = this.set[i], now = this.mode === 'write' && i === this.at && s === null, c = s !== null ? COLOR[s] : OFF, k = s !== null ? 1 : now ? 3 + 5 * wink : 1;
      r.material.color.setRGB(c.r * k, c.g * k, c.b * k); const g = s !== null ? 0.16 : 0; col.setXYZ(i + 1, c.r * g, c.g * g, c.b * g);
    });
    const bad = this.see > 0, on = this.over ? 1.6 : this.on ? 0.7 + 0.3 * wink : 0.18, b = bad ? [2.6, 0.2, 0.25] : this.over ? [0.5, 2.3, 1.9] : [2.3, 1.5, 0.6];
    this.beacon.material.color.setRGB(b[0] * on, b[1] * on, b[2] * on); col.setXYZ(0, b[0] * on * 0.3, b[1] * on * 0.3, b[2] * on * 0.3); col.needsUpdate = true;
  }
  private high = 2.1;
}
