-- Tests for migrations measured-learning + measured-learning-bank (feature 1, build steps 1-2).
-- Runs on a database WITH the migration applied (or after it, in the same transaction). It creates fake students,
-- a fake question bank (10 slots x 3 versions) and fake scores, checks every rule, and ENDS WITH AN ERROR ('ALL_TESTS_PASSED') so the whole
-- transaction is always rolled back: nothing it creates is ever kept. Any other error = a failed check.
-- Run BEFORE the push (owner's OK needed: it is a hosted command, even though it always rolls back):
--   (echo 'BEGIN;'; cat supabase/migrations/<ts>_measured-learning.sql tests/measured-learning.test.sql) > <scratch>/t.sql
--   npx supabase db query --remote --file <scratch>/t.sql --yes      -> must fail with exactly "ALL_TESTS_PASSED"
-- After the push: the same without the migration file.

DO $test$
DECLARE
  v_ch        uuid;
  v_sections  integer;
  v_q         uuid;
  v_admin     uuid := gen_random_uuid();
  s1          uuid := gen_random_uuid();   -- full path: pre -> class -> post -> practice post
  s2          uuid := gen_random_uuid();   -- skips the pre-test
  s3          uuid := gen_random_uuid();   -- already learned a section
  v_ids       uuid[] := '{}';
  v_res       jsonb;
  v_pre       uuid;
  v_post      uuid;
  v_post2     uuid;
  v_txt       text;
  v_n         integer;
  v_ok        boolean;
  g           public.chapter_gains%ROWTYPE;
  i           integer;
  m           uuid;
BEGIN
  -- ---------- setup (as the owner role) ----------
  SELECT k.chapter_id, count(*) INTO v_ch, v_sections FROM public.class_key_points k
  GROUP BY k.chapter_id ORDER BY count(*) LIMIT 1;
  IF v_ch IS NULL THEN RAISE EXCEPTION 'setup: no class sections'; END IF;
  -- Every chapter has a real saved bank since 2026-12-08: set it aside for the fake one (the test always rolls back,
  -- so the real rows come back untouched).
  DELETE FROM public.chapter_test_items WHERE chapter_id = v_ch;

  FOR i IN 1..30 LOOP
    INSERT INTO public.questions (chapter_id, type, language, stem, options, source_chunk_ids, purpose)
    VALUES (v_ch, 'mcq', 'en', 'Fake test question number ' || i || ' for the measured-learning test?',
            '["a","b","c","d"]'::jsonb, ARRAY[gen_random_uuid()], 'chapter_test')
    RETURNING id INTO v_q;
    INSERT INTO public.question_keys (question_id, answer_index, answer) VALUES (v_q, 0, 'a');
    INSERT INTO public.chapter_test_items (chapter_id, slot, version, question_id, section_no, style, difficulty, objective)
    VALUES (v_ch, ((i - 1) % 10) + 1, ((i - 1) / 10) + 1, v_q, '1.1', 'recall', 1, 'The student can name a fake fact.');
  END LOOP;

  INSERT INTO auth.users (id, email, aud, role) VALUES
    (v_admin, 'ml-admin@example.invalid', 'authenticated', 'authenticated'),
    (s1, 'ml-s1@example.invalid', 'authenticated', 'authenticated'),
    (s2, 'ml-s2@example.invalid', 'authenticated', 'authenticated'),
    (s3, 'ml-s3@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES
    (v_admin, 'admin', 'T'), (s1, 'student', 'T'), (s2, 'student', 'T'), (s3, 'student', 'T');
  INSERT INTO public.students (profile_id) VALUES (s1), (s2), (s3);

  IF NOT v_ch IN (SELECT public.chapter_tests_ready()) THEN RAISE EXCEPTION 'FAIL ready: chapter not listed'; END IF;
  -- a slot with only one active version blocks the chapter (a pre and an unseen post are needed)
  UPDATE public.chapter_test_items SET active = false WHERE chapter_id = v_ch AND slot = 1 AND version > 1;
  IF v_ch IN (SELECT public.chapter_tests_ready()) THEN RAISE EXCEPTION 'FAIL ready: one version per slot must not be ready'; END IF;
  UPDATE public.chapter_test_items SET active = true WHERE chapter_id = v_ch AND slot = 1;

  -- ---------- s1: start the pre-test ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  BEGIN
    INSERT INTO public.assessments (student_id, kind, chapter_id) VALUES (s1, 'chapter_pre', v_ch);
    RAISE EXCEPTION 'FAIL: student created a chapter_pre assessment';
  EXCEPTION WHEN insufficient_privilege THEN NULL;   -- RLS refuses (42501)
  END;

  v_res := public.start_chapter_test(v_ch, 'chapter_post');
  IF v_res->>'status' <> 'not_ready' THEN RAISE EXCEPTION 'FAIL post before class: %', v_res; END IF;

  v_res := public.start_chapter_test(v_ch, 'chapter_pre');
  IF v_res->>'status' <> 'started' OR (v_res->>'questions')::int <> 10 THEN RAISE EXCEPTION 'FAIL pre start: %', v_res; END IF;
  v_pre := (v_res->>'assessment_id')::uuid;
  v_res := public.start_chapter_test(v_ch, 'chapter_pre');
  IF v_res->>'status' <> 'resumed' OR (v_res->>'assessment_id')::uuid <> v_pre THEN RAISE EXCEPTION 'FAIL pre resume: %', v_res; END IF;

  -- the student sees the 10 questions of their test, not the keys
  SELECT count(*) INTO v_n FROM public.questions q
  JOIN public.assessment_questions aq ON aq.question_id = q.id WHERE aq.assessment_id = v_pre;
  IF v_n <> 10 THEN RAISE EXCEPTION 'FAIL: student reads % pre questions, want 10', v_n; END IF;
  BEGIN
    PERFORM 1 FROM public.question_keys LIMIT 1;
    RAISE EXCEPTION 'FAIL: student read question_keys';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- cannot add questions to the test, answer it directly, or delete it
  BEGIN
    PERFORM 1 FROM public.chapter_test_items LIMIT 1;
    RAISE EXCEPTION 'FAIL: student read chapter_test_items';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT aq.question_id INTO v_q FROM public.assessment_questions aq WHERE aq.assessment_id = v_pre LIMIT 1;
  BEGIN
    INSERT INTO public.student_answers (assessment_id, question_id, student_id, selected_index) VALUES (v_pre, v_q, s1, 0);
    RAISE EXCEPTION 'FAIL: student answered the test directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  DELETE FROM public.assessments WHERE id = v_pre;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: student deleted the pre-test'; END IF;

  -- cannot pull a test question into a practice quiz
  INSERT INTO public.assessments (student_id, kind, chapter_id) VALUES (s1, 'practice', v_ch) RETURNING id INTO m;
  BEGIN
    INSERT INTO public.assessment_questions (assessment_id, question_id, position) VALUES (m, v_q, 1);
    RAISE EXCEPTION 'FAIL: test question linked into a practice quiz';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM public.note_active_day();
  RESET ROLE;

  IF NOT EXISTS (SELECT 1 FROM public.student_active_days WHERE student_id = s1) THEN
    RAISE EXCEPTION 'FAIL: no active day for s1';
  END IF;
  IF NOT public.chapter_test_open(s1) THEN RAISE EXCEPTION 'FAIL: closed-book flag off during the test'; END IF;

  -- ---------- server marks the pre-test: 3 of 10 ----------
  SELECT jsonb_agg(jsonb_build_object('question_id', aq.question_id, 'selected_index', CASE WHEN aq.position <= 3 THEN 0 ELSE 1 END,
                                      'is_correct', aq.position <= 3, 'marks_awarded', CASE WHEN aq.position <= 3 THEN 1 ELSE 0 END))
  INTO v_res FROM public.assessment_questions aq WHERE aq.assessment_id = v_pre;
  PERFORM public.finalize_assessment(v_pre, s1, v_res);
  SELECT * INTO g FROM public.chapter_gains WHERE student_id = s1 AND chapter_id = v_ch;
  IF g.pre_status <> 'done' OR g.pre_score <> 3 OR g.pre_max <> 10 THEN RAISE EXCEPTION 'FAIL pre record: % %/%', g.pre_status, g.pre_score, g.pre_max; END IF;
  IF public.chapter_test_open(s1) THEN RAISE EXCEPTION 'FAIL: closed-book flag still on'; END IF;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.evaluation_results;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: student reads % per-question test results', v_n; END IF;
  -- 2026-12-09 (migration pre-check-review): the pre-test's answers open right after it is handed in.
  v_res := public.quiz_review(v_pre);
  IF jsonb_array_length(v_res->'questions') <> 10 THEN RAISE EXCEPTION 'FAIL pre review: % questions', jsonb_array_length(v_res->'questions'); END IF;
  IF (v_res->'questions'->0->>'correct_index') IS NULL AND (v_res->'questions'->0->>'correct_answer') IS NULL THEN
    RAISE EXCEPTION 'FAIL pre review: no answer key';
  END IF;
  v_res := public.start_chapter_test(v_ch, 'chapter_pre');
  IF v_res->>'status' <> 'pre_closed' THEN RAISE EXCEPTION 'FAIL second pre: %', v_res; END IF;
  RESET ROLE;

  -- ---------- s1 learns every section, then the post-test (other form): 8 of 10 ----------
  INSERT INTO public.class_entries (student_id, topic_id, rough_text, dots, best_dots, learned_at, learned_how)
  SELECT s1, k.id, 'x', 4, 4, now(), 'first' FROM public.class_key_points k WHERE k.chapter_id = v_ch;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.start_chapter_test(v_ch, 'chapter_post');
  IF v_res->>'status' <> 'started' THEN RAISE EXCEPTION 'FAIL post start: %', v_res; END IF;
  v_post := (v_res->>'assessment_id')::uuid;
  RESET ROLE;

  -- one version per slot (positions 1-10 = slots 1-10)
  IF (SELECT count(DISTINCT i.slot) FROM public.assessment_questions aq JOIN public.chapter_test_items i ON i.question_id = aq.question_id
      WHERE aq.assessment_id = v_post AND i.slot = aq.position) <> 10 THEN
    RAISE EXCEPTION 'FAIL: post is not one version per slot';
  END IF;
  IF EXISTS (SELECT 1 FROM public.assessment_questions a1 JOIN public.assessment_questions a2 ON a1.question_id = a2.question_id
             WHERE a1.assessment_id = v_pre AND a2.assessment_id = v_post) THEN
    RAISE EXCEPTION 'FAIL: a question is in both tests';
  END IF;

  SELECT jsonb_agg(jsonb_build_object('question_id', aq.question_id, 'selected_index', CASE WHEN aq.position <= 8 THEN 0 ELSE 1 END,
                                      'is_correct', aq.position <= 8, 'marks_awarded', CASE WHEN aq.position <= 8 THEN 1 ELSE 0 END))
  INTO v_res FROM public.assessment_questions aq WHERE aq.assessment_id = v_post;
  PERFORM public.finalize_assessment(v_post, s1, v_res);
  UPDATE public.assessments SET overtime = false WHERE id = v_post;   -- what answer-evaluate does next
  SELECT * INTO g FROM public.chapter_gains WHERE student_id = s1 AND chapter_id = v_ch;
  IF g.post_score <> 8 OR g.post_assessment <> v_post OR g.post_overtime IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL post record: % % %', g.post_score, g.post_assessment, g.post_overtime;
  END IF;

  -- review of the pre-test opens now
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.quiz_review(v_pre);
  IF jsonb_array_length(v_res->'questions') <> 10 OR v_res->'questions'->0->>'correct_answer' IS NULL THEN
    RAISE EXCEPTION 'FAIL pre review after post: %', v_res;
  END IF;
  -- practice post-test: allowed, does not change the gain
  v_res := public.start_chapter_test(v_ch, 'chapter_post');
  IF v_res->>'status' <> 'started' THEN RAISE EXCEPTION 'FAIL practice post: %', v_res; END IF;
  v_post2 := (v_res->>'assessment_id')::uuid;
  RESET ROLE;
  -- the practice retake gets the third, still unseen version of every slot
  IF EXISTS (SELECT 1 FROM public.assessment_questions a2 JOIN public.assessment_questions a1 ON a1.question_id = a2.question_id
             WHERE a2.assessment_id = v_post2 AND a1.assessment_id IN (v_pre, v_post)) THEN
    RAISE EXCEPTION 'FAIL: the practice retake repeats a seen question';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('question_id', aq.question_id, 'selected_index', 0, 'is_correct', true, 'marks_awarded', 1))
  INTO v_res FROM public.assessment_questions aq WHERE aq.assessment_id = v_post2;
  PERFORM public.finalize_assessment(v_post2, s1, v_res);
  SELECT * INTO g FROM public.chapter_gains WHERE student_id = s1 AND chapter_id = v_ch;
  IF g.post_score <> 8 THEN RAISE EXCEPTION 'FAIL: a practice post changed the gain to %', g.post_score; END IF;

  -- overtime on the counted post flows into the gain row
  UPDATE public.assessments SET overtime = true WHERE id = v_post;
  IF NOT (SELECT post_overtime FROM public.chapter_gains WHERE student_id = s1 AND chapter_id = v_ch) THEN
    RAISE EXCEPTION 'FAIL: overtime not recorded';
  END IF;
  UPDATE public.assessments SET overtime = false WHERE id = v_post;

  -- ---------- s2 skips; s3 already learned a section ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s2, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.skip_chapter_pretest(v_ch) <> 'skipped' THEN RAISE EXCEPTION 'FAIL skip'; END IF;
  v_res := public.start_chapter_test(v_ch, 'chapter_pre');
  IF v_res->>'status' <> 'pre_closed' THEN RAISE EXCEPTION 'FAIL pre after skip: %', v_res; END IF;
  RESET ROLE;

  INSERT INTO public.class_entries (student_id, topic_id, rough_text, dots, best_dots, learned_at, learned_how)
  SELECT s3, k.id, 'x', 4, 4, now(), 'first' FROM public.class_key_points k WHERE k.chapter_id = v_ch LIMIT 1;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s3, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.start_chapter_test(v_ch, 'chapter_pre');
  IF v_res->>'status' <> 'class_started' THEN RAISE EXCEPTION 'FAIL pre after a learned section: %', v_res; END IF;
  -- founder metrics: not for students
  BEGIN
    PERFORM public.founder_metrics();
    RAISE EXCEPTION 'FAIL: a student read founder_metrics';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ---------- metrics: s1 (3 -> 8) + 9 fake matched students (3 -> 7) + 1 ceiling (9 -> 10) ----------
  FOR i IN 1..10 LOOP
    m := gen_random_uuid();
    v_ids := v_ids || m;
    INSERT INTO auth.users (id, email, aud, role) VALUES (m, 'ml-m' || i || '@example.invalid', 'authenticated', 'authenticated');
    INSERT INTO public.profiles (id, role, display_name) VALUES (m, 'student', 'T');
    INSERT INTO public.students (profile_id) VALUES (m);
    INSERT INTO public.chapter_gains (student_id, chapter_id, pre_status, pre_score, pre_max, pre_done_at,
                                      post_score, post_max, post_done_at)
    VALUES (m, v_ch, 'done', CASE WHEN i = 10 THEN 9 ELSE 3 END, 10, now(), CASE WHEN i = 10 THEN 10 ELSE 7 END, 10, now());
  END LOOP;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.founder_metrics(now() - interval '1 day', now() + interval '1 minute');
  RESET ROLE;
  SELECT c INTO v_res FROM jsonb_array_elements(v_res->'learning'->'chapters') c WHERE (c->>'chapter_id')::uuid = v_ch;
  -- 10 matched below the ceiling: avg pre 30%, avg post (8*10 + 9*70... ) = (80 + 9*70) / 10 = 71%, gain 41, g = 41/70 = 0.59
  IF v_res->>'status' <> 'ok' OR (v_res->>'n')::int <> 10 OR (v_res->>'n_ceiling')::int <> 1
     OR (v_res->>'pre_pct')::numeric <> 30.0 OR (v_res->>'post_pct')::numeric <> 71.0
     OR (v_res->>'gain_pts')::numeric <> 41.0 OR (v_res->>'normalized_gain')::numeric <> 0.59
     OR (v_res->>'improved_pct')::numeric <> 100 THEN
    RAISE EXCEPTION 'FAIL metrics chapter: %', v_res;
  END IF;

  -- excluded accounts drop out: exclude one -> 9 matched -> hidden
  INSERT INTO public.metrics_excluded_profiles (profile_id, reason) VALUES (v_ids[1], 'owner_test');
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.founder_metrics(now() - interval '1 day', now() + interval '1 minute');
  RESET ROLE;
  IF (v_res->'learning'->'overall'->>'status') <> 'n<10' THEN RAISE EXCEPTION 'FAIL overall not hidden: %', v_res->'learning'->'overall'; END IF;
  SELECT c INTO v_res FROM jsonb_array_elements(v_res->'learning'->'chapters') c WHERE (c->>'chapter_id')::uuid = v_ch;
  IF v_res->>'status' <> 'n<10' OR v_res->>'pre_pct' IS NOT NULL OR v_res->>'n' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL small cell not hidden: %', v_res;
  END IF;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
