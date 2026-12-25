// The AI Detective, job 1: follow the video home (NCERT's Check 1, Source). The phones stand on the roofs, red lines join a phone to
// those it sent the video to, and lights run along the lines the way the video was sent. The student flies against them, opens
// phones and reads their times, until no line comes in. The group with the most forwards is a trap: it got the video too. The more
// often it is sent on, the surer the words sound, though nobody checked.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DetectiveHud, ModuleFact, OpenPhone } from '@/lib/detective-store';
import type { Sound } from '../cell-rescue/sound';
import { nameTag } from '../cell-rescue/world';
import { dice } from './leopard';
import type { Night, Phone } from './nights';
import { video } from './school';
import { TOWER, lights, u, type Roof, type Town } from './town';

const pm = (at: number) => `${7 + Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')} pm`;
const REACH = 3.3;

/** The video on a phone: its picture and a play button. */
export function playVideo(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  if (video.still) { const s = video.still, cut = Math.min(s.width, (s.height * w) / h); g.drawImage(s, (s.width - cut) / 2, 0, cut, s.height, x, y, w, h); }
  const a = x + w / 2, b = y + h / 2;
  g.fillStyle = 'rgba(0,0,0,.42)'; g.beginPath(); g.arc(a, b, h * 0.15, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(a - h * 0.05, b - h * 0.08); g.lineTo(a + h * 0.09, b); g.lineTo(a - h * 0.05, b + h * 0.08); g.fill();
}

export interface JobContext {
  scene: THREE.Scene; town: Town; sound: Sound; low: boolean; night: Night;
  say: (tone: 'good' | 'wrong' | 'info', text: string, fact?: ModuleFact) => void;
  burst: (at: THREE.Vector3, color: string, n: number, speed?: number) => void;
  show: (patch: Partial<DetectiveHud>) => void;
  done: () => void;
}
interface Stand { p: Phone; roof: Roof; at: THREE.Vector3; g: THREE.Group; screen: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; tag: THREE.Sprite | null; open: boolean; first: boolean | null; shake: number; born: number }

const LINE_VERT = /* glsl */ `
  attribute float aT, aLong, aBorn, aLine; uniform float uTime, uSpread, uWide; uniform float uLit[18];
  varying float vT, vLight, vLit, vShow, vFar; varying vec2 vXZ;
  void main() {
    vXZ = position.xz;
    vLit = uLit[int(aLine + 0.5)]; vT = aT;
    // one light after the other runs from the sender to the phone that gets the video
    float fast = vLit > 2.5 ? 13.0 : 4.6, f = fract((aT * aLong - uTime * fast + aLine * 3.7) / 8.5);
    vLight = pow(f, 7.0); vShow = (uSpread - aBorn) * 9.0;
    float d = length((modelViewMatrix * vec4(position, 1.0)).xyz);
    vec3 p = position + normal * (0.013 + 0.0010 * d + 0.034 * vLight + 0.012 * step(1.5, vLit)) * uWide; vFar = exp(-d * 0.013);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

/** Lines of light in one shape: lights run along each one from a to b. uLit says how bright a line is; below 0 = not there. uWide and uGain: how thick and how bright all of them are. */
export function threads(runs: { a: THREE.Vector3; b: THREE.Vector3; line: number; born: number }[], uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [], t: number[] = [], long: number[] = [], born: number[] = [], line: number[] = [], index: number[] = [];
  for (const { a, b, line: no, born: at } of runs) {
    const mid = a.clone().lerp(b, 0.5), d = a.distanceTo(b); mid.y += 1.5 + d * 0.21;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b), n = 34, tube = new THREE.TubeGeometry(curve, n, 0.001, 5), start = pos.length / 3;
    pos.push(...(tube.attributes.position.array as Float32Array)); nor.push(...(tube.attributes.normal.array as Float32Array)); index.push(...Array.from(tube.index!.array, (i) => i + start));
    const L = curve.getLength(); for (let i = 0; i <= n; i++) for (let j = 0; j <= 5; j++) { t.push(i / n); long.push(L); born.push(at + (i / n) * 0.1); line.push(no); }
    tube.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  for (const [k, v] of [['aT', t], ['aLong', long], ['aBorn', born], ['aLine', line]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 1));
  g.setIndex(index);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: LINE_VERT,
    fragmentShader: /* glsl */ `
      uniform float uCalm, uGain, uTold; varying float vT, vLight, vLit, vShow, vFar; varying vec2 vXZ;
      void main() {
        if (vShow < 0.0 || vLit < -0.5) discard;
        vec3 c = vLit > 2.5 ? vec3(1.5, 1.25, 0.8) : vLit > 1.5 ? vec3(1.25, 0.66, 0.16) : vec3(1.15, 0.022, 0.055);
        c = mix(c, vec3(0.15, 0.9, 0.8), max(uCalm, 1.0 - smoothstep(uTold - 4.0, uTold, distance(vXZ, vec2(${TOWER.x.toFixed(1)}, ${TOWER.z.toFixed(1)}))))); // job 5: the message has come this far
        float base = vLit > 1.5 ? 0.62 : 0.16 + 0.42 * vLit;
        gl_FragColor = vec4(c * (base + vLight * (1.2 + vLit) + (vLight > 0.62 ? 1.1 : 0.0) * vec3(1.0, 0.75, 0.7)) * vFar * uGain, 1.0);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 3;
  return m;
}

export class FollowJob {
  readonly stands: Stand[];
  private readonly c: JobContext;
  private readonly lit = new Float32Array(18).fill(0.42);
  private readonly lu = { uTime: u.uTime, uTold: u.uTold, uCalm: u.uCalm, uSpread: { value: 0 }, uWide: { value: 1 }, uGain: { value: 1 }, uLit: { value: this.lit } };
  private readonly glow: THREE.Points;
  private readonly far: THREE.Points;
  private near: Stand | null = null;
  private early: Stand | null = null;
  private opened = 0;
  private wrong = 0;
  private flash = { line: -1, left: 0 };
  /** seconds since the last earlier phone: a hint comes when the student is lost */
  private idle = 0;
  private openedAt = 0;
  private time = 0;
  private party = -1;
  private seenHub = false;
  /** the job is over: the phones and their lines only glow */ quiet = false;
  /** other lines are shown now (job 3): these ones step back */ hush = false;
  /** job 5: how far the message has come from the tower */ private told = 0;
  /** job 4: the first phone shines again, it is the way into the AI machine */ call = false;

  constructor(c: JobContext) {
    this.c = c;
    const body = new RoundedBoxGeometry(0.78, 1.36, 0.1, 3, 0.05), face = new THREE.PlaneGeometry(0.68, 1.24), dark = new THREE.MeshStandardMaterial({ color: '#141a28', roughness: 0.3, metalness: 0.4 });
    const art = this.screenArt();
    const { phones } = c.night, began = Math.min(...phones.map((p) => p.at));
    this.stands = phones.map((p, i) => {
      const roof = c.town.phones[i], g = new THREE.Group(), screen = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: art, color: new THREE.Color(2.1, 0.42, 0.46) }));
      screen.position.z = 0.056; g.add(new THREE.Mesh(body, dark), screen);
      const at = new THREE.Vector3(roof.x, roof.h + 1.0, roof.z + roof.d * 0.12);
      g.position.copy(at); c.scene.add(g);
      return { p, roof, at, g, screen, tag: null, open: false, first: null, shake: 0, born: (p.at - began) / 120 };
    });
    const hub = this.stands.find((s) => s.p.many)!; u.uHub.value.set(hub.at.x, hub.at.z);
    this.glow = lights(this.stands.flatMap((s) => [{ x: s.at.x, y: s.at.y, z: s.at.z, size: 4.2, c: new THREE.Color(0, 0, 0) }, { x: s.at.x, y: s.roof.h + 0.2, z: s.at.z + 0.3, size: 2.4, c: new THREE.Color(0, 0, 0) }]), c.town.glow);
    c.scene.add(this.glow);

    // phones far away, outside the game: they only show how the video spreads
    const r = dice(9), away = c.town.roofs.filter((h) => Math.abs(h.x) > 27 || h.z < -41).sort(() => r() - 0.5).slice(0, c.low ? 16 : 34).sort((a, b) => Math.hypot(a.x - hub.at.x, a.z - hub.at.z) - Math.hypot(b.x - hub.at.x, b.z - hub.at.z));
    const top = (h: Roof) => new THREE.Vector3(h.x, h.h + 0.8, h.z);
    this.far = lights(away.flatMap((h) => { const p = top(h); return [{ x: p.x, y: p.y, z: p.z, size: 0.8, c: new THREE.Color(4.5, 0.8, 0.9) }, { x: p.x, y: p.y, z: p.z, size: 5, c: new THREE.Color(0.8, 0.03, 0.07) }]; }), c.town.glow);
    this.far.geometry.setDrawRange(0, 0); c.scene.add(this.far);

    const runs = this.stands.flatMap((s, i) => (s.p.from ? [{ a: this.stand(s.p.from).at, b: s.at, line: i, born: this.stand(s.p.from).born }] : []));
    away.forEach((h, i) => { const from = i < 9 ? hub.at : top(away[Math.floor(r() * i * 0.8)]); runs.push({ a: from, b: top(h), line: 17, born: 0.75 + (i / away.length) * 1.0 }); });
    c.scene.add(threads(runs, this.lu)); // 16 between the phones of the game, the others far away
  }

  private stand(id: string): Stand { return this.stands.find((s) => s.p.id === id)!; }
  /** How far the video has come: 0-1 in the opening (about two hours), 1-2 while the student plays. */
  spread(v: number): void { this.lu.uSpread.value = v; this.far.geometry.setDrawRange(0, 2 * Math.floor(Math.max(0, v - 0.86) * (this.far.geometry.attributes.position.count / 2) * 0.95)); }
  get start(): THREE.Vector3 { return this.stand(this.c.night.start).at; }
  /** The first phone. */
  get home(): THREE.Vector3 { return this.stands.find((s) => !s.p.from)!.at; }
  /** The way the video took to the phone where the student starts, from the first phone on. */
  private get route(): Stand[] { const out: Stand[] = []; for (let s: Stand | null = this.stand(this.c.night.start); s; s = s.p.from ? this.stand(s.p.from) : null) out.unshift(s); return out; }

  private screenArt(): THREE.CanvasTexture {
    const k = document.createElement('canvas'); k.width = 256; k.height = 468;
    const g = k.getContext('2d')!;
    g.fillStyle = '#e9efe6'; g.fillRect(0, 0, 256, 468); g.fillStyle = '#12636a'; g.fillRect(0, 0, 256, 62);
    g.fillStyle = '#f3e2b8'; g.beginPath(); g.arc(34, 34, 17, 0, 7); g.fill(); g.fillRect(62, 27, 128, 13);
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(14, 80, 228, 268, 14); g.fill();
    playVideo(g, 22, 88, 212, 150);
    g.fillStyle = '#39424e'; for (const [y, w] of [[256, 200], [280, 184], [304, 120]]) g.fillRect(26, y, w, 11);
    g.fillStyle = '#12636a'; g.beginPath(); g.roundRect(58, 376, 184, 58, 14); g.fill(); g.fillStyle = '#fff'; for (const [y, w] of [[392, 150], [412, 96]]) g.fillRect(74, y, w, 9);
    const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  private find(pos: THREE.Vector3): Stand | null {
    let best: Stand | null = null, d = REACH;
    for (const s of this.stands) { const k = Math.hypot(s.at.x - pos.x, s.at.z - pos.z); if (k < d) { d = k; best = s; } }
    return best;
  }
  /** What the search light looks at, and what the drone comes down to. */
  get focus(): THREE.Vector3 | null { return this.near?.at ?? null; }
  /** The arrow: the first phone to open; later back to the earliest one when the student has lost the way. Never the next phone. */
  goal(pos: THREE.Vector3): THREE.Vector3 | null {
    if (this.party >= 0) return null;
    if (!this.early) return this.start;
    return !this.near && this.idle > 14 && pos.distanceTo(this.early.at) > 9 ? this.early.at : null;
  }
  prompt(): { text: string; at: THREE.Vector3 } | null {
    const s = this.near;
    if (!s || this.party >= 0) return null;
    if (!s.open) return { text: 'Open this phone', at: s.at };
    return s.first === null && this.time - this.openedAt > 1.8 ? { text: 'Say: this is the first phone', at: s.at } : null;
  }
  private card(s: Stand | null): OpenPhone | null {
    return s?.open ? { id: s.p.id, name: s.p.name, time: pm(s.p.at), words: s.p.words, sent: s.p.many ?? this.stands.filter((k) => k.p.from === s.p.id).length, first: s.first } : null;
  }

  act(): void {
    const s = this.near;
    if (!s || this.party >= 0) return;
    if (!s.open) this.open(s); else if (s.first === null && this.time - this.openedAt > 1.8) this.claim(s);
  }
  private open(s: Stand): void {
    s.open = true; this.opened += 1; this.openedAt = this.time;
    s.screen.material.color.setRGB(0.62, 0.60, 0.55);
    s.tag = nameTag(pm(s.p.at), '#fff3dcf4', '#3a1620', 0.74); s.tag.position.copy(s.at).setY(s.at.y + 1.25); this.c.scene.add(s.tag);
    const old = this.early, earlier = !old || s.p.at < old.p.at;
    this.c.burst(s.at, earlier ? '#ffd28a' : '#ff6a72', 16, 3);
    if (earlier) { this.early = s; this.idle = 0; this.c.sound.grab(this.opened % 3); } else this.c.sound.bump();
    this.c.show({ phone: this.card(s), opened: this.opened, earliest: pm(this.early!.p.at) });
    if (!old) this.c.say('info', `It came here at ${pm(s.p.at)}. Red lines join this phone to others. Which phone sent it?`);
    else if (s.p.many && !this.seenHub) { this.seenHub = true; this.c.say('info', `Sent on to ${s.p.many} phones, and nobody checked it. Every one of them became a link in the chain.`, 'chainLink'); }
    else if (earlier && this.stands.some((k) => k.open && k.p.from === s.p.id)) this.c.say('good', `${pm(s.p.at)} is earlier, and this phone sent the video to one you opened. Keep going back.`);
    else if (earlier) this.c.say('info', `${pm(s.p.at)} is earlier, but no line runs from here to a phone you opened. Stay on the lines.`);
    else this.c.say('info', `${pm(s.p.at)} is later than ${pm(old.p.at)}. You are flying with the video, not back to its start.`);
  }
  private claim(s: Stand): void {
    s.first = !s.p.from;
    if (s.first) { this.found(s); return; }
    this.wrong += 1; s.shake = 1;
    this.flash = { line: this.stands.indexOf(s), left: 3.2 };
    this.c.sound.wrong(); this.c.burst(s.at, '#ff5a62', 26, 5);
    this.c.show({ phone: this.card(s), wrong: this.wrong });
    if (s.p.many) this.c.say('wrong', 'It sent the video to the most phones, but it was not the first. Look: one line comes in. Someone sent it here.', 'forwarded');
    else this.c.say('wrong', `Not the first phone. Look: one line comes in. Someone sent the video here at ${pm(s.p.at)}.`, 'knowPath');
  }
  private found(s: Stand): void {
    this.party = 0;
    this.c.sound.step(); this.c.burst(s.at, '#8ff5e4', 40, 6);
    this.c.show({ phone: this.card(s), home: pm(s.p.at) });
    this.c.say('good', `Yes! No line comes in: the video started here at ${pm(s.p.at)}. But this phone cannot say who filmed it. That is a clue, not a proof.`, 'knowPath');
  }

  update(dt: number, time: number, pos: THREE.Vector3, eye: THREE.Vector3, playing: boolean): void {
    this.time = time;
    const near = this.quiet ? null : playing ? this.find(pos) : this.near;
    if (near !== this.near) { this.near = near; this.c.show({ phone: this.card(near) }); }
    if (playing && this.early && !near && this.party < 0 && !this.quiet) {
      const was = this.idle; this.idle += dt;
      if (was < 22 && this.idle >= 22) this.c.say('info', 'Watch the lights on the red lines. They run the way the video was sent. Fly against them.');
    }
    // the way back lights up, phone by phone; then the words are compared
    if (this.party >= 0) {
      const was = this.party; this.party += dt;
      this.route.forEach((s, i) => { const t = 0.5 + i * 0.45; if (was < t && this.party >= t) { this.c.sound.give(i); this.c.burst(s.at, '#ffc36a', 14, 4); } });
      if (was < 9 && this.party >= 9) { this.c.say('good', this.c.night.grew, 'retelling'); this.c.done(); }
    }
    this.flash.left = Math.max(0, this.flash.left - dt);
    // job 5: the message goes from phone to phone
    const was = this.told, told = (this.told = u.uTold.value), from = (x: number, z: number) => Math.hypot(x - TOWER.x, z - TOWER.z);
    if (told > was) {
      this.stands.forEach((s, i) => { const d = from(s.at.x, s.at.z); if (d > was && d <= told) { this.c.sound.give(i); this.c.burst(s.at, '#8ff5e4', 14, 4); } });
      const p = this.far.geometry.attributes.position, c = this.far.geometry.attributes.aColor as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const d = from(p.getX(i), p.getZ(i)); if (d > was && d <= told) { if (i % 2) c.setXYZ(i, 0.05, 0.42, 0.36); else c.setXYZ(i, 0.7, 3.4, 2.8); c.needsUpdate = true; } }
    }
    this.lu.uGain.value = THREE.MathUtils.damp(this.lu.uGain.value, told > 0 ? 1.1 : !this.quiet ? 1 : this.hush ? 0.07 : 0.24, 3, dt); if (this.quiet) this.lu.uWide.value = told > 0 ? 1.1 : 0.6;
    const soft = this.quiet ? 0.42 : 1;
    this.stands.forEach((s, i) => {
      const from = s.p.from ? this.stand(s.p.from) : null;
      const trail = !this.quiet && from && from.open && s.open, touch = near && (s === near || from === near);
      this.lit[i] = this.flash.left > 0 && this.flash.line === i ? 3 : trail ? 2 : touch ? 1 : near || this.quiet ? 0.12 : 0.42;
      const up = THREE.MathUtils.clamp((this.lu.uSpread.value - s.born) * 14, 0, 1);
      s.shake = Math.max(0, s.shake - dt * 1.4);
      if (s.tag && this.quiet) { s.tag.material.opacity = Math.max(0, s.tag.material.opacity - dt * 1.5); s.tag.visible = s.tag.material.opacity > 0; }
      s.g.visible = up > 0; s.g.scale.setScalar(up * (s === near ? 1.12 : 1));
      s.g.position.y = s.at.y + Math.sin(time * 1.6 + i) * 0.05;
      s.g.rotation.y = Math.atan2(eye.x - s.at.x, eye.z - s.at.z) * 0.8 + Math.sin(time * 38) * 0.16 * s.shake;
      if (!s.open) s.screen.material.color.setRGB(2.0 + 0.5 * Math.sin(time * 3.2 + i), 0.42, 0.46).multiplyScalar(soft); else if (this.quiet) s.screen.material.color.setRGB(0.3, 0.29, 0.27);
      const col = this.glow.geometry.attributes.aColor as THREE.BufferAttribute, k = up * soft * (0.75 + 0.2 * Math.sin(time * 3.2 + i));
      if (told > 0 && Math.hypot(s.at.x - TOWER.x, s.at.z - TOWER.z) < told) { this.lit[i] = 1; s.screen.material.color.setRGB(0.75, 1.5, 1.3); for (const j of [0, 1]) col.setXYZ(i * 2 + j, 0.1, 0.8, 0.68); col.needsUpdate = true; return; }
      if (this.call && !s.p.from) { const w = 0.85 + 0.2 * Math.sin(time * 4); s.screen.material.color.setRGB(1.5 * w, 1.25 * w, 0.8 * w); for (const j of [0, 1]) col.setXYZ(i * 2 + j, 1.5 * w, 0.95 * w, 0.4 * w); return; }
      const [r, g, b] = s.first ? [0.2, 1.1, 0.95] : s.open ? [0.75, 0.42, 0.13] : [1.05, 0.03, 0.08];
      for (const j of [0, 1]) col.setXYZ(i * 2 + j, r * k, g * k, b * k);
      col.needsUpdate = true;
    });
  }
}
