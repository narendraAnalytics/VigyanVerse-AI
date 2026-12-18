-- Tests for migration teacher-classes (teacher view: students join with a code, teacher sees their results).
-- Needs schools-foundation applied. ENDS WITH 'ALL_TESTS_PASSED' so everything is rolled back; any other error = FAIL.
-- Run: (echo 'BEGIN;'; cat [supabase/migrations/<ts>_teacher-classes.sql] tests/teacher-classes.test.sql) > <scratch>/t.sql
--      npx supabase db query --remote --file <scratch>/t.sql --yes
DO $test$
DECLARE
  ad uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  s1 uuid; c1 uuid; att uuid; i1 uuid; i2 uuid; ch uuid;
  v_code text; v_code2 text; v_j jsonb; v_n integer; g uuid; k integer;
BEGIN
  SELECT id, chapter_id INTO i1, ch FROM public.mock_items WHERE kind = 'short3' AND active ORDER BY id LIMIT 1;
  SELECT id INTO i2 FROM public.mock_items WHERE kind = 'short2' AND active ORDER BY id LIMIT 1;
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (ad, 'tc-ad@example.invalid', 'authenticated', 'authenticated'), (ta, 'tc-ta@example.invalid', 'authenticated', 'authenticated'),
    (tb, 'tc-tb@example.invalid', 'authenticated', 'authenticated'), (sa, 'tc-sa@example.invalid', 'authenticated', 'authenticated'),
    (sb, 'tc-sb@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES
    (ad, 'admin', 'A'), (ta, 'student', 'Mrs Rao'), (tb, 'student', 'Mr B'), (sa, 'student', 'Meera'), (sb, 'student', 'Rohit');
  INSERT INTO public.students (profile_id, roll_no) VALUES (sa, 999301), (sb, 999302);
  -- one marked Biology paper for each student
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, score, max_score, submitted_at)
  VALUES (sa, 'biology', 'done', jsonb_build_array(jsonb_build_object('n', 1, 'item', i1), jsonb_build_object('n', 2, 'item', i2)),
          3600, 3, 5, now()) RETURNING id INTO att;
  INSERT INTO public.mock_answers (attempt_id, item_id, part, answer_text, status, max_marks, marks_awarded, point_marks)
  VALUES (att, i1, '', 'Answer one', 'marked', 3, 2, '[]'), (att, i2, '', 'Answer two', 'marked', 2, 1, '[]');

  SET LOCAL ROLE service_role;
  s1 := public.school_add('VigyanVerse', 'Online', 'India', 'admin@example.invalid', ad);
  PERFORM public.school_teacher_invited(ta, s1, 'Science', ad); PERFORM public.school_teacher_joined(ta);
  PERFORM public.school_teacher_invited(tb, s1, NULL, ad); PERFORM public.school_teacher_joined(tb);
  RESET ROLE;

  -- ---------- teacher makes a class ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_class_create('10 B Science', '2026-27');
  c1 := (v_j->>'id')::uuid; v_code := v_j->>'code';
  IF v_code !~ '^VV-[2-9A-HJ-NP-Z]{4}$' THEN RAISE EXCEPTION 'FAIL code shape %', v_code; END IF;
  IF jsonb_array_length(public.teacher_classes()) <> 1 THEN RAISE EXCEPTION 'FAIL teacher_classes'; END IF;
  BEGIN
    PERFORM public.class_join(v_code);
    RAISE EXCEPTION 'FAIL: a teacher joined a class as a student';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ---------- student joins ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.class_code_check('VV-2222') IS NOT NULL AND v_code <> 'VV-2222' THEN RAISE EXCEPTION 'FAIL wrong code found'; END IF;
  v_j := public.class_code_check(lower(v_code));
  IF v_j->>'teacher' <> 'Mrs Rao' OR v_j->>'name' <> '10 B Science' THEN RAISE EXCEPTION 'FAIL code check %', v_j; END IF;
  BEGIN
    PERFORM public.class_join('VV-0000');
    RAISE EXCEPTION 'FAIL: bad code joined';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  v_j := public.class_join(v_code);
  IF v_j->>'name' <> '10 B Science' OR public.my_teacher_class() IS NULL THEN RAISE EXCEPTION 'FAIL join %', v_j; END IF;
  BEGIN
    SELECT count(*) INTO v_n FROM public.class_members;
    RAISE EXCEPTION 'FAIL: student read class_members';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_class_overview(c1);
    RAISE EXCEPTION 'FAIL: student read the class page';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_mark_change(c1, att, i1, '', 3);
    RAISE EXCEPTION 'FAIL: student changed a mark';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ---------- teacher reads ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_class_overview(c1);
  IF (v_j->'class'->>'students')::int <> 1 OR jsonb_array_length(v_j->'students') <> 1
     OR v_j->'students'->0->>'name' <> 'Meera' OR (v_j->'students'->0->>'papers')::int <> 1
     OR jsonb_array_length(v_j->'weak_chapters') < 1 THEN RAISE EXCEPTION 'FAIL overview %', v_j; END IF;
  IF v_j::text LIKE '%@%' THEN RAISE EXCEPTION 'FAIL: overview leaks an email'; END IF;
  v_j := public.teacher_student_results(c1, sa);
  IF jsonb_array_length(v_j->'papers') <> 1 OR v_j::text LIKE '%@%' THEN RAISE EXCEPTION 'FAIL student results %', v_j; END IF;
  v_j := public.teacher_paper(c1, att);
  IF jsonb_array_length(v_j->'answers') <> 2 OR (v_j->'answers'->0->>'n')::int <> 1 OR v_j->'answers'->0->>'answer_text' <> 'Answer one'
     OR v_j::text LIKE '%@%' THEN RAISE EXCEPTION 'FAIL paper %', v_j; END IF;
  BEGIN
    PERFORM public.teacher_student_results(c1, sb);
    RAISE EXCEPTION 'FAIL: teacher read a student not in the class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- marks
  BEGIN
    PERFORM public.teacher_mark_change(c1, att, i1, '', 1.3);
    RAISE EXCEPTION 'FAIL: mark 1.3';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_mark_change(c1, att, i1, '', 4);
    RAISE EXCEPTION 'FAIL: mark above max';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.teacher_mark_change(c1, att, i1, '', 2.5, ' Label missing ');
  PERFORM public.teacher_mark_change(c1, att, i1, '', 3);
  v_j := public.teacher_student_results(c1, sa);
  IF (v_j->'papers'->0->>'checked_score')::numeric <> 4 THEN RAISE EXCEPTION 'FAIL checked score %', v_j; END IF;
  BEGIN
    INSERT INTO public.exam_mark_reviews (attempt_id, item_id, part, teacher_marks, teacher_id) VALUES (att, i2, '', 2, ta);
    RAISE EXCEPTION 'FAIL: teacher wrote a review directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  SELECT count(*) INTO v_n FROM public.exam_review_log WHERE attempt_id = att;
  IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL log lines %', v_n; END IF;
  IF (SELECT marks_awarded FROM public.mock_answers WHERE attempt_id = att AND item_id = i1) <> 2 THEN
    RAISE EXCEPTION 'FAIL: AI mark changed'; END IF;
  BEGIN
    UPDATE public.exam_review_log SET note = 'x' WHERE attempt_id = att;
    RAISE EXCEPTION 'FAIL: log line changed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- ---------- another teacher, same school ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', tb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.teacher_class_overview(c1);
    RAISE EXCEPTION 'FAIL: other teacher read the class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_paper(c1, att);
    RAISE EXCEPTION 'FAIL: other teacher read a paper';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_mark_change(c1, att, i1, '', 0);
    RAISE EXCEPTION 'FAIL: other teacher changed a mark';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ---------- students see own teacher marks only ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.exam_mark_reviews WHERE note = 'Label missing' OR teacher_marks = 3;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL student sees own teacher mark %', v_n; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.exam_mark_reviews;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL other student sees teacher marks'; END IF;
  RESET ROLE;

  -- ---------- new code, 60 limit ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_code2 := public.teacher_class_new_code(c1);
  RESET ROLE;
  FOR k IN 1..59 LOOP
    g := gen_random_uuid();
    INSERT INTO auth.users (id, email, aud, role) VALUES (g, 'tc-f' || k || '@example.invalid', 'authenticated', 'authenticated');
    INSERT INTO public.profiles (id, role, display_name) VALUES (g, 'student', 'F');
    INSERT INTO public.students (profile_id, roll_no) VALUES (g, 999400 + k);
    INSERT INTO public.class_members (student_id, class_id) VALUES (g, c1);
  END LOOP;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.class_code_check(v_code) IS NOT NULL AND v_code <> v_code2 THEN RAISE EXCEPTION 'FAIL old code still works'; END IF;
  IF (public.class_code_check(v_code2)->>'full')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL full flag'; END IF;
  BEGIN
    PERFORM public.class_join(v_code2);
    RAISE EXCEPTION 'FAIL: 61st student joined';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  RESET ROLE;

  -- ---------- leaving hides everything ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT public.class_leave() THEN RAISE EXCEPTION 'FAIL leave'; END IF;
  IF public.my_teacher_class() IS NOT NULL THEN RAISE EXCEPTION 'FAIL still in class after leave'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.teacher_paper(c1, att);
    RAISE EXCEPTION 'FAIL: teacher still reads a paper after the student left';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (public.teacher_class_overview(c1)->'class'->>'students')::int <> 59 THEN RAISE EXCEPTION 'FAIL count after leave'; END IF;
  RESET ROLE;

  -- ---------- removed teacher: code stops, pages close ----------
  SET LOCAL ROLE service_role;
  PERFORM public.school_teacher_remove(ta, ad);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.class_code_check(v_code2) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: removed teacher''s code still works'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.teacher_class_overview(c1);
    RAISE EXCEPTION 'FAIL: removed teacher read the class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- anon: nothing
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.class_code_check(v_code2);
    RAISE EXCEPTION 'FAIL: anon checked a code';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
