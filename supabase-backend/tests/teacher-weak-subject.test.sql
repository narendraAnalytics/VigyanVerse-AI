-- Tests for migration teacher-weak-subject: weak_chapters lists EVERY chapter the class answered (not only 5) and each
-- carries its subject. ENDS WITH 'ALL_TESTS_PASSED' so everything is rolled back; any other error = FAIL.
-- Run: (echo 'BEGIN;'; cat supabase/migrations/<ts>_teacher-weak-subject.sql tests/teacher-weak-subject.test.sql) > <scratch>/t.sql
--      npx supabase db query --remote --file <scratch>/t.sql --yes
DO $test$
DECLARE
  ad uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); sa uuid := gen_random_uuid();
  s1 uuid; c1 uuid; a1 uuid; v_j jsonb; v_n int; r record;
BEGIN
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (ad, 'tws-ad@example.invalid', 'authenticated', 'authenticated'), (ta, 'tws-ta@example.invalid', 'authenticated', 'authenticated'),
    (sa, 'tws-sa@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES (ad, 'admin', 'A'), (ta, 'student', 'Mrs Rao'), (sa, 'student', 'Meera');
  SET LOCAL ROLE service_role;
  s1 := public.school_add('VigyanVerse Test', 'Online', 'India', 'admin@example.invalid', ad);
  PERFORM public.school_teacher_invited(ta, s1, 'Science', ad); PERFORM public.school_teacher_joined(ta);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  c1 := (public.teacher_class_create('Test house', '2026-27')->>'id')::uuid;
  RESET ROLE;
  UPDATE public.school_classes SET is_house = false WHERE is_house;
  UPDATE public.school_classes SET is_house = true WHERE id = c1;
  INSERT INTO public.students (profile_id, roll_no) VALUES (sa, 999701);

  -- one answer in each of 7 different chapters (1 of 3 marks each = 33%)
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, score, max_score, submitted_at)
  VALUES (sa, 'final', 'done', '[]', 3600, 7, 21, now()) RETURNING id INTO a1;
  FOR r IN (SELECT DISTINCT ON (chapter_id) id, chapter_id FROM public.mock_items WHERE kind = 'short3' AND active
            ORDER BY chapter_id, id LIMIT 7) LOOP
    INSERT INTO public.mock_answers (attempt_id, item_id, part, answer_text, status, max_marks, marks_awarded, point_marks)
    VALUES (a1, r.id, '', 'Answer', 'marked', 3, 1, '[]');
  END LOOP;
  SELECT count(DISTINCT i.chapter_id) INTO v_n FROM public.mock_answers ma JOIN public.mock_items i ON i.id = ma.item_id WHERE ma.attempt_id = a1;
  IF v_n < 6 THEN RAISE EXCEPTION 'SETUP: only % chapters have short3 items', v_n; END IF;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_class_overview(c1)->'weak_chapters';
  IF jsonb_array_length(v_j) <> v_n THEN RAISE EXCEPTION 'FAIL: % chapters answered, % listed', v_n, jsonb_array_length(v_j); END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_j) e WHERE e->>'subject' NOT IN ('physics', 'chemistry', 'biology')
                                                         OR (e->>'pct')::int <> 33 OR (e->>'students')::int <> 1) THEN
    RAISE EXCEPTION 'FAIL subject / pct %', v_j;
  END IF;
  -- the teacher raises one answer from 1 to 2.5: latest keeps the AI's 7 and gives checked_score 8.5
  PERFORM public.teacher_mark_change(c1, a1, r.id, '', 2.5, NULL);
  SELECT e->'latest' INTO v_j FROM jsonb_array_elements(public.teacher_class_overview(c1)->'students') e WHERE e->>'id' = sa::text;
  IF (v_j->>'score')::numeric <> 7 OR (v_j->>'checked_score')::numeric <> 8.5 THEN RAISE EXCEPTION 'FAIL latest %', v_j; END IF;
  RESET ROLE;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
