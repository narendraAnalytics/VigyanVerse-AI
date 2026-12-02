-- Bindu's Class (owner 2026-12-01): students EXPLAIN an NCERT topic in their own words ("rough copy"); Bindu, the
-- teacher, marks every key point as explained / check this / missing and guides with one hint; code sets the dots
-- (0-4). At 4 dots the explanation becomes the "fair copy" with a gold star.
--
--   class_key_points  one row per NCERT numbered section (= topic): 2-5 key points, each with a textbook QUOTE that
--                     code verified against the chunk text, and the chunk's printed pages. Made ONCE by an offline
--                     admin script (backend/scripts/make-class-keypoints.ts). Students: read only.
--   class_entries     one row per student per topic: rough / fair copy, dots, per-point status. Written only by the
--                     class-check Edge Function (admin client, after the student-scoped checks). Students: read +
--                     delete their own rows.
--   class_attempts    numbers only (never text): confidence before checking, dots after. Honest totals for the
--                     owner / funders without any student's words.
--   task_prices       class_check Rs 1 (text), class_check_voice Rs 1.50 (Bindu speaks the feedback), class_dictate
--                     Rs 1 (per <= 30 s clip). Typing is free.
--   class_profit()    admin-only totals: credits used per task vs AI cost per function (service_role only).

CREATE TABLE public.class_key_points (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id  uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  section_no  text NOT NULL CHECK (section_no ~ '^[0-9]{1,2}(\.[0-9]{1,2}){1,3}$'),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 160),
  sort        integer NOT NULL DEFAULT 0,
  -- [{ "id": "p1", "point": "...", "quote": "...", "page_start": 175, "page_end": 175 }]
  points      jsonb NOT NULL CHECK (jsonb_typeof(points) = 'array' AND jsonb_array_length(points) BETWEEN 2 AND 5),
  model       text CHECK (char_length(model) <= 60),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chapter_id, section_no)
);
CREATE INDEX class_key_points_chapter_idx ON public.class_key_points (chapter_id, sort);

ALTER TABLE public.class_key_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_key_points: signed-in read" ON public.class_key_points
  FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.class_key_points FROM anon, authenticated;
GRANT SELECT ON public.class_key_points TO authenticated;

CREATE TABLE public.class_entries (
  student_id  uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  topic_id    uuid NOT NULL REFERENCES public.class_key_points(id) ON DELETE CASCADE,
  rough_text  text NOT NULL CHECK (char_length(rough_text) BETWEEN 1 AND 1500),
  fair_text   text CHECK (char_length(fair_text) BETWEEN 1 AND 1500),
  dots        smallint NOT NULL CHECK (dots BETWEEN 0 AND 4),
  best_dots   smallint NOT NULL CHECK (best_dots BETWEEN 0 AND 4),
  -- [{ "id": "p1", "status": "explained" | "wrong" | "missing", "fails": 0 }]
  statuses    jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(statuses) = 'array'),
  attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  starred_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, topic_id),
  CHECK (best_dots >= dots),
  CHECK ((starred_at IS NULL) = (fair_text IS NULL))
);
CREATE INDEX class_entries_topic_idx ON public.class_entries (topic_id);

ALTER TABLE public.class_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_entries: read own" ON public.class_entries
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
CREATE POLICY "class_entries: delete own" ON public.class_entries
  FOR DELETE TO authenticated USING (student_id = (SELECT auth.uid()));
REVOKE ALL ON public.class_entries FROM anon, authenticated;
GRANT SELECT, DELETE ON public.class_entries TO authenticated;

CREATE TABLE public.class_attempts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id  uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  topic_id    uuid NOT NULL REFERENCES public.class_key_points(id) ON DELETE CASCADE,
  confidence  smallint CHECK (confidence BETWEEN 1 AND 4),
  dots        smallint NOT NULL CHECK (dots BETWEEN 0 AND 4),
  points      smallint NOT NULL CHECK (points BETWEEN 2 AND 5),
  explained   smallint NOT NULL CHECK (explained BETWEEN 0 AND 5),
  wrong       smallint NOT NULL CHECK (wrong BETWEEN 0 AND 5),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX class_attempts_student_idx ON public.class_attempts (student_id, created_at DESC);
CREATE INDEX class_attempts_topic_idx ON public.class_attempts (topic_id);

ALTER TABLE public.class_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_attempts: read own" ON public.class_attempts
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
REVOKE ALL ON public.class_attempts FROM anon, authenticated;
GRANT SELECT ON public.class_attempts TO authenticated;

-- Hosted project has no auto-grants for new objects (backend/CLAUDE.md): the Edge Functions' admin client needs these.
GRANT ALL ON public.class_key_points, public.class_entries, public.class_attempts TO service_role;
GRANT USAGE ON SEQUENCE public.class_attempts_id_seq TO service_role;

INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('class_check',       100, 'Bindu''s Class: check an explanation', 10),
  ('class_check_voice', 150, 'Bindu''s Class: check, with Bindu''s voice', 11),
  ('class_dictate',     100, 'Bindu''s Class: speak an explanation (30 s)', 12)
ON CONFLICT (task) DO NOTHING;

-- Owner / funder totals (no student ids, no text). Credits used = charges minus refunds, per task. AI cost = model_usage
-- per function. Cash collected = top-ups. GST and Razorpay fees are NOT deducted here.
CREATE FUNCTION public.class_profit(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'from', p_from, 'to', p_to,
    'topups_paise', (SELECT coalesce(sum(delta_paise), 0) FROM public.wallet_ledger
                      WHERE kind = 'topup' AND created_at >= p_from AND created_at < p_to),
    'credits_used_by_task', (
      SELECT coalesce(jsonb_object_agg(task, used), '{}'::jsonb) FROM (
        SELECT c.task, sum(-c.delta_paise) - coalesce(sum(r.refunded), 0) AS used
        FROM public.wallet_ledger c
        LEFT JOIN LATERAL (
          SELECT sum(rf.delta_paise) AS refunded FROM public.wallet_ledger rf
          WHERE rf.kind = 'refund' AND rf.ref = c.id::text
        ) r ON true
        WHERE c.kind = 'charge' AND c.created_at >= p_from AND c.created_at < p_to
        GROUP BY c.task
      ) t),
    'ai_cost_inr_by_function', (
      SELECT coalesce(jsonb_object_agg(function_slug, cost), '{}'::jsonb) FROM (
        SELECT function_slug, round(sum(cost_inr), 4) AS cost FROM public.model_usage
        WHERE created_at >= p_from AND created_at < p_to GROUP BY function_slug
      ) m),
    'class_attempts', (SELECT count(*) FROM public.class_attempts WHERE created_at >= p_from AND created_at < p_to),
    'class_avg_first_dots', (
      SELECT round(avg(dots), 2) FROM (
        SELECT DISTINCT ON (student_id, topic_id) dots FROM public.class_attempts
        WHERE created_at >= p_from AND created_at < p_to ORDER BY student_id, topic_id, created_at
      ) f),
    'class_avg_best_dots', (
      SELECT round(avg(best), 2) FROM (
        SELECT max(dots) AS best FROM public.class_attempts
        WHERE created_at >= p_from AND created_at < p_to GROUP BY student_id, topic_id
      ) b)
  );
$$;
REVOKE ALL ON FUNCTION public.class_profit(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.class_profit(timestamptz, timestamptz) TO service_role;
