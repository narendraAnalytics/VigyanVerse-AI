-- "SEND TO MY TEACHER" (owner 2026-12-17: teacher + AI together). A button on the Exam Hall RESULT page (not a third way
-- to write the paper): the AI examiner marks first, then the student may send the marked paper to the teacher of the
-- class they are in now. The teacher sees it tagged "Sent to you" (top of Papers), changes any mark (teacher_mark_change,
-- unchanged) and presses "Done checking"; the student sees "Waiting for your teacher" -> "Checked by your teacher".
-- Free (the paper fee already paid for the AI examiner); one send per paper. Leaving the class hides it at once
-- (the teacher steps still check "student is a member NOW" with private.teacher_sees).

CREATE TABLE public.paper_sends (
  attempt_id uuid PRIMARY KEY REFERENCES public.mock_attempts(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  class_id   uuid NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  done_at    timestamptz
);
CREATE INDEX paper_sends_class_idx ON public.paper_sends (class_id, sent_at DESC);
ALTER TABLE public.paper_sends ENABLE ROW LEVEL SECURITY;
-- no policies: read and written only through the steps below
REVOKE ALL ON public.paper_sends FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- Student steps
-- ---------------------------------------------------------------------------------------------------------------------
-- The send box on one of the caller's OWN papers: can it be sent (a class now), to whom, and what happened to it.
CREATE FUNCTION public.my_paper_send(p_attempt uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'teacher', (SELECT p.display_name FROM public.class_members m JOIN public.school_classes c ON c.id = m.class_id
                JOIN public.profiles p ON p.id = c.teacher_id WHERE m.student_id = a.student_id),
    'sent', (SELECT jsonb_build_object('at', ps.sent_at, 'done_at', ps.done_at, 'teacher', p.display_name)
             FROM public.paper_sends ps JOIN public.school_classes c ON c.id = ps.class_id
             LEFT JOIN public.profiles p ON p.id = c.teacher_id WHERE ps.attempt_id = a.id),
    'changed', (SELECT count(*) FROM public.exam_mark_reviews r WHERE r.attempt_id = a.id),
    'checked_score', a.score + (SELECT coalesce(sum(r.teacher_marks - coalesce(ma.marks_awarded, 0)), 0)
                                FROM public.exam_mark_reviews r JOIN public.mock_answers ma
                                  ON ma.attempt_id = r.attempt_id AND ma.item_id = r.item_id AND ma.part = r.part
                                WHERE r.attempt_id = a.id))
  FROM public.mock_attempts a
  WHERE a.id = p_attempt AND a.student_id = (SELECT auth.uid());
$$;

-- Send a marked paper to the teacher of the caller's class (once; a second press returns the same send).
CREATE FUNCTION public.paper_send(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_me     uuid := private.caller_student();
  v_status text;
  v_class  uuid;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'students_only' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.mock_attempts WHERE id = p_attempt AND student_id = v_me;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'not_your_paper' USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'done' THEN
    RAISE EXCEPTION 'paper_not_marked' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  SELECT class_id INTO v_class FROM public.class_members WHERE student_id = v_me;
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'no_class' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.paper_sends (attempt_id, student_id, class_id) VALUES (p_attempt, v_me, v_class)
  ON CONFLICT (attempt_id) DO NOTHING;
  RETURN public.my_paper_send(p_attempt);
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Teacher steps
-- ---------------------------------------------------------------------------------------------------------------------
-- "Done checking": the student's paper shows "Checked by your teacher" (also when every AI mark was right).
CREATE FUNCTION public.teacher_paper_done(p_class uuid, p_attempt uuid)
RETURNS timestamptz
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_student uuid;
  v_done    timestamptz;
BEGIN
  SELECT student_id INTO v_student FROM public.paper_sends WHERE attempt_id = p_attempt AND class_id = p_class;
  IF v_student IS NULL OR NOT private.teacher_sees(p_class, v_student) THEN
    RAISE EXCEPTION 'not_sent_to_you' USING ERRCODE = '42501';
  END IF;
  UPDATE public.paper_sends SET done_at = coalesce(done_at, now()) WHERE attempt_id = p_attempt RETURNING done_at INTO v_done;
  RETURN v_done;
END;
$$;

-- Same as before, plus each paper's send ("sent_at", "done_at": only a send to THIS class counts).
CREATE OR REPLACE FUNCTION public.teacher_student_results(p_class uuid, p_student uuid)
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
        'checked', (SELECT count(*) FROM public.exam_mark_reviews r WHERE r.attempt_id = a.id),
        'sent_at', ps.sent_at, 'done_at', ps.done_at)
        ORDER BY a.started_at DESC)
      FROM public.mock_attempts a LEFT JOIN public.chapters ch ON ch.id = a.chapter_id
      LEFT JOIN public.paper_sends ps ON ps.attempt_id = a.id AND ps.class_id = p_class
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

-- Same as before, plus the send on the paper header.
CREATE OR REPLACE FUNCTION public.teacher_paper(p_class uuid, p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
  s public.paper_sends%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt;
  IF NOT FOUND OR NOT private.teacher_sees(p_class, a.student_id) THEN
    RAISE EXCEPTION 'not_in_your_class' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.paper_sends WHERE attempt_id = p_attempt AND class_id = p_class;
  RETURN jsonb_build_object(
    'paper', jsonb_build_object('id', a.id, 'student', a.student_id, 'paper', a.paper, 'mode', a.mode,
                                'status', a.status, 'score', a.score, 'max', a.max_score, 'at', a.submitted_at,
                                'sent_at', s.sent_at, 'done_at', s.done_at),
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

-- ---------------------------------------------------------------------------------------------------------------------
-- Step grants: signed-in users only (each step checks who is asking). CREATE OR REPLACE keeps the old grants.
-- ---------------------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.my_paper_send(uuid), public.paper_send(uuid), public.teacher_paper_done(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.my_paper_send(uuid), public.paper_send(uuid), public.teacher_paper_done(uuid, uuid)
  TO authenticated;
