// Razorpay on Supabase (step 7 of the move, 2026-11-29). InsForge had Razorpay built in; on Supabase we call the
// Razorpay Orders API ourselves and verify webhooks ourselves. Keys live only in Supabase secrets:
//   RAZORPAY_TEST_KEY_ID / RAZORPAY_TEST_KEY_SECRET / RAZORPAY_TEST_WEBHOOK_SECRET
//   RAZORPAY_LIVE_KEY_ID / RAZORPAY_LIVE_KEY_SECRET / RAZORPAY_LIVE_WEBHOOK_SECRET
// Remember: every "Regenerate" in the Razorpay dashboard makes a NEW key id + secret PAIR and kills the old pair.
import { readEnv } from './env.ts';

export type PayEnv = 'test' | 'live';

export function razorpayKeys(env: PayEnv): { keyId: string; keySecret: string } | null {
  const keyId = readEnv(`RAZORPAY_${env.toUpperCase()}_KEY_ID`);
  const keySecret = readEnv(`RAZORPAY_${env.toUpperCase()}_KEY_SECRET`);
  return keyId && keySecret ? { keyId, keySecret } : null;
}

export function webhookSecret(env: PayEnv): string | undefined {
  return readEnv(`RAZORPAY_${env.toUpperCase()}_WEBHOOK_SECRET`);
}

export interface RazorpayOrder { id: string; amount: number; currency: string }

/** POST /v1/orders. The amount always comes from our topups row (never from the browser). */
export async function createRazorpayOrder(
  keys: { keyId: string; keySecret: string },
  order: { amountPaise: number; receipt: string; notes: Record<string, string> },
  fetchImpl: typeof fetch = fetch,
): Promise<RazorpayOrder> {
  const res = await fetchImpl('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${keys.keyId}:${keys.keySecret}`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: order.amountPaise, currency: 'INR', receipt: order.receipt.slice(0, 40), notes: order.notes }),
    signal: AbortSignal.timeout(15_000),
  });
  // Never log the body of an error reply in full (it can echo request fields); the status is enough to debug.
  if (!res.ok) throw new Error(`razorpay orders ${res.status}`);
  const body = (await res.json()) as Partial<RazorpayOrder>;
  if (typeof body.id !== 'string' || body.amount !== order.amountPaise) throw new Error('razorpay order reply not as expected');
  return { id: body.id, amount: body.amount, currency: body.currency ?? 'INR' };
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** X-Razorpay-Signature = hex HMAC-SHA256 of the RAW request body with the webhook secret. Constant-time compare. */
export async function verifyWebhookSignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature || !secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
  const given = signature.toLowerCase();
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
