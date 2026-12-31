// Community Helper: the sound. Birds and footsteps come from the lane of game 1 (city/sound.ts, its credits count here too); the music is its
// own: soft plucked strings and a small wooden melody that leaves room for the voices of the street. Everything else is made here.
import { StreetSound } from '../city/sound';

/** Four bars of eight beats: the notes of the chord above the middle C, low to high. */
const CHORDS = [[-12, -5, 4, 7, 14], [-15, -8, 0, 7, 12], [-19, -7, 0, 4, 9], [-17, -5, 2, 7, 12]];
/** The round notes of a bar: [beat, which note of the chord]. */
const DROPS: [number, number][][] = [[[0, 1], [2, 2], [4, 3], [6, 4]], [[0, 1], [3, 3], [5, 4]], [[0, 1], [2, 2], [4, 4], [6, 3]], [[0, 1], [3, 3], [6, 2]]];
/** The flute, eight bars: [beat, note, beats long]. Every second time it is silent. */
const FLUTE: [number, number, number][] = [[2, 7, 3], [5, 9, 1], [6, 12, 5], [12, 11, 1.5], [14, 7, 4], [19, 9, 2], [21, 7, 1], [22, 4, 5], [28, 2, 4], [34, 4, 3], [37, 7, 1], [38, 9, 5], [44, 12, 2], [46, 14, 4], [51, 12, 2], [53, 9, 1], [54, 7, 5], [60, 0, 4]];
export class HelpSound extends StreetSound {
  constructor() { super(); this.near = 0; this.beat = 0.44; }
  protected override play4(at: number, t: number): void {
    const b = at % 32, bar = Math.floor(b / 8), c = CHORDS[bar], hz = (n: number) => 261.63 * 2 ** (n / 12); if (b % 8 === 0) { const len = this.beat * 8; c.slice(0, 4).forEach((n, i) => this.tone(hz(n), t, len + 1.2, i ? 0.026 : 0.05, 1.3, i ? (i - 2) * 0.35 : 0)); }
    for (const [s, n] of DROPS[bar]) if (s === b % 8) { const late = t + Math.random() * 0.02; this.tone(hz(c[n]), late, 1.9, 0.055, 0.02, n % 2 ? -0.25 : 0.25); this.tone(hz(c[n]) * 2, late, 0.9, 0.009, 0.015, 0); }
    if (at % 128 >= 64) for (const [s, n, l] of FLUTE) if (s === at % 64) this.tone(hz(n + 12), t, l * this.beat + 0.25, 0.04, 0.16, 0.1, true);
  }
  /** One soft note: it comes slowly (`rise`) and fades out; the flute breathes a little (`sing`). */
  private tone(hz: number, t: number, len: number, vol: number, rise: number, pan: number, sing = false): void {
    const c = this.ctx!, s = c.createOscillator(), v = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(); s.type = 'triangle'; s.frequency.value = hz; f.type = 'lowpass'; f.frequency.value = Math.min(2200, hz * 2.2); f.Q.value = 0.3; p.pan.value = pan; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + rise);
    if (rise > 0.1) { v.gain.setValueAtTime(vol, Math.max(t + rise, t + len - 0.9)); v.gain.linearRampToValueAtTime(0, t + len); } else v.gain.exponentialRampToValueAtTime(0.0004, t + len); if (sing) { const w = c.createOscillator(), g = c.createGain(); w.frequency.value = 4.6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(hz * 0.005, t + 0.7); w.connect(g).connect(s.frequency); w.start(t); w.stop(t + len + 0.05); }
    s.connect(f).connect(v).connect(p).connect(this.music); s.start(t); s.stop(t + len + 0.05);
  }
  speak(): void { this.play([[392, 0, 0.12, 0.05, 'triangle', 440], [494, 0.11, 0.16, 0.045, 'triangle', 466]]); }
  cloth(): void { if (this.ctx) this.puff(this.ctx.currentTime, 0.24, 1500, 0.07); }
  wood(): void { if (!this.ctx) return; this.play([[210, 0, 0.09, 0.16, 'triangle', 140], [330, 0.05, 0.07, 0.07, 'triangle', 210]]); this.puff(this.ctx.currentTime, 0.06, 900, 0.1); }
  tap(): void { this.play([[920, 0, 0.05, 0.07], [900, 0.16, 0.05, 0.06]]); }
  horn(): void { this.play([[311, 0, 0.34, 0.05, 'triangle'], [392, 0, 0.34, 0.045, 'triangle'], [311, 0.42, 0.5, 0.05, 'triangle'], [392, 0.42, 0.5, 0.045, 'triangle']]); }
  engine(k = 0.5): void { if (this.ctx) this.puff(this.ctx.currentTime, 0.34, 90 + k * 110, 0.1); }
  /** Some pupils laugh, not kindly. */
  laugh(): void { this.play([0, 0.13, 0.26, 0.42, 0.55].map((at, i) => [560 - i * 34 + (i % 2) * 60, at, 0.09, 0.05, 'triangle', 430 - i * 20] as [number, number, number, number, OscillatorType, number])); }
  paper(): void { this.flap(); }
}
