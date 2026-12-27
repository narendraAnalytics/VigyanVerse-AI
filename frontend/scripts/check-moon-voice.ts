// Lunar Mission: Bindu Ma'am's first and last words in missions 1 to 4 never disturb the game. Run: npx tsx scripts/check-moon-voice.ts
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
let plays = 0;
class Fake { paused = true; volume = 1; muted = false; src = ''; ends: Record<string, () => void> = {}; addEventListener(n: string, f: () => void) { this.ends[n] = f; } removeEventListener() {} removeAttribute() {} load() {} pause() { this.paused = true; } play() { this.paused = false; plays += 1; return Promise.resolve(); } }
let audio!: Fake; Object.assign(globalThis, { Audio: class extends Fake { constructor() { super(); audio = this; } } });
async function main() {
  const { MissionVoice } = await import('../src/components/moon-walk/lesson'), v = new MissionVoice(), dt = 1 / 30;
  const run = (what: string | null, step: string, s: number) => { for (let i = 0; i < s * 30; i++) v.tell(what, step, dt); };
  run(null, '', 1); assert.equal(plays, 0, 'silent without a mission');
  run('3-start', 'ice', 2); assert.equal(plays, 1, 'she begins once'); assert.ok(v.speaking && audio.volume <= 0.75 && audio.src.endsWith('mission-3-start.mp3'));
  run('3-start', 'cold', 0.3); assert.ok(audio.volume < 0.6 && audio.volume > 0.3, 'she gets softer when the student goes on'); run('3-start', 'cold', 1); assert.ok(audio.paused && !v.open, 'and stops within a second');
  run('3-start', 'mirrors', 5); assert.equal(plays, 1, 'she never comes back in the middle of the work');
  run('3-end', 'done', 1); assert.equal(plays, 2); v.toggle(); assert.ok(audio.paused && !v.speaking, 'key B stops her'); v.toggle(); assert.ok(!audio.paused, 'key B goes on');
  v.hold(true); assert.ok(audio.paused, 'pause'); v.hold(false); assert.ok(!audio.paused);
  run(null, '', 0.1); assert.ok(audio.paused && !v.open, 'she stops when the student leaves'); run('3-start', 'ice', 1); assert.equal(plays, 5, 'a mission played again begins again'); audio.ends.ended(); run('3-start', 'ice', 2); assert.ok(!v.speaking);
  for (const n of [1, 2, 3, 4]) for (const w of ['start', 'end']) { const f = `public/games/moon/mission-${n}-${w}.mp3`; assert.ok(existsSync(f), `${f} is missing`); const kb = statSync(f).size / 1024; assert.ok(kb > 15 && kb < 200, `${f}: ${kb} KB`); }
  console.log('PASS: she begins once, fades out when the student goes on, stops with B, pause and leaving; eight recordings are there.');
}
void main().catch((e) => { console.error(e.stack ?? e); process.exitCode = 1; });
