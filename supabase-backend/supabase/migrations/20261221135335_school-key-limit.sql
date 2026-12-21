-- Answer keys for other schools (owner 2026-12-21): the school-key Edge Function may reserve its steps. Same body as in
-- 20261212144256_homework-check, two names added. No table: papers and keys are never stored.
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
  IF p_agent NOT IN ('document_request', 'voice_request', 'class_request', 'class_greet', 'library_request', 'homework_request', 'school_key_request') THEN
    RAISE EXCEPTION 'bad_agent' USING ERRCODE = 'P0001';
  END IF;
  IF p_function NOT IN ('document-process', 'document-ask', 'voice-transcribe', 'voice-speak', 'class-check', 'library-ask', 'homework-check', 'school-key') THEN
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
