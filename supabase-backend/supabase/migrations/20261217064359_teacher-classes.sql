-- TEACHER VIEW (owner 2026-12-17, design page "Teacher view design"): VigyanVerse is the only school for now; students
-- use their OWN accounts and join a teacher's class with a code; the teacher sees their Exam Hall papers + chapter
-- checks and can correct a mark (the AI's mark stays in mock_answers, never changed).
-- Owner's decisions: (1) the teacher also sees results from before the student joined (the join box says so);
-- (2) the student sees a corrected mark as "Checked by your teacher" + the note; (3) leaving hides everything at once;
-- (4) one class at a time, max 60 students; (5) teachers are made by a one-time script (school_teacher_invited); a
-- teacher account is never a student account.
-- The live student tables (mock_attempts, mock_answers, chapter_gains, students, profiles) get NO new policies: the
-- teacher reads them only through the guarded steps below, which check "active teacher, own class, student is a member
-- NOW" and return only exam / check fields (never email, chats, credits, photos).

-- =====================================================================================================================
-- Classes made for student accounts: a join code instead of a roll list (no parent-consent tick: each student joins
-- with their own account, owner rule 2026-11-15)
-- =====================================================================================================================
ALTER TABLE public.school_classes
  ADD COLUMN kind text NOT NULL DEFAULT 'roll_list' CHECK (kind IN ('roll_list', 'accounts')),
  ADD COLUMN join_code text UNIQUE CHECK (join_code ~ '^VV-[2-9A-HJ-NP-Z]{4}$'),
  ADD COLUMN code_made_at timestamptz,
  ALTER COLUMN consent_confirmed_at DROP NOT NULL,
  ADD CONSTRAINT school_classes_consent CHECK (kind = 'accounts' OR consent_confirmed_at IS NOT NULL),
  ADD CONSTRAINT school_classes_code CHECK ((kind = 'accounts') = (join_code IS NOT NULL));

-- One class per student at a time.
CREATE TABLE public.class_members (
  student_id uuid PRIMARY KEY REFERENCES public.students(profile_id) ON DELETE CASCADE,
  class_id   uuid NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
  joined_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX class_members_class_idx ON public.class_members (class_id);

-- The teacher's mark for one answer of a student's paper (the AI's stays in mock_answers.marks_awarded).
CREATE TABLE public.exam_mark_reviews (
  attempt_id    uuid NOT NULL,
  item_id       uuid NOT NULL,
  part          text NOT NULL,
  teacher_marks numeric(4, 1) NOT NULL CHECK (teacher_marks >= 0 AND teacher_marks * 2 = trunc(teacher_marks * 2)),
  note          text CHECK (char_length(note) <= 300),
  teacher_id    uuid NOT NULL,
  reviewed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, item_id, part),
  FOREIGN KEY (attempt_id, item_id, part) REFERENCES public.mock_answers(attempt_id, item_id, part) ON DELETE CASCADE
);

-- Every change, never edited (same lock as mark_changes).
CREATE TABLE public.exam_review_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attempt_id   uuid NOT NULL,
  item_id      uuid NOT NULL,
  part         text NOT NULL,
  teacher_id   uuid NOT NULL,
  ai_marks     numeric(4, 1),
  marks_before numeric(4, 1),
  marks_after  numeric(4, 1) NOT NULL,
  note         text CHECK (char_length(note) <= 300),
  at           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (attempt_id, item_id, part) REFERENCES public.mock_answers(attempt_id, item_id, part) ON DELETE CASCADE
);
CREATE INDEX exam_review_log_answer_idx ON public.exam_review_log (attempt_id, item_id, part);
CREATE TRIGGER exam_review_log_locked BEFORE UPDATE OR DELETE ON public.exam_review_log
  FOR EACH ROW EXECUTE FUNCTION private.school_log_locked();

ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_mark_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_review_log ENABLE ROW LEVEL SECURITY;

-- the student reads the teacher's marks on their OWN papers ("Checked by your teacher")
-- (students hold only column grants on mock_attempts, so the check runs as the owner)
CREATE FUNCTION public.is_my_attempt(p_attempt uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.mock_attempts a WHERE a.id = p_attempt AND a.student_id = (SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.is_my_attempt(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.is_my_attempt(uuid) TO authenticated;
CREATE POLICY "exam_mark_reviews: own papers" ON public.exam_mark_reviews FOR SELECT TO authenticated
  USING (public.is_my_attempt(attempt_id));

REVOKE ALL ON public.class_members, public.exam_mark_reviews, public.exam_review_log
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.exam_review_log_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (attempt_id, item_id, part, teacher_marks, note, reviewed_at) ON public.exam_mark_reviews TO authenticated;

-- =====================================================================================================================
-- Helpers
-- =====================================================================================================================
-- VV- + 4 characters without look-alikes (no 0 O 1 I): 32^4 = about a million codes.
CREATE FUNCTION private.new_class_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_abc  text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_b    bytea;
  v_code text;
BEGIN
  LOOP
    v_b := extensions.gen_random_bytes(4);
    v_code := 'VV-' || substr(v_abc, get_byte(v_b, 0) % 32 + 1, 1) || substr(v_abc, get_byte(v_b, 1) % 32 + 1, 1)
                    || substr(v_abc, get_byte(v_b, 2) % 32 + 1, 1) || substr(v_abc, get_byte(v_b, 3) % 32 + 1, 1);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.school_classes WHERE join_code = v_code);
  END LOOP;
  RETURN v_code;
END;
$$;
REVOKE ALL ON FUNCTION private.new_class_code() FROM PUBLIC, anon, authenticated, service_role;

-- Is this student a member of the caller's own class right now?
CREATE FUNCTION private.teacher_sees(p_class uuid, p_student uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT public.school_my_class(p_class)
     AND EXISTS (SELECT 1 FROM public.class_members m WHERE m.class_id = p_class AND m.student_id = p_student);
$$;
REVOKE ALL ON FUNCTION private.teacher_sees(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The caller as a student (a students row + role student), else NULL.
CREATE FUNCTION private.caller_student()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT s.profile_id FROM public.students s JOIN public.profiles p ON p.id = s.profile_id
  WHERE s.profile_id = (SELECT auth.uid()) AND p.role = 'student';
$$;
REVOKE ALL ON FUNCTION private.caller_student() FROM PUBLIC, anon, authenticated, service_role;

-- An open class for this code (accounts class, teacher active at an approved school), else NULL.
CREATE FUNCTION private.class_for_code(p_code text)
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
  WHERE c.kind = 'accounts' AND c.join_code = upper(btrim(p_code));
$$;
REVOKE ALL ON FUNCTION private.class_for_code(text) FROM PUBLIC, anon, authenticated, service_role;

-- =====================================================================================================================
-- Teacher steps
-- =====================================================================================================================
CREATE FUNCTION public.teacher_class_create(p_name text, p_year text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_school uuid := public.school_teacher_school();
  v_id     uuid;
  v_code   text := private.new_class_code();
BEGIN
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'not_a_teacher' USING ERRCODE = '42501';
  END IF;
  IF p_year IS NULL OR p_year !~ '^[0-9]{4}-[0-9]{2}$'
     OR (left(p_year, 4)::integer + 1) % 100 <> right(p_year, 2)::integer THEN
    RAISE EXCEPTION 'bad_year' USING ERRCODE = '22023', DETAIL = 'School year like 2026-27.';
  END IF;
  INSERT INTO public.school_classes (school_id, teacher_id, name, academic_year, year_ends_on, kind, join_code, code_made_at)
  VALUES (v_school, auth.uid(), btrim(p_name), p_year, make_date(left(p_year, 4)::integer + 1, 6, 30), 'accounts',
          v_code, now())
  RETURNING id INTO v_id;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, done_by)
  VALUES (v_school, v_id, auth.uid(), 'class_created', auth.uid());
  RETURN jsonb_build_object('id', v_id, 'code', v_code);
END;
$$;

-- "New code": the old code stops working (students already in the class stay).
CREATE FUNCTION public.teacher_class_new_code(p_class uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_code text := private.new_class_code();
BEGIN
  IF NOT public.school_my_class(p_class) OR NOT EXISTS (SELECT 1 FROM public.school_classes WHERE id = p_class AND kind = 'accounts') THEN
    RAISE EXCEPTION 'not_your_class' USING ERRCODE = '42501';
  END IF;
  UPDATE public.school_classes SET join_code = v_code, code_made_at = now() WHERE id = p_class;
  RETURN v_code;
END;
$$;

-- The teacher's classes (both kinds), newest first.
CREATE FUNCTION public.teacher_classes()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'year', c.academic_year, 'kind', c.kind, 'code', c.join_code,
    'students', (SELECT count(*) FROM public.class_members m WHERE m.class_id = c.id)) ORDER BY c.created_at DESC), '[]'::jsonb)
  FROM public.school_classes c WHERE public.school_my_class(c.id);
$$;

-- Effective mark of an answer: the teacher's if checked, else the AI's.
-- Class page: students with paper counts, latest paper, weakest chapter; class weakest chapters (exam answers).
CREATE FUNCTION public.teacher_class_overview(p_class uuid)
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
  WITH mem AS (
    SELECT m.student_id, m.joined_at FROM public.class_members m WHERE m.class_id = p_class
  ), ans AS (
    SELECT a.student_id, i.chapter_id, ma.max_marks,
           coalesce(r.teacher_marks, ma.marks_awarded, 0) AS got
    FROM mem JOIN public.mock_attempts a ON a.student_id = mem.student_id AND a.status = 'done'
    JOIN public.mock_answers ma ON ma.attempt_id = a.id
    JOIN public.mock_items i ON i.id = ma.item_id
    LEFT JOIN public.exam_mark_reviews r ON r.attempt_id = ma.attempt_id AND r.item_id = ma.item_id AND r.part = ma.part
  ), per_ch AS (
    SELECT student_id, chapter_id, sum(got) / nullif(sum(max_marks), 0) AS pct FROM ans GROUP BY 1, 2
  )
  SELECT jsonb_build_object(
    'class', (SELECT jsonb_build_object('id', c.id, 'name', c.name, 'year', c.academic_year, 'kind', c.kind,
                                        'code', c.join_code, 'students', (SELECT count(*) FROM mem))
              FROM public.school_classes c WHERE c.id = p_class),
    'students', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', mem.student_id, 'name', p.display_name, 'roll_no', s.roll_no, 'joined_at', mem.joined_at,
        'papers', (SELECT count(*) FROM public.mock_attempts a WHERE a.student_id = mem.student_id AND a.status = 'done'),
        'latest', (SELECT jsonb_build_object('paper', a.paper, 'score', a.score, 'max', a.max_score, 'at', a.submitted_at)
                   FROM public.mock_attempts a WHERE a.student_id = mem.student_id AND a.status = 'done'
                   ORDER BY a.submitted_at DESC NULLS LAST LIMIT 1),
        'weak', (SELECT ch.title_en FROM per_ch pc JOIN public.chapters ch ON ch.id = pc.chapter_id
                 WHERE pc.student_id = mem.student_id AND pc.pct < 0.6 ORDER BY pc.pct, ch.number LIMIT 1)
      ) ORDER BY s.roll_no)
      FROM mem JOIN public.students s ON s.profile_id = mem.student_id JOIN public.profiles p ON p.id = mem.student_id), '[]'::jsonb),
    'weak_chapters', coalesce((
      SELECT jsonb_agg(w ORDER BY (w->>'pct')::numeric) FROM (
        SELECT jsonb_build_object('chapter', ch.title_en, 'number', ch.number,
                                  'pct', round(100 * sum(ans.got) / nullif(sum(ans.max_marks), 0)),
                                  'students', count(DISTINCT ans.student_id)) AS w
        FROM ans JOIN public.chapters ch ON ch.id = ans.chapter_id
        GROUP BY ch.id, ch.title_en, ch.number
        ORDER BY sum(ans.got) / nullif(sum(ans.max_marks), 0), ch.number
        LIMIT 5) x), '[]'::jsonb))
  INTO v_res;
  RETURN v_res;
