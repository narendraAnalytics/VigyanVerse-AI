-- Feature 1 "Measured learning" (owner 2026-12-07; design agreed 2026-12-08, featur1.txt, build step 1).
--
-- Per chapter of the Online Class a student takes a 10-question PRE-TEST (offered before the first section,
-- skippable) and a POST-TEST of the same level (the other matched form) once every section is learned. CODE marks
-- both (answer-evaluate + finalize_assessment, as for quizzes). Both tests are free. Only numbers are kept.
--
--   chapter_test_forms         the fixed forms A and B per chapter (slots 1-10 = the test, 11-13 = spares), written
--                              offline (make-chapter-tests.ts). No client access.
--   chapter_gains              one row per student + chapter: the random pre form (counterbalancing: post = the
--                              other form), pre status, pre score, FIRST post score. Written only by code here
--                              (start / skip functions + the submit trigger); the student reads their own row.
--   student_active_days        one row per student per IST day (retention). Filled by triggers + note_active_day().
--   metrics_excluded_profiles  owner test accounts / payment reviewer: left out of every metric. No client access.
--   founder_metrics()          admin only, aggregates only, any outcome from < 10 students is hidden ("n<10").
--
-- Security (answer keys): students create their own PRACTICE quizzes and link questions themselves, so the test
-- kinds 'chapter_pre' / 'chapter_post' are server-only: students cannot create, delete, link questions to or answer
-- them directly, cannot link a test question into a practice quiz, and cannot read per-question results of a test
-- (quiz_review shows the pre-test only after the first post-test). Test questions are shared by every student
-- (assessment_questions.shared), so the "one assessment per question" rule now applies to unshared links only.
-- The hosted project has no auto-grants: every object below is granted explicitly.

-- ============================================================================
-- 1. questions: purpose (a test question never goes into a practice quiz)
-- ============================================================================
ALTER TABLE public.questions
  ADD COLUMN purpose text NOT NULL DEFAULT 'quiz' CHECK (purpose IN ('quiz', 'chapter_test'));

-- The student-side link check (used by the assessment_questions INSERT policy, recursion-safe helper).
CREATE OR REPLACE FUNCTION public.question_is_validated(p_question uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.questions q
                 WHERE q.id = p_question AND q.validation_status = 'validated' AND q.purpose = 'quiz');
$$;

-- ============================================================================
-- 2. assessments: two server-only kinds + the form used
-- ============================================================================
ALTER TABLE public.assessments DROP CONSTRAINT assessments_kind_check;
ALTER TABLE public.assessments ADD CONSTRAINT assessments_kind_check
  CHECK (kind IN ('practice', 'chapter', 'diagnostic', 'pilot_pre', 'pilot_post', 'chapter_pre', 'chapter_post'));
ALTER TABLE public.assessments
  ADD COLUMN test_form text CHECK (test_form IN ('A', 'B')),
  ADD CONSTRAINT assessments_test_form_kind
    CHECK ((test_form IS NOT NULL) = (kind IN ('chapter_pre', 'chapter_post')));
-- (No client INSERT privilege on test_form; the kind is blocked by the policy below.)

DROP POLICY "assessments: create own" ON public.assessments;
CREATE POLICY "assessments: create own" ON public.assessments
  FOR INSERT TO authenticated
  WITH CHECK (student_id = (SELECT auth.uid()) AND submitted_at IS NULL AND score IS NULL
              AND kind NOT IN ('chapter_pre', 'chapter_post'));

-- Deleting a pre-test must not reopen it (the gain row would lose its source): tests go only with the account.
DROP POLICY "assessments: delete own" ON public.assessments;
CREATE POLICY "assessments: delete own" ON public.assessments
  FOR DELETE TO authenticated
  USING (student_id = (SELECT auth.uid()) AND kind NOT IN ('chapter_pre', 'chapter_post'));

-- ============================================================================
-- 3. assessment_questions: shared test links; students link only to their own open PRACTICE quizzes
-- ============================================================================
ALTER TABLE public.assessment_questions ADD COLUMN shared boolean NOT NULL DEFAULT false;
-- (No client INSERT privilege on shared: a student's link is always unshared.)

DROP INDEX public.assessment_questions_question_key;
CREATE UNIQUE INDEX assessment_questions_question_key ON public.assessment_questions (question_id) WHERE NOT shared;
CREATE INDEX assessment_questions_question_idx ON public.assessment_questions (question_id);

DROP POLICY "assessment_questions: add to own open assessment" ON public.assessment_questions;
CREATE POLICY "assessment_questions: add to own open assessment" ON public.assessment_questions
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.assessments a
            WHERE a.id = assessment_id AND a.student_id = (SELECT auth.uid()) AND a.submitted_at IS NULL
              AND a.kind NOT IN ('chapter_pre', 'chapter_post'))
    AND (SELECT public.question_is_validated(question_id))
  );

