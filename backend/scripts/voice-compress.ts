// Smaller voice files for Bindu's Class (2026-12-02): Bulbul returns 128 kbps MP3; one speaking voice sounds the same at
// 40 kbps mono, about 3x smaller (a 1-minute lesson ~940 KB -> ~290 KB). That keeps the Supabase Free 5 GB / month
// download allowance for students. Uses the ffmpeg that ships with Remotion (remotionvideos/), or FFMPEG_PATH.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VOICE_KBPS = 40;

const REMOTION_FFMPEG = fileURLToPath(new URL('../../remotionvideos/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe', import.meta.url));

export function ffmpegPath(): string {
  const p = process.env.FFMPEG_PATH ?? REMOTION_FFMPEG;
  if (!existsSync(p)) throw new Error(`ffmpeg not found (set FFMPEG_PATH): ${p}`);
  return p;
}

/** MP3 in -> 40 kbps mono MP3 out (22.05 kHz, the rate Bulbul already uses). */
export function compressVoice(mp3: Buffer): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'vv-voice-'));
  try {
    const inp = join(dir, 'in.mp3');
    const out = join(dir, 'out.mp3');
    writeFileSync(inp, mp3);
    execFileSync(ffmpegPath(), ['-y', '-hide_banner', '-loglevel', 'error', '-i', inp, '-ac', '1', '-ar', '22050', '-b:a', `${VOICE_KBPS}k`, out]);
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