END;
$$;

-- One student: their papers (with the teacher-checked total) and chapter checks.
CREATE FUNCTION public.teacher_student_results(p_class uuid, p_student uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT private.teacher_sees(p_class, p_student) THEN
    RAISE EXCEPTION 'not_in_your_class' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'student', (SELECT jsonb_build_object('id', s.profile_id, 'name', p.display_name, 'roll_no', s.roll_no)
                FROM public.students s JOIN public.profiles p ON p.id = s.profile_id WHERE s.profile_id = p_student),
    'papers', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'paper', a.paper, 'mode', a.mode, 'chapter', ch.title_en, 'status', a.status, 'score', a.score,
        'max', a.max_score, 'at', a.submitted_at,
        'checked_score', a.score + (SELECT coalesce(sum(r.teacher_marks - coalesce(ma.marks_awarded, 0)), 0)
                                    FROM public.exam_mark_reviews r JOIN public.mock_answers ma
                                      ON ma.attempt_id = r.attempt_id AND ma.item_id = r.item_id AND ma.part = r.part
                                    WHERE r.attempt_id = a.id),
        'checked', (SELECT count(*) FROM public.exam_mark_reviews r WHERE r.attempt_id = a.id))
        ORDER BY a.started_at DESC)
      FROM public.mock_attempts a LEFT JOIN public.chapters ch ON ch.id = a.chapter_id
      WHERE a.student_id = p_student AND a.status IN ('done', 'marking', 'reading', 'failed')), '[]'::jsonb),
    'checks', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'chapter', ch.title_en, 'number', ch.number, 'subject', ch.subject_code,
        'before', CASE WHEN g.pre_status = 'done' THEN jsonb_build_object('score', g.pre_score, 'max', g.pre_max) END,
        'after', CASE WHEN g.post_score IS NOT NULL THEN jsonb_build_object('score', g.post_score, 'max', g.post_max) END)
        ORDER BY ch.number)
      FROM public.chapter_gains g JOIN public.chapters ch ON ch.id = g.chapter_id
      WHERE g.student_id = p_student AND (g.pre_status = 'done' OR g.post_score IS NOT NULL)), '[]'::jsonb));