-- ============================================================================
-- 4. student_answers / evaluation_results: tests are answered + read only through the server
-- ============================================================================
DROP POLICY "student_answers: answer own open assessment" ON public.student_answers;
CREATE POLICY "student_answers: answer own open assessment" ON public.student_answers
  FOR INSERT TO authenticated
  WITH CHECK (
    student_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.assessments a
                WHERE a.id = assessment_id AND a.student_id = (SELECT auth.uid()) AND a.submitted_at IS NULL
                  AND a.kind NOT IN ('chapter_pre', 'chapter_post'))
  );

-- Per-question right / wrong of a test is shown only by quiz_review() (after the first post-test).
DROP POLICY "evaluation_results: read own" ON public.evaluation_results;
CREATE POLICY "evaluation_results: read own" ON public.evaluation_results
  FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid())
         AND NOT EXISTS (SELECT 1 FROM public.student_answers sa
                         JOIN public.assessments a ON a.id = sa.assessment_id
                         WHERE sa.id = evaluation_results.answer_id
                           AND a.kind IN ('chapter_pre', 'chapter_post')));

-- ============================================================================
-- 5. chapter_test_forms (no client access)
-- ============================================================================
CREATE TABLE public.chapter_test_forms (
  chapter_id  uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  form        text NOT NULL CHECK (form IN ('A', 'B')),
  -- 1-10 = the test (slot n of A is matched to slot n of B: same section, type, difficulty); 11-13 = spares.
  slot        smallint NOT NULL CHECK (slot BETWEEN 1 AND 13),
  question_id uuid NOT NULL UNIQUE REFERENCES public.questions(id) ON DELETE RESTRICT,
  section_no  text NOT NULL CHECK (section_no ~ '^[0-9]{1,2}(\.[0-9]{1,2}){0,3}$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chapter_id, form, slot)
);

ALTER TABLE public.chapter_test_forms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chapter_test_forms FROM anon, authenticated;
GRANT ALL ON public.chapter_test_forms TO service_role;

-- ============================================================================
-- 6. chapter_gains (numbers only; the student reads their own; only code here writes)
-- ============================================================================
CREATE TABLE public.chapter_gains (
  student_id      uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  chapter_id      uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  -- Counterbalancing: chosen at random once; the post-test uses the other form.
  pre_form        text NOT NULL CHECK (pre_form IN ('A', 'B')),
  -- offered: not taken yet; started: open; done: submitted; skipped: student said no;
  -- expired: started, not submitted, and the time ran out (counts like skipped).
  pre_status      text NOT NULL DEFAULT 'offered'
                  CHECK (pre_status IN ('offered', 'started', 'done', 'skipped', 'expired')),
  pre_assessment  uuid REFERENCES public.assessments(id) ON DELETE SET NULL,
  pre_score       numeric(6, 2),
  pre_max         numeric(6, 2),
  pre_done_at     timestamptz,
  pre_overtime    boolean,
  -- The FIRST submitted post-test only (later ones are practice).
  post_assessment uuid REFERENCES public.assessments(id) ON DELETE SET NULL,
  post_score      numeric(6, 2),
  post_max        numeric(6, 2),
  post_done_at    timestamptz,
  post_overtime   boolean,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, chapter_id),
  CHECK ((pre_status = 'done') = (pre_score IS NOT NULL)),
  CHECK ((pre_score IS NULL) = (pre_max IS NULL) AND (pre_score IS NULL) = (pre_done_at IS NULL)),
  CHECK ((post_score IS NULL) = (post_max IS NULL) AND (post_score IS NULL) = (post_done_at IS NULL)),
  CHECK (pre_score IS NULL OR (pre_score >= 0 AND pre_score <= pre_max)),
  CHECK (post_score IS NULL OR (post_score >= 0 AND post_score <= post_max))
);
CREATE INDEX chapter_gains_chapter_idx ON public.chapter_gains (chapter_id);
CREATE INDEX chapter_gains_pre_assessment_idx ON public.chapter_gains (pre_assessment);
CREATE INDEX chapter_gains_post_assessment_idx ON public.chapter_gains (post_assessment);

CREATE TRIGGER chapter_gains_updated_at
  BEFORE UPDATE ON public.chapter_gains
  FOR EACH ROW EXECUTE FUNCTION private.update_updated_at();

ALTER TABLE public.chapter_gains ENABLE ROW LEVEL SECURITY;
CREATE POLICY "chapter_gains: read own" ON public.chapter_gains
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
REVOKE ALL ON public.chapter_gains FROM anon, authenticated;
-- pre_form is not readable (the student does not need to know which form came first).
GRANT SELECT (student_id, chapter_id, pre_status, pre_assessment, pre_score, pre_max, pre_done_at,
              post_assessment, post_score, post_max, post_done_at, created_at, updated_at)
  ON public.chapter_gains TO authenticated;
GRANT ALL ON public.chapter_gains TO service_role;

