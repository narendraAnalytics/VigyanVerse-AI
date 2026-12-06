-- Knowledge Library (owner 2026-12-05; plan featurelib.txt at the repo root). Function library-ask answers one science
-- question as two book pages (NCERT part with code-made citations + "Know more"), written by Claude Haiku 5.5 on
-- AICredits (Sarvam 105B fallback). Questions that are not science, unsafe or upset are declined BEFORE any charge.
--   1. price: library_ask Rs 1 per answered question (owner can change the row; spoken questions also pay voice_input
--      in voice-transcribe, like the tutor).
--   2. library_questions: the student's own saved questions + answers (their "shelf"). Read / delete own; insert own
--      (the function inserts with the student's own client). Answers are text only: no audio, no images.
--   3. reserve_ai_call: allow the marker 'library_request' for 'library-ask' (rate limit 6 / min, 60 / day in the code).

INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('library_ask', 100, 'Knowledge Library: ask a question', 20)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label;

CREATE TABLE public.library_questions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.students(profile_id) ON DELETE CASCADE,
  question   text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 400),
  spoken     boolean NOT NULL DEFAULT false,
  in_book    text NOT NULL CHECK (in_book IN ('grounded', 'weak', 'none')),
  answer     jsonb NOT NULL CHECK (jsonb_typeof(answer) = 'object' AND pg_column_size(answer) <= 16384),
  writer     text CHECK (char_length(writer) <= 60),
  saved      boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX library_questions_student_created_idx ON public.library_questions (student_id, created_at DESC);

ALTER TABLE public.library_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "library_questions: read own" ON public.library_questions
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
CREATE POLICY "library_questions: insert own" ON public.library_questions
  FOR INSERT TO authenticated WITH CHECK (student_id = (SELECT auth.uid()));
-- "Save to my shelf" flips `saved` only (column grant below); nothing else of an answer can be changed by the student.
CREATE POLICY "library_questions: update own" ON public.library_questions
  FOR UPDATE TO authenticated USING (student_id = (SELECT auth.uid())) WITH CHECK (student_id = (SELECT auth.uid()));
CREATE POLICY "library_questions: delete own" ON public.library_questions
  FOR DELETE TO authenticated USING (student_id = (SELECT auth.uid()));

REVOKE ALL ON public.library_questions FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.library_questions TO authenticated;
GRANT UPDATE (saved) ON public.library_questions TO authenticated;
GRANT ALL ON public.library_questions TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_ai_call(
  p_agent          text,
  p_function       text,
  p_max_per_minute integer,
  p_max_per_day    integer,
  p_max_cost_inr   numeric
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_start  timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
  v_minute integer;
  v_day    integer;
  v_cost   numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;
  -- Only request-marker agents may be reserved (these rows hold no cost; the real calls are logged separately).
  IF p_agent NOT IN ('document_request', 'voice_request', 'class_request', 'class_greet', 'library_request') THEN
    RAISE EXCEPTION 'bad_agent' USING ERRCODE = 'P0001';
  END IF;
  IF p_function NOT IN ('document-process', 'document-ask', 'voice-transcribe', 'voice-speak', 'class-check', 'library-ask') THEN
    RAISE EXCEPTION 'bad_function' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('reserve_ai_call:' || v_uid::text, 0));
  SELECT
    count(*) FILTER (WHERE u.agent = p_agent AND u.created_at > now() - interval '1 minute'),
    count(*) FILTER (WHERE u.agent = p_agent AND u.created_at >= v_start),
    coalesce(sum(u.cost_inr) FILTER (WHERE u.created_at >= v_start), 0)
  INTO v_minute, v_day, v_cost
  FROM public.model_usage u
  WHERE u.user_id = v_uid
    AND u.created_at >= least(v_start, now() - interval '1 minute');
  IF v_minute >= p_max_per_minute THEN
    RETURN 'slow_down';
  END IF;
  IF v_day >= p_max_per_day OR v_cost >= p_max_cost_inr THEN
    RETURN 'daily_limit';
  END IF;
  INSERT INTO public.model_usage (user_id, function_slug, agent)
  VALUES (v_uid, p_function, p_agent);
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_ai_call(text, text, integer, integer, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_ai_call(text, text, integer, integer, numeric) TO authenticated, service_role;
