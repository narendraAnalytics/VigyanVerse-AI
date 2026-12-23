// Cell Rescue: every sound is made in the browser (Web Audio), no files. Starts only after the student's own click.
export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private pad: { osc: OscillatorNode[]; filter: BiquadFilterNode } | null = null;
  muted = false;

  start(): void {
    if (this.ctx) return;
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.5;
      this.out.connect(ctx.destination);
      // a low, slow chord under everything; it opens up as the day comes
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 260; filter.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 4);
      const osc = [110, 164.81, 220.6, 277.18].map((f, i) => {
        const o = ctx.createOscillator();
        o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = i * 3 - 4;
        const v = ctx.createGain(); v.gain.value = i === 3 ? 0.18 : 0.32;
        o.connect(v).connect(filter); o.start();
        return o;
      });
      filter.connect(g).connect(this.out);
      this.pad = { osc, filter };
    } catch { this.ctx = null; /* no sound on this device: the game still plays */ }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.out) this.out.gain.linearRampToValueAtTime(m ? 0 : 0.5, this.ctx.currentTime + 0.1);
  }

  /** 0 = night, 1 = day */
  dawn(v: number): void {
    if (this.ctx && this.pad) this.pad.filter.frequency.setTargetAtTime(260 + v * 1100, this.ctx.currentTime, 0.8);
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
  dive(): void { this.tone(320, 0, 3.1, 0.09, 'sine', 62); this.tone(163, 0.1, 3, 0.07, 'triangle', 41); }
  bump(): void { this.tone(130, 0, 0.16, 0.16, 'sine', 78); }
  step(): void { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, i * 0.09, 0.5, 0.15, 'triangle')); }
  win(): void { [392, 494, 587, 784, 988, 1175].forEach((f, i) => { this.tone(f, i * 0.12, 1.5, 0.14, 'triangle'); this.tone(f * 2, i * 0.12 + 0.03, 1, 0.045); }); }

  suspend(): void { this.ctx?.suspend().catch(() => { /* already closed */ }); }
  resume(): void { this.ctx?.resume().catch(() => { /* already closed */ }); }
  close(): void { this.pad?.osc.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }); this.ctx?.close().catch(() => { /* already closed */ }); this.ctx = null; this.pad = null; }
}
