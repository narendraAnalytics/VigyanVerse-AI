-- Tests for migration schools-foundation (forschools.txt Task 1: school tables, RLS, grants, guarded steps).
-- Runs on a database WITH the migration applied (or after it, in the same transaction). Creates fake schools, teachers,
-- a student, an admin, a class of 60, a test, booklets, AI marks and report links, checks every rule as every kind of
-- caller, and ENDS WITH AN ERROR ('ALL_TESTS_PASSED') so the whole transaction is always rolled back: nothing it
-- creates is ever kept. Any other error = a failed check.
-- Callers: ta (teacher, school 1), tc (another teacher, SAME school), tb (teacher, school 2), td (invited, never
-- joined), nt (invited, had no profile), st (student account), ad (admin = the owner), anon, service_role (worker).
-- Run BEFORE the push (owner's OK needed: it is a hosted command, even though it always rolls back):
--   (echo 'BEGIN;'; cat supabase/migrations/<ts>_schools-foundation.sql tests/schools-foundation.test.sql) > <scratch>/t.sql
--   npx supabase db query --remote --file <scratch>/t.sql --yes      -> must fail with exactly "ALL_TESTS_PASSED"
-- After the push: the same without the migration file.

DO $test$
DECLARE
  ta uuid := gen_random_uuid();  tb uuid := gen_random_uuid();  tc uuid := gen_random_uuid();
  td uuid := gen_random_uuid();  nt uuid := gen_random_uuid();  st uuid := gen_random_uuid();
  ad uuid := gen_random_uuid();
  s1 uuid;  s2 uuid;  c1 uuid;  c1b uuid;  t1 uuid;  b1 uuid;  b2 uuid;
  i1 uuid;  i2 uuid;  i3 uuid;
  tok text;  tok2 text;  tok3 text;  tok4 text;  lk uuid;
  v_n integer;  v_x numeric;  v_j jsonb;  v_id uuid;  v_t text;  v_d date;
  tbl text;
  all_tables text[] := ARRAY['schools', 'school_teachers', 'school_audit_log', 'school_classes', 'class_students',
                             'class_tests', 'booklets', 'booklet_pages', 'booklet_answers', 'mark_changes', 'report_links'];
BEGIN
  -- ================= setup (owner role) =================
  SELECT id INTO i1 FROM public.mock_items WHERE kind = 'short3' AND active ORDER BY id LIMIT 1;
  SELECT id INTO i2 FROM public.mock_items WHERE kind = 'short2' AND active ORDER BY id LIMIT 1;
  SELECT id INTO i3 FROM public.mock_items WHERE kind = 'short2' AND active AND id <> i2 ORDER BY id LIMIT 1;
  IF i1 IS NULL OR i2 IS NULL OR i3 IS NULL THEN RAISE EXCEPTION 'setup: need 1 short3 + 2 short2 mock items'; END IF;

  INSERT INTO auth.users (id, email, aud, role) VALUES
    (ta, 'sf-ta@example.invalid', 'authenticated', 'authenticated'), (tb, 'sf-tb@example.invalid', 'authenticated', 'authenticated'),
    (tc, 'sf-tc@example.invalid', 'authenticated', 'authenticated'), (td, 'sf-td@example.invalid', 'authenticated', 'authenticated'),
    (nt, 'sf-nt@example.invalid', 'authenticated', 'authenticated'), (st, 'sf-st@example.invalid', 'authenticated', 'authenticated'),
    (ad, 'sf-ad@example.invalid', 'authenticated', 'authenticated');
  INSERT INTO public.profiles (id, role, display_name) VALUES
    (ta, 'student', 'T'), (tb, 'student', 'T'), (tc, 'student', 'T'), (td, 'student', 'T'), (st, 'student', 'S'), (ad, 'admin', 'A');
  INSERT INTO public.students (profile_id, roll_no) VALUES (st, 999201);

  -- ================= server steps (service_role) =================
  RESET ROLE; SET LOCAL ROLE service_role;
  s1 := public.school_add('Test School One', 'Town', 'State', 'One@Example.invalid', ad);
  s2 := public.school_add('Test School Two', 'Town', 'State', 'two@example.invalid', ad);
  PERFORM public.school_teacher_invited(ta, s1, 'Science', ad);
  PERFORM public.school_teacher_invited(tc, s1, NULL, ad);
  PERFORM public.school_teacher_invited(tb, s2, NULL, ad);
  PERFORM public.school_teacher_invited(td, s1, NULL, ad);
  PERFORM public.school_teacher_invited(nt, s1, NULL, ad);
  BEGIN
    PERFORM public.school_teacher_invited(st, s1, NULL, ad);
    RAISE EXCEPTION 'FAIL: a student account was made a teacher';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.school_teacher_invited(ad, s1, NULL, ad);
    RAISE EXCEPTION 'FAIL: the admin was made a teacher';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF NOT public.school_teacher_joined(ta) OR NOT public.school_teacher_joined(tb) OR NOT public.school_teacher_joined(tc)
     OR NOT public.school_teacher_joined(nt) THEN RAISE EXCEPTION 'FAIL: joined'; END IF;
  IF public.school_teacher_joined(ta) THEN RAISE EXCEPTION 'FAIL: joined twice'; END IF;

  -- the worker / server role cannot read or write the school's own tables, the roll list, the logs or the links
  FOREACH tbl IN ARRAY ARRAY['schools', 'school_teachers', 'school_audit_log', 'school_classes', 'class_students',
                             'mark_changes', 'report_links'] LOOP
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO v_n;
      RAISE EXCEPTION 'FAIL: service_role read %', tbl;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  BEGIN
    INSERT INTO public.schools (name, city, state, contact_email) VALUES ('X School', 'Town', 'State', 'x@example.invalid');
    RAISE EXCEPTION 'FAIL: service_role inserted a school directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_class_create('10 Z', '2026-27', true);
    RAISE EXCEPTION 'FAIL: service_role ran a teacher step';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  IF (SELECT role FROM public.profiles WHERE id = nt) IS DISTINCT FROM 'teacher' THEN RAISE EXCEPTION 'FAIL: new invitee profile'; END IF;
  IF (SELECT role FROM public.profiles WHERE id = ta) <> 'teacher' THEN RAISE EXCEPTION 'FAIL: teacher role not set'; END IF;
  IF (SELECT contact_email FROM public.schools WHERE id = s1) <> 'one@example.invalid' THEN RAISE EXCEPTION 'FAIL: email lower'; END IF;

  -- ================= anon: nothing =================
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  FOREACH tbl IN ARRAY all_tables LOOP
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO v_n;
      RAISE EXCEPTION 'FAIL: anon read %', tbl;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  BEGIN
    PERFORM public.report_link_open(repeat('A', 43));
    RAISE EXCEPTION 'FAIL: anon opened a report link directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_class_create('10 Z', '2026-27', true);
    RAISE EXCEPTION 'FAIL: anon ran a teacher step';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ================= invited but never joined: nothing =================
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', td, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.school_class_create('10 Z', '2026-27', true);
    RAISE EXCEPTION 'FAIL: an invited (not joined) teacher made a class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT count(*) INTO v_n FROM public.schools;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: invited teacher sees the school'; END IF;
  RESET ROLE;

  -- ================= student account: nothing =================
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', st, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  FOREACH tbl IN ARRAY all_tables LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO v_n;
    IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: student sees % rows of %', v_n, tbl; END IF;
  END LOOP;
  BEGIN
    PERFORM public.school_class_create('10 Z', '2026-27', true);
    RAISE EXCEPTION 'FAIL: a student made a class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.profiles SET role = 'teacher' WHERE id = st;
    RAISE EXCEPTION 'FAIL: a student made itself a teacher';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_add('X School', 'Town', 'State', 'x@example.invalid', st);
    RAISE EXCEPTION 'FAIL: a student ran a server step';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_accuracy();
    RAISE EXCEPTION 'FAIL: a student read accuracy';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- ================= teacher A: own class + roll list =================
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.school_class_create('10 B', '2026-27', false);
    RAISE EXCEPTION 'FAIL: class without the consent tick';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.school_class_create('10 B', '2026-28', true);
    RAISE EXCEPTION 'FAIL: bad school year accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  c1 := public.school_class_create('10 B', '2026-27', true);
  c1b := public.school_class_create('Empty', '2026-27', true);
  BEGIN
    PERFORM public.school_class_create(' 10 b ', '2026-27', true);
    RAISE EXCEPTION 'FAIL: same class name twice';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.school_classes (school_id, teacher_id, name, academic_year, year_ends_on, consent_confirmed_at)
    VALUES (s1, ta, 'Direct', '2026-27', '2027-06-30', now());
    RAISE EXCEPTION 'FAIL: class inserted directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.school_classes SET teacher_id = tc WHERE id = c1;
    RAISE EXCEPTION 'FAIL: teacher changed a class owner';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.school_classes SET name = '10 B Science' WHERE id = c1;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: rename own class'; END IF;

  INSERT INTO public.class_students (class_id, roll_no, student_name, student_email)
  SELECT c1, g::text, 'Student ' || g, CASE WHEN g % 2 = 0 THEN 's' || g || '@example.invalid' END
  FROM generate_series(1, 60) g;
  BEGIN
    INSERT INTO public.class_students (class_id, roll_no, student_name) VALUES (c1, '61', 'One too many');
    RAISE EXCEPTION 'FAIL: 61st roll number accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.class_students (class_id, roll_no, student_name) VALUES (c1b, ' bad', 'X');
    RAISE EXCEPTION 'FAIL: bad roll number accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.class_students (class_id, roll_no, student_name, student_email) VALUES (c1b, '1', 'X', 'not-an-email');
    RAISE EXCEPTION 'FAIL: bad email accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SELECT count(*) INTO v_n FROM public.school_classes;   IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL: A classes %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.class_students;   IF v_n <> 60 THEN RAISE EXCEPTION 'FAIL: A rolls %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.schools;          IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: A schools %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.school_teachers;  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: A teacher rows %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.school_audit_log; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: teacher reads audit log'; END IF;
  BEGIN
    PERFORM public.school_accuracy();
    RAISE EXCEPTION 'FAIL: a teacher read accuracy';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  SELECT year_ends_on INTO v_d FROM public.school_classes WHERE id = c1;
  IF v_d <> DATE '2027-06-30' THEN RAISE EXCEPTION 'FAIL: year end %', v_d; END IF;

  -- ================= teacher C (same school) and teacher B (other school): nothing of A's =================
  FOREACH v_id IN ARRAY ARRAY[tc, tb] LOOP
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM public.school_classes; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: other teacher sees classes'; END IF;
    SELECT count(*) INTO v_n FROM public.class_students; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: other teacher sees rolls'; END IF;
    UPDATE public.class_students SET student_name = 'Hacked' WHERE class_id = c1;
    GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: other teacher edited rolls'; END IF;
    DELETE FROM public.class_students WHERE class_id = c1;
    GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: other teacher removed rolls'; END IF;
    UPDATE public.school_classes SET name = 'Hacked' WHERE id = c1;
    GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: other teacher renamed a class'; END IF;
    DELETE FROM public.school_classes WHERE id = c1b;
    GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: other teacher deleted a class'; END IF;
    BEGIN
      INSERT INTO public.class_students (class_id, roll_no, student_name) VALUES (c1b, '77', 'Planted');
      RAISE EXCEPTION 'FAIL: other teacher added a roll number';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM public.school_class_exported(c1);
      RAISE EXCEPTION 'FAIL: other teacher ran a class step';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET ROLE;
  END LOOP;
  IF (SELECT count(*) FROM public.school_classes WHERE school_id = s1 AND teacher_id = tc) <> 0 THEN RAISE EXCEPTION 'FAIL: setup'; END IF;
  SELECT count(*) INTO v_n FROM public.class_students WHERE class_id = c1 AND student_name = 'Hacked';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: rolls changed by another teacher'; END IF;

  -- ================= a test + booklets (Task 5 / 6 steps do this later; owner role here) =================
  INSERT INTO public.class_tests (class_id, title, paper, items, max_score, status)
  VALUES (c1, 'Unit test', 'biology',
          jsonb_build_array(jsonb_build_object('n', 1, 'item', i1), jsonb_build_object('n', 2, 'item', i2),
                            jsonb_build_object('n', 3, 'item', i3)), 7, 'marking')
  RETURNING id INTO t1;
  INSERT INTO public.booklets (test_id, class_id, roll_no, sheet_kind, status) VALUES (t1, c1, '1', 'ours', 'reading')
  RETURNING id INTO b1;
  INSERT INTO public.booklets (test_id, class_id, roll_no, sheet_kind, status) VALUES (t1, c1, '2', 'school', 'reading')
  RETURNING id INTO b2;
  INSERT INTO public.booklet_pages (booklet_id, page_no, storage_key) VALUES (b1, 1, 'k/b1/1.jpg'), (b1, 2, 'k/b1/2.jpg'),
    (b2, 1, 'k/b2/1.jpg');
  BEGIN
    INSERT INTO public.booklets (test_id, class_id, roll_no, sheet_kind) VALUES (t1, c1, 'X99', 'ours');
    RAISE EXCEPTION 'FAIL: booklet for a roll number not on the list';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.booklets (test_id, class_id, roll_no, sheet_kind) VALUES (t1, c1b, '3', 'ours');
    RAISE EXCEPTION 'FAIL: booklet in a different class than its test';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.booklet_pages (booklet_id, page_no, storage_key) VALUES (b1, 41, 'k/b1/41.jpg');
    RAISE EXCEPTION 'FAIL: page 41 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- ================= the AI worker (service_role) =================
  SET LOCAL ROLE service_role;
  UPDATE public.booklet_pages SET status = 'read', transcript = '[]', read_by = 'test', read_at = now() WHERE booklet_id = b1;
  GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL: worker wrote readings'; END IF;
  BEGIN
    UPDATE public.booklet_pages SET storage_key = 'other' WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: worker changed a photo key';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO public.booklet_answers (booklet_id, item_id, part, max_marks, status, ai_marks, ai_points, ai_by, ai_unsure)
  VALUES (b1, i1, '', 3, 'marked', 2, '[]', 'test', false),
         (b1, i2, '', 2, 'marked', 1.5, '[]', 'test', false),
         (b1, i3, '', 2, 'marked', 1, '[]', 'test', true);
  BEGIN
    INSERT INTO public.booklet_answers (booklet_id, item_id, part, max_marks, status, ai_marks)
    VALUES (b2, i1, '', 3, 'marked', 2.3);
    RAISE EXCEPTION 'FAIL: AI mark 2.3 accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.booklet_answers (booklet_id, item_id, part, max_marks, status, ai_marks)
    VALUES (b2, i1, '', 3, 'marked', 3.5);
    RAISE EXCEPTION 'FAIL: AI mark above the max accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.booklet_answers SET teacher_marks = 1 WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: worker wrote a teacher mark';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.booklets SET approved_at = now() WHERE id = b1;
    RAISE EXCEPTION 'FAIL: worker approved a booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.booklets SET final_score = 7 WHERE id = b1;
    RAISE EXCEPTION 'FAIL: worker wrote a final score';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.booklets WHERE id = b2;
    RAISE EXCEPTION 'FAIL: worker deleted a booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.booklet_pages WHERE booklet_id = b2;
    RAISE EXCEPTION 'FAIL: worker deleted a page row';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.booklets (test_id, class_id, roll_no, sheet_kind) VALUES (t1, c1, '3', 'ours');
    RAISE EXCEPTION 'FAIL: worker made a booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.mark_changes (booklet_id, item_id, part, teacher_id, action, marks_after) VALUES (b1, i1, '', ta, 'agree', 2);
    RAISE EXCEPTION 'FAIL: worker wrote a review log line';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.booklets SET status = 'ready', ready_at = now(), ai_score = 4.5 WHERE id = b1;
  GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: worker set ready'; END IF;
  RESET ROLE;

  -- ================= teacher A reviews =================
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.booklet_pages;   IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL: A pages %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.booklet_answers; IF v_n <> 3 THEN RAISE EXCEPTION 'FAIL: A answers %', v_n; END IF;
  BEGIN
    PERFORM public.school_mark_set(b2, i1, '', 1);
    RAISE EXCEPTION 'FAIL: marked a booklet still being read';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  BEGIN
    PERFORM public.school_mark_set(b1, i1, '', 1.3);
    RAISE EXCEPTION 'FAIL: mark 1.3 accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.school_mark_set(b1, i1, '', -1);
    RAISE EXCEPTION 'FAIL: mark -1 accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.school_mark_set(b1, i1, '', 3.5);
    RAISE EXCEPTION 'FAIL: mark above the max accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.school_mark_set(b1, i1, 'A', 1);
    RAISE EXCEPTION 'FAIL: mark for an answer that is not there';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  v_j := public.school_mark_set(b1, i1, '', 2);
  IF v_j->>'action' <> 'agree' THEN RAISE EXCEPTION 'FAIL: agree action %', v_j; END IF;
  v_j := public.school_mark_set(b1, i1, '', 2.5, '  Good diagram  ');
  IF v_j->>'action' <> 'change' THEN RAISE EXCEPTION 'FAIL: change action %', v_j; END IF;
  SELECT count(*) INTO v_n FROM public.mark_changes WHERE booklet_id = b1;
  IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL: log lines %', v_n; END IF;
  SELECT note INTO v_t FROM public.mark_changes WHERE booklet_id = b1 AND action = 'change';
  IF v_t <> 'Good diagram' THEN RAISE EXCEPTION 'FAIL: note %', v_t; END IF;
  BEGIN
    PERFORM public.school_booklet_approve(b1);
    RAISE EXCEPTION 'FAIL: approved with answers unchecked';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  v_n := public.school_agree_all_clear(b1);
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: agree all clear took % (the unsure one must stay)', v_n; END IF;
  BEGIN
    PERFORM public.school_booklet_approve(b1);
    RAISE EXCEPTION 'FAIL: approved with the unsure answer unchecked';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  PERFORM public.school_mark_set(b1, i3, '', 1.5);
  v_x := public.school_booklet_approve(b1);
  IF v_x <> 5.5 THEN RAISE EXCEPTION 'FAIL: final score %', v_x; END IF;
  BEGIN
    PERFORM public.school_mark_set(b1, i3, '', 2);
    RAISE EXCEPTION 'FAIL: changed a mark of an approved booklet';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  -- no direct writes to marks, booklets or the log
  BEGIN
    UPDATE public.booklet_answers SET teacher_marks = 0 WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: teacher wrote a mark directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.booklets SET final_score = 7 WHERE id = b1;
    RAISE EXCEPTION 'FAIL: teacher wrote a booklet directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.mark_changes (booklet_id, item_id, part, teacher_id, action, marks_after) VALUES (b1, i1, '', ta, 'agree', 2);
    RAISE EXCEPTION 'FAIL: teacher wrote a log line directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.mark_changes SET marks_after = 0 WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: teacher changed the log';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.mark_changes WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: teacher deleted the log';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- report links
  BEGIN
    PERFORM public.report_link_create(b2);
    RAISE EXCEPTION 'FAIL: link for a booklet not approved';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  tok := public.report_link_create(b1);
  IF tok !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'FAIL: token shape %', tok; END IF;
  BEGIN
    SELECT token_hash::text INTO v_t FROM public.report_links LIMIT 1;
    RAISE EXCEPTION 'FAIL: teacher read a link''s secret';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SELECT id INTO lk FROM public.report_links WHERE booklet_id = b1 AND turned_off_at IS NULL;
  IF lk IS NULL THEN RAISE EXCEPTION 'FAIL: teacher cannot see own link'; END IF;
  BEGIN
    PERFORM public.report_link_open(tok);
    RAISE EXCEPTION 'FAIL: a teacher opened a link directly (server only)';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- teacher B cannot touch A's booklet
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', tb, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  FOREACH tbl IN ARRAY ARRAY['class_tests', 'booklets', 'booklet_pages', 'booklet_answers', 'mark_changes', 'report_links'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO v_n;
    IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: teacher B sees % rows of %', v_n, tbl; END IF;
  END LOOP;
  BEGIN
    PERFORM public.report_link_create(b1);
    RAISE EXCEPTION 'FAIL: teacher B made a link for A''s booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_booklet_reopen(b1);
    RAISE EXCEPTION 'FAIL: teacher B reopened A''s booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.report_link_turn_off(lk);
    RAISE EXCEPTION 'FAIL: teacher B turned off A''s link';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_agree_all_clear(b1);
    RAISE EXCEPTION 'FAIL: teacher B agreed on A''s booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  -- worker cannot change an approved booklet
  SET LOCAL ROLE service_role;
  BEGIN
    UPDATE public.booklet_answers SET ai_marks = 0 WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: worker changed an approved booklet''s AI mark';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  BEGIN
    UPDATE public.booklets SET status = 'marking' WHERE id = b1;
    RAISE EXCEPTION 'FAIL: worker moved an approved booklet';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  -- opening links (the report page's server step)
  IF public.report_link_open(tok) IS DISTINCT FROM b1 THEN RAISE EXCEPTION 'FAIL: open a good link'; END IF;
  IF public.report_link_open(tok) IS DISTINCT FROM b1 THEN RAISE EXCEPTION 'FAIL: open a good link twice'; END IF;
  IF public.report_link_open(repeat('A', 43)) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: a wrong code opened'; END IF;
  IF public.report_link_open('short') IS NOT NULL OR public.report_link_open(NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: a bad code opened'; END IF;
  IF NOT public.report_link_sent(lk) THEN RAISE EXCEPTION 'FAIL: mark sent'; END IF;
  RESET ROLE;
  SELECT open_count INTO v_n FROM public.report_links WHERE id = lk;
  IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL: open count %', v_n; END IF;

  -- send again, turn off, expiry, reopen
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  tok2 := public.report_link_create(b1);
  RESET ROLE; SET LOCAL ROLE service_role;
  IF public.report_link_open(tok) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: old link still opens after send again'; END IF;
  IF public.report_link_open(tok2) IS DISTINCT FROM b1 THEN RAISE EXCEPTION 'FAIL: new link'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT id INTO lk FROM public.report_links WHERE booklet_id = b1 AND turned_off_at IS NULL;
  PERFORM public.report_link_turn_off(lk);
  RESET ROLE; SET LOCAL ROLE service_role;
  IF public.report_link_open(tok2) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: turned-off link opens'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  tok3 := public.report_link_create(b1);
  RESET ROLE;
  UPDATE public.report_links SET expires_at = now() - interval '1 second' WHERE booklet_id = b1 AND turned_off_at IS NULL;
  SET LOCAL ROLE service_role;
  IF public.report_link_open(tok3) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: expired link opens'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  tok4 := public.report_link_create(b1);
  IF NOT public.school_booklet_reopen(b1) THEN RAISE EXCEPTION 'FAIL: reopen'; END IF;
  RESET ROLE; SET LOCAL ROLE service_role;
  IF public.report_link_open(tok4) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: link opens after reopen'; END IF;
  RESET ROLE;
  IF (SELECT status FROM public.booklets WHERE id = b1) <> 'ready' THEN RAISE EXCEPTION 'FAIL: reopen status'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.school_audit_log WHERE action = 'booklet_reopened' AND detail = b1::text) THEN
    RAISE EXCEPTION 'FAIL: reopen not logged'; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_x := public.school_booklet_approve(b1);
  IF v_x <> 5.5 THEN RAISE EXCEPTION 'FAIL: re-approve %', v_x; END IF;
  RESET ROLE; SET LOCAL ROLE service_role;
  IF public.report_link_open(tok4) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: link turned off by reopen came back'; END IF;
  RESET ROLE;

  -- ================= the owner (admin) =================
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ad, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.schools WHERE id IN (s1, s2); IF v_n <> 2 THEN RAISE EXCEPTION 'FAIL: admin schools'; END IF;
  SELECT count(*) INTO v_n FROM public.school_teachers WHERE profile_id IN (ta, tb, tc, td, nt);
  IF v_n <> 5 THEN RAISE EXCEPTION 'FAIL: admin teachers %', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.school_audit_log WHERE school_id IN (s1, s2);
  IF v_n < 8 THEN RAISE EXCEPTION 'FAIL: admin audit log %', v_n; END IF;
  FOREACH tbl IN ARRAY ARRAY['school_classes', 'class_students', 'class_tests', 'booklets', 'booklet_pages',
                             'booklet_answers', 'mark_changes', 'report_links'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', tbl) INTO v_n;
    IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: admin sees % rows of %', v_n, tbl; END IF;
  END LOOP;
  v_j := public.school_accuracy();
  IF (v_j->>'answers')::int <> 3 OR (v_j->>'exact')::int <> 1 OR (v_j->>'within_1')::int <> 3 THEN
    RAISE EXCEPTION 'FAIL: accuracy %', v_j; END IF;
  BEGIN
    PERFORM public.school_add('X School', 'Town', 'State', 'x@example.invalid', ad);
    RAISE EXCEPTION 'FAIL: admin browser ran a server step (must go through the Edge Function)';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.school_audit_log SET detail = 'x';
    RAISE EXCEPTION 'FAIL: admin changed the audit log';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  -- even the owner role cannot UPDATE a log line (second lock)
  BEGIN
    UPDATE public.mark_changes SET note = 'x' WHERE booklet_id = b1;
    RAISE EXCEPTION 'FAIL: a log line was changed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- ================= removal, pause, transfer, moving school =================
  SET LOCAL ROLE service_role;
  IF NOT public.school_teacher_remove(ta, ad) THEN RAISE EXCEPTION 'FAIL: remove'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.school_classes; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: removed teacher sees classes'; END IF;
  SELECT count(*) INTO v_n FROM public.class_students; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: removed teacher sees rolls'; END IF;
  BEGIN
    PERFORM public.school_booklet_reopen(b1);
    RAISE EXCEPTION 'FAIL: removed teacher reopened a booklet';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.school_class_create('10 C', '2026-27', true);
    RAISE EXCEPTION 'FAIL: removed teacher made a class';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE; SET LOCAL ROLE service_role;
  PERFORM public.school_teacher_invited(ta, s1, 'Science', ad);
  PERFORM public.school_teacher_joined(ta);
  PERFORM public.school_set_status(s1, 'paused', ad);
  RESET ROLE;
  FOREACH v_id IN ARRAY ARRAY[ta, tc] LOOP
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO v_n FROM public.school_classes; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: paused school class seen'; END IF;
    SELECT count(*) INTO v_n FROM public.schools; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: paused school seen'; END IF;
    RESET ROLE;
  END LOOP;
  SET LOCAL ROLE service_role;
  PERFORM public.school_set_status(s1, 'approved', ad);
  BEGIN
    PERFORM public.school_class_transfer(c1, tb, ad);
    RAISE EXCEPTION 'FAIL: class moved to a teacher at another school';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.school_class_transfer(c1, td, ad);
    RAISE EXCEPTION 'FAIL: class moved to a teacher who never joined';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.school_class_transfer(c1, tc, ad);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', tc, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.class_students; IF v_n <> 60 THEN RAISE EXCEPTION 'FAIL: new owner sees %', v_n; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.class_students; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: old owner still sees rolls'; END IF;
  RESET ROLE;
  -- teacher C moves to school 2: their class stays at school 1 and they lose it at once
  SET LOCAL ROLE service_role;
  PERFORM public.school_teacher_invited(tc, s2, NULL, ad);
  PERFORM public.school_teacher_joined(tc);
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.school_audit_log WHERE profile_id = tc AND action = 'teacher_moved') THEN
    RAISE EXCEPTION 'FAIL: move not logged'; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', tc, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.school_classes; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: moved teacher sees old class'; END IF;
  RESET ROLE;
  SET LOCAL ROLE service_role;
  PERFORM public.school_class_transfer(c1, ta, ad);
  RESET ROLE;

  -- ================= roll list edits, deletion, retention =================
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    DELETE FROM public.class_students WHERE class_id = c1 AND roll_no = '1';
    RAISE EXCEPTION 'FAIL: removed a student who has a booklet';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  DELETE FROM public.class_students WHERE class_id = c1 AND roll_no = '50';
  GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: remove a roll number'; END IF;
  UPDATE public.class_students SET roll_no = '2A' WHERE class_id = c1 AND roll_no = '2';
  DELETE FROM public.school_classes WHERE id = c1;
  GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: teacher deleted a class with a test'; END IF;
  DELETE FROM public.school_classes WHERE id = c1b;
  GET DIAGNOSTICS v_n = ROW_COUNT; IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: teacher could not delete an empty class'; END IF;
  RESET ROLE;
  IF (SELECT roll_no FROM public.booklets WHERE id = b2) <> '2A' THEN RAISE EXCEPTION 'FAIL: roll change did not reach the booklet'; END IF;

  SET LOCAL ROLE service_role;
  BEGIN
    PERFORM public.school_class_delete(c1, ad);
    RAISE EXCEPTION 'FAIL: class deleted without being asked';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', ta, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.school_class_exported(c1);
  PERFORM public.school_class_ask_delete(c1);
  RESET ROLE; SET LOCAL ROLE service_role;
  BEGIN
    PERFORM public.school_class_delete(c1, ad);
    RAISE EXCEPTION 'FAIL: class deleted while page photos remain';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  UPDATE public.booklet_pages SET deleted_at = now() WHERE booklet_id IN (b1, b2);
  IF NOT public.school_class_delete(c1, ad) THEN RAISE EXCEPTION 'FAIL: delete class'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.school_classes WHERE id = c1) OR EXISTS (SELECT 1 FROM public.class_students WHERE class_id = c1)
     OR EXISTS (SELECT 1 FROM public.booklets WHERE class_id = c1) OR EXISTS (SELECT 1 FROM public.mark_changes WHERE booklet_id = b1)
     OR EXISTS (SELECT 1 FROM public.report_links WHERE booklet_id = b1) THEN
    RAISE EXCEPTION 'FAIL: class data left after delete'; END IF;
  SELECT detail INTO v_t FROM public.school_audit_log WHERE class_id = c1 AND action = 'class_deleted';
  IF v_t IS NULL OR v_t NOT LIKE 'downloaded %' THEN RAISE EXCEPTION 'FAIL: delete log %', v_t; END IF;
  IF (SELECT count(*) FROM public.school_audit_log WHERE class_id = c1) < 4 THEN RAISE EXCEPTION 'FAIL: class log lines lost'; END IF;

  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END;
$test$;
