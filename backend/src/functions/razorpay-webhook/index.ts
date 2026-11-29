// Edge Function: Razorpay webhook (step 7 of the Supabase move, 2026-11-29). Replaces InsForge's built-in webhook +
// the payments.webhook_events trigger. Razorpay calls (server to server, no user token):
//   https://<ref>.supabase.co/functions/v1/razorpay-webhook/test   (Test mode dashboard webhook)
//   https://<ref>.supabase.co/functions/v1/razorpay-webhook/live   (Live mode dashboard webhook)
// Events: payment.captured, order.paid, payment.failed.
//
//   1. the X-Razorpay-Signature must match an HMAC of the RAW body with that environment's webhook secret
//      (else 400: nothing is read or written);
//   2. credit_topup(event, env, payload) (service role) decides: our top-up, right environment (= the top-up's AND the
//      current wallet_settings one), amount = pack price in INR, once per payment id;
//   3. 200 for every verified event (also "ignored"), 500 only when the database call failed so Razorpay retries.
// Logs hold the environment, event and result only (no payload, no ids of people).
import { adminBackend } from '../../shared/backend.ts';
import { json } from '../../shared/http.ts';
import { verifyWebhookSignature, webhookSecret, type PayEnv } from '../../shared/razorpay.ts';

const MAX_BODY = 256 * 1024;

export default async function (req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const env = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  if (env !== 'test' && env !== 'live') return json({ error: 'unknown_environment' }, 404);

  const secret = webhookSecret(env as PayEnv);
  if (!secret) {
    console.error(`razorpay-webhook: no ${env} webhook secret configured`);
    return json({ error: 'not_configured' }, 503);
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'too_large' }, 413);
  if (!(await verifyWebhookSignature(raw, req.headers.get('x-razorpay-signature'), secret))) {
    console.error(`razorpay-webhook: ${env} invalid signature`);
    return json({ error: 'invalid_signature' }, 400);
  }

  let payload: { event?: unknown };
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  const event = typeof payload.event === 'string' ? payload.event : 'unknown';

  const { data, error } = await adminBackend().database.rpc('credit_topup', { p_event_type: event, p_environment: env, p_payload: payload });
  if (error) {
    console.error(`razorpay-webhook: ${env} ${event} credit_topup failed`);
    return json({ error: 'retry' }, 500);
  }
  console.log(`razorpay-webhook: ${env} ${event} -> ${String(data)}`);
  return json({ ok: true, result: data });
}