-- ============================================================================
-- 7. Scores flow into chapter_gains when a test is submitted (finalize_assessment sets submitted_at + score;
--    answer-evaluate sets overtime right after). Only the pre-test the gain row points at, and only the FIRST
--    post-test, are recorded.
-- ============================================================================
CREATE FUNCTION private.record_chapter_test()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.kind NOT IN ('chapter_pre', 'chapter_post') OR NEW.chapter_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.submitted_at IS NOT NULL AND OLD.submitted_at IS NULL THEN
    IF NEW.kind = 'chapter_pre' THEN
      UPDATE public.chapter_gains
      SET pre_status = 'done', pre_score = NEW.score, pre_max = NEW.max_score, pre_done_at = NEW.submitted_at,
          pre_overtime = NEW.overtime
      WHERE student_id = NEW.student_id AND chapter_id = NEW.chapter_id
        AND pre_assessment = NEW.id AND pre_status = 'started';
    ELSE
      UPDATE public.chapter_gains
      SET post_assessment = NEW.id, post_score = NEW.score, post_max = NEW.max_score,
          post_done_at = NEW.submitted_at, post_overtime = NEW.overtime
      WHERE student_id = NEW.student_id AND chapter_id = NEW.chapter_id AND post_score IS NULL;
    END IF;
  END IF;

  IF NEW.overtime IS DISTINCT FROM OLD.overtime THEN
    UPDATE public.chapter_gains SET pre_overtime = NEW.overtime WHERE pre_assessment = NEW.id AND pre_status = 'done';
    UPDATE public.chapter_gains SET post_overtime = NEW.overtime WHERE post_assessment = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.record_chapter_test() FROM PUBLIC;

CREATE TRIGGER assessments_record_chapter_test
  AFTER UPDATE OF submitted_at, overtime ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION private.record_chapter_test();

-- ============================================================================
-- 8. Start / skip a chapter test (the student calls these; everything is decided here, not in the browser)
-- ============================================================================
-- Returns { status, ... }:
--   started | resumed  { assessment_id, started_at, limit_seconds, questions }  (the server timer runs from the start)
--   no_test_yet        the chapter's forms are not loaded
--   pre_closed         { pre_status }  (the pre-test was already done / skipped / expired: one attempt only)
--   class_started      a section of the chapter is already learned: a pre-test now would not measure "before"
--   not_ready          { learned, sections }  (the post-test opens when every section is learned)
-- A post-test can be taken again for practice; only the first submitted one counts (trigger above).
CREATE FUNCTION public.start_chapter_test(p_chapter uuid, p_kind text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_sections integer;
  v_learned  integer;
  v_form     text;
  v_limit    integer;
  v_count    integer;
  g          public.chapter_gains%ROWTYPE;
  a          public.assessments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_kind NOT IN ('chapter_pre', 'chapter_post') THEN RAISE EXCEPTION 'bad_kind' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students s WHERE s.profile_id = v_uid) THEN
    RAISE EXCEPTION 'students only' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chapters c WHERE c.id = p_chapter AND c.is_active) THEN
    RAISE EXCEPTION 'chapter_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Both forms complete (slots 1-10)?
  SELECT count(*) INTO v_count FROM public.chapter_test_forms f WHERE f.chapter_id = p_chapter AND f.slot <= 10;
  IF v_count < 20 THEN RETURN jsonb_build_object('status', 'no_test_yet'); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('chapter_test:' || v_uid::text || ':' || p_chapter::text, 0));

  INSERT INTO public.chapter_gains (student_id, chapter_id, pre_form)
  VALUES (v_uid, p_chapter, CASE WHEN random() < 0.5 THEN 'A' ELSE 'B' END)
  ON CONFLICT (student_id, chapter_id) DO NOTHING;
  SELECT * INTO g FROM public.chapter_gains WHERE student_id = v_uid AND chapter_id = p_chapter FOR UPDATE;

  -- An open test of this kind: resume it while its time lasts.
  SELECT * INTO a FROM public.assessments
  WHERE student_id = v_uid AND chapter_id = p_chapter AND kind = p_kind AND submitted_at IS NULL
  ORDER BY started_at DESC LIMIT 1;
  IF FOUND THEN
    IF a.timer_started_at IS NOT NULL
       AND now() <= a.timer_started_at + make_interval(secs => a.time_limit_seconds + 30) THEN
      RETURN jsonb_build_object('status', 'resumed', 'assessment_id', a.id, 'started_at', a.timer_started_at,
                                'limit_seconds', a.time_limit_seconds,
                                'questions', (SELECT count(*) FROM public.assessment_questions aq WHERE aq.assessment_id = a.id));
    END IF;
    IF p_kind = 'chapter_pre' AND g.pre_assessment = a.id AND g.pre_status = 'started' THEN
      UPDATE public.chapter_gains SET pre_status = 'expired' WHERE student_id = v_uid AND chapter_id = p_chapter
      RETURNING * INTO g;
    END IF;
  END IF;

  SELECT count(*) INTO v_sections FROM public.class_key_points k WHERE k.chapter_id = p_chapter;
  SELECT count(*) INTO v_learned
  FROM public.class_entries ce JOIN public.class_key_points k ON k.id = ce.topic_id
  WHERE ce.student_id = v_uid AND k.chapter_id = p_chapter AND ce.learned_at IS NOT NULL;

  IF p_kind = 'chapter_pre' THEN
    IF g.pre_status <> 'offered' THEN
      RETURN jsonb_build_object('status', 'pre_closed', 'pre_status', g.pre_status);
    END IF;
    IF v_learned > 0 THEN RETURN jsonb_build_object('status', 'class_started'); END IF;
    v_form := g.pre_form;
  ELSE
    IF v_sections = 0 OR v_learned < v_sections THEN
      RETURN jsonb_build_object('status', 'not_ready', 'learned', v_learned, 'sections', v_sections);
    END IF;
    v_form := CASE g.pre_form WHEN 'A' THEN 'B' ELSE 'A' END;
  END IF;

  INSERT INTO public.assessments (student_id, kind, chapter_id, language, planned_questions, timed, test_form)
  VALUES (v_uid, p_kind, p_chapter, 'en', 10, true, v_form)
  RETURNING * INTO a;

  INSERT INTO public.assessment_questions (assessment_id, question_id, position, marks, shared)
  SELECT a.id, f.question_id, f.slot, 1, true
  FROM public.chapter_test_forms f
  WHERE f.chapter_id = p_chapter AND f.form = v_form AND f.slot <= 10;

  SELECT coalesce(sum(CASE WHEN q.type = 'numeric' THEN 120 ELSE 60 END), 0)::integer INTO v_limit
  FROM public.assessment_questions aq JOIN public.questions q ON q.id = aq.question_id
  WHERE aq.assessment_id = a.id;

  UPDATE public.assessments SET timer_started_at = now(), time_limit_seconds = least(v_limit, 3600)
  WHERE id = a.id
  RETURNING * INTO a;

  IF p_kind = 'chapter_pre' THEN
    UPDATE public.chapter_gains SET pre_status = 'started', pre_assessment = a.id
    WHERE student_id = v_uid AND chapter_id = p_chapter;
  END IF;

  RETURN jsonb_build_object('status', 'started', 'assessment_id', a.id, 'started_at', a.timer_started_at,
                            'limit_seconds', a.time_limit_seconds, 'questions', 10);
