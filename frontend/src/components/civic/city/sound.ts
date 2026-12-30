// Clean City Mission: the sound of the lane. Crows, sparrows and footsteps are recordings (public/sounds/clean-city.mp3, credits below);
// the music, the rain, the brush and the song of the garbage truck are made in the browser. The truck's song gets louder as it comes
// nearer (it is the clock of the game) and the music makes room for it: both use the same five notes and the same beat.
//   crows     House Crow, Payyanur (Kerala), Manoj Karingamadathil, Wikimedia Commons, CC BY-SA 4.0 (cut, cleaned)
//   sparrows  House Sparrows chirping, QWerk, Wikimedia Commons, CC BY-SA 3.0 (cut, cleaned)
//   footsteps Different steps on wood, stone, leaves, gravel and mud, TinyWorlds, OpenGameArt, CC0
// CC BY-SA asks for the names: CityHow.tsx (CityCredits) shows them in the pause box.
const FILE = '/sounds/clean-city.mp3';
const CUTS = { crow: [[0.1, 0.5], [0.72, 0.5], [1.34, 0.5], [1.96, 0.56], [2.64, 0.56], [3.32, 0.5]], sparrow: [[3.94, 0.65], [4.71, 1.05], [5.88, 0.95], [6.95, 0.7]], step: [[7.77, 0.24], [8.13, 0.24], [8.49, 0.24]] } as const;
const TUNE = [0, 2, 4, 7, 4, 2, 4, -99, 0, 2, 4, 9, 7, 4, 2, -99, 4, 7, 9, 12, 9, 7, 4, -99, 2, 4, 2, 0, -3, 0, 0, -99];
/** One beat of the grid, in seconds. */
const BEAT = 0.235;
/** The bamboo flute: [beat, note, length]. Four lines of 32 beats; in the last one the flute rests and only the strings play. */
const FLUTE: [number, number, number][][] = [
  [[0, 4, 3], [3, 7, 1], [4, 9, 4], [8, 7, 3], [11, 4, 1], [12, 2, 4], [16, 0, 3], [19, 2, 1], [20, 4, 4], [24, 2, 2], [26, 0, 2], [28, -3, 4]],
  [[0, 4, 3], [3, 7, 1], [4, 9, 4], [8, 12, 4], [12, 9, 4], [16, 7, 3], [19, 4, 1], [20, 2, 4], [24, 0, 8]],
  [[0, 7, 4], [4, 9, 2], [6, 12, 6], [12, 14, 2], [14, 12, 2], [16, 9, 4], [20, 7, 2], [22, 9, 2], [24, 4, 8]],
  [],
];
const STRINGS = [[0, 7, 12, 16], [-3, 4, 9, 12], [-5, 2, 7, 14], [0, 7, 12, 16]], WALK = [0, 1, 2, 3, 2, 1, 2, 1];

