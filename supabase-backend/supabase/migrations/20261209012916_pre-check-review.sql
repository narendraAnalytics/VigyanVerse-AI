-- Before-class check: answers + explanations right after it is handed in (owner 2026-12-09).
-- Until now quiz_review() refused a 'chapter_pre' assessment until the first after-class check of the chapter
-- ('review_after_post'). The owner wants the solutions shown as soon as the before-class check is finished.
-- Nothing else changes: own assessments only, submitted only; the after-class check still picks question versions the
-- student has not seen (start_chapter_test), so it does not repeat the before-class questions word for word.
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
