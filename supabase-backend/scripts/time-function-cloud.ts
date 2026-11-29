// Cloud check of a deployed function: temporary user, 3 timed calls (1st = cold start), no-auth + CORS. User deleted.
//   npx tsx scripts/time-function-cloud.ts   (reads SUPABASE_URL / keys from .env)
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
const env = readFileSync('.env', 'utf8');
const g = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))![1].trim();
const url = g('SUPABASE_URL'), pub = g('SUPABASE_PUBLISHABLE_KEY'), sec = g('SUPABASE_SECRET_KEY');
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, sec, opts);
const email = `fncloud.${Date.now()}@example.com`, password = 'science2026';
const u = await admin.auth.admin.createUser({ email, password, email_confirm: true });
const db = createClient(url, pub, opts);
try {
  await db.auth.signInWithPassword({ email, password });
  for (let i = 1; i <= 3; i++) {
    const t0 = Date.now();
    const r = await db.functions.invoke('verify-science', { body: { kind: 'numeric', student: '2000 mA', expected: '2 A' } });
    let status = 200, info = JSON.stringify(r.data);
    if (r.error) { const c = (r.error as any).context; status = c?.status ?? 0; info = c ? await c.text() : r.error.message; }
    console.log(`call ${i}: ${status} in ${Date.now() - t0} ms  ${info.slice(0, 120)}`);
  }
  const noAuth = await createClient(url, pub, opts).functions.invoke('verify-science', { body: { kind: 'balance', equation: 'H2 + O2 -> H2O' } });
  console.log('no sign-in:', (noAuth.error as any)?.context?.status);
  const pre = await fetch(`${url}/functions/v1/verify-science`, { method: 'OPTIONS', headers: { Origin: 'https://vigyanverseai.live', 'Access-Control-Request-Method': 'POST' } });
  console.log('CORS for vigyanverseai.live:', pre.headers.get('access-control-allow-origin'));
} finally {
  await admin.auth.admin.deleteUser(u.data.user!.id);
  console.log('test user deleted');
}
