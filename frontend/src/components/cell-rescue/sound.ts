// Cell Rescue: every sound is made in the browser (Web Audio), no files. Starts only after the student's own click.

/** The background (owner 2026-12-23: the first one, four held sawtooth tones, buzzed like a mosquito). Never a held buzzing
 *  tone: slow warm chords that breathe in and out, a few soft kalimba notes with an echo, and very quiet water. */
export class Music {
  private readonly ctx: BaseAudioContext;
  private readonly dry: GainNode;
  private readonly echo: GainNode;
  private readonly water: AudioBufferSourceNode;
  private bar = 0;
  private next: number;
  /** 0 = night, 1 = day */
  day = 0;

  private static readonly BAR = 7;
  /** Bass, two middle notes; then the notes the kalimba may choose from. All of them from one scale, so nothing clashes. */
  private static readonly CHORDS: { pad: number[]; pluck: number[] }[] = [
    { pad: [130.81, 196, 329.63], pluck: [392, 523.25, 659.25, 587.33] },
    { pad: [110, 164.81, 261.63], pluck: [440, 523.25, 659.25, 392] },
    { pad: [87.31, 174.61, 220], pluck: [440, 523.25, 349.23, 659.25] },
    { pad: [98, 146.83, 246.94], pluck: [392, 493.88, 587.33, 440] },
  ];

