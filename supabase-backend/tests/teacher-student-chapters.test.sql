-- Tests for migration teacher-student-chapters. Needs teacher-classes, paper-to-teacher and teacher-auto-link applied.
-- ENDS WITH 'ALL_TESTS_PASSED' so everything is rolled back; any other error = FAIL.
-- Run: (echo 'BEGIN;'; cat supabase/migrations/<ts>_teacher-student-chapters.sql tests/teacher-student-chapters.test.sql) > <scratch>/t.sql
--      npx supabase db query --remote --file <scratch>/t.sql --yes
DO $test$
DECLARE
  ad uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  s1 uuid; c1 uuid; a1 uuid; i1 uuid; ch1 uuid; v_j jsonb; v_ch jsonb;
BEGIN
  SELECT id, chapter_id INTO i1, ch1 FROM public.mock_items WHERE kind = 'short3' AND active ORDER BY id LIMIT 1;
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (ad, 'tsc-ad@example.invalid', 'authenticated', 'authenticated'), (ta, 'tsc-ta@example.invalid', 'authenticated', 'authenticated'),
    (sa, 'tsc-sa@example.invalid', 'authenticated', 'authenticated'), (sb, 'tsc-sb@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES
    (ad, 'admin', 'A'), (ta, 'student', 'Mrs Rao'), (sa, 'student', 'Meera'), (sb, 'student', 'Rohit');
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
  INSERT INTO public.students (profile_id, roll_no) VALUES (sa, 999601), (sb, 999602);

  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, score, max_score, submitted_at)
  VALUES (sa, 'biology', 'done', jsonb_build_array(jsonb_build_object('n', 1, 'item', i1)), 3600, 1, 3, now()) RETURNING id INTO a1;
  INSERT INTO public.mock_answers (attempt_id, item_id, part, answer_text, status, max_marks, marks_awarded, point_marks)
  VALUES (a1, i1, '', 'Answer one', 'marked', 3, 1, '[]');

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT e INTO v_ch FROM jsonb_array_elements(public.teacher_class_overview(c1)->'students') e WHERE e->>'id' = sa::text;
  IF (v_ch->'weak_detail'->>'pct')::int <> 33 OR v_ch->'weak_detail'->>'subject' IS NULL OR v_ch->'weak_detail'->>'number' IS NULL THEN RAISE EXCEPTION 'FAIL weak_detail %', v_ch; END IF;
  v_j := public.teacher_student_chapters(c1, sa);
  IF v_j->'student'->>'name' <> 'Meera' OR jsonb_array_length(v_j->'chapters') <> 13 THEN RAISE EXCEPTION 'FAIL chapters %', v_j; END IF;
  SELECT e INTO v_ch FROM jsonb_array_elements(v_j->'chapters') e WHERE e->>'id' = ch1::text;
  IF (v_ch->'exam'->>'got')::numeric <> 1 OR (v_ch->'exam'->>'max')::numeric <> 3 OR (v_ch->'exam'->>'papers')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL exam %', v_ch;
  END IF;
  PERFORM public.teacher_mark_change(c1, a1, i1, '', 2.5, NULL);
  SELECT e INTO v_ch FROM jsonb_array_elements(public.teacher_student_chapters(c1, sa)->'chapters') e WHERE e->>'id' = ch1::text;
  IF (v_ch->'exam'->>'got')::numeric <> 2.5 THEN RAISE EXCEPTION 'FAIL teacher mark not counted %', v_ch; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.teacher_student_chapters(c1, sb)->'chapters') e WHERE e->'exam' <> 'null'::jsonb) THEN
    RAISE EXCEPTION 'FAIL: Rohit has exam scores';
  END IF;
  SELECT e INTO v_ch FROM jsonb_array_elements(public.teacher_class_overview(c1)->'students') e WHERE e->>'id' = sa::text;
  IF v_ch->'wrote' <> '["biology"]'::jsonb THEN RAISE EXCEPTION 'FAIL wrote %', v_ch; END IF;
  RESET ROLE;

  -- a student cannot use it; sharing off hides the student at once
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.teacher_student_chapters(c1, sa);
    RAISE EXCEPTION 'FAIL: student read the teacher step';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.teacher_share_set(false);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.teacher_student_chapters(c1, sa);
    RAISE EXCEPTION 'FAIL: teacher read a student who stopped sharing';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
