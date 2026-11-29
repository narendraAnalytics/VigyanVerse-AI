// Edge Function: make the Razorpay order for a pending top-up (step 7 of the Supabase move, 2026-11-29).
// POST { topupId, customerEmail?, customerName? }  ->  { checkoutOptions: { key, order_id, amount, currency, prefill } }
//
// The app first calls start_topup(pack) (amount and environment come from the database), then this function.
// It checks AS THE STUDENT that the top-up is theirs and still pending, uses the amount from that row (never from
// the browser), creates the order with the key pair of the top-up's environment, and saves the order id (admin
// client) so a retry reuses the same order. Money is added ONLY by razorpay-webhook -> credit_topup().
import { z } from 'zod';
import { adminBackend } from '../../shared/backend.ts';
import { authenticate, json, preflight, withCors } from '../../shared/http.ts';
import { createRazorpayOrder, razorpayKeys, type PayEnv } from '../../shared/razorpay.ts';

const Body = z.object({
  topupId: z.string().uuid(),
  customerEmail: z.string().email().max(200).nullable().optional(),
  customerName: z.string().max(80).nullable().optional(),
});

interface TopupRow { id: string; student_id: string; price_paise: number; environment: PayEnv; status: string; razorpay_order_id: string | null }

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await authenticate(req);
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid request' }, 400);
  const body = parsed.data;

  // As the student: RLS returns only their own top-ups.
  const found = await user.client.database.from('topups')
    .select('id, student_id, price_paise, environment, status, razorpay_order_id').eq('id', body.topupId).limit(1);
  const topup = (found.data as TopupRow[] | null)?.[0];
  if (found.error || !topup || topup.student_id !== user.userId) return json({ error: 'topup_not_found' }, 404);
  if (topup.status !== 'pending') return json({ error: 'topup_not_pending' }, 409);

  const admin = adminBackend().database;
  const settings = await admin.from('wallet_settings').select('payment_environment').limit(1);
  const current = (settings.data as { payment_environment: PayEnv }[] | null)?.[0]?.payment_environment;
  if (!current || current !== topup.environment) return json({ error: 'topup_stale' }, 409);

  const keys = razorpayKeys(topup.environment);
  if (!keys) {
    console.error(`topup-create-order: no ${topup.environment} key pair configured`);
    return json({ error: 'payments_unavailable' }, 503);
  }

  let orderId = topup.razorpay_order_id;
  if (!orderId) {
    try {
      const order = await createRazorpayOrder(keys, { amountPaise: topup.price_paise, receipt: topup.id, notes: { topup_id: topup.id } });
      orderId = order.id;
    } catch (e) {
      console.error(`topup-create-order: ${(e as Error).message} (topup ${topup.id})`);
      return json({ error: 'order_failed' }, 502);
    }
    // Save once; a parallel call that saved first wins and we use its order.
    const saved = await admin.from('topups').update({ razorpay_order_id: orderId })
      .eq('id', topup.id).is('razorpay_order_id', null).select('razorpay_order_id');
    if (saved.error) return json({ error: 'order_failed' }, 500);
    if (!saved.data?.length) {
      const again = await admin.from('topups').select('razorpay_order_id').eq('id', topup.id).limit(1);
      orderId = (again.data as { razorpay_order_id: string | null }[] | null)?.[0]?.razorpay_order_id ?? orderId;
    }
  }

  return json({
    checkoutOptions: {
      key: keys.keyId,
      order_id: orderId,
      amount: topup.price_paise,
      currency: 'INR',
      prefill: { email: body.customerEmail ?? undefined, name: body.customerName ?? undefined },
    },
  });
});
