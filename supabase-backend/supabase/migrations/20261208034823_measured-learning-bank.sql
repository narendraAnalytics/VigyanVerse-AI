-- Measured learning: two fixed forms -> a QUESTION BANK (owner 2026-12-08: students must not all get the same questions).
-- Fix forward on migration measured-learning (pushed the same day; its form table was still EMPTY and unused).
--
-- Each chapter has 10 SLOTS (section + style + difficulty) with up to 12 checked VERSIONS each (6 planned). A test =
-- one version per slot: the pre-test picks at random, the post-test (and any practice retake) picks versions the
-- student has NOT seen in this chapter's tests, then random. Versions of a slot test the same skill at the same level,
-- so pre and post scores stay comparable, and random picking replaces the A / B counterbalancing. A bad version can be
-- switched off (active = false) without breaking the slot. Tests can start when every slot has >= 2 active versions.

DROP TABLE public.chapter_test_forms;

CREATE TABLE public.chapter_test_items (
  chapter_id  uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  slot        smallint NOT NULL CHECK (slot BETWEEN 1 AND 10),
  version     smallint NOT NULL CHECK (version BETWEEN 1 AND 12),
  question_id uuid NOT NULL UNIQUE REFERENCES public.questions(id) ON DELETE RESTRICT,
  section_no  text NOT NULL CHECK (section_no ~ '^[0-9]{1,2}(\.[0-9]{1,2}){0,3}$'),
  style       text NOT NULL CHECK (style IN ('recall', 'apply', 'reason', 'compare')),
  difficulty  smallint NOT NULL CHECK (difficulty BETWEEN 1 AND 3),
  -- The slot's learning objective ("The student can ..."): every version tests it; gains can be reported per objective.
  objective   text NOT NULL CHECK (char_length(objective) BETWEEN 10 AND 300),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chapter_id, slot, version)
);

ALTER TABLE public.chapter_test_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chapter_test_items FROM anon, authenticated;
GRANT ALL ON public.chapter_test_items TO service_role;

-- No forms any more: the random version per slot does the counterbalancing.
ALTER TABLE public.assessments DROP CONSTRAINT assessments_test_form_kind;
ALTER TABLE public.assessments DROP COLUMN test_form;
ALTER TABLE public.chapter_gains DROP COLUMN pre_form;

-- ============================================================================
-- Which chapters can start tests: every slot 1-10 has >= 2 active versions.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.chapter_tests_ready()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT s.chapter_id FROM (
    SELECT i.chapter_id, i.slot FROM public.chapter_test_items i WHERE i.active
    GROUP BY i.chapter_id, i.slot HAVING count(*) >= 2
  ) s
  GROUP BY s.chapter_id HAVING count(*) = 10;
$$;

-- ============================================================================
-- start_chapter_test: same contract as before (started | resumed | no_test_yet | pre_closed | class_started | not_ready),
-- now one version per slot, unseen versions first.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.start_chapter_test(p_chapter uuid, p_kind text)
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
  v_limit    integer;
  v_seen     uuid[];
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
  IF NOT EXISTS (SELECT 1 FROM public.chapter_tests_ready() r WHERE r = p_chapter) THEN
    RETURN jsonb_build_object('status', 'no_test_yet');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('chapter_test:' || v_uid::text || ':' || p_chapter::text, 0));

  INSERT INTO public.chapter_gains (student_id, chapter_id) VALUES (v_uid, p_chapter)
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
  ELSE
    IF v_sections = 0 OR v_learned < v_sections THEN
      RETURN jsonb_build_object('status', 'not_ready', 'learned', v_learned, 'sections', v_sections);
    END IF;
  END IF;

  -- Every question this student already had in this chapter's tests.
  SELECT coalesce(array_agg(aq.question_id), '{}') INTO v_seen
  FROM public.assessment_questions aq JOIN public.assessments x ON x.id = aq.assessment_id
  WHERE x.student_id = v_uid AND x.chapter_id = p_chapter AND x.kind IN ('chapter_pre', 'chapter_post');

  INSERT INTO public.assessments (student_id, kind, chapter_id, language, planned_questions, timed)
  VALUES (v_uid, p_kind, p_chapter, 'en', 10, true)
  RETURNING * INTO a;

  INSERT INTO public.assessment_questions (assessment_id, question_id, position, marks, shared)
  SELECT a.id, pick.question_id, pick.slot, 1, true
  FROM (
    SELECT DISTINCT ON (i.slot) i.slot, i.question_id
    FROM public.chapter_test_items i
    WHERE i.chapter_id = p_chapter AND i.active
    ORDER BY i.slot, (i.question_id = ANY (v_seen)), random()
  ) pick;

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

CREATE OR REPLACE FUNCTION public.skip_chapter_pretest(p_chapter uuid)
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
  INSERT INTO public.chapter_gains (student_id, chapter_id, pre_status) VALUES (v_uid, p_chapter, 'skipped')
  ON CONFLICT (student_id, chapter_id) DO UPDATE
    SET pre_status = 'skipped'
    WHERE chapter_gains.pre_status IN ('offered', 'started');
  SELECT pre_status INTO v_status FROM public.chapter_gains WHERE student_id = v_uid AND chapter_id = p_chapter;
  RETURN v_status;
END;
$$;

-- ============================================================================
-- founder_metrics: the per-form check is replaced by a per-VERSION check (is any version much harder or easier than
-- the others of its slot? Shown only with >= 10 answers per version; the owner can switch a bad version off).
-- Everything else is unchanged from measured-learning.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.founder_metrics(p_from timestamptz DEFAULT '2026-11-01 00:00+05:30',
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
  -- Version check: share right per version vs its slot, PRE-TEST answers only (versions are picked at random there and
  -- nobody has been taught yet, so versions of one slot are comparable; post-tests prefer unseen versions).
  item_answers AS (
    SELECT i.chapter_id, i.slot, i.version, coalesce(er.is_correct, false) AS ok
    FROM public.assessments a
    JOIN elig e ON e.id = a.student_id
    JOIN public.assessment_questions aq ON aq.assessment_id = a.id
    JOIN public.chapter_test_items i ON i.question_id = aq.question_id
    LEFT JOIN public.student_answers sa ON sa.assessment_id = a.id AND sa.question_id = aq.question_id
    LEFT JOIN public.evaluation_results er ON er.answer_id = sa.id
    WHERE a.kind = 'chapter_pre' AND a.submitted_at >= p_from AND a.submitted_at < p_to
  ),
  item_stats AS (
    SELECT v.chapter_id, v.slot, v.version, count(*) AS n, avg(v.ok::int) * 100 AS pct,
           (SELECT avg(x.ok::int) * 100 FROM item_answers x WHERE x.chapter_id = v.chapter_id AND x.slot = v.slot) AS slot_pct
    FROM item_answers v GROUP BY v.chapter_id, v.slot, v.version
  ),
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
      -- Only versions answered >= 10 times; 'off_by' = points away from the slot average (flag above ~25).
      'version_check', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'chapter_id', s.chapter_id, 'slot', s.slot, 'version', s.version, 'n', s.n,
          'pct_right', round(s.pct), 'slot_pct_right', round(s.slot_pct), 'off_by', round(s.pct - s.slot_pct))
          ORDER BY abs(s.pct - s.slot_pct) DESC)
        FROM item_stats s WHERE s.n >= min_n), '[]'::jsonb)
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
