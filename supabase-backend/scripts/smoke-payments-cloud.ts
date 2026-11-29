// Cloud check of the payment functions, NO money moves (2026-11-29):
//   npx tsx scripts/smoke-payments-cloud.ts <webhook secret file> [test|live]
// 1. razorpay-webhook/<env>: wrong signature -> 400; signed but not ours -> 200 ignored / not_ours.
// 2. topup-create-order: a temporary student's pending Rs 10 top-up gets a real Razorpay order (unpaid orders just
//    expire); a second call reuses the same order; the order id is saved on the top-up. The user is deleted after.
// The webhook secret is read from the file (the 64-character line) and never printed.
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const [secretFile, envArg = 'live'] = process.argv.slice(2);
if (!secretFile) throw new Error('usage: smoke-payments-cloud.ts <webhook secret file> [test|live]');
const hookSecret = readFileSync(secretFile, 'utf8').split(/\r?\n/).map((s) => s.trim()).find((s) => /^[A-Za-z0-9]{64}$/.test(s));
if (!hookSecret) throw new Error('no 64-character secret line in the file');
const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
const url = get('SUPABASE_URL');
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, get('SUPABASE_SECRET_KEY'), opts);

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `  -> ${JSON.stringify(detail)}`}`);
};
const hook = async (body: object, signature?: string) => {
  const raw = JSON.stringify(body);
  const res = await fetch(`${url}/functions/v1/razorpay-webhook/${envArg}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature ?? createHmac('sha256', hookSecret).update(raw).digest('hex') },
    body: raw,
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as { result?: string; error?: string } };
};

console.log(`razorpay-webhook/${envArg}`);
const bad = await hook({ event: 'payment.captured' }, 'f'.repeat(64));
check('wrong signature -> 400', bad.status === 400 && bad.body.error === 'invalid_signature', bad);
const other = await hook({ event: 'payment.authorized', payload: {} });
check('signed, event we do not handle -> 200 ignored_event', other.status === 200 && other.body.result === 'ignored_event', other);
const notOurs = await hook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_smoke', amount: 1000, currency: 'INR', notes: { topup_id: randomUUID() } } } } });
check('signed, unknown top-up -> 200 not_ours (nothing credited)', notOurs.status === 200 && notOurs.body.result === 'not_ours', notOurs);

console.log('\ntopup-create-order');
const email = `paysmoke.${Date.now()}@example.com`;
const password = 'science2026';
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
const userId = created.data.user!.id;
try {
  const db = createClient(url, get('SUPABASE_PUBLISHABLE_KEY'), opts);
  await db.auth.signInWithPassword({ email, password });
  await db.from('profiles').insert({ id: userId, role: 'student', display_name: 'Pay smoke' });
  await db.from('students').insert({ profile_id: userId, board_code: 'CBSE', grade: 10 });
  const top = await db.rpc('start_topup', { p_pack: 'inr_10' });
  check(`start_topup -> pending Rs 10 (${top.data?.environment})`, !top.error && top.data?.amount_paise === 1000 && top.data?.environment === envArg, top.error?.message ?? top.data);
  const call = () => db.functions.invoke('topup-create-order', { body: { topupId: top.data?.topup_id, customerEmail: email, customerName: 'Pay smoke' } });
  const first = await call();
  const opt = (first.data as { checkoutOptions?: { key?: string; order_id?: string; amount?: number; currency?: string } } | null)?.checkoutOptions;
  const errBody = first.error ? await ((first.error as { context?: Response }).context?.json?.().catch(() => null) ?? null) : null;
  check('order created with the right key, amount and currency',
    !!opt && opt.key?.startsWith(`rzp_${envArg}_`) === true && /^order_/.test(opt.order_id ?? '') && opt.amount === 1000 && opt.currency === 'INR', errBody ?? first.error?.message);
  const second = await call();
  const opt2 = (second.data as { checkoutOptions?: { order_id?: string } } | null)?.checkoutOptions;
  check('second call reuses the same order', !!opt?.order_id && opt2?.order_id === opt.order_id);
  const row = await admin.from('topups').select('razorpay_order_id, status').eq('id', top.data?.topup_id).single();
  check('order id saved on the top-up, still pending', row.data?.razorpay_order_id === opt?.order_id && row.data?.status === 'pending', row.data);
  const strangerOrder = await createClient(url, get('SUPABASE_PUBLISHABLE_KEY'), opts).functions.invoke('topup-create-order', { body: { topupId: top.data?.topup_id } });
  check('no sign-in -> refused', !!strangerOrder.error);
} finally {
  await admin.auth.admin.deleteUser(userId);
  console.log(`\n${failures ? `${failures} FAILED` : 'ALL PASS'} (temporary user deleted; no payment was made)`);
  process.exitCode = failures ? 1 : 0;
}
