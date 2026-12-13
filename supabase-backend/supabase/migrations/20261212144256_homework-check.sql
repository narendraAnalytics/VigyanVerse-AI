-- Check my homework (owner 2026-12-12; design + model bake-off: checkhand.txt). Function homework-check marks ONE
-- photographed homework answer (Claude Haiku 5.5 reads + judges, Muse Ember backup, code counts the marks).
--   1. price: homework_check FREE FOR NOW (owner 2026-12-12: price 0, a price is added later; was planned Rs 3), charged only after the photo is read and found to be science (unreadable, turned,
--      face, no question, not science = free). Measured AI cost Rs 0.10-0.30 a check (Ember second look up to ~Rs 0.6).
--   2. homework_checks: one row per check. The function writes it (admin client: 'working' -> a final status + the
--      report); the student can only READ and DELETE their own rows. The PHOTO IS NEVER STORED: the report holds the
--      transcript, marks and feedback text only.
--   3. reserve_ai_call: allow the marker 'homework_request' for 'homework-check' (3 / min, 30 / day in the code).

INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('homework_check', 0, 'Homework check: mark my answer', 25)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label;

CREATE TABLE public.homework_checks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id    uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'working' CHECK (status IN
                  ('working', 'done', 'unreadable', 'turn', 'face', 'no_question', 'declined', 'no_credits', 'failed')),
  marks_asked   numeric(3,1) CHECK (marks_asked IS NULL OR marks_asked BETWEEN 0.5 AND 10),
  subject       text CHECK (subject IS NULL OR subject IN ('physics', 'chemistry', 'biology')),
  teacher       text CHECK (teacher IS NULL OR teacher IN ('bindu', 'arjun', 'tulsi')),
  question      text CHECK (char_length(question) <= 600),
  total_marks   numeric(3,1),
  marks         numeric(3,1),
  in_book       text CHECK (in_book IS NULL OR in_book IN ('grounded', 'weak', 'none')),
  message       text CHECK (char_length(message) <= 600),
  detail        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(detail) <= 2048),
  report        jsonb CHECK (report IS NULL OR (jsonb_typeof(report) = 'object' AND pg_column_size(report) <= 65536)),
  balance_paise integer,
  price_paise   integer,
  created_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);
CREATE INDEX homework_checks_student_created_idx ON public.homework_checks (student_id, created_at DESC);

ALTER TABLE public.homework_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "homework_checks: read own" ON public.homework_checks
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
CREATE POLICY "homework_checks: delete own" ON public.homework_checks
  FOR DELETE TO authenticated USING (student_id = (SELECT auth.uid()));

REVOKE ALL ON public.homework_checks FROM anon, authenticated;
GRANT SELECT, DELETE ON public.homework_checks TO authenticated;
GRANT ALL ON public.homework_checks TO service_role;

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
  IF p_agent NOT IN ('document_request', 'voice_request', 'class_request', 'class_greet', 'library_request', 'homework_request') THEN
    RAISE EXCEPTION 'bad_agent' USING ERRCODE = 'P0001';
  END IF;
  IF p_function NOT IN ('document-process', 'document-ask', 'voice-transcribe', 'voice-speak', 'class-check', 'library-ask', 'homework-check') THEN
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