  constructor(ctx: BaseAudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.next = ctx.currentTime + 0.15;
    this.dry = ctx.createGain(); this.dry.gain.value = 0.62;
    this.dry.connect(out);
    // a soft, long room
    const len = Math.floor(ctx.sampleRate * 2.6), room = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { low += ((Math.random() * 2 - 1) - low) * 0.22; d[i] = low * (1 - i / len) ** 2.8; } }
    const reverb = ctx.createConvolver();
    reverb.buffer = room;
    this.echo = ctx.createGain(); this.echo.gain.value = 0.4;
    this.echo.connect(reverb).connect(out);
    // water far away: deep noise that swells slowly
    const n = ctx.sampleRate * 6, noise = ctx.createBuffer(1, n, ctx.sampleRate), w = noise.getChannelData(0);
    for (let i = 0, v = 0; i < n; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; w[i] = v * 3; }
    for (let i = 0; i < 4000; i++) w[i] = w[i] * (i / 4000) + w[n - 4000 + i] * (1 - i / 4000); // no click where the loop joins
    this.water = ctx.createBufferSource();
    this.water.buffer = noise; this.water.loop = true; this.water.loopEnd = (n - 4000) / ctx.sampleRate;
    const deep = ctx.createBiquadFilter(); deep.type = 'lowpass'; deep.frequency.value = 280;
    const vol = ctx.createGain(); vol.gain.value = 0.1;
    const swell = ctx.createOscillator(), depth = ctx.createGain(); swell.frequency.value = 0.09; depth.gain.value = 0.045;
    swell.connect(depth).connect(vol.gain); swell.start();
    this.water.connect(deep).connect(vol).connect(this.dry); this.water.start();
  }

  private note(f: number, at: number, rise: number, len: number, vol: number, room: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = f; // a pure tone: no buzz
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + rise);
    if (rise < 0.1) g.gain.exponentialRampToValueAtTime(0.0004, at + len); else g.gain.setTargetAtTime(0, at + len * 0.55, len * 0.16);
    o.connect(g); g.connect(this.dry);
    if (room) { const send = this.ctx.createGain(); send.gain.value = room; g.connect(send).connect(this.echo); }
    o.start(at); o.stop(at + len + 0.6);
  }

  /** Writes the music up to the time `until`. */
  play(until: number): void {
    while (this.next < until) {
      const { pad, pluck } = Music.CHORDS[this.bar % Music.CHORDS.length], at = this.next;
      pad.forEach((f, i) => {
        // each chord fades in while the last one fades out
        const vol = [0.085, 0.05, 0.03 + this.day * 0.012][i];
        this.note(f, at, 2.6, Music.BAR + 4, vol, 0.3);
        this.note(f * 1.003, at + 0.2, 3, Music.BAR + 4, vol * 0.45, 0.3); // a slow shimmer
      });
      // a few notes at night, more by day, never two bars the same
      const beats = 7, chance = 0.32 + this.day * 0.3;
      for (let b = 0; b < beats; b++) {
        if (b !== 0 && Math.random() > chance) continue;
        const f = pluck[Math.floor(Math.random() * pluck.length)] * (this.day > 0.5 && Math.random() < 0.25 ? 2 : 1), t = at + 0.6 + b * (Music.BAR / beats) + Math.random() * 0.04;
        this.note(f, t, 0.008, 1.9, 0.055, 0.8);
        this.note(f * 3, t, 0.004, 0.22, 0.009, 0.4); // the soft tick of the key
      }
      this.bar += 1; this.next += Music.BAR;
    }
  }

  stop(): void { try { this.water.stop(); } catch { /* already stopped */ } }
}

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private music: Music | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  muted = false;

  start(): void {
    if (this.ctx) return;
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.5;
      this.out.connect(ctx.destination);
      const music = new Music(ctx, this.out);
      this.music = music;
      // a little ahead of time; while the game is paused the sound's own clock stands still, so nothing piles up
      const write = () => { if (ctx.state === 'running') music.play(ctx.currentTime + 1.5); };
      this.timer = setInterval(write, 400);
    } catch { this.ctx = null; /* no sound on this device: the game still plays */ }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.out) this.out.gain.linearRampToValueAtTime(m ? 0 : 0.5, this.ctx.currentTime + 0.1);
  }

  /** 0 = night, 1 = day */
  dawn(v: number): void {
    if (this.music) this.music.day = v;
  }

  private tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', to?: number): void {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  }

  grab(n: number): void { this.tone([523, 659, 784][Math.min(2, n)], 0, 0.22, 0.2); this.tone([1046, 1318, 1568][Math.min(2, n)], 0.03, 0.16, 0.07); }
  give(n: number): void { const f = 392 * 2 ** ([0, 2, 4, 7, 9, 12][n % 6] / 12); this.tone(f, 0, 0.4, 0.2, 'triangle'); this.tone(f * 1.5, 0.07, 0.45, 0.13, 'triangle'); }
  wrong(): void { this.tone(190, 0, 0.3, 0.22, 'triangle', 120); this.tone(142, 0.1, 0.34, 0.18, 'triangle', 92); }
  dash(): void { this.tone(240, 0, 0.32, 0.12, 'sine', 760); }
  dive(): void { this.tone(320, 0, 3.1, 0.09, 'sine', 62); this.tone(196, 0.1, 3, 0.06, 'sine', 49); }
  bump(): void { this.tone(130, 0, 0.16, 0.16, 'sine', 78); }
  step(): void { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, i * 0.09, 0.5, 0.15, 'triangle')); }
  win(): void { [392, 494, 587, 784, 988, 1175].forEach((f, i) => { this.tone(f, i * 0.12, 1.5, 0.14, 'triangle'); this.tone(f * 2, i * 0.12 + 0.03, 1, 0.045); }); }

  /** The ship's engine: deep, soft noise that swells and fades (never a held tone). */
  rocket(): void {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const len = 11, n = ctx.sampleRate * len, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, v = 0; i < n; i++) { v = (v + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = v * 3; }
    const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    src.buffer = buf; low.type = 'lowpass'; low.frequency.setValueAtTime(160, t); low.frequency.linearRampToValueAtTime(620, t + 2.5); low.frequency.linearRampToValueAtTime(180, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.42, t + 1.6); g.gain.setValueAtTime(0.42, t + 5); g.gain.linearRampToValueAtTime(0, t + len);
    src.connect(low).connect(g).connect(out); src.start(t);
  }

  /** The runner's heart: two soft, deep thumps. */
  beat(): void { this.tone(66, 0, 0.17, 0.17, 'sine', 42); this.tone(56, 0.24, 0.2, 0.10, 'sine', 38); }
  /** The start of a race: one short, bright double note. */
  go(): void { this.tone(880, 0, 0.16, 0.12, 'triangle'); this.tone(1318, 0.09, 0.4, 0.11, 'triangle'); }
  /** A stadium far away: soft noise that rises and dies away (never a held tone). */
  crowd(): void {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const len = 7, n = ctx.sampleRate * len, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (0.7 + 0.3 * Math.sin((i / ctx.sampleRate) * 5.3) * Math.sin((i / ctx.sampleRate) * 3.1));
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    src.buffer = buf; band.type = 'bandpass'; band.frequency.value = 760; band.Q.value = 0.6;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 1.2); g.gain.linearRampToValueAtTime(0.10, t + 3.1); g.gain.linearRampToValueAtTime(0, t + 5.2);
    src.connect(band).connect(g).connect(out); src.start(t);
  }

  /** Superbug Survival: a drop falls into water; the medicine runs through the dish (soft noise that swells and fades); a wall gives way. */
  drip(): void { this.tone(980, 0.62, 0.12, 0.13, 'sine', 420); this.tone(520, 0.7, 0.3, 0.12, 'sine', 1240); }
  pop(n: number): void { const f = [330, 392, 440, 523, 587][n % 5]; this.tone(f, 0, 0.12, 0.05, 'sine', f * 0.5); }
  wash(): void {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    const len = 6, n = ctx.sampleRate * len, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    src.buffer = buf; band.type = 'bandpass'; band.Q.value = 0.8; band.frequency.setValueAtTime(260, t); band.frequency.exponentialRampToValueAtTime(1500, t + 3.6); band.frequency.exponentialRampToValueAtTime(420, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.7); g.gain.linearRampToValueAtTime(0, t + 5.4);
    src.connect(band).connect(g).connect(out); src.start(t);
    [196, 293.66, 440].forEach((f, i) => this.tone(f, i * 0.12, 3.4, 0.07));
  }

  timeUp(): void { [392, 329.63, 261.63, 196].forEach((f, i) => this.tone(f, i * 0.28, 1.3, 0.13)); }
  tick(): void { this.tone(784, 0, 0.09, 0.07); }

  suspend(): void { this.ctx?.suspend().catch(() => { /* already closed */ }); }
  resume(): void { this.ctx?.resume().catch(() => { /* already closed */ }); }
  close(): void { if (this.timer) clearInterval(this.timer); this.timer = null; this.music?.stop(); this.ctx?.close().catch(() => { /* already closed */ }); this.ctx = null; this.music = null; }
}
