import { beforeAll, describe, expect, it } from 'vitest';
import { dictate, dictateCostInr, type FetchFn } from '../src/shared/speech.ts';

beforeAll(() => { process.env.SARVAM_API_KEY = 'test-key'; });

function fakeFetch(status: number, body: object) {
  const seen: { url: string; form: FormData; headers: Record<string, string> }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    seen.push({ url, form: init.body as FormData, headers: init.headers as Record<string, string> });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as FetchFn;
  return { fn, seen };
}
const AUDIO = new Uint8Array([1, 2, 3, 4]);

describe('dictate', () => {
  it('sends a clean-style English request with science vocabulary and returns the finished text', async () => {
    const { fn, seen } = fakeFetch(200, { text: 'A combination reaction forms one product.', transcript: 'um a combination reaction, reaction forms one product', degraded: null });
    const d = await dictate(AUDIO, 'audio/webm', 12, { fetchFn: fn });
    expect(seen[0].url).toMatch(/\/v2\/dictate$/);
    expect(seen[0].headers['api-subscription-key']).toBe('test-key');
    expect(seen[0].form.get('language_code')).toBe('en-IN');
    expect(JSON.parse(String(seen[0].form.get('style')))).toEqual({ preset: 'clean' });
    const vocab = JSON.parse(String(seen[0].form.get('vocabulary'))) as { word: string }[];
    expect(vocab.map((v) => v.word)).toContain('combination reaction');
    expect(d.text).toBe('A combination reaction forms one product.');
    expect(d.costInr).toBeCloseTo(dictateCostInr(12));
  });
  it('falls back to the raw transcript when Sarvam reports degraded, and costs nothing', async () => {
    const { fn } = fakeFetch(200, { text: '', transcript: 'raw words here', degraded: 'llm_timeout' });
    const d = await dictate(AUDIO, 'audio/webm', 10, { fetchFn: fn });
    expect(d).toMatchObject({ text: 'raw words here', degraded: 'llm_timeout', costInr: 0 });
  });
  it('throws on an HTTP error (the function refunds)', async () => {
    const { fn } = fakeFetch(400, { error: { code: 'invalid_request' } });
    await expect(dictate(AUDIO, 'audio/webm', 5, { fetchFn: fn })).rejects.toThrow('sarvam speech HTTP 400 invalid_request');
  });
});