END;
$$;

-- One paper, question by question: the question, the student's answer, AI mark + verdicts, the teacher's mark + note.
CREATE FUNCTION public.teacher_paper(p_class uuid, p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt;
  IF NOT FOUND OR NOT private.teacher_sees(p_class, a.student_id) THEN
    RAISE EXCEPTION 'not_in_your_class' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'paper', jsonb_build_object('id', a.id, 'student', a.student_id, 'paper', a.paper, 'mode', a.mode,
                                'status', a.status, 'score', a.score, 'max', a.max_score, 'at', a.submitted_at),
    'answers', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'n', (x.it->>'n')::integer, 'item', ma.item_id, 'part', ma.part, 'kind', i.kind, 'max', ma.max_marks,
        'question', i.stem,
        'part_question', (SELECT pp->>'question' FROM jsonb_array_elements(i.parts) pp WHERE pp->>'label' = ma.part LIMIT 1),
        'options', i.options, 'answer_index', i.answer_index, 'selected_index', ma.selected_index,
        'answer_text', ma.answer_text, 'ai_marks', ma.marks_awarded, 'ai_note', ma.nice,
        'verdicts', ma.point_marks,
        'scheme', (SELECT jsonb_agg(jsonb_build_object('id', pt->>'id', 'point', pt->>'point'))
                   FROM jsonb_array_elements(CASE WHEN ma.part = '' THEN i.points
                     ELSE (SELECT pp->'points' FROM jsonb_array_elements(i.parts) pp WHERE pp->>'label' = ma.part LIMIT 1) END) pt),
        'teacher_marks', r.teacher_marks, 'teacher_note', r.note)
        ORDER BY (x.it->>'n')::integer, ma.part)
      FROM public.mock_answers ma
      JOIN public.mock_items i ON i.id = ma.item_id
      LEFT JOIN LATERAL (SELECT e AS it FROM jsonb_array_elements(a.items) e WHERE e->>'item' = ma.item_id::text LIMIT 1) x ON true
      LEFT JOIN public.exam_mark_reviews r ON r.attempt_id = ma.attempt_id AND r.item_id = ma.item_id AND r.part = ma.part
      WHERE ma.attempt_id = p_attempt), '[]'::jsonb));
