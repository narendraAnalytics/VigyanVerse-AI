// Respect Their Space: the sound. The crowd is the main voice (owner 2026-12-31), the music stays far behind it: a few soft strings that
// make room when people get loud. The crowd is real (public/sounds/their-space.mp3), three layers that follow what the people do:
//   talk, cheer  "Free Crowd Cheering Sounds", Gregor Quendel, OpenGameArt, CC BY 4.0 (cut, looped)
//   mob          "Crowd Shouting/Speaking Ambience", StarNinjas, OpenGameArt, CC0 (cut, looped)
// CC BY asks for the name: SpaceHow.tsx (SpaceCredits) shows it in the pause box. Hands on metal, cameras, whistles, crickets and water are made here.
import { StreetSound } from '../city/sound';

const FILE = '/sounds/their-space.mp3', CUTS = { talk: [0.2, 10], mob: [10.6, 11], cheer: [21.9, 6.4] } as const;
/** Chords of 8 beats, as notes above C; one string every second beat, and now and then a high one. */
const SOFT = [[0, 7, 12, 16], [-3, 4, 12, 16], [-7, 5, 9, 12], [-5, 2, 11, 14]], HIGH = [19, -1, 16, -1, 14, -1, 12, -1, 21, -1, 19, 16, 14, -1, -1, -1];
export class SpaceSound extends StreetSound {
  private buf: AudioBuffer | null = null; private asked = false; private bus: GainNode | null = null; private low!: BiquadFilterNode; private readonly layers: { g: GainNode; id: string }[] = []; private water: GainNode | null = null;
  private level = 0; private shout = 1; private click = 1; private bang = 0.5; private cricket = 1; private whistle = 5; /** the evening at the lake */ lake = false;
  constructor() { super(); this.near = 0; this.beat = 0.42; this.morning = false; }
  override start(): void {
    super.start(); const c = this.ctx; if (!c || this.asked) return; this.asked = true;
    fetch(FILE).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => c.decodeAudioData(b)).then((b) => { if (this.ctx === c) { this.buf = b; this.lay(c); } }).catch((e) => console.warn('[space] the crowd did not load', e));
  }
  private lay(c: AudioContext): void {
    this.bus = c.createGain(); this.bus.gain.value = 1; this.low = c.createBiquadFilter(); this.low.type = 'lowpass'; this.low.frequency.value = 9000; this.low.Q.value = 0.4; this.bus.connect(this.low).connect(this.out);
    for (const [id, cut, rate, pan] of [['talk', 'talk', 1, -0.15], ['mob', 'mob', 1, -0.55], ['mob', 'mob', 0.91, 0.55]] as const) { const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), [at, len] = CUTS[cut]; s.buffer = this.buf; s.loop = true; s.loopStart = at; s.loopEnd = at + len; s.playbackRate.value = rate; g.gain.value = 0; p.pan.value = pan; s.connect(g).connect(p).connect(this.bus); s.start(0, at + Math.random() * len); this.layers.push({ g, id }); }
  }
  /** Every picture. `loud`: how excited they are, 0 to 1; `close`: how near they are; `inside`: he hears them through the glass of the car. */
  people(dt: number, loud: number, close: number, inside: boolean): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime; this.level = loud * close;
    if (this.bus) { this.low.frequency.setTargetAtTime(inside ? 620 : 2600 + close * 7000, t, 0.15); for (const { g, id } of this.layers) g.gain.setTargetAtTime(id === 'talk' ? close * (0.42 - loud * 0.12) : close * loud ** 1.3 * (inside ? 0.62 : 0.4), t, 0.25); }
    if (this.buf && loud > 0.25 && close > 0.3 && (this.shout -= dt * (0.4 + loud)) < 0) { this.shout = 0.7 + Math.random() * 1.6; const [at, len] = CUTS.mob; this.piece(at + Math.random() * (len - 1), 0.7 + Math.random() * 0.5, loud * close * (inside ? 0.5 : 0.34), Math.random() * 1.7 - 0.85, 0.88 + Math.random() * 0.34); }
    if (loud > 0.4 && close > 0.4 && !inside && (this.click -= dt * loud) < 0) { this.click = 0.35 + Math.random(); this.camera(0.05 * close); } if (loud > 0.55 && (this.whistle -= dt) < 0) { this.whistle = 6 + Math.random() * 8; this.blowWhistle(0.05 * loud * close * (inside ? 0.4 : 1)); }
  }
  /** Flat hands on glass and metal. */
  hands(dt: number, k: number, inside: boolean): void { if (!this.ctx || k < 0.15 || (this.bang -= dt * k) > 0) return; this.bang = 0.16 + Math.random() * 0.55; const v = (inside ? 0.34 : 0.13) * k * (0.6 + Math.random() * 0.4), t = this.ctx.currentTime; for (const at of Math.random() > 0.6 ? [0, 0.13] : [0]) { this.note(92 + Math.random() * 40, t + at, 0.17, v, 'sine', this.out, 52); this.puff(t + at, 0.05, inside ? 420 : 900, v * 0.7); } }
  private piece(at: number, len: number, vol: number, pan: number, rate: number): void { const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime; s.buffer = this.buf; s.playbackRate.value = rate; p.pan.value = pan; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.08); g.gain.setValueAtTime(vol, t + len * 0.6); g.gain.linearRampToValueAtTime(0, t + len); s.connect(g).connect(p).connect(this.bus!); s.start(t, at, len * rate + 0.05); }
  /** They are happy for him (and for her). */
  cheer(vol = 0.5): void { if (this.buf && this.ctx) { const [at, len] = CUTS.cheer; this.piece(at, len, vol, 0, 1); } }
  camera(vol = 0.09): void { if (!this.ctx) return; const t = this.ctx.currentTime; this.puff(t, 0.018, 4200, vol); this.puff(t + 0.055, 0.022, 3000, vol * 0.8); }
  blowWhistle(vol: number): void { this.play([[1900, 0, 0.16, vol, 'sine', 2500], [2500, 0.17, 0.34, vol, 'sine', 1750]]); }
  /** The gasp of people who suddenly see her. */
  gasp(): void { if (this.ctx) { const t = this.ctx.currentTime; this.puff(t, 0.5, 1100, 0.2); this.puff(t + 0.06, 0.45, 1900, 0.1); } }
  hushed(): void { if (this.ctx) this.puff(this.ctx.currentTime, 0.7, 5200, 0.05); }
  /** His own voice: two soft notes, like "please". */
  speak(): void { this.play([[262, 0, 0.16, 0.12, 'triangle', 294], [330, 0.17, 0.26, 0.12, 'triangle', 262]]); }
  buzz(vol = 1): void { this.play([0, 0.22].flatMap((at) => [[172, at, 0.18, 0.14 * vol, 'square', 168], [345, at, 0.18, 0.035 * vol, 'square', 340]] as [number, number, number, number, OscillatorType, number][])); }
  paper(): void { if (this.ctx) this.puff(this.ctx.currentTime, 0.4, 2400, 0.05); }
  engine(k: number): void { this.play([[58 + k * 40, 0, 0.5, 0.05, 'sawtooth', 64 + k * 44]]); }
  /** Crickets and small waves; the crowd is far away. */
  evening(dt: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; if (!this.water) { const s = c.createBufferSource(), f = c.createBiquadFilter(); this.water = c.createGain(); this.water.gain.value = 0; s.buffer = this.hiss; s.loop = true; f.type = 'lowpass'; f.frequency.value = 520; s.connect(f).connect(this.water).connect(this.out); s.start(); }
    this.water.gain.setTargetAtTime(0.028 + Math.sin(c.currentTime * 0.9) * 0.018, c.currentTime, 0.4); if ((this.cricket -= dt) < 0) { this.cricket = 0.9 + Math.random() * 1.3; const hz = 4100 + Math.random() * 500; for (let i = 0; i < 4; i++) this.note(hz, c.currentTime + i * 0.055, 0.045, 0.012, 'sine'); }
  }
  /** The music: light, never over the people. */
  protected override play4(at: number, t: number): void { const b = at % 16, chord = SOFT[Math.floor(at / 8) % 4], v = (this.lake ? 1.15 : 0.8) * Math.max(0.18, 1 - this.level * 1.1); if (at % 2 === 0) this.string(130.81 * 2 ** (chord[(at / 2) % 4] / 12), t, 0.15 * v, ((at / 2) % 3) * 0.2 - 0.2); if (HIGH[b] > 0 && Math.floor(at / 16) % 2) this.string(261.63 * 2 ** (HIGH[b] / 12), t + 0.02, 0.085 * v, 0.25); }
}
