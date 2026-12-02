// One-time (2026-12-02): shrink Bindu's Class voices already in the public `explainers` bucket (class/, class/q, l, r, ch)
// from 128 kbps to 40 kbps mono (voice-compress.ts). No new voice calls: each file is downloaded, re-encoded and
// uploaded under the same name. Files already small (< 60 kbps) are skipped, so running it twice is harmless.
// Usage (in backend/): npx tsx scripts/compress-class-voices.ts [--dry-run]
import { createClient } from '@supabase/supabase-js';
import './admin.ts'; // loads SUPABASE_URL / SUPABASE_SECRET_KEY from the .env files
import { compressVoice } from './voice-compress.ts';

const DRY = process.argv.includes('--dry-run');
const url = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY missing');
const storage = createClient(url, secret, { auth: { persistSession: false } }).storage.from('explainers');

/** Rough bitrate of an MP3 from its size and Bulbul's typical words-per-second (only used to skip small files). */
const looksBig = (bytes: number, kbpsGuess: number) => kbpsGuess > 60 && bytes > 20_000;

let before = 0, after = 0, done = 0, skipped = 0;
for (const folder of ['class', 'class/q', 'class/l', 'class/r', 'class/ch']) {
  const { data, error } = await storage.list(folder, { limit: 1000 });
  if (error) throw new Error(`list ${folder} failed`);
  for (const f of data ?? []) {
    if (!f.name.endsWith('.mp3')) continue;
    const key = `${folder}/${f.name}`;
    const dl = await storage.download(key);
    if (dl.error || !dl.data) { console.log(`DOWNLOAD FAILED ${key}`); continue; }
    const bytes = Buffer.from(await dl.data.arrayBuffer());
    // MP3 frame header byte 2 holds the bitrate index; for MPEG-2 Layer III (22.05 kHz) 0xE = 128 kbps, 0x5 = 40 kbps.
    const sync = bytes.findIndex((b, i) => b === 0xff && (bytes[i + 1] & 0xe0) === 0xe0);
    const idx = sync >= 0 ? bytes[sync + 2] >> 4 : 15;
    const kbps = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0][idx] ?? 0;
    if (!looksBig(bytes.length, kbps)) { skipped++; continue; }
    const small = compressVoice(bytes);
    before += bytes.length;
    after += small.length;
    if (!DRY) {
      const up = await storage.upload(key, small, { contentType: 'audio/mpeg', upsert: true, cacheControl: '86400' });
      if (up.error) { console.log(`UPLOAD FAILED ${key}: ${up.error.message}`); continue; }
    }
    done++;
  }
}
console.log(`${DRY ? 'would shrink' : 'shrank'} ${done} file(s): ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB; skipped ${skipped} already small`);
