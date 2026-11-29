import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createRazorpayOrder, verifyWebhookSignature } from '../src/shared/razorpay.ts';

const secret = 'a'.repeat(64);
const sign = (body: string, key = secret) => createHmac('sha256', key).update(body).digest('hex');

describe('razorpay webhook signature', () => {
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', amount: 1000 } } } });

  it('accepts the HMAC-SHA256 of the raw body (any hex case)', async () => {
    expect(await verifyWebhookSignature(body, sign(body), secret)).toBe(true);
    expect(await verifyWebhookSignature(body, sign(body).toUpperCase(), secret)).toBe(true);
  });

  it('rejects a changed body, another secret, a missing or malformed signature', async () => {
    expect(await verifyWebhookSignature(body.replace('1000', '100'), sign(body), secret)).toBe(false);
    expect(await verifyWebhookSignature(body, sign(body, 'b'.repeat(64)), secret)).toBe(false);
    expect(await verifyWebhookSignature(body, null, secret)).toBe(false);
    expect(await verifyWebhookSignature(body, 'not-hex', secret)).toBe(false);
    expect(await verifyWebhookSignature(body, sign(body), '')).toBe(false);
  });
});

describe('razorpay orders', () => {
  const keys = { keyId: 'rzp_test_x', keySecret: 'shh' };

  it('posts amount, INR, receipt and notes with basic auth', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'order_9', amount: 1000, currency: 'INR' }), { status: 200 }));
    const order = await createRazorpayOrder(keys, { amountPaise: 1000, receipt: 'topup-uuid', notes: { topup_id: 'topup-uuid' } }, fetchImpl as unknown as typeof fetch);
    expect(order).toEqual({ id: 'order_9', amount: 1000, currency: 'INR' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${btoa('rzp_test_x:shh')}`);
    expect(JSON.parse(String(init.body))).toEqual({ amount: 1000, currency: 'INR', receipt: 'topup-uuid', notes: { topup_id: 'topup-uuid' } });
  });

  it('fails on a rejected key (401) and on an order with a different amount', async () => {
    const reject = vi.fn(async () => new Response('{"error":{}}', { status: 401 }));
    await expect(createRazorpayOrder(keys, { amountPaise: 1000, receipt: 'r', notes: {} }, reject as unknown as typeof fetch)).rejects.toThrow('401');
    const wrong = vi.fn(async () => new Response(JSON.stringify({ id: 'order_1', amount: 100 }), { status: 200 }));
    await expect(createRazorpayOrder(keys, { amountPaise: 1000, receipt: 'r', notes: {} }, wrong as unknown as typeof fetch)).rejects.toThrow('not as expected');
  });
});
