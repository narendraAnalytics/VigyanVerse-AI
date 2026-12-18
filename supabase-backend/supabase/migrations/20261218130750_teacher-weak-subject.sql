-- WEAK CHAPTERS BY SUBJECT (owner 2026-12-18): the teacher picks All subjects / Physics / Chemistry / Biology and sees
-- that subject's chapters, with a pie of "need help / 60% or more / not tested yet". So weak_chapters now lists EVERY
-- chapter the class answered (was the 5 lowest) and carries its subject; the page shows the 5 lowest for All subjects.
-- Also (owner 2026-12-18) each student's "latest" paper carries checked_score = the total with the teacher's changed
-- marks, so the class list says "last: Physics 6 / 25" like the student's own page (the AI's score stays in 'score').
-- Otherwise the same as in teacher-weak-detail (CREATE OR REPLACE keeps the grants).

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
        'latest', (SELECT jsonb_build_object('paper', a.paper, 'score', a.score, 'max', a.max_score, 'at', a.submitted_at,
                     'checked_score', a.score + (SELECT coalesce(sum(r.teacher_marks - coalesce(ma.marks_awarded, 0)), 0)
                                                 FROM public.exam_mark_reviews r JOIN public.mock_answers ma
                                                   ON ma.attempt_id = r.attempt_id AND ma.item_id = r.item_id AND ma.part = r.part
                                                 WHERE r.attempt_id = a.id))
                   FROM public.mock_attempts a WHERE a.student_id = mem.student_id AND a.status = 'done'
                   ORDER BY a.submitted_at DESC NULLS LAST LIMIT 1),
        'weak', (SELECT ch.title_en FROM per_ch pc JOIN public.chapters ch ON ch.id = pc.chapter_id
                 WHERE pc.student_id = mem.student_id AND pc.pct < 0.6 ORDER BY pc.pct, ch.number LIMIT 1),
        'weak_detail', (SELECT jsonb_build_object('number', ch.number, 'subject', ch.subject_code, 'pct', round(100 * pc.pct))
                        FROM per_ch pc JOIN public.chapters ch ON ch.id = pc.chapter_id
                        WHERE pc.student_id = mem.student_id AND pc.pct < 0.6 ORDER BY pc.pct, ch.number LIMIT 1)
      ) ORDER BY s.roll_no)
      FROM mem JOIN public.students s ON s.profile_id = mem.student_id JOIN public.profiles p ON p.id = mem.student_id), '[]'::jsonb),
    'weak_chapters', coalesce((
      SELECT jsonb_agg(w ORDER BY (w->>'pct')::numeric) FROM (
        SELECT jsonb_build_object('chapter', ch.title_en, 'number', ch.number, 'subject', ch.subject_code,
                                  'pct', round(100 * sum(ans.got) / nullif(sum(ans.max_marks), 0)),
                                  'students', count(DISTINCT ans.student_id)) AS w
        FROM ans JOIN public.chapters ch ON ch.id = ans.chapter_id
        GROUP BY ch.id, ch.title_en, ch.number, ch.subject_code
        ORDER BY sum(ans.got) / nullif(sum(ans.max_marks), 0), ch.number) x), '[]'::jsonb))
  INTO v_res;
  RETURN v_res;
END;
$$;
