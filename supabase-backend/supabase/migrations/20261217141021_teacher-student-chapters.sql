-- WEAK CHAPTERS, one student at a time (owner 2026-12-17): on the teacher's Weak chapters page a click on a student's
-- name shows, on the left page, that student's chapters by subject (Physics / Chemistry / Biology, book order): the
-- Exam Hall score per chapter (teacher's changed marks count) and the before -> after chapter checks. The name lists on
-- the right page can be filtered by the paper a student wrote (Biology / Chemistry / Physics / Final): the overview
-- now carries "wrote" per student. Same guard as every teacher step: own class, the student is a member NOW.

CREATE FUNCTION public.teacher_student_chapters(p_class uuid, p_student uuid)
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
    'student', (SELECT jsonb_build_object('id', s.profile_id, 'name', p.display_name)
                FROM public.students s JOIN public.profiles p ON p.id = s.profile_id WHERE s.profile_id = p_student),
    'chapters', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ch.id, 'number', ch.number, 'title', ch.title_en, 'subject', ch.subject_code,
        'exam', (SELECT CASE WHEN sum(ma.max_marks) > 0 THEN
                   jsonb_build_object('got', sum(coalesce(r.teacher_marks, ma.marks_awarded, 0)), 'max', sum(ma.max_marks),
                                      'papers', count(DISTINCT a.id)) END
                 FROM public.mock_attempts a
                 JOIN public.mock_answers ma ON ma.attempt_id = a.id
                 JOIN public.mock_items i ON i.id = ma.item_id
                 LEFT JOIN public.exam_mark_reviews r ON r.attempt_id = ma.attempt_id AND r.item_id = ma.item_id AND r.part = ma.part
                 WHERE a.student_id = p_student AND a.status = 'done' AND i.chapter_id = ch.id),
        'before', (SELECT jsonb_build_object('score', g.pre_score, 'max', g.pre_max) FROM public.chapter_gains g
                   WHERE g.student_id = p_student AND g.chapter_id = ch.id AND g.pre_status = 'done'),
        'after', (SELECT jsonb_build_object('score', g.post_score, 'max', g.post_max) FROM public.chapter_gains g
                  WHERE g.student_id = p_student AND g.chapter_id = ch.id AND g.post_score IS NOT NULL))
        ORDER BY ch.number)
      FROM public.chapters ch
      WHERE ch.is_active AND ch.assessment_scope = 'summative' AND ch.number IS NOT NULL), '[]'::jsonb));
END;
$$;

-- Same as in teacher-classes, plus "wrote": the papers (biology / chemistry / physics / final / chapter) the student has
-- a marked attempt of.
CREATE OR REPLACE FUNCTION public.teacher_class_overview(p_class uuid)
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
        'wrote', (SELECT coalesce(jsonb_agg(DISTINCT a.paper), '[]'::jsonb) FROM public.mock_attempts a
                  WHERE a.student_id = mem.student_id AND a.status = 'done'),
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

REVOKE ALL ON FUNCTION public.teacher_student_chapters(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.teacher_student_chapters(uuid, uuid) TO authenticated;
