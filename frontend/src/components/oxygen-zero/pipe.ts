// Oxygen Zero, job 4 "Choose the right pipe" (NCERT Ch 1 Activity 1.7): back at normal size. The gas from each rod is in its own
// tube, and nothing says which is which. Two clues: one tube has double the gas, and a test flame. The student joins the crew's hose.
import * as THREE from 'three';
import type { FactId } from '@/lib/cell-rescue-store';
import { oxygenHud } from '@/lib/oxygen-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { Cable } from './circuit';
import type { Deed } from './power';
import { DRUM, SOCKETS } from './world';

/** The two glass tubes stand left and right of the splitter, as high as TALL. */
const TUBES = [new THREE.Vector3(-14, 0, -2.4), new THREE.Vector3(-3.3, 0, -2.4)];
const TALL = 4.4;
const LOW = -1.9;
const INLET = new THREE.Vector3(4.2, 0, -8.1);
const HOSE = '#25b58c';
const LINE = 'You are big again! The gas from each rod is in its own tube now. Join the hose to the tube with oxygen for the crew. The test flame can help you find it.';
/** After a flame test (owner 2026-12-24: say what comes next). It never says which tube is oxygen. */
const NEXT = 'Do you know this gas now? You can test the other tube too. Then take the green hose and join it to the oxygen tube.';

type Gas = 'H' | 'O';
interface Tube { gas: Gas; tag: THREE.Sprite; g: THREE.Group; at: THREE.Vector3; mouth: THREE.Vector3; water: THREE.Mesh; level: number; tested: boolean; name: string }
interface Tool { id: 'hose' | 'flame'; g: THREE.Group; home: THREE.Vector3; goal: THREE.Vector3 | null; state: 'home' | 'held' | 'set' }

export interface PipeTools {
  scene: THREE.Scene; solid: [number, number, number][]; sound: Sound; glowMap: THREE.Texture;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: FactId, seconds?: number) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed: number) => void;
  /** Out of the water: the space station is back. */
  leave: () => void;
  /** Oxygen reaches the crew. */
  air: () => void;
  done: () => void;
}

const { damp } = THREE.MathUtils;

