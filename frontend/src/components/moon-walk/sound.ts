// What an astronaut hears. Space is silent, so every sound is from inside the suit: breathing, the soft fan that moves
// the air, the radio, and thuds that come up through the boots and gloves. The breath is a real one (public/games/moon,
// "Ujjayi" by Lcporschen, Wikimedia Commons, CC0), made softer; everything else is made in code.
export class SuitSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  /** deep, dark noise: air that moves, never a hiss */
  private air: AudioBuffer | null = null;
  private jetGain: GainNode | null = null;
  private motorGain: GainNode | null = null;
  private readonly hum: OscillatorNode[] = [];
  private readonly breaths: AudioBuffer[] = [];
  private wait = 0.6;
  private inhale = true;
  muted = false;
  private low = false;

  /** Call from a click or key press: browsers allow sound only then. */
  start(): void {
    if (this.ctx) { this.ctx.resume().catch(() => {}); return; }
    try {
      const c = (this.ctx = new AudioContext());
      this.out = c.createGain(); this.out.gain.value = this.level; this.out.connect(c.destination);
      const b = (this.air = c.createBuffer(1, c.sampleRate * 4, c.sampleRate)), d = b.getChannelData(0), join = c.sampleRate / 2;
      let v = 0;
      for (let i = 0; i < d.length; i++) { v = v * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = v; }
      for (let i = 0; i < join; i++) { const k = i / join; d[d.length - join + i] = d[d.length - join + i] * Math.sqrt(1 - k) + d[i] * Math.sqrt(k); } // the end runs into the start
      // the fan of the suit: always there, very quiet, and it swells a little
      const fan = this.loop(420, 0.05, join / c.sampleRate), sway = c.createOscillator(), deep = c.createGain();
      sway.frequency.value = 0.13; deep.gain.value = 0.014; sway.connect(deep).connect(fan.gain); sway.start();
      // the small gas jets of the backpack: a soft push of air that is felt in the back
      this.jetGain = this.loop(320, 0, join / c.sampleRate);
      // the electric motors of the buggy: a soft hum that comes up through the seat
      const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420; this.motorGain = c.createGain(); this.motorGain.gain.value = 0;
      for (const [type, k] of [['triangle', 0.5], ['sine', 0.4]] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = 60; g.gain.value = k; o.connect(g).connect(low); o.start(); this.hum.push(o); }
      low.connect(this.motorGain).connect(this.out);
      ['in', 'out'].forEach((n, i) => {
        fetch(`/games/moon/breath-${n}.mp3`).then((r) => r.arrayBuffer()).then((a) => c.decodeAudioData(a)).then((a) => { this.breaths[i] = a; }).catch(() => {}); // without it the game is only quieter
      });
    } catch { this.ctx = null; }
  }

  private get level(): number { return this.muted ? 0 : this.low ? 0.34 : 0.8; }
  setMuted(on: boolean): void { this.muted = on; if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.05); }
  /** Softer while the teacher speaks. */
  duck(on: boolean): void { if (on === this.low) return; this.low = on; if (this.out && this.ctx) this.out.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.25); }
  // a browser may still be waiting to allow sound when the game is left: that is not a fault
  hush(on: boolean): void { if (this.ctx) (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }

  private loop(hz: number, gain: number, from: number): GainNode {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.air; s.loop = true; s.loopStart = from; s.loopEnd = 4; f.type = 'lowpass'; f.frequency.value = hz; f.Q.value = 0.4; g.gain.value = gain;
    s.connect(f).connect(g).connect(this.out!); s.start(0, from);
    return g;
  }
  private puff(at: number, len: number, hz: number, peak: number): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.air; f.type = 'lowpass'; f.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + len * 0.1); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g).connect(this.out!); s.start(at, Math.random() * 3); s.stop(at + len + 0.05);
  }
  private tone(hz: number, at: number, len: number, peak: number, to = hz): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(hz, at); o.frequency.exponentialRampToValueAtTime(to, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(this.out!); o.start(at); o.stop(at + len + 0.05);
  }

  /** `effort` 0 to 1: a hard-working astronaut breathes faster and louder. Calm: about nine breaths a minute. */
  breathe(dt: number, effort: number): void {
    if (!this.ctx) return;
    this.wait -= dt;
    const b = this.breaths[this.inhale ? 0 : 1];
    if (this.wait > 0 || !b) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), rate = (1.02 + effort * 0.55) * (0.97 + Math.random() * 0.06);
    s.buffer = b; s.playbackRate.value = rate;
    f.type = 'lowpass'; f.frequency.value = this.inhale ? 1500 : 1050; f.Q.value = 0.3; // out is warmer than in
    g.gain.value = (0.2 + effort * 0.16) * (this.inhale ? 0.8 : 1);
    s.connect(f).connect(g).connect(this.out!); s.start();
    this.wait = b.duration / rate + (this.inhale ? 0.05 : 0.5 * (1 - effort));
    this.inhale = !this.inhale;
  }
  jet(on: number): void { if (this.jetGain && this.ctx) this.jetGain.gain.setTargetAtTime(on * 0.17, this.ctx.currentTime, on ? 0.09 : 0.16); }
  /** `fast` 0 to 1, or -1 = the motors are off */
  motor(fast: number): void {
    if (!this.ctx || !this.motorGain) return;
    const t = this.ctx.currentTime;
    this.motorGain.gain.setTargetAtTime(fast < 0 ? 0 : 0.03 + fast * 0.1, t, 0.15);
    this.hum.forEach((o, i) => o.frequency.setTargetAtTime((58 + Math.max(0, fast) * 74) * (i ? 2.02 : 1), t, 0.12));
  }
  thud(power: number): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    this.tone(95, at, 0.22, 0.28 * power, 42); this.puff(at, 0.16, 300, 0.4 * power);
  }
  radio(): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    this.tone(880, at, 0.1, 0.035); this.tone(1175, at + 0.12, 0.14, 0.035);
  }
  /** a glove closes on metal: heard through the suit */
  grip(): void { if (this.ctx) { const at = this.ctx.currentTime; this.tone(210, at, 0.09, 0.09, 150); this.puff(at, 0.1, 500, 0.12); } }
  chime(): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    [523, 659, 784].forEach((f, i) => this.tone(f, at + i * 0.09, 0.5, 0.09));
  }
  dispose(): void { this.ctx?.close().catch(() => {}); this.ctx = null; }
}
