-- Bindu's Class step-by-step guiding (owner 2026-12-01: go through the topic one idea at a time, never stuck).
--   class_key_points.clues   [{ "id": "p1", "clue": "What do you see when a magnesium ribbon burns in air?" }]: ONE guiding
--                            question per key point, made once offline (backend/scripts/make-class-clues.ts) and checked so
--                            it never states the point. Bindu asks these one by one.
--   Column grants: students may read the topic list and the CLUES, but no longer the key points / quotes themselves
--   (the answers stay on the server; class-check and the step action read them with the admin client).

ALTER TABLE public.class_key_points
  ADD COLUMN clues jsonb CHECK (clues IS NULL OR jsonb_typeof(clues) = 'array');

REVOKE SELECT ON public.class_key_points FROM authenticated;
GRANT SELECT (id, chapter_id, section_no, title, sort, clues) ON public.class_key_points TO authenticated;
