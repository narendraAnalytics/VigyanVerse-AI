-- Bindu's Class chapter lessons (owner 2026-12-02: an online school). The student picks a chapter; Bindu TEACHES it part
-- by part in book order: she teaches the part (recorded, free), asks for doubts, asks "what did you understand?", asks
-- two spoken questions (class_questions, no marks), and when it is not understood yet she re-teaches it with a new
-- everyday example and asks one more question. Her words are made ONCE offline (backend/scripts/make-class-lessons.ts):
-- a writer model, code checks (lessonLineProblem), a reviewer model of another family, then the owner reads them; they
-- are recorded once (explainers/class/l/<section>.mp3, class/r/<section>.mp3, class/ch/<n>-intro|recap.mp3).
--   class_key_points.lesson   the teaching (~60-90 s spoken), starts with a short link to the part before
--   class_key_points.reteach  "let me explain it another way", with a different everyday example
--   class_key_points.board    3-5 short chalk notes shown while she speaks (["More turns = stronger field", ...])
--   class_chapters            per chapter: intro (said at the start) and recap (said after the last part)
-- All of it is teaching text (no answers to hidden checks), so students may read it; key points / quotes stay server-only.
-- Paid turns in the new flow (owner 2026-12-02: pay per turn, voice first + "type instead"). Today's prices are kept
-- where they already fit: a spoken answer = voice_input Rs 0.50 + class_answer_voice Rs 0.50 = Rs 1; typed Rs 0.50; a doubt
-- by voice Rs 1 = voice_input Rs 0.50 + class_doubt Rs 0.50 (Bindu answers from this part only, in her voice); typed Rs 0.50. New: class_understood_voice Rs 1 = Bindu checks a SPOKEN "what I understood" and
-- speaks her feedback; with the speaking (class_dictate Rs 1) that is Rs 2. Typed "what I understood" = class_check_voice
-- Rs 1.50 (class_check Rs 1 when she is muted). AI cost of one part by voice ~Rs 1.1-1.3 (model_usage 2026-12-02).

ALTER TABLE public.class_key_points
  ADD COLUMN lesson text CHECK (lesson IS NULL OR char_length(lesson) BETWEEN 200 AND 1600),
  ADD COLUMN reteach text CHECK (reteach IS NULL OR char_length(reteach) BETWEEN 100 AND 1200),
  ADD COLUMN board jsonb CHECK (board IS NULL OR (jsonb_typeof(board) = 'array' AND jsonb_array_length(board) BETWEEN 1 AND 6));

GRANT SELECT (lesson, reteach, board) ON public.class_key_points TO authenticated;

CREATE TABLE public.class_chapters (
  chapter_id  uuid PRIMARY KEY REFERENCES public.chapters(id) ON DELETE CASCADE,
  intro       text NOT NULL CHECK (char_length(intro) BETWEEN 20 AND 500),
  recap       text NOT NULL CHECK (char_length(recap) BETWEEN 20 AND 600),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.class_chapters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_chapters: signed-in read" ON public.class_chapters
  FOR SELECT TO authenticated USING (true);

GRANT SELECT ON public.class_chapters TO authenticated;
GRANT ALL ON public.class_chapters TO service_role;

INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('class_understood_voice', 100, 'Bindu''s Class: check what you understood (spoken)', 15),
  ('class_doubt',             50, 'Bindu''s Class: ask Bindu a doubt', 16)
ON CONFLICT (task) DO NOTHING;

-- A part is LEARNED when its first two questions were answered right ('first'), or when the third question was answered
-- after Bindu's re-teach ('reteach'). Set only by class-check (action 'learned', checked from class_answers); it opens
-- the next part and gives the gold star. The table-level SELECT grant already covers these columns.
ALTER TABLE public.class_entries
  ADD COLUMN learned_at timestamptz,
  ADD COLUMN learned_how text CHECK (learned_how IN ('first', 'reteach')),
  ADD CONSTRAINT class_entries_learned_pair CHECK ((learned_at IS NULL) = (learned_how IS NULL));
