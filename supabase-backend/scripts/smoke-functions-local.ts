// Smoke test of the bundled Edge Functions on the LOCAL stack (2026-11-29).
//   npx supabase start; npx supabase functions serve --env-file supabase/functions/.env
//   npx tsx scripts/smoke-functions-local.ts           free checks only (no model call)
//   npx tsx scripts/smoke-functions-local.ts --paid    + ONE tutor question (one Sarvam call, ~Rs 0.04)
//   add --cloud to run against the hosted project (.env); the cloud wallet must be in test mode
// Calls the functions like the app does (supabase.functions.invoke with the student's session).
// The test user is deleted at the end.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

// --cloud: the hosted project (URL + keys from .env) instead of the local stack.
const cloud = process.argv.includes('--cloud');
let url: string, publishable: string, secret: string;
if (cloud) {
  const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  const get = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
  [url, publishable, secret] = [get('SUPABASE_URL'), get('SUPABASE_PUBLISHABLE_KEY'), get('SUPABASE_SECRET_KEY')];
} else {
  const raw = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const s = JSON.parse(raw.slice(raw.indexOf('{')));
  [url, publishable, secret] = [s.API_URL, s.PUBLISHABLE_KEY ?? s.ANON_KEY, s.SECRET_KEY ?? s.SERVICE_ROLE_KEY];
}
const allowedOrigin = cloud ? 'https://vigyanverseai.live' : 'http://localhost:3000';
const paid = process.argv.includes('--paid');
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, secret, opts);

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `  -> ${JSON.stringify(detail)}`}`);
};

/** Body + status of a function error (what the frontend's functionError() reads). */
async function errorBody(error: unknown): Promise<{ status?: number; body: Record<string, unknown> }> {
  const ctx = (error as { context?: unknown })?.context;
  if (ctx instanceof Response) return { status: ctx.status, body: await ctx.clone().json().catch(() => ({})) };
  return { body: { message: (error as Error)?.message } };
}

const email = `fnsmoke.${Date.now()}@example.com`;
const password = 'science2026';
let userId = '';
try {
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error(`createUser: ${created.error?.message}`);
  userId = created.data.user.id;
  const db = createClient(url, publishable, opts);
  const signIn = await db.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`signIn: ${signIn.error.message}`);
  await db.from('profiles').insert({ id: userId, role: 'student', display_name: 'Smoke' });
  await db.from('students').insert({ profile_id: userId, board_code: 'CBSE', grade: 10 });

  console.log('Auth + CORS');
  const anon = createClient(url, publishable, opts);
  const noAuth = await anon.functions.invoke('verify-science', { body: { kind: 'balance', equation: 'H2 + O2 -> H2O' } });
  const na = await errorBody(noAuth.error);
  check('no sign-in -> 401', na.status === 401, na);
  const pre = await fetch(`${url}/functions/v1/tutor-chat`, { method: 'OPTIONS', headers: { Origin: allowedOrigin, 'Access-Control-Request-Method': 'POST' } });
  check(`CORS echoes ${allowedOrigin}`, pre.headers.get('access-control-allow-origin') === allowedOrigin, pre.headers.get('access-control-allow-origin'));

  console.log('\nverify-science (code only, free)');
  const bal = await db.functions.invoke('verify-science', { body: { kind: 'balance', equation: 'H2 + O2 -> H2O' } });
  check('balances H2 + O2 -> H2O', !bal.error && JSON.stringify(bal.data).includes('2'), bal.error ? await errorBody(bal.error) : bal.data);

  console.log('\ntutor-chat with Rs 0');
  const broke = await db.functions.invoke('tutor-chat', { body: { message: 'What is Ohm\'s law?' } });
  const b = await errorBody(broke.error);
  check('402 no_credits before any AI call', b.status === 402 && b.body.error === 'no_credits' && b.body.balancePaise === 0, b);

  if (paid) {
    console.log('\ntutor-chat with Rs 10 test credit (ONE model call)');
    const top = await db.rpc('start_topup', { p_pack: 'inr_10' });
    const credit = await admin.rpc('credit_topup', {
      p_event_type: 'payment.captured', p_environment: 'test',
      p_payload: { payload: { payment: { entity: { id: `pay_smoke_${Date.now()}`, amount: 1000, currency: 'INR', notes: { topup_id: top.data?.topup_id } } } } },
    });
    check('test credit added', credit.data === 'credited', credit.error?.message ?? credit.data);
    const t0 = Date.now();
    const ans = await db.functions.invoke('tutor-chat', { body: { message: 'What is Ohm\'s law?' }, timeout: 40_000 });
    const ms = Date.now() - t0;
    const d = ans.data as { answer?: string; reply?: string; balancePaise?: number; messageId?: number } | null;
    check(`answer in ${(ms / 1000).toFixed(1)} s`, !ans.error && !!d, ans.error ? await errorBody(ans.error) : undefined);
    check('charged Rs 0.50 (balance Rs 9.50)', d?.balancePaise === 950, d?.balancePaise);
    const msgs = await db.from('messages').select('role, agent').order('id');
    check('question + answer saved as the student', (msgs.data?.length ?? 0) >= 2, msgs.data);
  }
} finally {
  if (userId) await admin.auth.admin.deleteUser(userId);
  console.log(`\n${failures ? `${failures} FAILED` : 'ALL PASS'} (test user deleted)`);
  process.exitCode = failures ? 1 : 0;
}
