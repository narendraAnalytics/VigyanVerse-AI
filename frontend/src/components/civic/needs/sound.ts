// Needs vs Wants: the sound. Birds and footsteps come from the lane of game 1 (city/sound.ts, its credits count here too); the music is
// its own: a slow evening tune on plucked strings with a small bell. Coins, the cobbler's hammer, a brass pot and the rain are made here.
import { StreetSound } from '../city/sound';

/** Chords of 8 beats, as notes above C, and the bell: [beat, note]. The bell rests in every second round. */
const CHORDS = [[0, 4, 7, 11], [-3, 0, 4, 9], [-7, 0, 5, 9], [-5, 2, 7, 11]], BELL: [number, number][] = [[0, 16], [3, 14], [6, 12], [8, 9], [14, 12], [16, 14], [19, 17], [22, 16], [24, 11], [28, 14]];
export class NeedsSound extends StreetSound {
  constructor() { super(); this.near = 0; this.beat = 0.33; }
  protected override play4(at: number, t: number): void {
    const b = at % 32, c = CHORDS[Math.floor(b / 8)], C = 261.63;
    if (b % 8 === 0) this.string((C / 2) * 2 ** (c[0] / 12), t, 0.17, -0.12);
    if (b % 2 === 0) this.string(C * 2 ** (c[[0, 2, 1, 3][(b / 2) % 4]] / 12), t + Math.random() * 0.012, b % 8 ? 0.08 : 0.11, b % 4 ? 0.28 : -0.28);
    if (at % 64 >= 32) for (const [s, n] of BELL) if (s === b) { const f = C * 2 ** (n / 12); this.note(f, t, 1.3, 0.05, 'sine', this.music); this.note(f * 2.76, t, 0.35, 0.011, 'sine', this.music); }
  }
  /** Coins and notes change hands. */
  coins(n = 3): void { this.play(Array.from({ length: n }, (_, i) => [[2093, i * 0.075, 0.24, 0.04], [3322 + i * 140, i * 0.075 + 0.012, 0.17, 0.026]] as [number, number, number, number][]).flat()); }
  /** The clay box is turned over. */
  pour(): void { if (!this.ctx) return; for (let i = 0; i < 24; i++) this.play([[1850 + ((i * 397) % 1700), i * 0.062, 0.17, 0.022]]); }
  /** Somebody begins to talk. */
  speak(): void { this.play([[392, 0, 0.12, 0.05, 'triangle', 440], [494, 0.11, 0.16, 0.045, 'triangle', 466]]); }
  hammer(): void { if (!this.ctx) return; this.play([[230, 0, 0.07, 0.17, 'triangle', 130], [1480, 0, 0.05, 0.035]]); this.puff(this.ctx.currentTime, 0.035, 1900, 0.13); }
  cloth(): void { if (this.ctx) this.puff(this.ctx.currentTime, 0.24, 1500, 0.06); }
  crunch(): void { if (!this.ctx) return; for (const at of [0, 0.09, 0.2]) this.puff(this.ctx.currentTime + at, 0.045, 3100, 0.12); }
  splash(): void { if (!this.ctx) return; this.puff(this.ctx.currentTime, 0.26, 1100, 0.13); this.play([[250, 0.02, 0.1, 0.05, 'sine', 520]]); }
  pot(): void { this.play([[1180, 0, 0.5, 0.012], [2790, 0, 0.3, 0.006]]); }
}
