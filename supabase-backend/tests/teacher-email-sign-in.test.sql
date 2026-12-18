-- Tests for migration teacher-email-sign-in (Teacher ID -> platform inbox; the house class goes to a new teacher).
-- ENDS WITH 'ALL_TESTS_PASSED' so everything is rolled back.
-- Run: (echo 'BEGIN;'; cat supabase/migrations/<ts>_teacher-email-sign-in.sql tests/teacher-email-sign-in.test.sql) > <scratch>/t.sql
--      npx supabase db query --remote --file <scratch>/t.sql --yes
DO $test$
DECLARE
  ad uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); sa uuid := gen_random_uuid();
  fk uuid := gen_random_uuid(); s1 uuid; c1 uuid; v text;
BEGIN
  INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) VALUES
    (ad, 'tes-ad@example.invalid', 'authenticated', 'authenticated', '{}', '{}'),
    (ta, 'tes-ta@example.invalid', 'authenticated', 'authenticated', '{"teacher_id":"science-tes"}', '{}'),
    (tb, 'tes-tb@example.invalid', 'authenticated', 'authenticated', '{"teacher_id":"physics-tes"}', '{}'),
    (sa, 'tes-sa@example.invalid', 'authenticated', 'authenticated', '{}', '{}'),
    -- a student who wrote a Teacher ID into their own user_metadata: must never match
    (fk, 'tes-fk@example.invalid', 'authenticated', 'authenticated', '{}', '{"teacher_id":"chemistry-tes"}');
  INSERT INTO public.profiles (id, role, display_name) VALUES
    (ad, 'admin', 'A'), (ta, 'student', 'T A'), (tb, 'student', 'T B'), (sa, 'student', 'Meera'), (fk, 'student', 'F');
  SET LOCAL ROLE service_role;
  s1 := public.school_add('VigyanVerse Test', 'Online', 'India', 'admin@example.invalid', ad);
  PERFORM public.school_teacher_invited(ta, s1, 'Science', ad); PERFORM public.school_teacher_joined(ta);
  PERFORM public.school_teacher_invited(tb, s1, 'Physics', ad); PERFORM public.school_teacher_joined(tb);
  RESET ROLE;

  -- ---------- Teacher ID -> inbox (as the site's anon key) ----------
  SET LOCAL ROLE anon;
  v := public.teacher_sign_in_email('  Science-TES ');
  IF v IS DISTINCT FROM 'tes-ta@example.invalid' THEN RAISE EXCEPTION 'FAIL: teacher id not found (%)', v; END IF;
  IF public.teacher_sign_in_email('nobody-here') IS NOT NULL THEN RAISE EXCEPTION 'FAIL: unknown id matched'; END IF;
  IF public.teacher_sign_in_email('chemistry-tes') IS NOT NULL THEN RAISE EXCEPTION 'FAIL: user_metadata id matched'; END IF;
  RESET ROLE;
  UPDATE public.profiles SET role = 'student' WHERE id = tb; -- no longer a teacher
  SET LOCAL ROLE anon;
  IF public.teacher_sign_in_email('physics-tes') IS NOT NULL THEN RAISE EXCEPTION 'FAIL: non-teacher matched'; END IF;
  RESET ROLE;
  UPDATE public.profiles SET role = 'teacher' WHERE id = tb;

  -- ---------- the house class goes to a new teacher ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  c1 := (public.teacher_class_create('Test house', '2026-27')->>'id')::uuid;
  BEGIN
    PERFORM public.teacher_take_house_class(tb, ad);
    RAISE EXCEPTION 'FAIL: a teacher could call teacher_take_house_class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  UPDATE public.school_classes SET is_house = false WHERE is_house;
  UPDATE public.school_classes SET is_house = true, teacher_id = NULL WHERE id = c1; -- like a deleted teacher account
  INSERT INTO public.students (profile_id, roll_no) VALUES (sa, 999601); -- signs up while the class has no teacher
  IF EXISTS (SELECT 1 FROM public.class_members WHERE student_id = sa) THEN RAISE EXCEPTION 'FAIL: linked to a teacherless class'; END IF;
  SET LOCAL ROLE service_role;
  IF public.teacher_take_house_class(tb, ad) IS DISTINCT FROM c1 THEN RAISE EXCEPTION 'FAIL: wrong class returned'; END IF;
  RESET ROLE;
  IF (SELECT teacher_id FROM public.school_classes WHERE id = c1) IS DISTINCT FROM tb THEN RAISE EXCEPTION 'FAIL: class not moved'; END IF;
  IF (SELECT class_id FROM public.class_members WHERE student_id = sa) IS DISTINCT FROM c1 THEN RAISE EXCEPTION 'FAIL: student not linked after take'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.school_audit_log WHERE class_id = c1 AND action = 'class_moved') THEN RAISE EXCEPTION 'FAIL: no audit row'; END IF;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
