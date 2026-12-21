-- Rolled-back check of migration 20261221135335_school-key-limit. Run (owner OK):
--   (echo 'BEGIN;'; cat supabase/migrations/20261221135335_school-key-limit.sql tests/school-key-limit.test.sql) > <scratch>/t.sql
--   npx supabase db query --remote --file <scratch>/t.sql --yes
-- Ends with RAISE EXCEPTION 'ALL_TESTS_PASSED', so nothing is ever kept; any other error = a failed check.
DO $$
DECLARE v_teacher uuid; r text;
BEGIN
  SELECT id INTO v_teacher FROM public.profiles WHERE role = 'teacher' LIMIT 1;
  IF v_teacher IS NULL THEN RAISE EXCEPTION 'no teacher account to test with'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_teacher, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.current_user_role() <> 'teacher' THEN RAISE EXCEPTION 'teacher role not seen'; END IF;
  r := public.reserve_ai_call('school_key_request', 'school-key', 2, 100, 1000);
  IF r <> 'ok' THEN RAISE EXCEPTION 'first step: %', r; END IF;
  r := public.reserve_ai_call('school_key_request', 'school-key', 2, 100, 1000);
  IF r <> 'ok' THEN RAISE EXCEPTION 'second step: %', r; END IF;
  r := public.reserve_ai_call('school_key_request', 'school-key', 2, 100, 1000);
  IF r <> 'slow_down' THEN RAISE EXCEPTION 'minute limit: %', r; END IF;
  -- a teacher account can write the cost log, and the daily cost limit adds it up
  INSERT INTO public.model_usage (function_slug, agent, model, input_tokens, output_tokens, cost_inr, latency_ms, used_fallback)
  VALUES ('school-key', 'school_key_read', 'm', 1, 1, 60, 1, false);
  r := public.reserve_ai_call('school_key_request', 'school-key', 100, 100, 60);
  IF r <> 'daily_limit' THEN RAISE EXCEPTION 'cost limit: %', r; END IF;
  -- the older agents still pass, unknown ones still fail
  r := public.reserve_ai_call('homework_request', 'homework-check', 100, 1000, 100000);
  IF r <> 'ok' THEN RAISE EXCEPTION 'homework: %', r; END IF;
  BEGIN
    PERFORM public.reserve_ai_call('nope', 'school-key', 1, 1, 1);
    RAISE EXCEPTION 'unknown agent accepted';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'bad_agent' THEN RAISE; END IF;
  END;
  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END $$;
