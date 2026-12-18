-- Tests for migration teacher-auto-link (house class, papers go to the teacher by themselves, sharing switch).
-- Needs teacher-classes + paper-to-teacher applied. ENDS WITH 'ALL_TESTS_PASSED' so everything is rolled back.
-- Run: (echo 'BEGIN;'; cat supabase/migrations/<ts>_teacher-auto-link.sql tests/teacher-auto-link.test.sql) > <scratch>/t.sql
--      npx supabase db query --remote --file <scratch>/t.sql --yes
DO $test$
DECLARE
  ad uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  s1 uuid; c1 uuid; a1 uuid; a2 uuid; a3 uuid; a4 uuid; i1 uuid; v_j jsonb; v_n integer;
BEGIN
  -- ---------- the migration picked a house class and linked the live students ----------
  IF (SELECT count(*) FROM public.school_classes WHERE is_house) > 1 THEN RAISE EXCEPTION 'FAIL: two house classes'; END IF;
  IF EXISTS (SELECT 1 FROM public.school_classes WHERE is_house)
     AND EXISTS (SELECT 1 FROM public.students s JOIN public.profiles p ON p.id = s.profile_id
                 WHERE p.role = 'student' AND NOT EXISTS (SELECT 1 FROM public.class_members m WHERE m.student_id = s.profile_id)) THEN
    RAISE EXCEPTION 'FAIL: a student was not linked';
  END IF;

  -- ---------- our own house class for the rest of the test ----------
  SELECT id INTO i1 FROM public.mock_items WHERE kind = 'short3' AND active ORDER BY id LIMIT 1;
  INSERT INTO auth.users (id, email, aud, role) VALUES
    (ad, 'tal-ad@example.invalid', 'authenticated', 'authenticated'), (ta, 'tal-ta@example.invalid', 'authenticated', 'authenticated'),
    (sa, 'tal-sa@example.invalid', 'authenticated', 'authenticated'), (sb, 'tal-sb@example.invalid', 'authenticated', 'authenticated');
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
  BEGIN
    UPDATE public.school_classes SET is_house = true WHERE id <> c1 AND kind = 'accounts';
    IF FOUND THEN RAISE EXCEPTION 'FAIL: a second house class was allowed'; END IF;
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- ---------- a new student (bookplate) is linked at once ----------
  INSERT INTO public.students (profile_id, roll_no) VALUES (sa, 999501), (sb, 999502);
  IF (SELECT class_id FROM public.class_members WHERE student_id = sa) IS DISTINCT FROM c1 THEN RAISE EXCEPTION 'FAIL: new student not linked'; END IF;

  -- ---------- papers go to the teacher when marked; failed ones never ----------
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, max_score)
  VALUES (sa, 'biology', 'marking', jsonb_build_array(jsonb_build_object('n', 1, 'item', i1)), 3600, 3) RETURNING id INTO a1;
  INSERT INTO public.mock_answers (attempt_id, item_id, part, answer_text, status, max_marks, marks_awarded, point_marks)
  VALUES (a1, i1, '', 'Answer one', 'marked', 3, 2, '[]');
  IF EXISTS (SELECT 1 FROM public.paper_sends WHERE attempt_id = a1) THEN RAISE EXCEPTION 'FAIL: sent before marks'; END IF;
  UPDATE public.mock_attempts SET status = 'done', score = 2, submitted_at = now() WHERE id = a1;
  IF (SELECT class_id FROM public.paper_sends WHERE attempt_id = a1) IS DISTINCT FROM c1 THEN RAISE EXCEPTION 'FAIL: marked paper not sent'; END IF;
  UPDATE public.mock_attempts SET status = 'marking' WHERE id = a1; -- a re-mark: still one send
  UPDATE public.mock_attempts SET status = 'done' WHERE id = a1;
  IF (SELECT count(*) FROM public.paper_sends WHERE attempt_id = a1) <> 1 THEN RAISE EXCEPTION 'FAIL: sent twice'; END IF;
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, score, max_score, submitted_at)
  VALUES (sa, 'chemistry', 'done', '[]', 3600, 10, 25, now() - interval '9 days') RETURNING id INTO a2;
  IF NOT EXISTS (SELECT 1 FROM public.paper_sends WHERE attempt_id = a2) THEN RAISE EXCEPTION 'FAIL: done-at-once paper not sent'; END IF;
  UPDATE public.paper_sends SET sent_at = now() - interval '8 days' WHERE attempt_id = a2;
  INSERT INTO public.mock_attempts (student_id, paper, mode, status, items, limit_seconds, max_score, fail_reason)
  VALUES (sa, 'physics', 'paper', 'failed', '[]', 3600, 25, 'unreadable') RETURNING id INTO a3;
  IF EXISTS (SELECT 1 FROM public.paper_sends WHERE attempt_id = a3) THEN RAISE EXCEPTION 'FAIL: failed paper sent'; END IF;

  -- ---------- the student sees "under review" / "Marked by AI" ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.my_teacher_share();
  IF NOT (v_j->>'on')::boolean OR v_j->>'teacher' <> 'Mrs Rao' THEN RAISE EXCEPTION 'FAIL share box %', v_j; END IF;
  v_j := public.my_paper_send(a1);
  IF v_j->'sent'->>'teacher' <> 'Mrs Rao' OR (v_j->'sent'->>'expired')::boolean THEN RAISE EXCEPTION 'FAIL box a1 %', v_j; END IF;
  IF NOT (public.my_paper_send(a2)->'sent'->>'expired')::boolean THEN RAISE EXCEPTION 'FAIL: 8-day paper not expired'; END IF;
  v_j := public.my_paper_sends();
  IF jsonb_array_length(v_j) <> 2 THEN RAISE EXCEPTION 'FAIL sends list %', v_j; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_j) e WHERE e->'checked_score' <> 'null'::jsonb) THEN
    RAISE EXCEPTION 'FAIL: teacher total shown before done %', v_j;
  END IF;
  BEGIN
    PERFORM public.teacher_class_papers(c1);
    RAISE EXCEPTION 'FAIL: student read the class papers';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- another student sees none of it
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF jsonb_array_length(public.my_paper_sends()) <> 0 THEN RAISE EXCEPTION 'FAIL: other student saw sends'; END IF;
  IF public.my_paper_send(a1) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: other student read a box'; END IF;
  RESET ROLE;

  -- ---------- teacher: one call for Papers, waiting first (oldest first); change + done ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_class_papers(c1);
  IF jsonb_array_length(v_j) <> 3 THEN RAISE EXCEPTION 'FAIL papers count %', v_j; END IF;
  IF v_j->0->>'id' <> a2::text OR v_j->1->>'id' <> a1::text OR v_j->0->>'student_name' <> 'Meera' THEN RAISE EXCEPTION 'FAIL papers order %', v_j; END IF;
  IF NOT (public.teacher_classes()->0->>'is_house')::boolean THEN RAISE EXCEPTION 'FAIL: is_house missing'; END IF;
  PERFORM public.teacher_mark_change(c1, a1, i1, '', 3, 'Full marks: you named both parts.');
  PERFORM public.teacher_paper_done(c1, a1);
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM jsonb_array_elements(public.my_paper_sends()) e
  WHERE e->>'attempt' = a1::text AND (e->>'checked_score')::numeric = 3 AND (e->>'score')::numeric = 2 AND e->>'done_at' IS NOT NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: checked total not shown %', public.my_paper_sends(); END IF;

  -- ---------- sharing off: teacher sees nothing at once; new papers not sent; never re-linked by itself ----------
  v_j := public.teacher_share_set(false);
  IF (v_j->>'on')::boolean THEN RAISE EXCEPTION 'FAIL share off %', v_j; END IF;
  RESET ROLE;
  INSERT INTO public.mock_attempts (student_id, paper, status, items, limit_seconds, score, max_score, submitted_at)
  VALUES (sa, 'final', 'done', '[]', 3600, 40, 80, now()) RETURNING id INTO a4;
  IF EXISTS (SELECT 1 FROM public.paper_sends WHERE attempt_id = a4) THEN RAISE EXCEPTION 'FAIL: sent while sharing off'; END IF;
  PERFORM private.link_to_house(sa);
  IF EXISTS (SELECT 1 FROM public.class_members WHERE student_id = sa) THEN RAISE EXCEPTION 'FAIL: re-linked after opting out'; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF jsonb_array_length(public.teacher_class_papers(c1)) <> 0 THEN RAISE EXCEPTION 'FAIL: teacher still sees papers'; END IF;
  BEGIN
    PERFORM public.teacher_paper(c1, a1);
    RAISE EXCEPTION 'FAIL: teacher opened a paper after sharing off';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.teacher_share_set(true);
    RAISE EXCEPTION 'FAIL: teacher used the student switch';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- sharing on again: back in the house class
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_j := public.teacher_share_set(true);
  IF NOT (v_j->>'on')::boolean THEN RAISE EXCEPTION 'FAIL share on %', v_j; END IF;
  BEGIN
    PERFORM count(*) FROM public.class_optouts;
    RAISE EXCEPTION 'FAIL: student read class_optouts';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
