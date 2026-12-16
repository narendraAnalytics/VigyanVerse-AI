-- Tests for migration exam-scan (Scan Exam Paper phase 1, scanexam-plan.md Task 1).
-- Runs on a database WITH the migration applied (or after it, in the same transaction). It creates fake students, fake
-- written questions for one Biology chapter, fake uploads and fake queue jobs, checks every rule, and ENDS WITH AN
-- ERROR ('ALL_TESTS_PASSED') so the whole transaction is always rolled back: nothing it creates is ever kept.
-- Any other error = a failed check. Fake students get explicit roll numbers (999xxx) so the real roll-number sequence
-- is never advanced (nextval is not rolled back).
-- Run BEFORE the push (owner's OK needed: it is a hosted command, even though it always rolls back):
--   (echo 'BEGIN;'; cat supabase/migrations/<ts>_exam-scan.sql tests/exam-scan.test.sql) > <scratch>/t.sql
--   npx supabase db query --remote --file <scratch>/t.sql --yes      -> must fail with exactly "ALL_TESTS_PASSED"
-- After the push: the same without the migration file.

DO $test$
DECLARE
  v_ch      uuid;
  s1        uuid := gen_random_uuid();   -- unlocked Biology + chapter, has credits
  s2        uuid := gen_random_uuid();   -- another student
  v_res     jsonb;
  v_att     uuid;
  v_att2    uuid;
  v_att3    uuid;
  v_dl      timestamptz;
  v_bal     integer;
  v_bal2    integer;
  v_n       integer;
  v_keys    text[];
  v_txt     text;
  i         integer;
  v_kinds   text[] := ARRAY['short2', 'short2', 'short3', 'short3', 'long5', 'case'];
  v_marks   integer[] := ARRAY[2, 2, 3, 3, 5, 4];
  v_pts     jsonb;
BEGIN
  -- ---------- setup (as the owner role) ----------
  SELECT c.id INTO v_ch FROM public.chapters c
  WHERE c.subject_code = 'biology' AND c.id IN (SELECT public.chapter_tests_ready()) ORDER BY c.number LIMIT 1;
  IF v_ch IS NULL THEN RAISE EXCEPTION 'setup: no assessed biology chapter'; END IF;
  IF NOT public.mock_bank_ready('biology') THEN RAISE EXCEPTION 'setup: biology bank not ready on this database'; END IF;
  IF public.mock_chapter_ready(v_ch) THEN RAISE NOTICE 'chapter already has a written mix'; END IF;
  -- deleted page photos must really be gone: no versioning, private, JPEG only
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'exam-scans' AND versioning_status = 'DISABLED' AND NOT public
                 AND allowed_mime_types = ARRAY['image/jpeg']) THEN
    RAISE EXCEPTION 'FAIL bucket: exam-scans must be private, JPEG only, versioning DISABLED';
  END IF;

  -- one chapter written-test mix in slot 1, versions 7..12 (slot 1 exists, so mock_bank_ready stays true)
  FOR i IN 1..6 LOOP
    SELECT jsonb_agg(jsonb_build_object('id', 'p' || k, 'point', 'Fake point ' || k, 'quote', 'q', 'page_start', 1,
                                        'page_end', 1, 'ref', 'x'))
    INTO v_pts FROM generate_series(1, v_marks[i]) k;
    INSERT INTO public.mock_items (subject_code, slot, version, chapter_id, kind, marks, stem, points, parts)
    VALUES ('biology', 1, 6 + i, v_ch, v_kinds[i], v_marks[i], 'Fake written question number ' || i || ' for the scan test?',
            CASE WHEN v_kinds[i] = 'case' THEN NULL ELSE v_pts END,
            CASE WHEN v_kinds[i] = 'case' THEN jsonb_build_array(
              jsonb_build_object('label', 'A', 'question', 'Part A?', 'marks', 2, 'points', '[{"id":"p1"},{"id":"p2"}]'::jsonb),
              jsonb_build_object('label', 'B', 'question', 'Part B?', 'marks', 2, 'points', '[{"id":"p1"},{"id":"p2"}]'::jsonb))
            ELSE NULL END);
  END LOOP;
  IF NOT public.mock_chapter_ready(v_ch) THEN RAISE EXCEPTION 'FAIL chapter ready: mix not seen'; END IF;

  INSERT INTO auth.users (id, email, aud, role) VALUES
    (s1, 'es-s1@example.invalid', 'authenticated', 'authenticated'),
    (s2, 'es-s2@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES (s1, 'student', 'T'), (s2, 'student', 'T');
  INSERT INTO public.students (profile_id, roll_no) VALUES (s1, 999001), (s2, 999002);
  INSERT INTO public.wallets (student_id, balance_paise) VALUES (s1, 100000), (s2, 100000);

  -- s1 has finished every Biology chapter (before check, all sections, after check): Biology + chapter tests open
  INSERT INTO public.class_entries (student_id, topic_id, rough_text, dots, best_dots, learned_at, learned_how)
  SELECT s1, k.id, 'x', 4, 4, now(), 'first'
  FROM public.class_key_points k JOIN public.chapters c ON c.id = k.chapter_id WHERE c.subject_code = 'biology';
  INSERT INTO public.chapter_gains (student_id, chapter_id, pre_status, pre_score, pre_max, pre_done_at,
                                    post_score, post_max, post_done_at)
  SELECT s1, c.id, 'done', 5, 10, now(), 7, 10, now()
  FROM public.chapters c WHERE c.subject_code = 'biology' AND c.id IN (SELECT public.chapter_tests_ready());

  -- ---------- typed unchanged ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.start_mock_paper('physics');
  IF v_res->>'status' <> 'locked' THEN RAISE EXCEPTION 'FAIL typed physics (locked) changed: %', v_res; END IF;

  -- ---------- bad arguments ----------
  BEGIN
    PERFORM public.start_mock_paper('chapter', 'typed', v_ch);
    RAISE EXCEPTION 'FAIL: typed chapter test accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.start_mock_paper('chapter', 'paper');
    RAISE EXCEPTION 'FAIL: chapter test without a chapter accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.start_mock_paper('biology', 'scan');
    RAISE EXCEPTION 'FAIL: bad mode accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- ---------- paper mode start ----------
  SELECT balance_paise INTO v_bal FROM public.wallets WHERE student_id = s1;
  v_res := public.start_mock_paper('biology', 'paper');
  IF v_res->>'status' <> 'started' OR v_res->'paper'->>'mode' <> 'paper' THEN RAISE EXCEPTION 'FAIL paper start: %', v_res; END IF;
  v_att := (v_res->'paper'->>'attempt_id')::uuid;
  IF v_bal - (SELECT balance_paise FROM public.wallets WHERE student_id = s1) <> 1000 THEN
    RAISE EXCEPTION 'FAIL paper fee: want 1000 paise charged';
  END IF;
  IF (SELECT mode FROM public.mock_attempts WHERE id = v_att) <> 'paper' THEN RAISE EXCEPTION 'FAIL paper mode column'; END IF;
  v_res := public.start_mock_paper('biology');
  IF v_res->>'status' <> 'resumed' OR (v_res->'paper'->>'attempt_id')::uuid <> v_att THEN RAISE EXCEPTION 'FAIL resume: %', v_res; END IF;
  v_res := public.start_mock_paper('chapter', 'paper', v_ch);
  IF v_res->>'status' <> 'other_open' THEN RAISE EXCEPTION 'FAIL other open: %', v_res; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mock_attempts WHERE id = v_att) THEN RAISE EXCEPTION 'FAIL: student cannot read own attempt'; END IF;

  -- students never read pages or the queue
  BEGIN
    PERFORM 1 FROM public.mock_scan_pages LIMIT 1;
    RAISE EXCEPTION 'FAIL: student read mock_scan_pages';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.exam_scan_read(1, 30);
    RAISE EXCEPTION 'FAIL: student read the queue';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.exam_scan_sweep();
    RAISE EXCEPTION 'FAIL: student ran the sweep';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- no upload while still writing
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('exam-scans', s1 || '/' || v_att || '/early.jpg', '{"size":1}');
    RAISE EXCEPTION 'FAIL: upload accepted while writing';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- ---------- hand in ----------
  v_res := public.scan_hand_in(v_att);
  SELECT started_at + make_interval(secs => limit_seconds) + interval '30 minutes' INTO v_dl FROM public.mock_attempts WHERE id = v_att;
  IF v_res->>'status' <> 'uploading' OR (v_res->>'upload_deadline')::timestamptz <> v_dl THEN RAISE EXCEPTION 'FAIL hand in: %', v_res; END IF;
  v_res := public.scan_hand_in(v_att);
  IF v_res->>'status' <> 'uploading' OR (v_res->>'upload_deadline')::timestamptz <> v_dl THEN RAISE EXCEPTION 'FAIL hand in twice: %', v_res; END IF;
  RESET ROLE;
  IF NOT public.chapter_test_open(s1) THEN RAISE EXCEPTION 'FAIL: closed book off while uploading'; END IF;
  SET LOCAL ROLE authenticated;
  v_res := public.start_mock_paper('physics');
  IF v_res->>'status' <> 'uploading' OR (v_res->'paper'->>'attempt_id')::uuid <> v_att THEN RAISE EXCEPTION 'FAIL start while uploading: %', v_res; END IF;

  -- ---------- extend ----------
  v_res := public.scan_extend(v_att);
  IF v_res->>'error' IS DISTINCT FROM 'too_early' THEN RAISE EXCEPTION 'FAIL extend early: %', v_res; END IF;
  RESET ROLE;
  UPDATE public.mock_attempts SET upload_deadline = now() + interval '4 minutes' WHERE id = v_att RETURNING upload_deadline INTO v_dl;
  SET LOCAL ROLE authenticated;
  v_res := public.scan_extend(v_att);
  IF (v_res->>'upload_deadline')::timestamptz IS DISTINCT FROM v_dl + interval '15 minutes' THEN RAISE EXCEPTION 'FAIL extend: %', v_res; END IF;
  RESET ROLE;
  UPDATE public.mock_attempts SET upload_deadline = now() + interval '4 minutes' WHERE id = v_att;
  SET LOCAL ROLE authenticated;
  v_res := public.scan_extend(v_att);
  IF v_res->>'error' IS DISTINCT FROM 'already_extended' THEN RAISE EXCEPTION 'FAIL extend twice: %', v_res; END IF;

  -- ---------- upload policy ----------
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('exam-scans', s2 || '/' || v_att || '/x.jpg', '{"size":1}');
    RAISE EXCEPTION 'FAIL: upload into another student''s folder';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('exam-scans', s1 || '/' || gen_random_uuid() || '/x.jpg', '{"size":1}');
    RAISE EXCEPTION 'FAIL: upload into an unknown attempt folder';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('exam-scans', s1 || '/' || v_att || '/deep/x.jpg', '{"size":1}');
    RAISE EXCEPTION 'FAIL: upload into a sub-folder';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOR i IN 1..3 LOOP
    INSERT INTO storage.objects (bucket_id, name, metadata, created_at)
    VALUES ('exam-scans', s1 || '/' || v_att || '/p' || i || '.jpg', '{"size":1000}', now() + make_interval(secs => i));
  END LOOP;
  SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id = 'exam-scans' AND name LIKE s1 || '/' || v_att || '/%';
  IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL: student sees % own pages, want 3', v_n; END IF;
  v_res := public.scan_uploads(v_att);
  IF jsonb_array_length(v_res) <> 3 OR v_res->0->>'key' <> s1 || '/' || v_att || '/p1.jpg' THEN RAISE EXCEPTION 'FAIL uploads list: %', v_res; END IF;

  -- s2 sees nothing of s1
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s2, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_n FROM storage.objects WHERE bucket_id = 'exam-scans';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: s2 sees % pages of s1', v_n; END IF;
  BEGIN
    PERFORM public.scan_uploads(v_att);
    RAISE EXCEPTION 'FAIL: s2 listed s1 uploads';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.scan_send(v_att, ARRAY[s1 || '/' || v_att || '/p1.jpg']);
    RAISE EXCEPTION 'FAIL: s2 sent s1 paper';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  -- s2: the chapter test is locked before the after-class check
  v_res := public.start_mock_paper('chapter', 'paper', v_ch);
  IF v_res->>'status' <> 'locked' THEN RAISE EXCEPTION 'FAIL chapter locked for s2: %', v_res; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);

  -- ---------- send ----------
  BEGIN
    PERFORM public.scan_send(v_att, ARRAY[s1 || '/' || v_att || '/p1.jpg', s1 || '/' || v_att || '/nope.jpg']);
    RAISE EXCEPTION 'FAIL: send with a missing page accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.scan_send(v_att, ARRAY[s1 || '/' || v_att || '/p1.jpg', s1 || '/' || v_att || '/p1.jpg']);
    RAISE EXCEPTION 'FAIL: send with a repeated page accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.scan_send(v_att, ARRAY[]::text[]);
    RAISE EXCEPTION 'FAIL: send with no pages accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  v_keys := ARRAY[s1 || '/' || v_att || '/p3.jpg', s1 || '/' || v_att || '/p1.jpg', s1 || '/' || v_att || '/p2.jpg'];
  v_res := public.scan_send(v_att, v_keys);
  IF v_res->>'status' <> 'reading' OR (v_res->>'pages')::int <> 3 THEN RAISE EXCEPTION 'FAIL send: %', v_res; END IF;
  v_res := public.scan_send(v_att, v_keys);
  IF v_res->>'status' <> 'reading' OR (v_res->>'pages')::int <> 3 THEN RAISE EXCEPTION 'FAIL send twice: %', v_res; END IF;
  -- the window is closed: no more uploads
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('exam-scans', s1 || '/' || v_att || '/late.jpg', '{"size":1}');
    RAISE EXCEPTION 'FAIL: upload accepted after send';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  v_res := public.start_mock_paper('physics');
  IF v_res->>'status' <> 'with_examiner' THEN RAISE EXCEPTION 'FAIL start while reading: %', v_res; END IF;
  v_res := public.mock_status();
  SELECT x INTO v_res FROM jsonb_array_elements(v_res->'attempts') x WHERE (x->>'id')::uuid = v_att;
  IF (v_res->>'pages_total')::int <> 3 OR (v_res->>'pages_read')::int <> 0 OR v_res->>'mode' <> 'paper' THEN
    RAISE EXCEPTION 'FAIL status pages: %', v_res;
  END IF;
  BEGIN
    PERFORM public.mock_review(v_att);
    RAISE EXCEPTION 'FAIL: review of a paper being read';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;

  SELECT count(*) INTO v_n FROM public.mock_scan_pages WHERE attempt_id = v_att;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL send twice: % page rows, want 3', v_n; END IF;
  IF (SELECT storage_key FROM public.mock_scan_pages WHERE attempt_id = v_att AND page_no = 1) <> v_keys[1] THEN
    RAISE EXCEPTION 'FAIL: page order not kept';
  END IF;
  SELECT count(*) INTO v_n FROM pgmq.q_exam_scan WHERE message->>'attempt' = v_att::text;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL send twice: % queue messages, want 3', v_n; END IF;

  -- ---------- the worker's queue wrappers ----------
  SET LOCAL ROLE service_role;
  v_res := public.exam_scan_read(20, 60);
  SELECT count(*) INTO v_n FROM jsonb_array_elements(v_res) m WHERE m->'message'->>'attempt' = v_att::text;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL worker read: %', v_res; END IF;
  SELECT (m->>'msg_id')::bigint INTO i FROM jsonb_array_elements(v_res) m WHERE m->'message'->>'attempt' = v_att::text LIMIT 1;
  IF NOT public.exam_scan_archive(i) THEN RAISE EXCEPTION 'FAIL worker archive'; END IF;
  IF public.exam_scan_send(jsonb_build_object('attempt', v_att, 'step', 'join'), 0) IS NULL THEN RAISE EXCEPTION 'FAIL worker send'; END IF;
  RESET ROLE;

  -- paper marked (the worker's job, simulated): a new paper may start
  UPDATE public.mock_attempts SET status = 'done', score = 20, max_score = 30 WHERE id = v_att;

  -- ---------- chapter written test ----------
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', s1, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT balance_paise INTO v_bal FROM public.wallets WHERE student_id = s1;
  v_res := public.start_mock_paper('chapter', 'paper', v_ch);
  IF v_res->>'status' <> 'started' THEN RAISE EXCEPTION 'FAIL chapter start: %', v_res; END IF;
  v_att2 := (v_res->'paper'->>'attempt_id')::uuid;
  SELECT sum((q->>'marks')::int), count(*) INTO v_n, i FROM jsonb_array_elements(v_res->'paper'->'questions') q;
  IF v_n <> 19 OR i <> 6 OR (v_res->'paper'->>'limit_seconds')::int <> 2100
     OR (v_res->'paper'->>'chapter_id')::uuid <> v_ch OR v_res->'paper'->'questions'->0->>'kind' <> 'short2'
     OR v_res->'paper'->'questions'->5->>'kind' <> 'case' THEN
    RAISE EXCEPTION 'FAIL chapter paper: % marks, % questions: %', v_n, i, v_res->'paper';
  END IF;
  SELECT balance_paise INTO v_bal2 FROM public.wallets WHERE student_id = s1;
  IF v_bal - v_bal2 <> 500 THEN RAISE EXCEPTION 'FAIL chapter fee: % paise, want 500', v_bal - v_bal2; END IF;
  v_res := public.mock_status();
  SELECT x INTO v_res FROM jsonb_array_elements(v_res->'chapter_tests') x WHERE (x->>'chapter_id')::uuid = v_ch;
  IF NOT (v_res->>'ready')::boolean OR NOT (v_res->>'unlocked')::boolean OR v_res->'last_attempt'->>'status' <> 'started' THEN
    RAISE EXCEPTION 'FAIL status chapter test: %', v_res;
  END IF;
  RESET ROLE;

  -- ---------- sweep: writing time + upload window over, never handed in, no pages -> expired, NO refund ----------
  UPDATE public.mock_attempts SET started_at = now() - make_interval(secs => limit_seconds) - interval '40 minutes' WHERE id = v_att2;
  SET LOCAL ROLE service_role;
  v_res := public.exam_scan_sweep();
  RESET ROLE;
  IF (SELECT status FROM public.mock_attempts WHERE id = v_att2) <> 'expired' THEN RAISE EXCEPTION 'FAIL sweep no pages: %', v_res; END IF;
  IF (SELECT balance_paise FROM public.wallets WHERE student_id = s1) <> v_bal2 THEN RAISE EXCEPTION 'FAIL: expired paper refunded'; END IF;

  -- ---------- sweep: window over with 2 pages -> sent in upload order ----------
  SET LOCAL ROLE authenticated;
  v_res := public.start_mock_paper('chapter', 'paper', v_ch);
  IF v_res->>'status' <> 'started' THEN RAISE EXCEPTION 'FAIL chapter restart: %', v_res; END IF;
  v_att3 := (v_res->'paper'->>'attempt_id')::uuid;
  PERFORM public.scan_hand_in(v_att3);
  INSERT INTO storage.objects (bucket_id, name, metadata, created_at) VALUES
    ('exam-scans', s1 || '/' || v_att3 || '/b.jpg', '{"size":1}', now()),
    ('exam-scans', s1 || '/' || v_att3 || '/a.jpg', '{"size":1}', now() + interval '1 second');
  RESET ROLE;
  UPDATE public.mock_attempts SET upload_deadline = now() - interval '3 minutes' WHERE id = v_att3;
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('exam-scans', s1 || '/' || v_att3 || '/late.jpg', '{"size":1}');
    RAISE EXCEPTION 'FAIL: upload accepted after the deadline';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  SET LOCAL ROLE service_role;
  v_res := public.exam_scan_sweep();
  RESET ROLE;
  IF (v_res->>'sent')::int < 1 OR (SELECT status FROM public.mock_attempts WHERE id = v_att3) <> 'reading' THEN
    RAISE EXCEPTION 'FAIL sweep with pages: %', v_res;
  END IF;
  SELECT string_agg(storage_key, ',' ORDER BY page_no) INTO v_txt FROM public.mock_scan_pages WHERE attempt_id = v_att3;
  IF v_txt <> s1 || '/' || v_att3 || '/b.jpg,' || s1 || '/' || v_att3 || '/a.jpg' THEN RAISE EXCEPTION 'FAIL sweep page order: %', v_txt; END IF;
  SELECT count(*) INTO v_n FROM pgmq.q_exam_scan WHERE message->>'attempt' = v_att3::text;
  IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL sweep: % queue messages, want 2', v_n; END IF;

  -- ---------- a failed paper: review shows only the reason ----------
  UPDATE public.mock_attempts SET status = 'failed', fail_reason = 'no_labels' WHERE id = v_att3;
  SET LOCAL ROLE authenticated;
  v_res := public.mock_review(v_att3);
  IF v_res->>'fail_reason' <> 'no_labels' OR jsonb_array_length(v_res->'questions') <> 0 THEN RAISE EXCEPTION 'FAIL failed review: %', v_res; END IF;
  v_res := public.mock_review(v_att);
  IF jsonb_array_length(v_res->'questions') <> 16 OR v_res->>'mode' <> 'paper' THEN RAISE EXCEPTION 'FAIL done review: %', v_res->>'mode'; END IF;
  RESET ROLE;
  IF public.chapter_test_open(s1) THEN RAISE EXCEPTION 'FAIL: closed book still on'; END IF;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
