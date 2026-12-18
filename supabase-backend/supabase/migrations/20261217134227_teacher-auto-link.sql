-- TEACHER VIEW, made simple (owner 2026-12-17):
-- (1) No class codes for students: every student account (old and new) is linked to the VigyanVerse teacher's class
--     (the "house" class) by the server. A student may switch it off in Account ("Stop sharing my papers with my
--     teacher"); switched off = the teacher sees nothing at once, and the student is never linked again by itself.
-- (2) No "Send to my teacher" button: a paper goes to the teacher BY ITSELF the moment the AI examiner's marks are
--     ready (typed or written on paper; failed papers never). The student sees "Under teacher review", then "Checked by
--     your teacher" (up / same / down). After 7 days unchecked the student's box says "Marked by AI" instead (the teacher
--     may still check it later).
-- Class codes, class_join / class_leave / paper_send stay in the database for later (schools), unused by the app now.

-- =====================================================================================================================
-- The house class: at most one
-- =====================================================================================================================
ALTER TABLE public.school_classes
  ADD COLUMN is_house boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT school_classes_house_kind CHECK (NOT is_house OR kind = 'accounts');
CREATE UNIQUE INDEX school_classes_one_house ON public.school_classes ((true)) WHERE is_house;

-- Students who switched sharing off (kept so the server never links them again by itself).
CREATE TABLE public.class_optouts (
  student_id uuid PRIMARY KEY REFERENCES public.students(profile_id) ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.class_optouts ENABLE ROW LEVEL SECURITY;
-- no policies: read and written only through the steps below
REVOKE ALL ON public.class_optouts FROM PUBLIC, anon, authenticated, service_role;

-- The house class if its teacher is active at an approved school, else NULL.
CREATE FUNCTION private.house_class()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT c.id
  FROM public.school_classes c
  JOIN public.school_teachers t ON t.profile_id = c.teacher_id AND t.school_id = c.school_id AND t.status = 'active'
  JOIN public.schools s ON s.id = c.school_id AND s.status = 'approved'
  WHERE c.is_house;
$$;
REVOKE ALL ON FUNCTION private.house_class() FROM PUBLIC, anon, authenticated, service_role;

-- Link one student to the house class (not if sharing is off, not a non-student, never moves a student out of a class).
CREATE FUNCTION private.link_to_house(p_student uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_class uuid := private.house_class();
BEGIN
  IF v_class IS NULL
     OR EXISTS (SELECT 1 FROM public.class_optouts o WHERE o.student_id = p_student)
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_student AND p.role = 'student') THEN
    RETURN;
  END IF;
  INSERT INTO public.class_members (student_id, class_id) VALUES (p_student, v_class) ON CONFLICT (student_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION private.link_to_house(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- New students (the bookplate makes the students row) are linked at once.
CREATE FUNCTION private.students_link_house()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM private.link_to_house(NEW.profile_id);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.students_link_house() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER students_link_house AFTER INSERT ON public.students
  FOR EACH ROW EXECUTE FUNCTION private.students_link_house();

-- Pick the house class: the oldest account class of an active VigyanVerse teacher (live: the class the owner made on
-- 2026-12-17, renamed). None yet: make one for the first active teacher. No teacher at all (local): nothing.
DO $$
DECLARE
  v_class   uuid;
  v_teacher uuid;
  v_school  uuid;
BEGIN
  SELECT c.id INTO v_class
  FROM public.school_classes c
  JOIN public.school_teachers t ON t.profile_id = c.teacher_id AND t.school_id = c.school_id AND t.status = 'active'
  JOIN public.schools s ON s.id = c.school_id AND s.status = 'approved'
  WHERE c.kind = 'accounts'
  ORDER BY c.created_at
  LIMIT 1;
  IF v_class IS NULL THEN
    SELECT t.profile_id, t.school_id INTO v_teacher, v_school
    FROM public.school_teachers t JOIN public.schools s ON s.id = t.school_id AND s.status = 'approved'
    WHERE t.status = 'active'
    ORDER BY t.joined_at NULLS LAST
    LIMIT 1;
    IF v_teacher IS NULL THEN
      RETURN;
    END IF;
    INSERT INTO public.school_classes (school_id, teacher_id, name, academic_year, year_ends_on, kind, join_code, code_made_at)
    VALUES (v_school, v_teacher, 'VigyanVerse Class 10', '2026-27', DATE '2027-06-30', 'accounts', private.new_class_code(), now())
    RETURNING id INTO v_class;
    INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, done_by)
    VALUES (v_school, v_class, v_teacher, 'class_created', v_teacher);
  END IF;
  UPDATE public.school_classes SET is_house = true, name = 'VigyanVerse Class 10' WHERE id = v_class;
  -- every student account so far (a student in another class stays there)
  PERFORM private.link_to_house(s.profile_id) FROM public.students s;
END;
$$;

-- =====================================================================================================================
-- Papers go to the teacher by themselves when the AI's marks are ready
-- =====================================================================================================================
CREATE FUNCTION private.mock_attempts_send_teacher()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.paper_sends (attempt_id, student_id, class_id)
  SELECT NEW.id, NEW.student_id, m.class_id FROM public.class_members m WHERE m.student_id = NEW.student_id
  ON CONFLICT (attempt_id) DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.mock_attempts_send_teacher() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER mock_attempts_send_teacher_ins AFTER INSERT ON public.mock_attempts
  FOR EACH ROW WHEN (NEW.status = 'done') EXECUTE FUNCTION private.mock_attempts_send_teacher();
CREATE TRIGGER mock_attempts_send_teacher_upd AFTER UPDATE OF status ON public.mock_attempts
  FOR EACH ROW WHEN (NEW.status = 'done' AND OLD.status IS DISTINCT FROM 'done')
  EXECUTE FUNCTION private.mock_attempts_send_teacher();

-- =====================================================================================================================
-- Student steps
-- =====================================================================================================================
-- Account switch: is sharing on, and with whom. available = there is a teacher to share with.
CREATE FUNCTION public.my_teacher_share()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'on', EXISTS (SELECT 1 FROM public.class_members m WHERE m.student_id = me.id),
    'available', private.house_class() IS NOT NULL OR EXISTS (SELECT 1 FROM public.class_members m WHERE m.student_id = me.id),
    'teacher', coalesce(
      (SELECT p.display_name FROM public.class_members m JOIN public.school_classes c ON c.id = m.class_id
       JOIN public.profiles p ON p.id = c.teacher_id WHERE m.student_id = me.id),
      (SELECT p.display_name FROM public.school_classes c JOIN public.profiles p ON p.id = c.teacher_id
       WHERE c.id = private.house_class())))
  FROM (SELECT private.caller_student() AS id) me
  WHERE me.id IS NOT NULL;
$$;

-- Switch sharing off (the teacher sees nothing at once) or on again (back in the house class).
CREATE FUNCTION public.teacher_share_set(p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_me uuid := private.caller_student();
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'students_only' USING ERRCODE = '42501';
  END IF;
  IF p_on THEN
    DELETE FROM public.class_optouts WHERE student_id = v_me;
    PERFORM private.link_to_house(v_me);
  ELSE
    INSERT INTO public.class_optouts (student_id) VALUES (v_me) ON CONFLICT (student_id) DO UPDATE SET at = now();
    DELETE FROM public.class_members WHERE student_id = v_me;
  END IF;
  RETURN public.my_teacher_share();
END;
$$;

-- The status box on one of the caller's own papers. score = the AI's total; checked_score = with the teacher's marks
-- (only shown once done_at is set); expired = sent over 7 days ago and not checked ("Marked by AI").
CREATE OR REPLACE FUNCTION public.my_paper_send(p_attempt uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'teacher', (SELECT p.display_name FROM public.class_members m JOIN public.school_classes c ON c.id = m.class_id
                JOIN public.profiles p ON p.id = c.teacher_id WHERE m.student_id = a.student_id),
    'sent', (SELECT jsonb_build_object('at', ps.sent_at, 'done_at', ps.done_at, 'teacher', p.display_name,
                                       'expired', ps.done_at IS NULL AND ps.sent_at < now() - interval '7 days')
             FROM public.paper_sends ps JOIN public.school_classes c ON c.id = ps.class_id
             LEFT JOIN public.profiles p ON p.id = c.teacher_id WHERE ps.attempt_id = a.id),
    'score', a.score,
    'changed', (SELECT count(*) FROM public.exam_mark_reviews r WHERE r.attempt_id = a.id),
    'checked_score', a.score + (SELECT coalesce(sum(r.teacher_marks - coalesce(ma.marks_awarded, 0)), 0)
                                FROM public.exam_mark_reviews r JOIN public.mock_answers ma
                                  ON ma.attempt_id = r.attempt_id AND ma.item_id = r.item_id AND ma.part = r.part
                                WHERE r.attempt_id = a.id))
  FROM public.mock_attempts a
  WHERE a.id = p_attempt AND a.student_id = (SELECT auth.uid());
$$;

-- The Exam Hall tags: every one of the caller's papers that went to a teacher (teacher's total only once checked).
CREATE FUNCTION public.my_paper_sends()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'attempt', a.id, 'sent_at', ps.sent_at, 'done_at', ps.done_at, 'score', a.score,
    'expired', ps.done_at IS NULL AND ps.sent_at < now() - interval '7 days',
    'checked_score', CASE WHEN ps.done_at IS NOT NULL THEN
      a.score + (SELECT coalesce(sum(r.teacher_marks - coalesce(ma.marks_awarded, 0)), 0)
                 FROM public.exam_mark_reviews r JOIN public.mock_answers ma
                   ON ma.attempt_id = r.attempt_id AND ma.item_id = r.item_id AND ma.part = r.part
                 WHERE r.attempt_id = a.id) END)), '[]'::jsonb)
  FROM public.paper_sends ps JOIN public.mock_attempts a ON a.id = ps.attempt_id
  WHERE ps.student_id = (SELECT auth.uid()) AND a.student_id = (SELECT auth.uid());
