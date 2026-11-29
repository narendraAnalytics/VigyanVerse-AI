// Recent top-ups on the hosted project: was each payment credited exactly once? (amounts / status / time only)
//   npx tsx scripts/check-topups.ts [hours=6]
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const get = (k: string) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
const sb = createClient(get('SUPABASE_URL'), get('SUPABASE_SECRET_KEY'), { auth: { persistSession: false } });
const hours = Number(process.argv[2] ?? 6);
const since = new Date(Date.now() - hours * 3600e3).toISOString();

const settings = await sb.from('wallet_settings').select('payment_environment').single();
console.log(`payment environment: ${settings.data?.payment_environment}`);

const topups = await sb.from('topups')
  .select('student_id, price_paise, credit_paise, environment, status, razorpay_order_id, razorpay_payment_id, created_at, paid_at')
  .gte('created_at', since).order('created_at');
if (topups.error) throw new Error(topups.error.message);
console.log(`top-ups in the last ${hours} h: ${topups.data.length}`);
for (const r of topups.data) {
  console.log(`  ${r.created_at.slice(0, 19)}Z  Rs ${r.price_paise / 100} -> credit Rs ${r.credit_paise / 100}  ${r.environment}  ${r.status}` +
    `  order:${r.razorpay_order_id ? 'yes' : 'no'} payment:${r.razorpay_payment_id ? 'yes' : 'no'} paid_at:${r.paid_at?.slice(11, 19) ?? '-'}`);
}

const ledger = await sb.from('wallet_ledger').select('student_id, delta_paise, balance_after_paise, ref, created_at')
  .eq('kind', 'topup').gte('created_at', since).order('created_at');
const refs = (ledger.data ?? []).map((r) => r.ref);
console.log(`credits in the ledger: ${refs.length}; each payment credited once: ${new Set(refs).size === refs.length}`);
for (const r of ledger.data ?? []) {
  const w = await sb.from('wallets').select('balance_paise').eq('student_id', r.student_id).single();
  console.log(`  +Rs ${r.delta_paise / 100} -> balance after Rs ${r.balance_after_paise / 100}; wallet now Rs ${(w.data?.balance_paise ?? 0) / 100}`);
}
