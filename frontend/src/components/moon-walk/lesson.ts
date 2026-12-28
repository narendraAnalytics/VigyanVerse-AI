// Bindu Ma'am's voice on the Moon: part 1 to part 8, one after the other, whatever the astronaut is doing. Stop holds her in
// the middle of a word, and Play goes on from there. The recordings are ready files: no AI while a student plays.
import { MOON_LESSON, lessonVoice } from '@/lib/moon-lesson';
import { moonHud } from '@/lib/moon-store';

const GAP = 0.9; // a breath between two parts

/** The first and the last words of a mission. They never disturb the game (owner 2026-12-27): nothing waits for her, she speaks softly, and when
 *  the student goes on to the next step she fades out. The same words stand on the note card, so nothing is lost. */
export class MissionVoice {
  private readonly voice = new Audio();
  /** begun and not yet at the end */
  open = false;
  private on = false;
  private held = false;
  private now = '';
  private step = '';
  /** the student went on: her voice gets softer and stops */
  private fades = false;
  constructor() { this.voice.addEventListener('ended', this.quiet); this.voice.addEventListener('error', this.quiet); }
  get speaking(): boolean { return this.open && this.on && !this.held; }
  /** `what` = "3-start" or "3-end"; null = no mission. Asked in every picture: only a change says something. */
  tell(what: string | null, step: string, dt: number): boolean {
    if ((what ?? '') === this.now) {
      if (this.open && step !== this.step) this.fades = true;
      if (this.open && this.fades) { const v = this.voice.volume - dt * 0.9; if (v > 0.02) this.voice.volume = v; else { this.voice.pause(); this.quiet(); } }
      return false;
    }
    this.now = what ?? ''; this.step = step; this.fades = false; this.voice.pause(); this.voice.volume = 0.75; this.open = this.on = !!what;
    if (what) { this.voice.src = `/games/moon/mission-${what}.mp3`; this.run(); }
    return !!what;
  }
  /** Key B: stop, and go on from the same second. */
  toggle(): void { this.on = !this.on; if (this.on) this.run(); else this.voice.pause(); }
  hold(on: boolean): void { this.held = on; if (on) this.voice.pause(); else this.run(); }
  mute(on: boolean): void { this.voice.muted = on; }
  dispose(): void { this.voice.removeEventListener('ended', this.quiet); this.voice.removeEventListener('error', this.quiet); this.quiet(); this.voice.pause(); this.voice.removeAttribute('src'); this.voice.load(); }
  private run(): void { if (this.speaking) this.voice.play().catch((e: unknown) => { if ((e as { name?: string }).name !== 'AbortError') this.quiet(); }); }
  private readonly quiet = () => { this.open = this.on = false; };
}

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
  /** A job begins: she waits, and her card and picture are put away, also after the job. Key B goes on from the same second. */
  stop(): void { if (this.on) this.toggle(); const talk = moonHud.get().talk; if (talk) moonHud.set({ talk: { ...talk, away: true } }); }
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