$$;

-- =====================================================================================================================
-- Teacher steps
-- =====================================================================================================================
-- Same as before, plus is_house (the house class has no code to hand out).
CREATE OR REPLACE FUNCTION public.teacher_classes()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'year', c.academic_year, 'kind', c.kind, 'code', c.join_code, 'is_house', c.is_house,
    'students', (SELECT count(*) FROM public.class_members m WHERE m.class_id = c.id))
    ORDER BY c.is_house DESC, c.created_at DESC), '[]'::jsonb)
  FROM public.school_classes c WHERE public.school_my_class(c.id);
$$;

-- The Papers page in ONE step (the class may hold every student now): the class's papers, to-check first (oldest
-- first, fair queue), then the newest 300 others.
CREATE FUNCTION public.teacher_class_papers(p_class uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_res jsonb;
BEGIN
  IF NOT public.school_my_class(p_class) THEN
    RAISE EXCEPTION 'not_your_class' USING ERRCODE = '42501';
  END IF;
  WITH rows AS (
    SELECT a.id, a.paper, a.mode, ch.title_en AS chapter, a.status, a.score, a.max_score, a.submitted_at, a.started_at,
           m.student_id, p.display_name, ps.sent_at, ps.done_at,
           (ps.sent_at IS NOT NULL AND ps.done_at IS NULL) AS waiting
    FROM public.class_members m
    JOIN public.mock_attempts a ON a.student_id = m.student_id AND a.status IN ('done', 'marking', 'reading', 'failed')
    JOIN public.profiles p ON p.id = m.student_id
    LEFT JOIN public.chapters ch ON ch.id = a.chapter_id
    LEFT JOIN public.paper_sends ps ON ps.attempt_id = a.id AND ps.class_id = p_class
    WHERE m.class_id = p_class
  ), picked AS (
    SELECT * FROM rows WHERE waiting
    UNION ALL
    (SELECT * FROM rows WHERE NOT waiting ORDER BY submitted_at DESC NULLS LAST, started_at DESC LIMIT 300)
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id, 'paper', x.paper, 'mode', x.mode, 'chapter', x.chapter, 'status', x.status, 'score', x.score,
    'max', x.max_score, 'at', x.submitted_at, 'student_id', x.student_id, 'student_name', x.display_name,
    'checked_score', x.score + (SELECT coalesce(sum(r.teacher_marks - coalesce(ma.marks_awarded, 0)), 0)
                                FROM public.exam_mark_reviews r JOIN public.mock_answers ma
                                  ON ma.attempt_id = r.attempt_id AND ma.item_id = r.item_id AND ma.part = r.part
                                WHERE r.attempt_id = x.id),
    'checked', (SELECT count(*) FROM public.exam_mark_reviews r WHERE r.attempt_id = x.id),
    'sent_at', x.sent_at, 'done_at', x.done_at)
    ORDER BY x.waiting DESC,
             CASE WHEN x.waiting THEN x.sent_at END ASC,
             x.submitted_at DESC NULLS LAST), '[]'::jsonb)
  INTO v_res
  FROM picked x;
  RETURN v_res;
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Step grants: signed-in users only (each step checks who is asking). CREATE OR REPLACE keeps the old grants.
-- ---------------------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.my_teacher_share(), public.teacher_share_set(boolean), public.my_paper_sends(),
  public.teacher_class_papers(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.my_teacher_share(), public.teacher_share_set(boolean), public.my_paper_sends(),
  public.teacher_class_papers(uuid)
  TO authenticated;
