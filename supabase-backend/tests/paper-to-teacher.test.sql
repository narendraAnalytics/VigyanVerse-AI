-- Tests for migration paper-to-teacher ("Send to my teacher"). Needs teacher-classes applied.
-- ENDS WITH 'ALL_TESTS_PASSED' so everything is rolled back; any other error = FAIL.
-- Run: (echo 'BEGIN;'; cat supabase/migrations/<ts>_paper-to-teacher.sql tests/paper-to-teacher.test.sql) > <scratch>/t.sql
--      npx supabase db query --remote --file <scratch>/t.sql --yes
DO $test$
DECLARE
  ad uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  s1 uuid; c1 uuid; att uuid; att2 uuid; i1 uuid; v_j jsonb; v_t timestamptz; v_code text;
BEGIN
  SELECT id INTO i1 FROM public.mock_items WHERE kind = 'short3' AND active ORDER BY id LIMIT 1;
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (ad, 'pt-ad@example.invalid', 'authenticated', 'authenticated'), (ta, 'pt-ta@example.invalid', 'authenticated', 'authenticated'),
    (sa, 'pt-sa@example.invalid', 'authenticated', 'authenticated'), (sb, 'pt-sb@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES
    (ad, 'admin', 'A'), (ta, 'student', 'Mrs Rao'), (sa, 'student', 'Meera'), (sb, 'student', 'Rohit');
  INSERT INTO public.students (profile_id, roll_no) VALUES (sa, 999401), (sb, 999402);
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, score, max_score, submitted_at)
  VALUES (sa, 'biology', 'done', jsonb_build_array(jsonb_build_object('n', 1, 'item', i1)), 3600, 2, 3, now()) RETURNING id INTO att;
  INSERT INTO public.mock_answers (attempt_id, item_id, part, answer_text, status, max_marks, marks_awarded, point_marks)
  VALUES (att, i1, '', 'Answer one', 'marked', 3, 2, '[]');
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, max_score)
  VALUES (sa, 'chemistry', 'marking', '[]', 3600, 25) RETURNING id INTO att2;

  SET LOCAL ROLE service_role;
  s1 := public.school_add('VigyanVerse', 'Online', 'India', 'admin@example.invalid', ad);
  PERFORM public.school_teacher_invited(ta, s1, 'Science', ad); PERFORM public.school_teacher_joined(ta);
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_class_create('10 B Science', '2026-27'); c1 := (v_j->>'id')::uuid; v_code := v_j->>'code';
  RESET ROLE;

  -- ---------- student: no class yet -> cannot send ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.my_paper_send(att);
  IF v_j->'teacher' <> 'null'::jsonb OR v_j->'sent' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL box before class %', v_j; END IF;
  BEGIN
    PERFORM public.paper_send(att);
    RAISE EXCEPTION 'FAIL: sent without a class';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  PERFORM public.class_join(v_code);
  BEGIN
    PERFORM public.paper_send(att2);
    RAISE EXCEPTION 'FAIL: sent a paper still being marked';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  v_j := public.paper_send(att);
  IF v_j->'sent'->>'teacher' <> 'Mrs Rao' OR v_j->'sent'->'done_at' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL send %', v_j; END IF;
  v_j := public.paper_send(att); -- second press: same send, no error
  IF v_j->'sent'->>'teacher' <> 'Mrs Rao' THEN RAISE EXCEPTION 'FAIL second send %', v_j; END IF;
  BEGIN
    PERFORM count(*) FROM public.paper_sends;
    RAISE EXCEPTION 'FAIL: student read paper_sends';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_paper_done(c1, att);
    RAISE EXCEPTION 'FAIL: student pressed done';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ---------- another student cannot send or see this paper ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.my_paper_send(att) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: other student read the send box'; END IF;
  BEGIN
    PERFORM public.paper_send(att);
    RAISE EXCEPTION 'FAIL: other student sent the paper';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ---------- teacher sees the send, changes a mark, presses done ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_student_results(c1, sa);
  IF (SELECT count(*) FROM jsonb_array_elements(v_j->'papers') p WHERE p->>'id' = att::text AND p->>'sent_at' IS NOT NULL) <> 1 THEN
    RAISE EXCEPTION 'FAIL results sent_at %', v_j->'papers';
  END IF;
  IF public.teacher_paper(c1, att)->'paper'->>'sent_at' IS NULL THEN RAISE EXCEPTION 'FAIL paper sent_at'; END IF;
  PERFORM public.teacher_mark_change(c1, att, i1, '', 3, 'Good');
  v_t := public.teacher_paper_done(c1, att);
  IF v_t IS NULL THEN RAISE EXCEPTION 'FAIL done'; END IF;
  RESET ROLE;

  -- ---------- student sees "checked" ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.my_paper_send(att);
  IF v_j->'sent'->>'done_at' IS NULL OR (v_j->>'changed')::int <> 1 OR (v_j->>'checked_score')::numeric <> 3 THEN
    RAISE EXCEPTION 'FAIL student checked view %', v_j;
  END IF;
  -- leaving hides it from the teacher at once
  PERFORM public.class_leave();
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.teacher_paper(c1, att);
    RAISE EXCEPTION 'FAIL: teacher read a paper after the student left';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