END;
$$;
REVOKE ALL ON FUNCTION public.start_chapter_test(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_chapter_test(uuid, text) TO authenticated, service_role;

-- "Not now" on the pre-test (also mid-test: the open pre-test then never counts). Returns the pre status.
CREATE FUNCTION public.skip_chapter_pretest(p_chapter uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students s WHERE s.profile_id = v_uid) THEN
    RAISE EXCEPTION 'students only' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chapters c WHERE c.id = p_chapter AND c.is_active) THEN
    RAISE EXCEPTION 'chapter_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('chapter_test:' || v_uid::text || ':' || p_chapter::text, 0));
  INSERT INTO public.chapter_gains (student_id, chapter_id, pre_form, pre_status)
  VALUES (v_uid, p_chapter, CASE WHEN random() < 0.5 THEN 'A' ELSE 'B' END, 'skipped')
  ON CONFLICT (student_id, chapter_id) DO UPDATE
    SET pre_status = 'skipped'
    WHERE chapter_gains.pre_status IN ('offered', 'started');
  SELECT pre_status INTO v_status FROM public.chapter_gains WHERE student_id = v_uid AND chapter_id = p_chapter;
  RETURN v_status;
END;
$$;
REVOKE ALL ON FUNCTION public.skip_chapter_pretest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.skip_chapter_pretest(uuid) TO authenticated, service_role;

-- Which chapters have both forms ready (the app offers tests only there).
CREATE FUNCTION public.chapter_tests_ready()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT f.chapter_id FROM public.chapter_test_forms f WHERE f.slot <= 10
  GROUP BY f.chapter_id HAVING count(*) = 20;
$$;
REVOKE ALL ON FUNCTION public.chapter_tests_ready() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chapter_tests_ready() TO authenticated, service_role;

-- Closed book: true while the student has a chapter test open and still in time. The tutor, Library, doubts and
-- Bindu functions refuse while this is true (build step 3).
CREATE FUNCTION public.chapter_test_open(p_student uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.assessments a
    WHERE a.student_id = p_student AND a.kind IN ('chapter_pre', 'chapter_post') AND a.submitted_at IS NULL
      AND a.timer_started_at IS NOT NULL
      AND now() <= a.timer_started_at + make_interval(secs => a.time_limit_seconds + 30)
  );
