-- MOCK EXAM FEES (owner 2026-12-09): Rs 10 for each subject paper, Rs 50 for the final (full) paper, charged once when
-- a paper starts (a retake is a new paper with new questions, so it is charged again).
-- One task per paper, so the wallet ledger, "Recent activity" and the monthly receipt name the subject that was paid
-- for ("Mock board exam: Biology paper"). Replaces the Rs 0 testing task mock_subject (never charged: price 0).
INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('mock_biology',   1000, 'Mock board exam: Biology paper', 40),
  ('mock_chemistry', 1000, 'Mock board exam: Chemistry paper', 41),
  ('mock_physics',   1000, 'Mock board exam: Physics paper', 42),
  ('mock_final',     5000, 'Mock board exam: Full paper (final)', 43)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label, sort = EXCLUDED.sort;
DELETE FROM public.task_prices WHERE task = 'mock_subject';

-- mock_status and start_mock_paper: the fee of each paper is its own task (was mock_subject / mock_final).
CREATE OR REPLACE FUNCTION public.mock_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_sub text;
  v_out jsonb := '[]'::jsonb;
  v_ready boolean;
  v_all boolean := true;
  v_done_all boolean := true;
  v_bank_all boolean := true;
  v_bank boolean;
  v_done boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  FOREACH v_sub IN ARRAY ARRAY['biology', 'chemistry', 'physics'] LOOP
    v_ready := public.mock_subject_ready(v_uid, v_sub);
    v_bank := public.mock_bank_ready(v_sub);
    v_done := EXISTS (SELECT 1 FROM public.mock_attempts WHERE student_id = v_uid AND paper = v_sub AND status = 'done');
    v_all := v_all AND v_ready;
    v_bank_all := v_bank_all AND v_bank;
    v_done_all := v_done_all AND v_done;
    v_out := v_out || jsonb_build_object(
      'paper', v_sub, 'unlocked', v_ready, 'bank_ready', v_bank, 'finished', v_done,
      'chapters', public.mock_subject_progress(v_uid, v_sub),
      'limit_seconds', public.mock_limit_seconds(v_sub),
      'price_paise', (SELECT price_paise FROM public.task_prices WHERE task = 'mock_' || v_sub));
  END LOOP;
  v_out := v_out || jsonb_build_object(
    'paper', 'final', 'unlocked', v_all AND v_done_all, 'bank_ready', v_bank_all,
    'finished', EXISTS (SELECT 1 FROM public.mock_attempts WHERE student_id = v_uid AND paper = 'final' AND status = 'done'),
    'chapters', '[]'::jsonb, 'limit_seconds', public.mock_limit_seconds('final'),
    'price_paise', (SELECT price_paise FROM public.task_prices WHERE task = 'mock_final'));
  RETURN jsonb_build_object(
    'papers', v_out,
    'attempts', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'paper', a.paper, 'status', a.status, 'score', a.score,
        'max_score', a.max_score, 'counted', a.counted, 'started_at', a.started_at, 'submitted_at', a.submitted_at)
        ORDER BY a.started_at DESC)
      FROM public.mock_attempts a WHERE a.student_id = v_uid), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.mock_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mock_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.start_mock_paper(p_paper text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  a public.mock_attempts%ROWTYPE;
  v_subjects text[];
  v_sub text;
  v_slot smallint;
  v_item uuid;
  v_items jsonb := '[]'::jsonb;
  v_n integer := 0;
  v_charge jsonb;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_paper NOT IN ('biology', 'chemistry', 'physics', 'final') THEN RAISE EXCEPTION 'bad_paper' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE profile_id = v_uid) THEN RAISE EXCEPTION 'students only' USING ERRCODE = '42501'; END IF;

  -- An open paper: resume it while in time (+ 2 min grace), hand marking back, or close it as expired.
  SELECT * INTO a FROM public.mock_attempts WHERE student_id = v_uid AND status IN ('started', 'marking') FOR UPDATE;
  IF FOUND THEN
    IF a.status = 'marking' THEN
      RETURN jsonb_build_object('status', 'marking', 'paper', public.mock_paper_json(a.id));
    END IF;
    IF now() <= a.started_at + make_interval(secs => a.limit_seconds + 120) THEN
      IF a.paper <> p_paper THEN
        RETURN jsonb_build_object('status', 'other_open', 'open_paper', a.paper);
      END IF;
      RETURN jsonb_build_object('status', 'resumed', 'paper', public.mock_paper_json(a.id));
    END IF;
    UPDATE public.mock_attempts SET status = 'expired' WHERE id = a.id;
  END IF;

  v_subjects := CASE WHEN p_paper = 'final' THEN ARRAY['biology', 'chemistry', 'physics'] ELSE ARRAY[p_paper] END;
  FOREACH v_sub IN ARRAY v_subjects LOOP
    IF NOT public.mock_bank_ready(v_sub) THEN RETURN jsonb_build_object('status', 'not_ready'); END IF;
  END LOOP;
  IF p_paper = 'final' THEN
    FOREACH v_sub IN ARRAY v_subjects LOOP
      IF NOT public.mock_subject_ready(v_uid, v_sub)
         OR NOT EXISTS (SELECT 1 FROM public.mock_attempts WHERE student_id = v_uid AND paper = v_sub AND status = 'done') THEN
        RETURN jsonb_build_object('status', 'locked');
      END IF;
    END LOOP;
  ELSIF NOT public.mock_subject_ready(v_uid, p_paper) THEN
    RETURN jsonb_build_object('status', 'locked');
  END IF;

  -- Fee first: Rs 10 a subject paper, Rs 50 the final (task mock_<paper>).
  v_charge := public.charge_task('mock_' || p_paper, 'mock:' || p_paper);
  IF NOT coalesce((v_charge->>'ok')::boolean, false) THEN
    RETURN jsonb_build_object('status', 'no_credits', 'balance_paise', v_charge->'balance_paise', 'price_paise', v_charge->'price_paise');
  END IF;

  -- One version per slot: a version this student has never had, at random; when all were seen, the least seen one.
  FOREACH v_sub IN ARRAY v_subjects LOOP
    FOR v_slot IN SELECT DISTINCT slot FROM public.mock_items WHERE subject_code = v_sub AND active ORDER BY slot LOOP
      SELECT i.id INTO v_item
      FROM public.mock_items i
      LEFT JOIN LATERAL (
        SELECT count(*) AS seen FROM public.mock_attempts x, jsonb_array_elements(x.items) e
        WHERE x.student_id = v_uid AND (e->>'item')::uuid = i.id
      ) s ON true
      WHERE i.subject_code = v_sub AND i.slot = v_slot AND i.active
      ORDER BY s.seen, random()
      LIMIT 1;
      v_n := v_n + 1;
      v_items := v_items || jsonb_build_object('n', v_n, 'item', v_item, 'subject', v_sub);
    END LOOP;
  END LOOP;

  INSERT INTO public.mock_attempts (student_id, paper, items, fee_paise, charge_id, limit_seconds)
  VALUES (v_uid, p_paper, v_items, coalesce((v_charge->>'price_paise')::integer, 0), (v_charge->>'charge_id')::bigint,
          public.mock_limit_seconds(p_paper))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('status', 'started', 'paper', public.mock_paper_json(v_id));
END;
$$;
REVOKE ALL ON FUNCTION public.start_mock_paper(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_mock_paper(text) TO authenticated;
