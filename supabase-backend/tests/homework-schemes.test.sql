-- Rolled-back test for 20261219081738_homework-schemes (run inside BEGIN; ends with ALL_TESTS_PASSED = nothing kept).
DO $$
DECLARE k text := repeat('a', 64); n int; u uuid; u2 uuid;
BEGIN
  SELECT id INTO u FROM auth.users ORDER BY created_at LIMIT 1;
  SELECT id INTO u2 FROM auth.users ORDER BY created_at DESC LIMIT 1;
  INSERT INTO public.homework_schemes (student_id, question_key, total_marks, scheme) VALUES (u, k, 3, '[{"id":"p1","marks":1,"text":"x"}]');
  -- first good scheme kept: a second insert does nothing
  INSERT INTO public.homework_schemes (student_id, question_key, total_marks, scheme) VALUES (u, k, 5, '[{"id":"p9","marks":5,"text":"y"}]') ON CONFLICT (student_id, question_key) DO NOTHING;
  -- another student with the same question keeps their own row (never shared)
  IF u2 <> u THEN INSERT INTO public.homework_schemes VALUES (u2, k, 5, '[{"id":"p1","marks":5,"text":"z"}]'); END IF;
  SELECT count(*) INTO n FROM public.homework_schemes WHERE student_id = u AND question_key = k AND total_marks = 3;
  IF n <> 1 THEN RAISE EXCEPTION 'first scheme not kept'; END IF;
  -- bad key / bad marks / empty scheme are refused
  BEGIN INSERT INTO public.homework_schemes VALUES (u, 'not-a-hash', 3, '[{"id":"p1"}]'); RAISE EXCEPTION 'bad key accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.homework_schemes VALUES (u, repeat('b', 64), 0, '[{"id":"p1"}]'); RAISE EXCEPTION 'zero marks accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.homework_schemes VALUES (u, repeat('c', 64), 3, '[]'); RAISE EXCEPTION 'empty scheme accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  -- students and visitors have no access
  IF has_table_privilege('authenticated', 'public.homework_schemes', 'SELECT') OR has_table_privilege('anon', 'public.homework_schemes', 'SELECT')
    OR has_table_privilege('authenticated', 'public.homework_schemes', 'INSERT') THEN RAISE EXCEPTION 'client access'; END IF;
  IF NOT has_table_privilege('service_role', 'public.homework_schemes', 'INSERT') THEN RAISE EXCEPTION 'service_role cannot insert'; END IF;
  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END $$;
