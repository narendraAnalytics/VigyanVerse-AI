// Central model registry. Changing a model, its API version or a price must be a
// one-line edit here, never a code change in an agent or edge function.
// Verify IDs/prices against https://docs.sarvam.ai/api/token-factory before release.

export type ModelTask =
  | 'router'
  | 'query_rewrite'
  | 'tutor'
  | 'socratic'
  | 'quiz'
  | 'validator'
  | 'math'
  | 'mistake'
  | 'advice'
  | 'docqa'
  | 'vision'
  | 'voice_dialogue'
  | 'class_check'
  | 'exam_mark'
  | 'class_keypoints'
  | 'class_lessons'
  | 'class_review'
  | 'chapter_tests'
  | 'chapter_tests_check'
  | 'library';

export interface ModelRoute {
  model: string;
  /** Sarvam API version the model is served on ('v2' = Token Factory, OpenAI-compatible). */
  api: 'v1' | 'v2';
  maxTokens: number;
  temperature: number;
  /** Ask the model for a JSON object response (structured agents). */
  json?: boolean;
  /**
   * Hybrid-reasoning models (sarvam-105b) think by default and the hidden reasoning
   * counts toward max_tokens: in the 2026-11-12 smoke test, 1000 reasoning tokens
   * took ~13 s and returned empty content. 'none' = answer directly (<1 s).
   * Only sent to the primary model, never to the fallback.
   */
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
  /** Tried once if the primary model errors or times out. */
  fallback?: string;
  /** Offline scripts only (never an Edge Function): timeoutMs applies to each model and is not capped at 22 s. */
  offline?: boolean;
  /**
   * Timeout for the PRIMARY model when a fallback exists, so a hung call still leaves time
   * for the fallback inside the 30 s Edge Function limit (tutor eval 2026-11-13: 2/36
   * sarvam-105b calls hung for the full 22 s).
   */
  timeoutMs?: number;
}

