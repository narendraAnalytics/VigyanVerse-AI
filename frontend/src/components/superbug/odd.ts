// Superbug Survival, job 1 "Find the odd ones": fly low with the lamp, look at the walls, mark the three bacteria that have pumps.
// Nothing leads the student there: the arrow stays away. The marks stay on the bacteria for the whole mission.
import * as THREE from 'three';
import { ODD_ONES, type AnyFact } from '@/lib/superbug-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import type { Bug, Colony } from './colony';
import { GROUND, makeRing } from './world';

export interface JobTools {
  scene: THREE.Scene; colony: Colony; sound: Sound;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: AnyFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  /** seconds on the clock */ clock: () => number;
}
export interface Mark { bug: Bug; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; tag: THREE.Sprite; /** when it was set */ at: number; /** the labels hang under it: over the whole dish, the chart covers what is above the far edge */ under: boolean }

const REACH = 2.1;

export class OddJob {
  readonly marks: Mark[] = [];
  wrong = 0;
  target: Bug | null = null;
  private readonly aim = makeRing(new THREE.Color(0.34, 0.72, 0.68), 1.29, 1.36, 0.8);
  private wait = 0;
  private readonly spot = new THREE.Vector3();

  constructor(private readonly t: JobTools, private readonly changed: () => void, private readonly done: () => void) { t.scene.add(this.aim); }

  act(): void {
    const b = this.target, { t } = this;
    if (!b || this.wait > 0) return;
    this.wait = 0.45;
    this.spot.set(b.x, 0.3, b.z);
    if (!b.strong) {
      this.wrong += 1; b.fright = 1; b.way += Math.PI * 0.8; this.wait = 0.9;
      t.sound.wrong(); t.burst(this.spot, '#ff6a4a', 14, 5);
      t.say('wrong', b.grains ? 'Those are grains of stored food inside it, not gates in its wall. This one is like most of the others.' : 'Its wall is smooth, like most of the others. Bacteria from one parent are very similar, with only small differences.', b.grains ? undefined : 'bugDiffer');
      this.changed(); return;
    }
    b.mark = 1;
    const n = this.marks.length + 1, ring = makeRing(new THREE.Color(1.0, 0.5, 0.1), 1.5, 1.64, 0.9), tag = nameTag(String(n), '#ffc35af5', '#3a1c02', 0.95); tag.material.color.setScalar(0.66);
    ring.visible = true; t.scene.add(ring, tag);
    this.marks.push({ bug: b, ring, tag, at: t.clock(), under: false });
    t.sound.grab(n - 1); t.burst(this.spot, '#ffb84a', 26, 6);
    this.changed();
    if (n >= ODD_ONES) { this.done(); return; }
    t.say('good', n === 1 ? 'Found one! It has tiny gates in its wall. They are pumps: they throw things out of the cell. Two more are hiding.' : 'The second one! One more is hiding somewhere in the dish.', n === 1 ? 'pumps' : undefined);
  }

  /** Job 3 begins: the marks have done their work. */
  hideMarks(): void { for (const m of this.marks) m.ring.visible = m.tag.visible = false; }

  prompt(): { text: string; at: THREE.Vector3 } | null { return this.target ? { text: 'Mark this one', at: this.spot.set(this.target.x, 0, this.target.z) } : null; }

  update(dt: number, time: number, probe: THREE.Vector3, on: boolean, far: number): void {
    this.wait = Math.max(0, this.wait - dt);
    this.target = on ? this.t.colony.near(probe.x, probe.z, REACH) : null;
    const b = this.target; this.aim.visible = !!b;
    if (b) { this.aim.position.set(b.x, GROUND + 0.4, b.z); this.aim.scale.setScalar((b.half + 0.55) * 0.92 * (1 + 0.03 * Math.sin(time * 7))); }
    for (const m of this.marks) {
      m.ring.position.set(m.bug.x, GROUND + 0.4, m.bug.z); m.ring.scale.setScalar((1 + 0.06 * Math.sin(time * 3 + m.at)) * (1 + far * 0.75));
      const h = 0.95 * (1 + far * 1.7); m.tag.scale.set((m.tag.scale.x / m.tag.scale.y) * h, h, 1); m.under = far > 0.5 && m.bug.z < (m.under ? -9 : -12); m.tag.position.set(m.bug.x, 1.1 + far, m.bug.z + (m.under ? 2.7 + far * 1.6 : -1.5 - far * 1.6));
    }
  }
}