$$;
REVOKE ALL ON FUNCTION public.chapter_test_open(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chapter_test_open(uuid) TO service_role;

-- ============================================================================
-- 9. quiz_review: a pre-test's answers open only after the first post-test of that chapter
-- ============================================================================
CREATE OR REPLACE FUNCTION public.quiz_review(p_assessment uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.assessments%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.assessments WHERE id = p_assessment AND student_id = (SELECT auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'assessment_not_found' USING ERRCODE = 'P0002'; END IF;
  IF a.submitted_at IS NULL THEN RAISE EXCEPTION 'not_submitted' USING ERRCODE = 'P0001'; END IF;
  IF a.kind = 'chapter_pre' AND NOT EXISTS (
       SELECT 1 FROM public.chapter_gains g
       WHERE g.student_id = a.student_id AND g.chapter_id = a.chapter_id AND g.post_score IS NOT NULL) THEN
    RAISE EXCEPTION 'review_after_post' USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'assessment_id', a.id,
    'kind', a.kind,
    'chapter_id', a.chapter_id,
    'topic', a.topic,
    'submitted_at', a.submitted_at,
    'score', a.score,
    'max_score', a.max_score,
    'timed', a.timed,
    'time_limit_seconds', a.time_limit_seconds,
    'time_taken_seconds', CASE WHEN a.timer_started_at IS NULL THEN NULL
                               ELSE greatest(0, round(extract(epoch FROM a.submitted_at - a.timer_started_at)))::integer END,
    'overtime', a.overtime,
    'questions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'position', aq.position,
        'marks', aq.marks,
        'type', q.type,
        'stem', q.stem,
        'options', q.options,
        'citations', q.citations,
        'selected_index', sa.selected_index,
        'answer_text', sa.answer_text,
        'answered', sa.id IS NOT NULL,
        'is_correct', coalesce(er.is_correct, false),
        'marks_awarded', coalesce(er.marks_awarded, 0),
        'feedback', er.feedback,
        'error_type', er.error_type,
        'correct_answer', k.answer,
        'correct_index', k.answer_index,
        'explanation', k.explanation
      ) ORDER BY aq.position)
      FROM public.assessment_questions aq
      JOIN public.questions q ON q.id = aq.question_id
      LEFT JOIN public.question_keys k ON k.question_id = q.id
      LEFT JOIN public.student_answers sa ON sa.assessment_id = aq.assessment_id AND sa.question_id = aq.question_id
      LEFT JOIN public.evaluation_results er ON er.answer_id = sa.id
      WHERE aq.assessment_id = a.id
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.quiz_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_review(uuid) TO authenticated;

-- ============================================================================
-- 10. student_active_days (retention): one row per student per IST day
-- ============================================================================
CREATE TABLE public.student_active_days (
  student_id uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  day        date NOT NULL,
  PRIMARY KEY (student_id, day)
);
ALTER TABLE public.student_active_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_active_days FROM anon, authenticated;
GRANT ALL ON public.student_active_days TO service_role;

CREATE FUNCTION private.note_active(p_student uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  INSERT INTO public.student_active_days (student_id, day)
  SELECT s.profile_id, (now() AT TIME ZONE 'Asia/Kolkata')::date
  FROM public.students s WHERE s.profile_id = p_student
  ON CONFLICT DO NOTHING;
$$;
REVOKE ALL ON FUNCTION private.note_active(uuid) FROM PUBLIC;

-- The app calls this once per day when a signed-in student opens it (build step 4).
CREATE FUNCTION public.note_active_day()
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT private.note_active(auth.uid());
$$;
REVOKE ALL ON FUNCTION public.note_active_day() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.note_active_day() TO authenticated;

CREATE FUNCTION private.note_active_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM private.note_active(NEW.student_id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.note_active_trigger() FROM PUBLIC;

-- Every paid action (all AI work is charged) and every quiz / test start counts as active.
CREATE TRIGGER wallet_ledger_note_active
  AFTER INSERT ON public.wallet_ledger
  FOR EACH ROW WHEN (NEW.kind = 'charge') EXECUTE FUNCTION private.note_active_trigger();
CREATE TRIGGER assessments_note_active
  AFTER INSERT ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION private.note_active_trigger();

-- Backfill from the history we already have (charges, quizzes, class work, Library questions).
INSERT INTO public.student_active_days (student_id, day)
SELECT DISTINCT s.profile_id, (x.at AT TIME ZONE 'Asia/Kolkata')::date
FROM (
  SELECT student_id AS id, created_at AS at FROM public.wallet_ledger WHERE kind = 'charge'
  UNION ALL SELECT student_id, started_at FROM public.assessments
  UNION ALL SELECT student_id, created_at FROM public.class_entries
  UNION ALL SELECT student_id, updated_at FROM public.class_entries
  UNION ALL SELECT student_id, created_at FROM public.library_questions
  UNION ALL SELECT user_id, created_at FROM public.model_usage
) x
JOIN public.students s ON s.profile_id = x.id
ON CONFLICT DO NOTHING;

-- ============================================================================
-- 11. metrics_excluded_profiles (owner test accounts, payment reviewer): no client access.
--     Rows are added by the owner / Claude with the secret key, never in a migration (no emails in git).
-- ============================================================================
CREATE TABLE public.metrics_excluded_profiles (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason     text NOT NULL CHECK (reason IN ('owner_test', 'payment_reviewer', 'other')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.metrics_excluded_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.metrics_excluded_profiles FROM anon, authenticated;
GRANT ALL ON public.metrics_excluded_profiles TO service_role;

-- ============================================================================
-- 12. founder_metrics(): admin only, aggregates only
-- ============================================================================
-- Counted students = role 'student', not in metrics_excluded_profiles. Weeks and days are IST (weeks start Monday).
-- Small-cell rule: any OUTCOME (score, gain, %, per-student average) built from fewer than 10 students is null with
-- status 'n<10'. Plain counts (sign-ups, payers, money totals) are shown. Overall gains use only chapters that are
-- shown, so a hidden chapter cannot be worked out by subtraction.
-- Gains: MATCHED students only (pre done + first post done, neither over time). Pre >= 90% (9-10 of 10) is the
-- ceiling group: counted separately, left out of the gain. Normalized gain g = (post% - pre%) / (100 - pre%) on the
-- chapter averages (Hake). Retention: "active on day N or later" after the sign-up day; a cohort is shown for day N
-- only when its youngest possible member has reached day N (else 'too_young', never 0%).
CREATE FUNCTION public.founder_metrics(p_from timestamptz DEFAULT '2026-11-01 00:00+05:30',
                                       p_to   timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  min_n   constant integer := 10;
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_d0    date := (p_from AT TIME ZONE 'Asia/Kolkata')::date;
  v_d1    date := (p_to AT TIME ZONE 'Asia/Kolkata')::date;
  v_months numeric := greatest(extract(epoch FROM (p_to - p_from)) / (30.44 * 86400), 1);
  result  jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  IF p_to <= p_from THEN RAISE EXCEPTION 'bad_range' USING ERRCODE = '22023'; END IF;

  WITH elig AS (
    SELECT s.profile_id AS id, s.created_at
    FROM public.students s JOIN public.profiles p ON p.id = s.profile_id
    WHERE p.role = 'student'
      AND NOT EXISTS (SELECT 1 FROM public.metrics_excluded_profiles x WHERE x.profile_id = s.profile_id)
  ),
  -- ---------- learning gain ----------
  pairs AS (
    SELECT g.chapter_id, 100.0 * g.pre_score / g.pre_max AS pre, 100.0 * g.post_score / g.post_max AS post
    FROM public.chapter_gains g JOIN elig e ON e.id = g.student_id
    WHERE g.pre_status = 'done' AND g.post_score IS NOT NULL AND g.pre_max > 0 AND g.post_max > 0
      AND NOT coalesce(g.pre_overtime, false) AND NOT coalesce(g.post_overtime, false)
      AND g.post_done_at >= p_from AND g.post_done_at < p_to
  ),
  by_ch AS (
    SELECT c.id AS chapter_id, c.number, c.title_en, c.subject_code,
           count(pr.*) FILTER (WHERE pr.pre < 90) AS n,
           count(pr.*) FILTER (WHERE pr.pre >= 90) AS n_ceiling,
           avg(pr.pre) FILTER (WHERE pr.pre < 90) AS pre,
           avg(pr.post) FILTER (WHERE pr.pre < 90) AS post,
           count(pr.*) FILTER (WHERE pr.pre < 90 AND pr.post > pr.pre) AS up,
           count(pr.*) FILTER (WHERE pr.pre < 90 AND pr.post = pr.pre) AS same,
           count(pr.*) FILTER (WHERE pr.pre < 90 AND pr.post < pr.pre) AS down
    FROM public.chapters c JOIN pairs pr ON pr.chapter_id = c.id
    GROUP BY c.id, c.number, c.title_en, c.subject_code
  ),
  shown AS (SELECT chapter_id FROM by_ch WHERE n >= min_n),
  overall AS (
    SELECT count(*) AS n, avg(pre) AS pre, avg(post) AS post,
           count(*) FILTER (WHERE post > pre) AS up, count(*) FILTER (WHERE post = pre) AS same,
           count(*) FILTER (WHERE post < pre) AS down
    FROM pairs WHERE pre < 90 AND chapter_id IN (SELECT chapter_id FROM shown)
  ),
  completion AS (
    SELECT count(*) AS pre_done, count(*) FILTER (WHERE g.post_score IS NOT NULL) AS post_done
    FROM public.chapter_gains g JOIN elig e ON e.id = g.student_id
    WHERE g.pre_status = 'done' AND g.pre_done_at >= p_from AND g.pre_done_at < p_to
  ),
  pre_uptake AS (
    SELECT count(*) FILTER (WHERE g.pre_status = 'done') AS done,
           count(*) FILTER (WHERE g.pre_status = 'skipped') AS skipped,
           count(*) FILTER (WHERE g.pre_status = 'expired') AS expired,
           count(*) FILTER (WHERE g.pre_status IN ('offered', 'started')) AS open
    FROM public.chapter_gains g JOIN elig e ON e.id = g.student_id
    WHERE g.created_at >= p_from AND g.created_at < p_to
  ),
  -- Counterbalancing check: pre-test averages per form (the form was random, so they should be close).
  form_check AS (
    SELECT g.pre_form AS form, count(*) AS n, avg(100.0 * g.pre_score / g.pre_max) AS pre
    FROM public.chapter_gains g JOIN elig e ON e.id = g.student_id
    WHERE g.pre_status = 'done' AND g.pre_max > 0 AND g.pre_done_at >= p_from AND g.pre_done_at < p_to
    GROUP BY g.pre_form
  ),
  -- ---------- growth + retention ----------
  signups AS (
    SELECT date_trunc('week', e.created_at AT TIME ZONE 'Asia/Kolkata')::date AS week, count(*) AS n
    FROM elig e WHERE e.created_at >= p_from AND e.created_at < p_to GROUP BY 1
  ),
  cohort AS (
    SELECT e.id, (e.created_at AT TIME ZONE 'Asia/Kolkata')::date AS d0,
           date_trunc('week', e.created_at AT TIME ZONE 'Asia/Kolkata')::date AS week
    FROM elig e WHERE e.created_at >= p_from AND e.created_at < p_to
  ),
  ret AS (
    SELECT c.week, count(*) AS size,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.student_active_days a
                                          WHERE a.student_id = c.id AND a.day >= c.d0 + 1)) AS r1,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.student_active_days a
                                          WHERE a.student_id = c.id AND a.day >= c.d0 + 7)) AS r7,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.student_active_days a
                                          WHERE a.student_id = c.id AND a.day >= c.d0 + 30)) AS r30
    FROM cohort c GROUP BY c.week
  ),
  active AS (
    SELECT count(DISTINCT a.student_id) AS n
    FROM public.student_active_days a JOIN elig e ON e.id = a.student_id
    WHERE a.day >= v_d0 AND a.day <= v_d1
  ),
  learned AS (
    SELECT count(*) AS n FROM public.class_entries ce JOIN elig e ON e.id = ce.student_id
    WHERE ce.learned_at >= p_from AND ce.learned_at < p_to
  ),
  -- ---------- money ----------
  money AS (
    SELECT coalesce(sum(l.delta_paise) FILTER (WHERE l.kind = 'topup'), 0) AS topup_paise,
           count(*) FILTER (WHERE l.kind = 'topup') AS topups,
           count(DISTINCT l.student_id) FILTER (WHERE l.kind = 'topup') AS payers,
           coalesce(-sum(l.delta_paise) FILTER (WHERE l.kind IN ('charge', 'refund')), 0) AS used_paise
    FROM public.wallet_ledger l JOIN elig e ON e.id = l.student_id
    WHERE l.created_at >= p_from AND l.created_at < p_to
  ),
  topup_weeks AS (
    SELECT date_trunc('week', l.created_at AT TIME ZONE 'Asia/Kolkata')::date AS week,
           count(*) AS n, sum(l.delta_paise) AS paise
    FROM public.wallet_ledger l JOIN elig e ON e.id = l.student_id
    WHERE l.kind = 'topup' AND l.created_at >= p_from AND l.created_at < p_to GROUP BY 1
  ),
  ai AS (
    SELECT coalesce(sum(u.cost_inr), 0) AS cost_inr
    FROM public.model_usage u JOIN elig e ON e.id = u.user_id
    WHERE u.created_at >= p_from AND u.created_at < p_to
  )
  SELECT jsonb_build_object(
    'from', p_from, 'to', p_to, 'generated_at', now(), 'min_n', min_n,
    'students_total', (SELECT count(*) FROM elig),
    'learning', jsonb_build_object(
      'chapters', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'chapter_id', b.chapter_id, 'number', b.number, 'title', b.title_en, 'subject', b.subject_code,
          'status', CASE WHEN b.n >= min_n THEN 'ok' ELSE 'n<10' END,
          'n', CASE WHEN b.n >= min_n THEN b.n END,
          'n_ceiling', CASE WHEN b.n >= min_n THEN b.n_ceiling END,
          'pre_pct', CASE WHEN b.n >= min_n THEN round(b.pre, 1) END,
          'post_pct', CASE WHEN b.n >= min_n THEN round(b.post, 1) END,
          'gain_pts', CASE WHEN b.n >= min_n THEN round(b.post - b.pre, 1) END,
          'normalized_gain', CASE WHEN b.n >= min_n THEN round((b.post - b.pre) / (100 - b.pre), 2) END,
          'improved_pct', CASE WHEN b.n >= min_n THEN round(100.0 * b.up / b.n) END,
          'same_pct', CASE WHEN b.n >= min_n THEN round(100.0 * b.same / b.n) END,
          'dropped_pct', CASE WHEN b.n >= min_n THEN round(100.0 * b.down / b.n) END
        ) ORDER BY b.subject_code, b.number) FROM by_ch b), '[]'::jsonb),
      'overall', (SELECT CASE WHEN o.n >= min_n THEN jsonb_build_object(
          'status', 'ok', 'n', o.n, 'pre_pct', round(o.pre, 1), 'post_pct', round(o.post, 1),
          'gain_pts', round(o.post - o.pre, 1), 'normalized_gain', round((o.post - o.pre) / (100 - o.pre), 2),
          'improved_pct', round(100.0 * o.up / o.n), 'same_pct', round(100.0 * o.same / o.n),
          'dropped_pct', round(100.0 * o.down / o.n))
        ELSE jsonb_build_object('status', 'n<10') END FROM overall o),
      'post_completion', (SELECT jsonb_build_object(
          'pre_done', c.pre_done,
          'status', CASE WHEN c.pre_done >= min_n THEN 'ok' ELSE 'n<10' END,
          'post_done_pct', CASE WHEN c.pre_done >= min_n THEN round(100.0 * c.post_done / c.pre_done) END)
        FROM completion c),
      'pre_uptake', (SELECT to_jsonb(u) FROM pre_uptake u),
      'form_check', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'form', f.form, 'status', CASE WHEN f.n >= min_n THEN 'ok' ELSE 'n<10' END,
          'n', CASE WHEN f.n >= min_n THEN f.n END,
          'pre_pct', CASE WHEN f.n >= min_n THEN round(f.pre, 1) END) ORDER BY f.form) FROM form_check f), '[]'::jsonb)
    ),
    'signups_by_week', coalesce((SELECT jsonb_agg(jsonb_build_object('week', s.week, 'n', s.n) ORDER BY s.week)
                                 FROM signups s), '[]'::jsonb),
    'retention', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'week', r.week, 'size', r.size,
        'day1', private.retention_cell(r.r1, r.size, r.week + 6 + 1 <= v_today, min_n),
        'day7', private.retention_cell(r.r7, r.size, r.week + 6 + 7 <= v_today, min_n),
        'day30', private.retention_cell(r.r30, r.size, r.week + 6 + 30 <= v_today, min_n)
      ) ORDER BY r.week) FROM ret r), '[]'::jsonb),
    'activity', (SELECT jsonb_build_object(
        'active_students', a.n, 'sections_learned', l.n,
        'status', CASE WHEN a.n >= min_n THEN 'ok' ELSE 'n<10' END,
        'sections_per_active_student', CASE WHEN a.n >= min_n THEN round(l.n::numeric / a.n, 2) END)
      FROM active a, learned l),
    'money', (SELECT jsonb_build_object(
        'topup_paise', m.topup_paise, 'topups', m.topups, 'paying_students', m.payers,
        'credits_used_paise', m.used_paise, 'ai_cost_inr', round(ai.cost_inr, 2),
        'status', CASE WHEN m.payers >= min_n THEN 'ok' ELSE 'n<10' END,
        'avg_topup_paise_per_payer', CASE WHEN m.payers >= min_n THEN round(m.topup_paise::numeric / m.payers) END,
        'credits_used_paise_per_payer_month',
          CASE WHEN m.payers >= min_n THEN round(m.used_paise::numeric / m.payers / v_months) END,
        'ai_cost_inr_per_payer_month',
          CASE WHEN m.payers >= min_n THEN round(ai.cost_inr / m.payers / v_months, 2) END)
      FROM money m, ai),
    'topups_by_week', coalesce((SELECT jsonb_agg(jsonb_build_object('week', t.week, 'n', t.n, 'paise', t.paise)
                                ORDER BY t.week) FROM topup_weeks t), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.founder_metrics(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.founder_metrics(timestamptz, timestamptz) TO authenticated;

-- One retention cell: { status: ok | n<10 | too_young, pct }.
CREATE FUNCTION private.retention_cell(p_kept bigint, p_size bigint, p_mature boolean, p_min integer)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE
    WHEN NOT p_mature THEN jsonb_build_object('status', 'too_young', 'pct', null)
    WHEN p_size < p_min THEN jsonb_build_object('status', 'n<10', 'pct', null)
    ELSE jsonb_build_object('status', 'ok', 'pct', round(100.0 * p_kept / p_size))
  END;
$$;
REVOKE ALL ON FUNCTION private.retention_cell(bigint, bigint, boolean, integer) FROM PUBLIC;
