// Upload the explainer videos + posters to the public `explainers` bucket (2026-11-29).
//   npx tsx scripts/upload-explainers.ts <videos folder> <posters folder>
// Videos are named <name>-720p.mp4; posters <folder>_<name>-poster.jpg (as downloaded from InsForge).
// Keys match the app (frontend/src/lib/explainers.ts, intro-video.ts). Uses the secret key from .env; upsert,
// so running it again replaces the files.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
const url = get('SUPABASE_URL');
const secret = get('SUPABASE_SECRET_KEY');
if (!url || !secret) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY missing in .env');

const [videosDir, postersDir] = process.argv.slice(2);
if (!videosDir || !postersDir) throw new Error('usage: upload-explainers.ts <videos folder> <posters folder>');

// key in the bucket -> local file
const FILES: Record<string, string> = {
  'physics/ohms-law-720p.mp4': join(videosDir, 'ohms-law-720p.mp4'),
  'chemistry/chemistry-720p.mp4': join(videosDir, 'chemistry-720p.mp4'),
  'biology/biology-720p.mp4': join(videosDir, 'biology-720p.mp4'),
  'home/rainbow-720p.mp4': join(videosDir, 'rainbow-720p.mp4'),
  'home/intro-720p.mp4': join(videosDir, 'intro-720p.mp4'),
  'signin/signin-720p.mp4': join(videosDir, 'signin-720p.mp4'),
  'physics/ohms-law-poster.jpg': join(postersDir, 'physics_ohms-law-poster.jpg'),
  'chemistry/chemistry-poster.jpg': join(postersDir, 'chemistry_chemistry-poster.jpg'),
  'biology/biology-poster.jpg': join(postersDir, 'biology_biology-poster.jpg'),
  'home/rainbow-poster.jpg': join(postersDir, 'home_rainbow-poster.jpg'),
  'home/intro-poster.jpg': join(postersDir, 'home_intro-poster.jpg'),
  'signin/signin-poster.jpg': join(postersDir, 'signin_signin-poster.jpg'),
};

const storage = createClient(url, secret, { auth: { persistSession: false } }).storage.from('explainers');
let failed = 0;
for (const [key, file] of Object.entries(FILES)) {
  if (!existsSync(file)) { console.log(`  MISSING  ${key}  (${file})`); failed++; continue; }
  const bytes = readFileSync(file);
  const contentType = key.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
  const { error } = await storage.upload(key, bytes, { contentType, upsert: true, cacheControl: '31536000' });
  if (error) { console.log(`  FAIL  ${key}: ${error.message}`); failed++; }
  else console.log(`  OK    ${key}  ${(bytes.length / 1048576).toFixed(2)} MB`);
}
console.log(failed ? `${failed} FAILED` : 'ALL UPLOADED');
process.exitCode = failed ? 1 : 0;
