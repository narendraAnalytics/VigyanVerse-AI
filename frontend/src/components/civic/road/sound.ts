// Road Safety Hero: the sound of the road. Birds and footsteps come from the lane of game 1 (city/sound.ts, its credits count here too), the
// music is its own (owner: not the tune of game 1): a quick school-morning tune on wooden bars; engines, horns, tyres, the buzzing phone and the ticking signal are made in the browser. The engines come from the side where the
// vehicles are: he can hear what he does not see.
import { StreetSound } from '../city/sound';
import { SIZE, type Kind, type Vehicle } from './traffic';

const PITCH: Record<Kind, number> = { car: 62, auto: 84, bus: 40, bike: 74, scooter: 96, truck: 38, cycle: 0 }, ROUGH: Record<Kind, number> = { car: 320, auto: 900, bus: 300, bike: 760, scooter: 820, truck: 300, cycle: 200 }, LOUD: Record<Kind, number> = { car: 0.55, auto: 1, bus: 1.25, bike: 1.05, scooter: 0.8, truck: 1.3, cycle: 0 };
/** The tune: [beat, note above G, length]. Four lines of 32 beats; the last one leaves the strings and the drum alone. */
const BARS: [number, number, number][][] = [
  [[0, 7, 2], [2, 4, 1], [3, 7, 1], [4, 12, 3], [8, 11, 2], [10, 7, 1], [11, 11, 1], [12, 4, 3], [16, 5, 2], [18, 9, 1], [19, 12, 1], [20, 16, 3], [24, 14, 2], [26, 9, 1], [27, 14, 1], [28, 6, 3]],
  [[0, 7, 2], [2, 4, 1], [3, 7, 1], [4, 12, 3], [8, 11, 2], [10, 7, 1], [11, 11, 1], [12, 16, 3], [16, 12, 2], [18, 9, 1], [19, 12, 1], [20, 5, 2], [22, 9, 2], [24, 6, 2], [26, 9, 1], [27, 14, 1], [28, 12, 4]],
  [[0, 16, 3], [3, 12, 1], [4, 9, 4], [8, 14, 3], [11, 11, 1], [12, 7, 4], [16, 12, 2], [18, 11, 2], [20, 9, 2], [22, 5, 2], [24, 6, 1], [25, 9, 1], [26, 14, 2], [28, 9, 4]],
  [],
];
/** The chord of every 8 beats, as notes above the G below. */
const CHORDS = [[[0, 4, 7], [-3, 0, 4], [5, 9, 12], [2, 6, 9]], [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [2, 6, 9]], [[5, 9, 12], [0, 4, 7], [5, 9, 12], [2, 6, 9]], [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [2, 6, 9]]];
interface Voice { o: OscillatorNode; f: BiquadFilterNode; g: GainNode; w: GainNode; p: StereoPannerNode; id: number }
export class RoadSound extends StreetSound {
  private readonly voices: Voice[] = []; private lastTick = -1;
  constructor() { super(); this.near = 0; this.beat = 0.19; }
  protected override play4(at: number, t: number): void {
    const b = at % 32, line = Math.floor(at / 32) % 4, home = line === 1 && b >= 28, chord = home ? [0, 4, 7] : CHORDS[line][Math.floor(b / 8)], G = 392;
    if (b % 4 === 0) this.string((G / 4) * 2 ** (chord[b % 8 ? 2 : 0] / 12), t, 0.2, -0.1); if (b % 4 === 2 || b % 8 === 7) for (const [i, n] of chord.entries()) this.string((G / 2) * 2 ** (n / 12), t + i * 0.009, 0.075, 0.3);
    if (at >= 32) { if (b % 8 === 0 || b % 8 === 3) this.note(104, t, 0.24, 0.15, 'sine', this.music, 66); if (b % 8 === 4 || b % 16 === 14) { this.note(330, t, 0.1, 0.045, 'sine', this.music, 300); this.puff(t, 0.05, 1900, 0.05, this.music); } if (b % 2) this.puff(t, 0.03, 6200, 0.022, this.music); }
    for (const [s, n, l] of BARS[line]) if (s === b) { const f = G * 2 ** ((home ? 12 : n) / 12), len = 0.22 + l * 0.12; this.note(f, t, len, 0.13, 'sine', this.music); this.note(f * 3.93, t, 0.09, 0.03, 'sine', this.music); this.note(f * 2, t, len * 0.5, 0.025, 'triangle', this.music); }
  }
  private voice(): Voice {
    const c = this.ctx!, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), n = c.createBufferSource(), nf = c.createBiquadFilter(), w = c.createGain(), p = c.createStereoPanner();
    o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0; w.gain.value = 0; n.buffer = this.hiss; n.loop = true; nf.type = 'lowpass'; nf.frequency.value = 620; o.connect(f).connect(g).connect(p); n.connect(nf).connect(w).connect(p); p.connect(this.out); o.start(); n.start(0, Math.random() * 2); return { o, f, g, w, p, id: -1 };
  }
  /** The five nearest vehicles are heard; `yaw` = where he looks. */
  engines(all: readonly Vehicle[], x: number, z: number, yaw: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; while (this.voices.length < 5) this.voices.push(this.voice());
    const near = all.map((v) => ({ v, d: Math.hypot(v.x - x, v.z - z) })).filter((q) => q.d < 42 && q.v.kind !== 'cycle').sort((a, b) => a.d - b.d).slice(0, 5), t = c.currentTime, free = this.voices.filter((s) => !near.some((q) => q.v.id === s.id));
    for (const { v, d } of near) { let s = this.voices.find((q) => q.id === v.id); if (!s) { s = free.pop(); if (!s) continue; s.id = v.id; s.g.gain.setTargetAtTime(0, t, 0.03); } const dx = v.x - x, dz = v.z - z, side = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (d || 1), k = (1 - d / 42) ** 2, run = Math.min(1, v.v / 9); s.p.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, side * 0.9)), t, 0.08); s.o.frequency.setTargetAtTime(PITCH[v.kind] * (0.72 + run * 0.75), t, 0.12); s.f.frequency.setTargetAtTime(ROUGH[v.kind] * (0.5 + run * 0.6), t, 0.12); s.g.gain.setTargetAtTime(k * LOUD[v.kind] * (0.03 + run * 0.045), t, 0.1); s.w.gain.setTargetAtTime(k * run * 0.16 * (SIZE[v.kind].l > 3 ? 1 : 0.6), t, 0.1); }
    for (const s of free) { s.id = -1; s.g.gain.setTargetAtTime(0, t, 0.12); s.w.gain.setTargetAtTime(0, t, 0.12); }
  }
  /** The driver's own engine, wind and tyres. */
  own(v: number): void { const c = this.ctx; if (!c || c.state !== 'running') return; while (this.voices.length < 5) this.voices.push(this.voice()); const s = this.voices[0], t = c.currentTime; s.id = -2; s.p.pan.setTargetAtTime(0, t, 0.1); s.o.frequency.setTargetAtTime(44 + v * 5.4, t, 0.1); s.f.frequency.setTargetAtTime(230 + v * 14, t, 0.1); s.g.gain.setTargetAtTime(v > 0.2 ? 0.05 : 0.02, t, 0.1); s.w.gain.setTargetAtTime(v * 0.009, t, 0.1); }
  horn(kind: Kind, vol: number, pan: number, long: boolean): void { const c = this.ctx; if (!c || c.state !== 'running') return; if (kind === 'cycle') return; const f = { car: [415, 523], auto: [370, 0], bus: [233, 294], truck: [220, 277], bike: [520, 0], scooter: [587, 0] }[kind as Exclude<Kind, 'cycle'>], p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(this.out); for (const at of long ? [0] : [0, 0.2]) for (const hz of f) if (hz) { this.note(hz, c.currentTime + at, long ? 0.8 : 0.17, vol * 0.1, 'square', p); this.note(hz * 1.005, c.currentTime + at, long ? 0.8 : 0.17, vol * 0.07, 'sawtooth', p); } }
  /** Tyres on dry asphalt. */
  screech(len = 0.75): void { const c = this.ctx; if (!c) return; const t = c.currentTime; for (const [hz, v] of [[1180, 0.3], [1720, 0.2], [2350, 0.1]]) this.puff(t, len, hz, v); this.play([[1240, 0, len, 0.045, 'sawtooth', 860], [1610, 0.03, len * 0.9, 0.03, 'sawtooth', 1050]]); }
  buzz(): void { this.play([0, 0.22, 0.75, 0.97].flatMap((at) => [[172, at, 0.18, 0.16, 'square', 168], [345, at, 0.18, 0.04, 'square', 340]] as [number, number, number, number, OscillatorType, number][])); }
  /** The big signal ticks for people who cannot see it; faster means walk. */
  signal(walk: boolean, time: number, vol: number): void { const n = Math.floor(time * (walk ? 5 : 1)); if (n === this.lastTick || vol <= 0) return; this.lastTick = n; this.play([[walk ? 1320 : 880, 0, 0.05, vol * 0.05]]); }
  /** a motorbike shoots off */
  roar(): void { this.play([[88, 0, 1.3, 0.16, 'sawtooth', 210], [132, 0.02, 1.2, 0.08, 'square', 300]]); if (this.ctx) this.puff(this.ctx.currentTime, 0.9, 500, 0.18); }
  bounce(): void { this.play([[210, 0, 0.12, 0.2, 'sine', 120]]); }
}
