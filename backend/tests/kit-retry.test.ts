import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runJsonAgent, type ChatFn } from '../src/agents/kit.ts';
import { MODEL_ROUTES } from '../src/shared/models.ts';

const reply = (content: string, model: string) => ({
  content, model, usedFallback: false, inputTokens: 10, outputTokens: 5, costInr: 0.01, latencyMs: 500,
});

const spec = (retry: boolean) => ({
  name: 'demo', task: 'class_check' as const, schema: z.object({ ok: z.boolean() }),
  buildMessages: () => [{ role: 'user' as const, content: 'hi' }],
  fallback: () => ({ ok: false }),
  retryInvalidOnFallback: retry,
});

describe('runJsonAgent retry on an unreadable reply (2026-12-02)', () => {
  const primary = MODEL_ROUTES.class_check.model;
  const backup = MODEL_ROUTES.class_check.fallback!;

  it('asks the fallback model once when the primary reply is not valid JSON', async () => {
    const chat = vi.fn<ChatFn>()
      .mockResolvedValueOnce(reply('null', primary))
      .mockResolvedValueOnce(reply('{"ok": true}', backup));
    const run = await runJsonAgent(spec(true), {}, { chat });
    expect(run.source).toBe('model');
    expect(run.output).toEqual({ ok: true });
    expect(chat).toHaveBeenCalledTimes(2);
    expect(chat.mock.calls[1][2]).toMatchObject({ model: backup, reasoningEffort: null });
    expect(run.usage?.costInr).toBeCloseTo(0.02);
  });

  it('falls back to the fixed output when the second reply is unreadable too', async () => {
    const chat = vi.fn<ChatFn>().mockResolvedValue(reply('no json here', primary));
    const run = await runJsonAgent(spec(true), {}, { chat });
    expect(run.source).toBe('fallback');
    expect(run.error).toContain('invalid output too');
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('does not retry when the agent did not opt in', async () => {
    const chat = vi.fn<ChatFn>().mockResolvedValue(reply('null', primary));
    const run = await runJsonAgent(spec(false), {}, { chat });
    expect(run.source).toBe('fallback');
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it('does not retry when the reply already came from the fallback model', async () => {
    const chat = vi.fn<ChatFn>().mockResolvedValue(reply('null', backup));
    await runJsonAgent(spec(true), {}, { chat });
    expect(chat).toHaveBeenCalledTimes(1);
  });
});
