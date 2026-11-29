// Copy student files (uploaded photos + saved lesson audio) from a folder of InsForge downloads into the private
// Supabase buckets under the SAME keys (step 4/5 of the move, 2026-11-29). Mime types come from the exported rows.
//   npx tsx scripts/copy-insforge-files.ts <export dir> <files dir>
//   <files dir>/list.txt = "<bucket> <key>" per line; file N (1-based) = <files dir>/N.bin
// Student data: keep both folders outside the repo and delete them afterwards.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const [exportDir, filesDir] = process.argv.slice(2);
const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
const sb = createClient(get('SUPABASE_URL'), get('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } });
const tables = JSON.parse(readFileSync(join(exportDir, 'public.json'), 'utf8')).data.tables;
const rows = (t: string) => (Array.isArray(tables[t]) ? tables[t] : tables[t].rows) as { storage_key: string; mime: string }[];
const mimeOf = new Map([...rows('uploaded_documents'), ...rows('lesson_audio')].map((r) => [r.storage_key, r.mime]));

let failed = 0;
const lines = readFileSync(join(filesDir, 'list.txt'), 'utf8').split('\n').filter(Boolean);
for (const [i, line] of lines.entries()) {
  const [bucket, key] = line.trim().split(' ');
  const bytes = readFileSync(join(filesDir, `${i + 1}.bin`));
  const up = await sb.storage.from(bucket).upload(key, bytes, { contentType: mimeOf.get(key) ?? 'application/octet-stream', upsert: true });
  const back = up.error ? null : await sb.storage.from(bucket).download(key);
  const ok = !up.error && back?.data?.size === bytes.length;
  if (!ok) failed++;
  console.log(`  ${ok ? 'OK  ' : 'FAIL'}  ${bucket} file ${i + 1}: ${bytes.length} bytes${up.error ? ` (${up.error.message})` : ''}`);
}
console.log(failed ? `${failed} FAILED` : 'ALL FILES COPIED');
process.exitCode = failed ? 1 : 0;