export const MODEL_ROUTES: Record<ModelTask, ModelRoute> = {
  // Router eval 2026-11-13 (44 cases + 28 Telugu retrieval, prompt v2, all pass the bar):
  // deepseek (reasoning off) p50 547 ms ₹0.0110/call; glm5.3-flash p50 926 ms ₹0.0113 (24
  // hidden reasoning tokens, cannot be turned off); gemma4 p50 271 ms but ₹0.0246;
  // sarvam-105b failed (empty Telugu keywords, invalid JSON). See backendplan.txt 3b.
  // 5 s primary timeout (p50 0.55 s) so a hung router call leaves the turn time for the answer.
  router: { model: 'deepseekv4.1-flash-1017', api: 'v2', maxTokens: 300, temperature: 0, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 5_000 },
  // Question (EN/TE) -> English textbook keywords for full-text retrieval. No model
  // fallback: on failure retrieval falls back to the question's own words (retrieval.ts).
  query_rewrite: { model: 'glm5.3-flash', api: 'v2', maxTokens: 200, temperature: 0, json: true },
  // JSON mode on: without it sarvam-105b answered 5/8 Telugu questions as plain prose (tutor
  // eval 2026-11-13). max_tokens is set per call by the agent (600 short / 1100 detail).
  tutor: { model: 'sarvam-105b', api: 'v2', maxTokens: 1200, temperature: 0.3, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 9_000 },
  // Same lessons as tutor: JSON mode (Telugu), 9 s primary timeout so the fallback fits in 30 s.
  // max_tokens set per call by the agent (500). Temperature 0.2 (was 0.4): eval 2026-11-14
  // results swung by several turns between identical runs. Timeout 6 s (was 9): replies are
  // ~120 tokens and the slowest normal call was ~1.6 s, but 4/43 calls hung in run 7 and the
  // 9 s wait + GLM put p95 at 10.3 s.
  socratic: { model: 'sarvam-105b', api: 'v2', maxTokens: 600, temperature: 0.2, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 6_000 },
  // Phase 4a (agents/quiz.ts): max_tokens set per call (300 + 280 per question, <= 5). No
  // fallback: a second generation cannot fit the 30 s limit; the function asks to try again.
  quiz: { model: 'deepseekv4.1-flash-1017', api: 'v2', maxTokens: 1800, temperature: 0.5, json: true, reasoningEffort: 'none' },
  // Correctness matters more than speed here, but reasoning at ~75 tokens/s cannot fit
  // the 30 s limit with a useful budget. Benchmark 'low' + 2000 tokens in Phase 4.
  validator: { model: 'sarvam-105b', api: 'v2', maxTokens: 800, temperature: 0, json: true, reasoningEffort: 'none' },
  // Program-aided (agents/math.ts): the model writes givens + a mathjs expression, code computes.
  // JSON mode; reasoning set by the 3f eval; 9 s then Sarvam so the fallback fits in 30 s.
  math: { model: 'deepseekv4.1-flash-1017', api: 'v2', maxTokens: 1000, temperature: 0, json: true, reasoningEffort: 'none', fallback: 'sarvam-105b', timeoutMs: 9_000 },
  // Bindu's Class (agents/class-check.ts): marks each NCERT key point of a student's explanation; code checks the
  // quotes and sets the dots. Same lessons as tutor/socratic: JSON, reasoning off, 9 s then GLM.
  class_check: { model: 'sarvam-105b', api: 'v2', maxTokens: 900, temperature: 0, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 9_000 },
  // Mock exams: BACKUP examiner (agents/exam-mark.ts; Claude Haiku 5.5 on AICredits marks first). Same prompt.
  exam_mark: { model: 'sarvam-105b', api: 'v2', maxTokens: 900, temperature: 0, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 9_000 },
  // Offline only (scripts/make-class-keypoints.ts): 2-5 key points + textbook quotes per NCERT section.
  class_keypoints: { model: 'sarvam-105b', api: 'v2', maxTokens: 1400, temperature: 0, json: true, reasoningEffort: 'none', timeoutMs: 40_000 },
  // Offline only (scripts/make-class-lessons.ts, owner 2026-12-02): Bindu's lessons (teach, re-teach, chalk notes) and
  // chapter intro / recap, checked by code and by a second model family (class_review) before the owner reads them.
  // Model contest 2026-12-02, Chapter 1 (10 parts, same prompts, GLM 5.3 reviewer): GLM 5.3 Flash 9 first try + 1 after a
  // rewrite, 0 rejected, Rs 6; DeepSeek V4.1 Flash 7 + 2, 1 rejected, Rs 10.6; Sarvam 105B 3 + 4, 3 rejected, Rs 15.4.
  // Bias check: Sarvam 105B (another family) re-reviewed GLM's 10 lessons: 10 pass. GLM Flash rejects reasoning 'none'.
  class_lessons: { model: 'glm5.3-flash', api: 'v2', maxTokens: 3500, temperature: 0.4, json: true, reasoningEffort: 'low', timeoutMs: 120_000, offline: true },
  class_review: { model: 'glm5.3', api: 'v2', maxTokens: 6000, temperature: 0, json: true, fallback: 'glm5.3-flash', timeoutMs: 150_000, offline: true },
  // Offline only (scripts/make-chapter-tests.ts, measured learning 2026-12-08): the chapter test QUESTION BANK, checked
  // by Sarvam 105B without the key (the 'validator' agent on this longer offline route). Writer contest on Ch 10: this
  // DeepSeek route 42/63 first-round questions passed the checker, Rs 2.7 per bank, but versions drifted in level;
  // Claude Haiku 5.5 on AICredits 61/70, Rs 4.4, better matched -> Haiku is the writer, this route the cheap backup.
  chapter_tests: { model: 'deepseekv4.1-flash-1017', api: 'v2', maxTokens: 9000, temperature: 0.5, json: true, reasoningEffort: 'none', timeoutMs: 240_000, offline: true },
  chapter_tests_check: { model: 'sarvam-105b', api: 'v2', maxTokens: 1400, temperature: 0, json: true, reasoningEffort: 'none', timeoutMs: 90_000, offline: true },
  mistake: { model: 'glm5.3-flash', api: 'v2', maxTokens: 400, temperature: 0, json: true },
  // Phase 5d (agents/advice.ts): GLM only WORDS the next-activity result in 1-2 sentences; code picks the
  // chapter and checks the words, and a fixed template is the fallback. No model fallback.
  advice: { model: 'glm5.3-flash', api: 'v2', maxTokens: 400, temperature: 0.3, json: true },
  // Phase 6c (agents/docqa.ts): answer ONLY from the student's uploaded text. Same lessons as tutor/socratic:
  // JSON mode, reasoning off, short primary timeout so the GLM fallback fits in 30 s.
  docqa: { model: 'sarvam-105b', api: 'v2', maxTokens: 500, temperature: 0.2, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 8_000 },
  // Phase 6b (agents/document.ts): one image per call, JSON mode.
  vision: { model: 'gemma4', api: 'v2', maxTokens: 1500, temperature: 0, json: true },
  // Knowledge Library FALLBACK writer (agents/library.ts, 2026-12-05): the main writer is Claude Haiku 5.5 on AICredits
  // (shared/aicredits.ts); this route is used only when that fails. Same JSON prompt; reasoning off; GLM after.
  library: { model: 'sarvam-105b', api: 'v2', maxTokens: 1400, temperature: 0.3, json: true, reasoningEffort: 'none', fallback: 'glm5.3-flash', timeoutMs: 9_000 },
  voice_dialogue: { model: 'sarvam-105b-conversations', api: 'v2', maxTokens: 400, temperature: 0.4 },
};

/**
 * INR per 1M tokens, excluding GST. Hidden reasoning tokens are billed as output.
 * Checked against docs.sarvam.ai/api/token-factory/models on 2026-11-13. Recheck before budgeting.
 */
export const MODEL_PRICING_INR: Record<string, { input: number; output: number }> = {
  'sarvam-105b': { input: 15, output: 60 },
  'sarvam-105b-conversations': { input: 15, output: 60 },
  'deepseekv4.1-flash-1017': { input: 14, output: 55 },
  gemma4: { input: 35, output: 90 },
  'glm5.3-flash': { input: 13.5, output: 45 },
  'glm5.3': { input: 126, output: 390 },
};

export function estimateCostInr(model: string, inputTokens: number, outputTokens: number): number {
  const price = MODEL_PRICING_INR[model];
  if (!price) return 0;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

// Embeddings: NOT IN USE YET (2026-11-12). Retrieval is keyword-first (query_rewrite +
// match_chunks_keyword). document_chunks.embedding is vector(768) to match Sarvam
// embeddinggemma-2, which needs provisioned access requested from Sarvam. Enabling it
// later = backfill embeddings + HNSW index + hybrid RPC; no table change.
export const EMBEDDING = {
  dimensions: 768,
  plannedModel: 'embeddinggemma-2',
} as const;