export class StreetSound {
  protected ctx: AudioContext | null = null; protected out!: GainNode; private song!: GainNode; protected music!: GainNode; /** seconds between two beats of the music */ protected beat = BEAT; private air!: GainNode; private rainGain!: GainNode; private scrubGain!: GainNode; protected hiss!: AudioBuffer; private flute!: PeriodicWave;
  private cuts: AudioBuffer | null = null; private readonly strings = new Map<number, AudioBuffer>(); private last = -1;
  private timer: ReturnType<typeof setInterval> | null = null; private next = 0; private at = 0; private bird = 1; private bell = 9; muted = false; /** 0 = silent, 1 = here */ near = 0.05; morning = true;
  start(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const c = (this.ctx = new AudioContext()), g = (to: AudioNode, v = 0) => { const x = c.createGain(); x.gain.value = v; x.connect(to); return x; };
      const soft = c.createDynamicsCompressor(); soft.threshold.value = -14; soft.ratio.value = 4; soft.connect(c.destination);
      this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.85; this.out.connect(soft); this.song = g(this.out); this.music = g(this.out);
      const n = (this.hiss = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // the walls of the lane answer a little
      const room = c.createBuffer(2, Math.round(c.sampleRate * 1.3), c.sampleRate); for (let q = 0; q < 2; q++) { const x = room.getChannelData(q); let low = 0; for (let i = 0; i < x.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.35; x[i] = low * (1 - i / x.length) ** 3.2; } }
      const echo = c.createConvolver(); echo.buffer = room; echo.connect(g(this.out, 0.5)); this.air = g(echo, 1); this.music.connect(g(echo, 0.5));
      const noise = (hz: number, type: BiquadFilterType) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), v = g(this.out); s.buffer = n; s.loop = true; f.type = type; f.frequency.value = hz; f.Q.value = 0.5; s.connect(f).connect(v); s.start(); return v; };
      this.rainGain = noise(1500, 'lowpass'); this.scrubGain = noise(2300, 'bandpass'); this.flute = c.createPeriodicWave(new Float32Array(7), new Float32Array([0, 1, 0.16, 0.09, 0.02, 0.015, 0.006])); this.next = c.currentTime + 0.4;
      fetch(FILE).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => c.decodeAudioData(b)).then((b) => { this.cuts = b; }).catch((e) => console.warn('[city] the recorded sounds did not load', e));
      this.timer = setInterval(() => this.write(), 200);
    } catch { this.ctx = null; }
  }
  private write(): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    this.song.gain.setTargetAtTime(this.near ** 1.6 * 0.8, c.currentTime, 0.5); this.music.gain.setTargetAtTime((this.morning ? 0.85 : 0.4) * Math.max(0.12, 1 - this.near * 1.15), c.currentTime, 0.8);
    while (this.next < c.currentTime + 0.5) {
      const n = TUNE[this.at % TUNE.length]; if (n > -50 && this.near > 0.02) { const f = 523.25 * 2 ** (n / 12); this.note(f, this.next, 0.24, 0.11, 'triangle', this.song); this.note(f * 2, this.next, 0.12, 0.035, 'sine', this.song); if (this.at % 4 === 0) this.note(f / 4, this.next, 0.3, 0.1, 'triangle', this.song); }
      this.play4(this.at, this.next); this.at++; this.next += this.beat;
    }
    if (this.morning) { this.bird -= 0.2; if (this.bird < 0) { this.bird = 2.2 + Math.random() * 4.5; this.cut('sparrow', 0.1 + Math.random() * 0.1, Math.random() * 1.6 - 0.8, 0.94 + Math.random() * 0.14, 0.35); } this.bell -= 0.2; if (this.bell < 0) { this.bell = 16 + Math.random() * 20; this.bicycle(); } }
  }
  /** The music of the lane: strings, a low drone, a soft hand drum and the flute. */
  protected play4(at: number, t: number): void {
    const b = at % 32, line = Math.floor(at / 32) % 4, chord = STRINGS[Math.floor(b / 8)];
    if (b % 2 === 0) this.string(261.63 * 2 ** (chord[WALK[(b / 2) % 8]] / 12), t + Math.random() * 0.012, b % 8 ? 0.13 : 0.19, ((b / 2) % 3) * 0.25 - 0.25);
    if (b % 8 === 0) { this.string(130.81 * 2 ** ((chord[0] < -4 ? 7 : chord[0]) / 12) / (chord[0] < -4 ? 2 : 1), t, 0.2, -0.15); this.string(65.41 * 1.5, t + BEAT * 2, 0.1, 0.15); }
    if (at >= 32) { if (b % 8 === 0 || b % 16 === 11) this.note(118, t, 0.3, 0.16, 'sine', this.music, 74); if (b % 8 === 4 || b % 8 === 7) { this.note(392, t, 0.11, 0.045, 'sine', this.music, 372); this.puff(t, 0.022, 2600, 0.03, this.music); } }
    for (const [s, n, l] of FLUTE[line]) if (s === b) this.blow(523.25 * 2 ** (n / 12), t, l * BEAT);
  }
  private blow(hz: number, t: number, len: number): void {
    const c = this.ctx!, s = c.createOscillator(), v = c.createGain(), wob = c.createOscillator(), w = c.createGain(), br = c.createBufferSource(), f = c.createBiquadFilter(), bg = c.createGain(), end = t + len * 0.98;
    s.setPeriodicWave(this.flute); s.frequency.setValueAtTime(hz * 0.972, t); s.frequency.exponentialRampToValueAtTime(hz, t + 0.07); wob.frequency.value = 5.1; w.gain.setValueAtTime(0, t); w.gain.linearRampToValueAtTime(len > 0.5 ? hz * 0.008 : 0, t + Math.min(0.6, len)); wob.connect(w).connect(s.frequency);
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.13, t + 0.07); v.gain.linearRampToValueAtTime(0.1, t + len * 0.6); v.gain.linearRampToValueAtTime(0, end + 0.09); br.buffer = this.hiss; f.type = 'bandpass'; f.frequency.value = hz * 2; f.Q.value = 3; bg.gain.value = 0.16;
    s.connect(v); br.connect(f).connect(bg).connect(v); v.connect(this.music); for (const x of [s, wob]) { x.start(t); x.stop(end + 0.12); } br.start(t, Math.random() * 1.2, len + 0.2);
  }
  /** A plucked string: a short noise that runs round and round and loses its edge, like a real one. */
  protected string(hz: number, t: number, vol: number, pan: number): void {
    const c = this.ctx!, key = Math.round(hz * 10); let b = this.strings.get(key);
    if (!b) { const R = c.sampleRate, N = Math.max(2, Math.round(R / hz - 0.5)), len = Math.round(R * 1.9); b = c.createBuffer(1, len, R); const x = b.getChannelData(0); let low = 0; for (let i = 0; i < N; i++) { low += (Math.random() * 2 - 1 - low) * 0.55; x[i] = low; } for (let i = N; i < len; i++) x[i] = (x[i - N] + (i > N ? x[i - N - 1] : 0)) * 0.4985; for (let i = 0; i < len; i++) x[i] *= Math.min(1, (len - i) / (R * 0.3)); this.strings.set(key, b); }
    this.from(b, t, 0, b.duration, vol * 1.7, pan, 1, this.music);
  }
  private from(b: AudioBuffer, t: number, at: number, len: number, vol: number, pan: number, rate: number, ...to: AudioNode[]): void { const c = this.ctx!, s = c.createBufferSource(), v = c.createGain(), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; v.gain.value = vol; p.pan.value = Math.max(-1, Math.min(1, pan)); s.connect(v).connect(p); for (const x of to) p.connect(x); s.start(t, at, len); }
  private cut(id: keyof typeof CUTS, vol: number, pan: number, rate = 1, echo = 0, after = 0): void {
    const c = this.ctx; if (!c || !this.cuts || c.state !== 'running') return; const list = CUTS[id]; let i = Math.floor(Math.random() * list.length); if (id === 'crow' && i === this.last) i = (i + 1) % list.length; if (id === 'crow') this.last = i;
    const [at, len] = list[i], t = c.currentTime + after; this.from(this.cuts, t, at, len, vol, pan, rate, this.out); if (echo) this.from(this.cuts, t, at, len, vol * echo, pan, rate, this.air);
  }
  protected puff(t: number, len: number, hz: number, vol: number, to: AudioNode = this.out): void { const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(); s.buffer = this.hiss; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = 0.8; v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + len * 0.25); v.gain.exponentialRampToValueAtTime(0.0005, t + len); s.connect(f).connect(v).connect(to); s.start(t, Math.random() * 2, len + 0.02); }
  private bicycle(): void { const c = this.ctx!; for (const at of [0, 0.09, 0.18, 0.27, 0.62, 0.71, 0.8]) for (const [f, v] of [[2380, 0.012], [3710, 0.008], [5240, 0.004]]) this.note(f, c.currentTime + at, 0.42, v, 'sine', this.air); }

  /** One, two or three calls of a crow. */
  caw(vol: number, pan: number): void { const n = 1 + Math.floor(Math.random() * 3), rate = 0.93 + Math.random() * 0.14; for (let i = 0; i < n; i++) this.cut('crow', vol * (1 - i * 0.1), pan, rate, 0.45, i * (0.62 + Math.random() * 0.08)); }
  /** A foot comes down: on the road it is duller than on the stones of the footpath. */
  foot(vol: number, pan: number, stones: boolean): void { this.cut('step', vol * (0.8 + Math.random() * 0.4), pan, (stones ? 1.06 : 0.84) + Math.random() * 0.12, stones ? 0.25 : 0.08); }
  protected note(hz: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', to: AudioNode = this.out, end = hz): void { const c = this.ctx!, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(hz, at); if (end !== hz) s.frequency.exponentialRampToValueAtTime(end, at + len); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0006, at + len); s.connect(g).connect(to); s.start(at); s.stop(at + len + 0.05); }
  protected play(list: [number, number, number, number, OscillatorType?, number?][]): void { if (!this.ctx) return; const t = this.ctx.currentTime; for (const [f, at, len, vol, type, end] of list) this.note(f, t + at, len, vol, type, this.out, end ?? f); }
  rain(k: number): void { if (this.ctx) this.rainGain.gain.setTargetAtTime(k * 0.13, this.ctx.currentTime, 0.6); }
  scrub(on: boolean): void { if (this.ctx) this.scrubGain.gain.setTargetAtTime(on ? 0.05 + Math.random() * 0.03 : 0, this.ctx.currentTime, 0.05); }
  pick(n: number): void { const f = 440 * 2 ** ([0, 2, 4, 7, 9, 12][n % 6] / 12); this.play([[f, 0, 0.2, 0.16, 'triangle'], [f * 2, 0.05, 0.18, 0.06]]); }
  /** pieces of glass against the tongs and each other */
  clink(): void { this.play([[3150, 0, 0.22, 0.05], [4420, 0.03, 0.2, 0.035], [5630, 0.05, 0.16, 0.025], [3720, 0.13, 0.24, 0.035]]); }
  whoosh(): void { if (this.ctx) this.puff(this.ctx.currentTime, 0.32, 900, 0.16); }
  good(): void { this.play([[523, 0, 0.3, 0.13, 'triangle'], [784, 0.09, 0.45, 0.12, 'triangle']]); }
  wrong(): void { this.play([[190, 0, 0.3, 0.2, 'triangle', 120], [142, 0.1, 0.34, 0.16, 'triangle', 92]]); }
  thud(): void { this.play([[120, 0, 0.16, 0.24, 'sine', 55]]); }
  plop(): void { this.play([[170, 0, 0.12, 0.22, 'sine', 420], [320, 0.12, 0.2, 0.13, 'sine', 140]]); }
  gush(): void { this.rain(3.2); this.play([[90, 0, 1.8, 0.2, 'sine', 210]]); }
  flap(): void { if (this.ctx) for (let i = 0; i < 7; i++) this.puff(this.ctx.currentTime + i * 0.085, 0.07, 620 - i * 30, 0.13 - i * 0.014); }
  step(): void { this.play([523, 659, 784, 1046].map((f, i) => [f, i * 0.09, 0.5, 0.13, 'triangle'] as [number, number, number, number, OscillatorType])); }
  win(): void { this.play([392, 494, 587, 784, 988, 1175].map((f, i) => [f, i * 0.12, 1.4, 0.13, 'triangle'] as [number, number, number, number, OscillatorType])); }
  timeUp(): void { this.play([392, 330, 262, 196].map((f, i) => [f, i * 0.28, 1.2, 0.13] as [number, number, number, number])); }
  tick(): void { this.play([[784, 0, 0.09, 0.07]]); }
  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); }
  hush(on: boolean): void { if (this.ctx) (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }
  close(): void { if (this.timer) clearInterval(this.timer); this.ctx?.close().catch(() => {}); this.ctx = null; }
}
