// Bindu Ma'am's voice on the Moon: part 1 to part 8, one after the other, whatever the astronaut is doing. Stop holds her in
// the middle of a word, and Play goes on from there. The recordings are ready files: no AI while a student plays.
import { MOON_LESSON, lessonVoice } from '@/lib/moon-lesson';
import { moonHud } from '@/lib/moon-store';

const GAP = 0.9; // a breath between two parts

export class Lesson {
  private readonly voice = new Audio();
  private part = -1;
  private wait = -1;
  /** the student wants to hear her */
  private on = false;
  /** the game itself is paused */
  private held = false;

  constructor() {
    this.voice.preload = 'auto';
    this.voice.addEventListener('ended', this.onEnd); this.voice.addEventListener('error', this.onFault);
  }

  get speaking(): boolean { return this.on && !this.held; }
  /** the part on show, or -1; it stays on show while she is stopped */
  get now(): number { return moonHud.get().talk?.over ? -1 : this.part; }
  get time(): number { return this.voice.currentTime; }

  /** Only on the Moon, never before. */
  begin(): void { if (this.part < 0) { this.on = true; this.load(0); } }
  toggle(): void {
    if (this.part < 0) return;
    if (moonHud.get().talk?.over) { this.on = true; this.load(0); return; }
    this.on = !this.on;
    if (this.on) this.run(); else this.voice.pause();
    this.show();
  }
  /** A job begins: she waits. Play goes on from the same second. */
  stop(): void { if (this.on) this.toggle(); }
  hold(on: boolean): void { this.held = on; if (on) this.voice.pause(); else if (this.on) this.run(); }
  mute(on: boolean): void { this.voice.muted = on; }

  update(dt: number): void {
    if (this.part < 0) return;
    if (this.wait >= 0 && this.speaking && (this.wait -= dt) < 0) { this.wait = -1; this.load(this.part + 1); }
    this.show();
  }

  dispose(): void { this.part = -1; this.on = false; this.voice.removeEventListener('ended', this.onEnd); this.voice.removeEventListener('error', this.onFault); this.voice.pause(); this.voice.removeAttribute('src'); this.voice.load(); }

  private load(i: number): void { this.part = i; this.wait = -1; this.voice.src = lessonVoice(i); moonHud.set({ talk: { part: i, line: MOON_LESSON[i].lines[0][1], on: true, over: false } }); this.run(); }
  private run(): void {
    if (this.held || this.wait >= 0) return;
    if (this.voice.error) this.voice.load();
    this.voice.play().catch((e: unknown) => { if ((e as { name?: string }).name !== 'AbortError') this.onFault(); }); // stopped again at once: not a fault
  }
  private readonly onEnd = () => {
    if (this.part + 1 < MOON_LESSON.length) { this.wait = GAP; return; }
    this.on = false; const talk = moonHud.get().talk; if (talk) moonHud.set({ talk: { ...talk, on: false, over: true } });
  };
  /** The sound could not be played: show Play, so the student can try again. */
  private readonly onFault = () => { if (this.part >= 0) { this.on = false; this.show(); } };
  private show(): void {
    const talk = moonHud.get().talk, t = this.voice.currentTime;
    if (!talk || talk.over) return;
    let line = MOON_LESSON[this.part].lines[0][1];
    for (const [at, words] of MOON_LESSON[this.part].lines) if (t >= at - 0.05) line = words;
    if (talk.line !== line || talk.on !== this.on) moonHud.set({ talk: { part: this.part, line, on: this.on, over: false } });
  }
}
