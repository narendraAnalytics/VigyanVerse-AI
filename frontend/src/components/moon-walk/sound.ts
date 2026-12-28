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
  /** the plug slides in (0), its ring locks (1), or it comes out (2): felt through the glove */
  plug(k: 0 | 1 | 2): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    if (k === 1) { this.tone(420, at, 0.035, 0.13, 260); this.tone(300, at + 0.055, 0.07, 0.17, 120); this.puff(at + 0.055, 0.06, 1100, 0.2); return; }
    this.puff(at, 0.17, k ? 650 : 480, 0.2); this.tone(k ? 170 : 130, at + (k ? 0 : 0.12), 0.1, 0.14, k ? 90 : 70);
  }
  /** a drop falls into water, on the opening page */
  plop(): void { if (!this.ctx) return; const at = this.ctx.currentTime; this.tone(380, at, 0.09, 0.3, 1250); this.tone(250, at + 0.1, 0.17, 0.16, 720); this.puff(at + 0.02, 1.1, 620, 0.22); [523, 659, 784, 1047].forEach((f, i) => this.tone(f, at + 0.2 + i * 0.16, 0.5, 0.05)); }
  chime(): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    [523, 659, 784].forEach((f, i) => this.tone(f, at + i * 0.09, 0.5, 0.09));
  }
  /** the power comes on: a low hum that rises, felt in the boots; `k` = how strong */
  power(k: number): void { if (!this.ctx) return; const at = this.ctx.currentTime; this.thud(0.5); this.tone(70, at + 0.05, 1.1, 0.05 + 0.08 * k, 90 + 130 * k); this.tone(140, at + 0.1, 1, 0.02 + 0.04 * k, 180 + 260 * k); }
  /** something breaks, or the fuse cuts the power */
  trip(): void { if (!this.ctx) return; const at = this.ctx.currentTime; this.puff(at, 0.09, 900, 0.5); this.tone(240, at + 0.03, 0.8, 0.12, 45); }
  /** the fuse goes: a hard crack, a short buzz, and the power falls away */
  crack(): void {
    if (!this.ctx || !this.out) return;
    const c = this.ctx, at = c.currentTime, b = c.createBuffer(1, Math.ceil(c.sampleRate * 0.16), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-9 * i) / d.length) * (i > d.length * 0.3 && i < d.length * 0.36 ? 3 : 1);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = 3800; g.gain.value = 0.42; s.connect(f).connect(g).connect(this.out); s.start(at);
    const o = c.createOscillator(), h = c.createGain(), l = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 100; l.type = 'lowpass'; l.frequency.value = 1400; h.gain.setValueAtTime(0.1, at); h.gain.exponentialRampToValueAtTime(0.0001, at + 0.3); o.connect(l).connect(h).connect(this.out); o.start(at); o.stop(at + 0.32);
    this.thud(1); this.tone(240, at + 0.05, 0.9, 0.12, 40);
  }
  /** a bubble comes up through a liquid: a small round drop of sound, heard through the helmet */
  bubble(): void { if (!this.ctx) return; const f = 210 + Math.random() * 190; this.tone(f, this.ctx.currentTime, 0.075, 0.03 + Math.random() * 0.025, f * 1.7); }
  /** a machine that gets nothing: two dull knocks */
  clunk(): void { if (!this.ctx) return; const at = this.ctx.currentTime; for (const [t, k] of [[0, 1], [0.13, 0.55]]) { this.tone(125, at + t, 0.15, 0.26 * k, 55); this.puff(at + t, 0.1, 420, 0.3 * k); } }
  dispose(): void { this.ctx?.close().catch(() => {}); this.ctx = null; }
}