END;
$$;

-- Correct one answer's mark (half steps, 0..max). Writes the log line in the same step.
CREATE FUNCTION public.teacher_mark_change(p_class uuid, p_attempt uuid, p_item uuid, p_part text, p_marks numeric,
                                           p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_student uuid;
  v_status  text;
  ma        public.mock_answers%ROWTYPE;
  v_before  numeric;
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  SELECT student_id, status INTO v_student, v_status FROM public.mock_attempts WHERE id = p_attempt;
  IF v_student IS NULL OR NOT private.teacher_sees(p_class, v_student) THEN
    RAISE EXCEPTION 'not_in_your_class' USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'done' THEN
    RAISE EXCEPTION 'paper_not_marked' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  SELECT * INTO ma FROM public.mock_answers
  WHERE attempt_id = p_attempt AND item_id = p_item AND part = coalesce(p_part, '');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_answer' USING ERRCODE = 'P0002';
  END IF;
  IF p_marks IS NULL OR p_marks < 0 OR p_marks > ma.max_marks OR p_marks * 2 <> trunc(p_marks * 2) THEN
    RAISE EXCEPTION 'bad_mark' USING ERRCODE = '22023', DETAIL = 'From 0 to the question''s marks, in half steps.';
  END IF;
  IF char_length(v_note) > 300 THEN
    RAISE EXCEPTION 'note_too_long' USING ERRCODE = '22023';
  END IF;
  SELECT teacher_marks INTO v_before FROM public.exam_mark_reviews
  WHERE attempt_id = p_attempt AND item_id = ma.item_id AND part = ma.part FOR UPDATE;
  INSERT INTO public.exam_review_log (attempt_id, item_id, part, teacher_id, ai_marks, marks_before, marks_after, note)
  VALUES (p_attempt, ma.item_id, ma.part, auth.uid(), ma.marks_awarded, coalesce(v_before, ma.marks_awarded), p_marks, v_note);
  INSERT INTO public.exam_mark_reviews (attempt_id, item_id, part, teacher_marks, note, teacher_id)
  VALUES (p_attempt, ma.item_id, ma.part, p_marks, v_note, auth.uid())
  ON CONFLICT (attempt_id, item_id, part) DO UPDATE
    SET teacher_marks = EXCLUDED.teacher_marks, note = EXCLUDED.note, teacher_id = EXCLUDED.teacher_id, reviewed_at = now();
  RETURN jsonb_build_object('marks', p_marks, 'ai_marks', ma.marks_awarded);
END;
$$;

-- =====================================================================================================================
-- Student steps
-- =====================================================================================================================
-- Check a code before joining: class + teacher name and size, or NULL.
CREATE FUNCTION public.class_code_check(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_class uuid;
BEGIN
  IF private.caller_student() IS NULL THEN
    RAISE EXCEPTION 'students_only' USING ERRCODE = '42501';
  END IF;
  v_class := private.class_for_code(p_code);
  IF v_class IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT jsonb_build_object('name', c.name, 'year', c.academic_year, 'teacher', p.display_name,
                                    'full', (SELECT count(*) FROM public.class_members m WHERE m.class_id = c.id) >= 60)
          FROM public.school_classes c JOIN public.profiles p ON p.id = c.teacher_id WHERE c.id = v_class);
END;
$$;

-- Join with a code (leaves the old class). Returns the class like my_teacher_class().
CREATE FUNCTION public.class_join(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_me    uuid := private.caller_student();
  v_class uuid;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'students_only' USING ERRCODE = '42501';
  END IF;
  v_class := private.class_for_code(p_code);
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'bad_code' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.school_classes WHERE id = v_class FOR UPDATE;
  IF (SELECT count(*) FROM public.class_members WHERE class_id = v_class AND student_id <> v_me) >= 60 THEN
    RAISE EXCEPTION 'class_full' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.class_members (student_id, class_id) VALUES (v_me, v_class)
  ON CONFLICT (student_id) DO UPDATE SET class_id = EXCLUDED.class_id, joined_at = now()
    WHERE class_members.class_id IS DISTINCT FROM EXCLUDED.class_id;
  RETURN public.my_teacher_class();
END;
$$;

CREATE FUNCTION public.class_leave()
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  DELETE FROM public.class_members WHERE student_id = (SELECT auth.uid()) RETURNING true;
$$;

-- The caller's class (for the join box): name, teacher, joined at; NULL if none.
CREATE FUNCTION public.my_teacher_class()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object('name', c.name, 'year', c.academic_year, 'teacher', p.display_name, 'joined_at', m.joined_at)
  FROM public.class_members m JOIN public.school_classes c ON c.id = m.class_id
  LEFT JOIN public.profiles p ON p.id = c.teacher_id
  WHERE m.student_id = (SELECT auth.uid());
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Step grants: signed-in users only (each step checks who is asking)
-- ---------------------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.teacher_class_create(text, text), public.teacher_class_new_code(uuid),
  public.teacher_classes(), public.teacher_class_overview(uuid), public.teacher_student_results(uuid, uuid),
  public.teacher_paper(uuid, uuid), public.teacher_mark_change(uuid, uuid, uuid, text, numeric, text),
  public.class_code_check(text), public.class_join(text), public.class_leave(), public.my_teacher_class()
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.teacher_class_create(text, text), public.teacher_class_new_code(uuid),
  public.teacher_classes(), public.teacher_class_overview(uuid), public.teacher_student_results(uuid, uuid),
  public.teacher_paper(uuid, uuid), public.teacher_mark_change(uuid, uuid, uuid, text, numeric, text),
  public.class_code_check(text), public.class_join(text), public.class_leave(), public.my_teacher_class()
  TO authenticated;
