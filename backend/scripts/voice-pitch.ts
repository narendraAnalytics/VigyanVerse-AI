// Pick Bindu's Class teacher voices by measurement, not by name (2026-12-02): record one sentence per Bulbul v4 voice,
// decode it with ffmpeg and estimate the median speaking pitch (autocorrelation per 40 ms frame). Adult male speech is
// roughly 85-155 Hz, adult female 165-255 Hz. Samples are kept in <OS temp>/vv-voice-samples for listening.
// Usage (in backend/): npx tsx scripts/voice-pitch.ts kalpit_en_edtech simran_en_edtech ...   (about Rs 0.15 per voice)
import './admin.ts';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { requireEnv } from '../src/shared/env.ts';
import { ffmpegPath } from './voice-compress.ts';

const TEXT = 'Good morning, class! Today we will learn how a magnetic field forms around a wire. Listen carefully, and then tell me what you understood.';
const DIR = join(tmpdir(), 'vv-voice-samples');
mkdirSync(DIR, { recursive: true });

function medianPitch(pcm: Int16Array, rate: number): number {
  const frame = Math.round(rate * 0.04);
  const minLag = Math.round(rate / 300), maxLag = Math.round(rate / 70);
  const pitches: number[] = [];
  for (let start = 0; start + frame + maxLag < pcm.length; start += frame) {
    let energy = 0;
    for (let i = 0; i < frame; i++) energy += pcm[start + i] ** 2;
    if (energy / frame < 1e5) continue; // silence
    let best = 0, bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < frame; i++) sum += pcm[start + i] * pcm[start + i + lag];
      if (sum > best) { best = sum; bestLag = lag; }
    }
    if (bestLag && best / energy > 0.5) pitches.push(rate / bestLag);
  }
  pitches.sort((a, b) => a - b);
  return pitches.length ? Math.round(pitches[Math.floor(pitches.length / 2)]) : 0;
}

for (const speaker of process.argv.slice(2)) {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': requireEnv('SARVAM_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: TEXT, language_code: 'en-IN', speaker, model: 'bulbul:v4-flash', pace: 1.0, output_audio_codec: 'mp3', speech_sample_rate: 22050 }),
  });
  if (!res.ok) { console.log(`${speaker}: HTTP ${res.status}`); continue; }
  const body = (await res.json()) as { audios?: string[] };
  const mp3 = join(DIR, `${speaker}.mp3`);
  writeFileSync(mp3, Buffer.from(body.audios?.[0] ?? '', 'base64'));
  const wav = join(DIR, speaker + '.wav');
  execFileSync(ffmpegPath(), ['-y', '-hide_banner', '-loglevel', 'error', '-i', mp3, '-ac', '1', '-ar', '16000', wav]);
  const raw = readFileSync(wav).subarray(44); // PCM 16-bit after the 44-byte WAV header
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
  const hz = medianPitch(pcm, 16000);
  console.log(`${speaker}: median pitch ${hz} Hz -> ${hz && hz < 160 ? 'MALE range' : hz ? 'FEMALE range' : 'unknown'}  (${mp3})`);
}