export class PipeJob {
  still = true;
  private readonly o: PipeTools;
  private readonly tubes: Tube[] = [];
  private readonly tools: Tool[] = [];
  private readonly all = new THREE.Group();
  private readonly hose = new Cable(HOSE, 0.17);
  private readonly pearls: THREE.Sprite[] = [];
  private readonly fire: THREE.Sprite;
  private readonly cone: THREE.Mesh;
  private stage: 'up' | 'work' | 'test' | 'try' | 'end' = 'up';
  private t = 0;
  private hand: Tool | null = null;
  private at: Tube | null = null;
  private bright = 0;
  private fired = false;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  /** `joined`: which cable is in the left and the right rod; the rod on - gave the hydrogen. */
  constructor(o: PipeTools, joined: readonly ('+' | '-' | null)[]) {
    this.o = o;
    const part = (into: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; into.add(m); return m; };
    const steel = new THREE.MeshStandardMaterial({ color: '#98a1ad', roughness: 0.3, metalness: 0.85 }), gold = new THREE.MeshStandardMaterial({ color: '#d9a03c', roughness: 0.3, metalness: 0.9 });
    const glass = new THREE.MeshStandardMaterial({ color: '#dff6ff', roughness: 0.05, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false, emissive: '#6fb8d8', emissiveIntensity: 0.18 });
    const blue = new THREE.MeshStandardMaterial({ color: '#2b8fe0', roughness: 0.12, emissive: '#0d4f96', emissiveIntensity: 0.55 }), line = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    TUBES.forEach((at, i) => {
      const g = new THREE.Group(); g.position.copy(at); this.all.add(g);
      const shell = part(g, new THREE.CylinderGeometry(0.86, 0.86, TALL, 40, 1, true), glass, 0, LOW + TALL / 2, 0); shell.castShadow = false;
      const dome = part(g, new THREE.SphereGeometry(0.86, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, LOW + TALL, 0); dome.scale.y = 0.5; dome.castShadow = false;
      part(g, new THREE.CylinderGeometry(1.02, 1.12, 0.4, 40), steel, 0, LOW - 0.16, 0);
      part(g, new THREE.TorusGeometry(0.88, 0.07, 10, 44), gold, 0, LOW + TALL, 0).rotation.x = Math.PI / 2;
      part(g, new THREE.CylinderGeometry(0.17, 0.17, 0.55, 20), steel, 0, LOW + TALL + 0.6, 0);
      // lines all round, the same distance apart: the gas can be counted
      for (let k = 1; k < 5; k++) { const ring = part(g, new THREE.TorusGeometry(0.875, 0.022, 6, 44), line, 0, LOW + TALL - k * 0.85, 0); ring.rotation.x = Math.PI / 2; ring.castShadow = false; }
      const geo = new THREE.CylinderGeometry(0.8, 0.8, 1, 36); geo.translate(0, 0.5, 0);
      const water = part(g, geo, blue, 0, LOW, 0); water.castShadow = false; water.scale.y = TALL;
      const name = `Tube ${i + 1}`, tag = nameTag(name, '#fff6e0', '#43235a', 0.74); tag.position.set(0, LOW - 0.75, 0.9); g.add(tag);
      // the pipe from the rod to the tube
      const s = SOCKETS[i], out = i ? 1 : -1, way = new THREE.CatmullRomCurve3([new THREE.Vector3(s.x, -0.3, DRUM.z), new THREE.Vector3(s.x + out * 0.9, -1.2, DRUM.z + 0.4), new THREE.Vector3(at.x - out * 0.4, LOW - 0.5, at.z - 1.7), new THREE.Vector3(at.x, LOW - 0.25, at.z)]);
      part(this.all, new THREE.TubeGeometry(way, 30, 0.15, 10), steel, 0, 0, 0);
      this.tubes.push({ tag, g, gas: joined[i] === '-' ? 'H' : 'O', at, mouth: new THREE.Vector3(at.x, LOW + TALL + 1.05, at.z), water, level: 0, tested: false, name });
    });

    // the hose from the crew's room, with its nozzle pointing down when it is joined
    const nozzle = new THREE.Group(), green = new THREE.MeshStandardMaterial({ color: HOSE, roughness: 0.45, emissive: '#0c5a43', emissiveIntensity: 0.5 });
    part(nozzle, new THREE.CylinderGeometry(0.34, 0.24, 0.7, 28), green, 0, 0, 0).rotation.x = Math.PI / 2; part(nozzle, new THREE.TorusGeometry(0.35, 0.07, 10, 28), gold, 0, 0, 0.32);
    const hoseTag = nameTag('Hose to the crew', '#e3fff4', '#0c5a43', 0.62); hoseTag.position.y = 1.05; nozzle.add(hoseTag);
    part(this.all, new THREE.CylinderGeometry(0.5, 0.6, 0.5, 30), gold, INLET.x, INLET.y, INLET.z - 0.1).rotation.x = Math.PI / 2;
    // the test flame on its holder
    const torch = new THREE.Group(); part(torch, new THREE.CylinderGeometry(0.09, 0.12, 1.1, 16), steel, 0, -0.35, 0); part(torch, new THREE.CylinderGeometry(0.24, 0.14, 0.24, 24), gold, 0, 0.28, 0);
    this.cone = part(torch, new THREE.ConeGeometry(0.2, 0.75, 20, 1, true).translate(0, 0.38, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.35), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.36, 0); this.cone.castShadow = false;
    this.fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.glowMap, color: '#ffae4a', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })); this.fire.position.y = 0.7; torch.add(this.fire);
    const torchTag = nameTag('Test flame', '#fff0d0', '#7a3300', 0.62); torchTag.position.y = 1.85; torch.add(torchTag);
    hoseTag.name = torchTag.name = 'tag';
    this.tools.push({ id: 'hose', g: nozzle, home: new THREE.Vector3(4.2, 0, -4.4), goal: null, state: 'home' }, { id: 'flame', g: torch, home: new THREE.Vector3(1.2, 0, 1.8), goal: null, state: 'home' });
    for (const x of this.tools) { x.g.position.copy(x.home); this.all.add(x.g); }
    for (let i = 0; i < 12; i++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: o.glowMap, color: '#aefcff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); p.scale.setScalar(1.5); this.pearls.push(p); this.all.add(p); }
    this.all.add(this.hose.mesh); this.all.visible = false; o.scene.add(this.all);
    oxygenHud.set({ fade: true, prompt: null, note: null });
  }

  /* ---------------------------------------------------------------- what can be done here */

  deed(pos: THREE.Vector3): Deed | null {
    if (this.stage !== 'work') return null;
    const near = (p: THREE.Vector3) => Math.hypot(p.x - pos.x, p.z - pos.z), { hand } = this;
    if (hand) {
      const tube = this.tubes.find((x) => near(x.at) < 3.5);
      if (tube) return { text: hand.id === 'hose' ? `Join the hose to ${tube.name.toLowerCase()}` : `Test the gas in ${tube.name.toLowerCase()}`, at: this.b.copy(tube.at).setY(-1), run: () => this.use(hand, tube) };
    }
    const tool = this.tools.find((x) => x !== hand && near(x.home) < 3);
    return tool ? { text: tool.id === 'hose' ? 'Take the hose' : 'Take the test flame', at: tool.home, run: () => this.take(tool) } : null;
  }

  private take(x: Tool): void {
    this.drop(); x.state = 'held'; this.hand = x; oxygenHud.set({ hold: x.id });
    this.o.sound.grab(0); this.o.burst(x.g.position, '#ffe0a0', 10, 2.5);
  }
  /** X, or taking the other tool: it goes back to its place. */
  drop(): void { if (!this.hand || this.stage !== 'work') return; this.hand.state = 'home'; this.hand = null; oxygenHud.set({ hold: null }); }

  private use(x: Tool, tube: Tube): void {
    this.at = tube; this.t = 0; this.fired = false; x.state = 'set';
    x.goal = tube.mouth.clone(); if (x.id === 'flame') x.goal.add(new THREE.Vector3(0.75, -0.15, 0.7));
    this.stage = x.id === 'hose' ? 'try' : 'test'; oxygenHud.set({ prompt: null, note: null });
  }

  /** The flame only shows what happens; naming the gas is the student's job. */
  private flameTest(tube: Tube): void {
    oxygenHud.set({ line: NEXT });
    if (!tube.tested) { tube.tested = true; oxygenHud.set({ tested: this.tubes.filter((x) => x.tested).length }); }
    if (tube.gas === 'H') { this.o.sound.bump(); this.o.sound.wrong(); this.o.burst(tube.mouth, '#ffc070', 46, 9); this.o.say('info', `Pop! The gas in ${tube.name.toLowerCase()} catches fire with a pop. Which gas does that?`, 'candleTest', 9); }
    else { this.o.sound.step(); this.bright = 1; this.o.say('info', `The flame burns much brighter at ${tube.name.toLowerCase()}. Which gas helps things burn?`, 'candleTest', 9); }
  }

  private tryHose(tube: Tube, hose: Tool): void {
    if (tube.gas === 'H') {
      this.o.sound.wrong(); this.o.burst(tube.mouth, '#ff8a66', 30, 6);
      oxygenHud.set({ wrong: oxygenHud.get().wrong + 1, hold: null });
      this.o.say('wrong', 'The safety valve shut! This tube has double the gas. 2 H₂O give 2 H₂ and only 1 O₂, so this is hydrogen. It burns, and nobody can breathe it.', 'gasVolume', 10);
      hose.state = 'home'; this.hand = null; this.stage = 'work';
      return;
    }
    this.stage = 'end'; this.t = 0; this.still = true;
    this.o.sound.win(); this.o.burst(tube.mouth, '#aefcff', 40, 6); this.o.air();
    oxygenHud.set({ hold: null, piped: true, line: 'Oxygen flows to the crew. They can breathe again!' });
    this.o.say('good', 'Right! This tube has half as much gas as the other one: 1 O₂ for every 2 H₂.', 'gasVolume', 12);
  }

  /** Job 5: the student knows the gases now, so the tubes carry their names and the test flame goes away. */
  outlets(): readonly { gas: Gas; at: THREE.Vector3; mouth: THREE.Vector3 }[] {
    this.tools[1].g.visible = false;
    for (const x of this.tubes) {
      const tag = nameTag(x.gas === 'H' ? 'Hydrogen, H₂' : 'Oxygen, O₂', x.gas === 'H' ? '#f4fbff' : '#ffe1da', x.gas === 'H' ? '#1b4d6e' : '#a3200f', 0.74);
      tag.position.copy(x.tag.position); x.g.remove(x.tag); x.tag.material.map?.dispose(); x.tag.material.dispose(); x.g.add(tag); x.tag = tag;
    }
    return this.tubes;
  }

  /* ---------------------------------------------------------------- where the arrow points */

  /** With a tool in the claws the arrow only shows the way to the tubes, never which one. */
  goal(pos: THREE.Vector3): { at: THREE.Vector3; ring: number } | null {
    if (this.stage !== 'work') return null;
    const tested = this.tubes.some((x) => x.tested);
    if (!this.hand || (tested && this.hand.id === 'flame')) return { at: this.tools[tested ? 0 : 1].home, ring: 0.8 };
    return pos.x > 0 ? { at: this.b.set(DRUM.x, 0, -2.4), ring: 0 } : null;
  }

  /* ---------------------------------------------------------------- one frame */

  update(dt: number, time: number, pos: THREE.Vector3, yaw: number): void {
    this.t += dt;
    if (this.stage === 'up') {
      if (this.t < 0.75) return;
      this.stage = 'work'; this.t = 0; this.still = false; this.all.visible = true; this.o.leave();
      for (const p of TUBES) this.o.solid.push([p.x, p.z, 1.05]);
      oxygenHud.set({ fade: false, step: 'pipe', line: LINE, hold: null });
    }
    for (const x of this.tubes) {
      // the gas pushes the water down: double as much hydrogen
      x.level = damp(x.level, x.gas === 'H' ? 3.4 : 1.7, 0.9, dt); x.water.scale.y = Math.max(0.05, TALL - x.level);
    }
    for (const x of this.tools) this.move(x, dt, time, pos, yaw);
    this.bright = damp(this.bright, 0, 0.45, dt);
    const f = (1 + this.bright * 1.5) * (0.92 + 0.08 * Math.sin(time * 23) + 0.05 * Math.sin(time * 37));
    this.cone.scale.set(1 + this.bright * 0.8, f, 1 + this.bright * 0.8); this.fire.scale.setScalar(2.4 * f + this.bright * 4);

    const { at } = this, hose = this.tools[0];
    if (this.stage === 'test' && at) {
      if (this.t > 0.9 && !this.fired) { this.fired = true; this.flameTest(at); }
      if (this.t > 2.4) { this.stage = 'work'; this.tools[1].state = 'held'; }
    }
    if (this.stage === 'try' && at && this.t > 1.5) this.tryHose(at, hose);
    if (this.stage === 'end') {
      this.pearls.forEach((p, i) => { const k = (time * 0.32 + i / this.pearls.length) % 1; this.hose.at(1 - k, p.position); p.material.opacity = 0.85 * Math.min(1, this.t) * Math.sin(k * Math.PI); });
      if (this.t > 7 && !this.fired) { this.fired = true; this.o.done(); }
      else if (this.t < 7) this.fired = false;
    }
    // the hose leaves the wall straight and enters its nozzle from behind
    this.a.set(0, 0, -1).applyEuler(hose.g.rotation); this.b.copy(hose.g.position).addScaledVector(this.a, 0.35);
    this.hose.update(INLET, this.c.set(0, 0, 1), this.b, this.a, time);
  }
  private readonly c = new THREE.Vector3();

  private move(x: Tool, dt: number, time: number, pos: THREE.Vector3, yaw: number): void {
    const { g } = x, to = this.a, hose = x.id === 'hose'; let face = 0, tilt = 0, speed = 5;
    if (x.state === 'held') { to.set(pos.x + Math.sin(yaw) * 2, hose ? -0.2 : 0, pos.z + Math.cos(yaw) * 2); speed = 16; if (hose) face = yaw; }
    else if (x.state === 'set') { to.copy(x.goal!); speed = 6; if (hose) tilt = Math.PI / 2; }
    else to.copy(x.home).setY(Math.sin(time * 0.9 + x.home.x) * 0.14);
    g.position.lerp(to, 1 - Math.exp(-speed * dt));
    g.rotation.y += Math.atan2(Math.sin(face - g.rotation.y), Math.cos(face - g.rotation.y)) * Math.min(1, dt * 10); g.rotation.x = damp(g.rotation.x, tilt, 6, dt);
    g.getObjectByName('tag')!.visible = x.state === 'home';
  }
}
