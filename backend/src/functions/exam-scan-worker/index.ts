// Scan Exam Paper: the background examiner (worker.ts). Called every minute by pg_cron through pg_net, never by a
// browser: verify_jwt is off and the caller must send header x-worker-secret = function secret EXAM_SCAN_WORKER_SECRET
// (the same value sits in Supabase Vault as exam_scan_worker_secret for the cron job). Replies 202 at once; the work
// continues in the background (EdgeRuntime.waitUntil; Free plan wall clock 150 s, the worker stops at ~140 s).
import { aicChat } from '../../shared/aicredits.ts';
import { adminBackend } from '../../shared/backend.ts';
import { readEnv } from '../../shared/env.ts';
import { FUNCTION_SLUG, runWorker } from './worker.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

/** Stop taking queue messages after this (each message may still run to the hard end). */
const BUDGET_MS = 100_000;
const BUCKET = 'exam-scans';

const reply = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Same length and same bytes, compared without an early exit. */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  const secret = readEnv('EXAM_SCAN_WORKER_SECRET') ?? '';
  if (secret.length < 16 || !sameSecret(req.headers.get('x-worker-secret') ?? '', secret)) return reply({ error: 'Unauthorized' }, 401);

  const db = adminBackend().database;
  const bucket = db.storage.from(BUCKET);
  const job = runWorker({
    db,
    aic: aicChat,
    now: Date.now,
    budgetMs: BUDGET_MS,
    storage: {
      async download(key) {
        const r = await bucket.download(key);
        return r.data ? new Uint8Array(await r.data.arrayBuffer()) : null;
      },
      async remove(keys) {
        const r = await bucket.remove(keys);
        return !r.error;
      },
    },
  }).then(
    (r) => { if (r.handled) console.log(`${FUNCTION_SLUG}: handled ${r.handled}`); },
    (e) => { console.error(`${FUNCTION_SLUG}: run failed: ${(e as Error).message.slice(0, 200)}`); },
  );
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) {
    EdgeRuntime.waitUntil(job);
    return reply({ ok: true }, 202);
  }
  await job;
  return reply({ ok: true }, 200);
}
