// The Android app's answer card and "Explain more" (owner 2027-01-02): Claude Haiku 5.5 on AICredits writes them,
// Sarvam (the tutor's own route) takes over on any AICredits failure or unreadable reply. The website never comes here.
import { AIC_MODELS, aicChat, type AicChatFn, type AicMessage } from '../shared/aicredits.ts';
import { chat as sarvamChat } from '../shared/llm.ts';
import { extractJson, type ChatFn } from './kit.ts';
import { ModelOutput } from './tutor.ts';

/** Haiku's worst call in the 2027-01-02 test was 7.7 s. */
const HAIKU_MAX_MS = 12_000;
/** Kept back for Sarvam, so that a slow Haiku call still ends in an answer. */
const BACKUP_MS = 9_000;
/** Haiku always thinks, and the thinking counts towards max_tokens (shared/aicredits.ts). */
const HAIKU_MAX_TOKENS = 5000;
const DEFAULT_BUDGET_MS = 22_000;

export function haikuFirst(aic: AicChatFn = aicChat, backup: ChatFn = sarvamChat): ChatFn {
  return async (task, messages, overrides = {}) => {
    const started = Date.now();
    const budget = overrides.budgetMs ?? DEFAULT_BUDGET_MS;
    const timeoutMs = Math.min(HAIKU_MAX_MS, budget - BACKUP_MS);
    let wasted = 0; // an unreadable reply is still billed
    if (timeoutMs >= 3000) {
      try {
        const r = await aic(AIC_MODELS.writer, messages as AicMessage[], { maxTokens: HAIKU_MAX_TOKENS, json: true, reasoningEffort: 'low', timeoutMs });
        if (ModelOutput.safeParse(extractJson(r.content)).success) return { ...r, usedFallback: false };
        wasted = r.costInr;
        console.warn('tutor card: Haiku reply was unreadable, using Sarvam');
      } catch (e) {
        // The message holds the model and the HTTP status only, never student text.
        console.error(`tutor card: Haiku failed, using Sarvam: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`);
      }
    }
    const second = await backup(task, messages, { ...overrides, budgetMs: budget - (Date.now() - started) });
    return { ...second, usedFallback: true, costInr: second.costInr + wasted };
  };
}
