-- MOCK BOARD EXAMS (owner 2026-12-09; design: featur-final.txt, repo root, gitignored).
-- The CBSE 2026-27 Science paper (code 086, 80 marks, 3 hours, 39 questions) has three sections BY SUBJECT:
-- Section A Biology (16 questions, 30 marks), B Chemistry (13, 25), C Physics (10, 25) (official SQP 2026-27).
-- A SUBJECT PAPER = that subject's section (our own practice paper; CBSE has none); the FINAL = all three sections.
--
--   mock_items     the bank: per subject one row per (slot = question number in the section, version). Kinds: mcq,
--                  ar (assertion-reason), short2, short3, long5 (written, marked against a SCHEME of verified NCERT key
--                  points), case (a source text + parts A / B / C, each with its own scheme). Never readable by
--                  students: the paper and the review come from the functions below.
--   mock_attempts  one sitting. Paper assembled per student: one version per slot, never a version the student had in
--                  an earlier attempt (while unseen versions remain). Fee charged at the start (task_prices
--                  mock_subject / mock_final: Rs 0 WHILE TESTING, owner: Rs 10 / Rs 50 at launch). The FIRST finished
--                  attempt of a paper is the counted result, later ones are practice.
--   mock_answers   the student's answers + marks (code for mcq / ar; written ones by the mock-exam function: the
--                  class-check agent judges each scheme point, CODE counts the marks).
-- Unlock (owner, strict): a subject paper opens when EVERY assessed chapter of the subject has its before-class check
-- handed in, every section learned and its after-class check done; the final when all three subject papers are done.
-- Closed book: chapter_test_open() is also true during an open mock paper (the AI helpers refuse, as in the checks).

-- ---------------------------------------------------------------------------------------------------------------------
-- Prices (Rs 0 while testing)
-- ---------------------------------------------------------------------------------------------------------------------
INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('mock_subject', 0, 'Mock board exam: one subject paper', 40),
  ('mock_final',   0, 'Mock board exam: the full paper', 41)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label;

-- ---------------------------------------------------------------------------------------------------------------------
-- The bank
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE public.mock_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code  text NOT NULL REFERENCES public.subjects(code) ON UPDATE CASCADE,
  slot          smallint NOT NULL CHECK (slot BETWEEN 1 AND 20),
  version       smallint NOT NULL CHECK (version BETWEEN 1 AND 12),
  chapter_id    uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('mcq', 'ar', 'short2', 'short3', 'long5', 'case')),
  marks         smallint NOT NULL CHECK (marks BETWEEN 1 AND 5),
  stem          text NOT NULL CHECK (char_length(stem) BETWEEN 10 AND 2500),
  options       jsonb CHECK (options IS NULL OR (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4)),
  answer_index  smallint CHECK (answer_index BETWEEN 0 AND 3),
  -- written: the marking scheme = [{id, point, quote, page_start, page_end, ref}] (one mark per point)
  points        jsonb CHECK (points IS NULL OR jsonb_typeof(points) = 'array'),
  -- case: [{label: 'A', question, marks, points: [...]}]
  parts         jsonb CHECK (parts IS NULL OR jsonb_typeof(parts) = 'array'),
  explanation   text CHECK (char_length(explanation) <= 1200),
  citations     jsonb NOT NULL DEFAULT '[]'::jsonb,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subject_code, slot, version),
  CHECK (CASE kind
    WHEN 'mcq'    THEN marks = 1 AND options IS NOT NULL AND answer_index IS NOT NULL
    WHEN 'ar'     THEN marks = 1 AND options IS NOT NULL AND answer_index IS NOT NULL
    WHEN 'short2' THEN marks = 2 AND points IS NOT NULL AND jsonb_array_length(points) = 2
    WHEN 'short3' THEN marks = 3 AND points IS NOT NULL AND jsonb_array_length(points) = 3
    WHEN 'long5'  THEN marks = 5 AND points IS NOT NULL AND jsonb_array_length(points) = 5
    WHEN 'case'   THEN marks = 4 AND parts IS NOT NULL AND jsonb_array_length(parts) BETWEEN 2 AND 4
  END)
);
CREATE INDEX mock_items_subject_idx ON public.mock_items (subject_code, slot) WHERE active;
ALTER TABLE public.mock_items ENABLE ROW LEVEL SECURITY;
-- no client policy / grant: students never read the bank directly
GRANT ALL ON public.mock_items TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- Attempts and answers
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE public.mock_attempts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id     uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  paper          text NOT NULL CHECK (paper IN ('biology', 'chemistry', 'physics', 'final')),
  status         text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'marking', 'done', 'expired')),
  -- [{"n": 1, "item": "<uuid>", "subject": "biology"}] in paper order
  items          jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
  fee_paise      integer NOT NULL DEFAULT 0 CHECK (fee_paise >= 0),
  charge_id      bigint,
  started_at     timestamptz NOT NULL DEFAULT now(),
  limit_seconds  integer NOT NULL CHECK (limit_seconds BETWEEN 600 AND 14400),
  submitted_at   timestamptz,
  overtime       boolean,
  score          numeric(6, 2),
  max_score      numeric(6, 2),
  -- numbers only: by section kind, by chapter, weak chapters with their sections (written by the function)
  summary        jsonb,
  counted        boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mock_attempts_student_idx ON public.mock_attempts (student_id, paper, started_at DESC);
-- one open paper at a time
CREATE UNIQUE INDEX mock_attempts_one_open ON public.mock_attempts (student_id) WHERE status IN ('started', 'marking');
ALTER TABLE public.mock_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mock_attempts: read own" ON public.mock_attempts FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid()));
GRANT SELECT (id, paper, status, fee_paise, started_at, limit_seconds, submitted_at, overtime, score, max_score, summary, counted, created_at)
  ON public.mock_attempts TO authenticated;
GRANT ALL ON public.mock_attempts TO service_role;

CREATE TABLE public.mock_answers (
  attempt_id      uuid NOT NULL REFERENCES public.mock_attempts(id) ON DELETE CASCADE,
  item_id         uuid NOT NULL REFERENCES public.mock_items(id) ON DELETE CASCADE,
  part            text NOT NULL DEFAULT '' CHECK (part IN ('', 'A', 'B', 'C', 'D')),
  selected_index  smallint CHECK (selected_index BETWEEN 0 AND 3),
  answer_text     text CHECK (char_length(answer_text) <= 3000),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'marked', 'failed')),
  tries           smallint NOT NULL DEFAULT 0,
  max_marks       smallint NOT NULL CHECK (max_marks BETWEEN 1 AND 5),
  marks_awarded   numeric(4, 1) CHECK (marks_awarded >= 0),
  -- [{id, status, studentQuote}] per scheme point (written answers)
  point_marks     jsonb,
  nice            text CHECK (char_length(nice) <= 400),
  PRIMARY KEY (attempt_id, item_id, part)
);
ALTER TABLE public.mock_answers ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.mock_answers TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- Unlock rule
-- ---------------------------------------------------------------------------------------------------------------------
-- Per assessed chapter of the subject (bank ready = chapter_tests_ready): STRICT (owner 2026-12-09: "only when all
-- pretests, chapters, posttests are completed"): the before-class check HANDED IN (pre_status 'done'; skipped / expired
-- / never taken do NOT count), every section learned, and the after-class check done.
CREATE FUNCTION public.mock_subject_progress(p_student uuid, p_subject text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'chapter_id', c.id, 'number', c.number, 'title', c.title_en,
    'sections', s.total, 'learned', s.learned,
    'pre', coalesce(g.pre_status, 'offered'), 'pre_score', g.pre_score, 'pre_max', g.pre_max,
    'post', g.post_score IS NOT NULL, 'post_score', g.post_score, 'post_max', g.post_max,
    'done', s.total > 0 AND s.learned = s.total AND g.pre_status = 'done' AND g.post_score IS NOT NULL
  ) ORDER BY c.number), '[]'::jsonb)
  FROM public.chapters c
  CROSS JOIN LATERAL (
    SELECT count(*) AS total, count(e.learned_at) AS learned
    FROM public.class_key_points k
    LEFT JOIN public.class_entries e ON e.topic_id = k.id AND e.student_id = p_student
    WHERE k.chapter_id = c.id
  ) s
  LEFT JOIN public.chapter_gains g ON g.student_id = p_student AND g.chapter_id = c.id
  WHERE c.subject_code = p_subject AND c.id IN (SELECT public.chapter_tests_ready());
$$;
REVOKE ALL ON FUNCTION public.mock_subject_progress(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mock_subject_progress(uuid, text) TO service_role;

CREATE FUNCTION public.mock_subject_ready(p_student uuid, p_subject text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_array_length(p) > 0 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p) x WHERE NOT (x->>'done')::boolean)
  FROM (SELECT public.mock_subject_progress(p_student, p_subject) AS p) q;
$$;
REVOKE ALL ON FUNCTION public.mock_subject_ready(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mock_subject_ready(uuid, text) TO service_role;

-- A paper's bank is ready when its subject(s) have every slot of the official section with >= 1 active version.
CREATE FUNCTION public.mock_bank_ready(p_subject text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT count(DISTINCT slot) = CASE p_subject WHEN 'biology' THEN 16 WHEN 'chemistry' THEN 13 WHEN 'physics' THEN 10 ELSE -1 END
  FROM public.mock_items WHERE subject_code = p_subject AND active;
$$;
REVOKE ALL ON FUNCTION public.mock_bank_ready(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mock_bank_ready(text) TO service_role;

CREATE FUNCTION public.mock_limit_seconds(p_paper text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  -- 3 hours for 80 marks: Biology 30 marks ~70 min, Chemistry / Physics 25 marks ~60 min
  SELECT CASE p_paper WHEN 'biology' THEN 4200 WHEN 'chemistry' THEN 3600 WHEN 'physics' THEN 3600 ELSE 10800 END;
$$;
GRANT EXECUTE ON FUNCTION public.mock_limit_seconds(text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- The student's view of a paper (no keys, no schemes)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.mock_paper_json(p_attempt uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'attempt_id', a.id, 'paper', a.paper, 'status', a.status, 'started_at', a.started_at,
    'limit_seconds', a.limit_seconds, 'fee_paise', a.fee_paise,
    'questions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'n', (x->>'n')::int, 'item_id', i.id, 'subject', i.subject_code, 'kind', i.kind, 'marks', i.marks,
        'stem', i.stem, 'options', i.options,
        'parts', CASE WHEN i.parts IS NULL THEN NULL ELSE (
          SELECT jsonb_agg(jsonb_build_object('label', p->>'label', 'question', p->>'question', 'marks', (p->>'marks')::int))
          FROM jsonb_array_elements(i.parts) p) END
      ) ORDER BY (x->>'n')::int)
      FROM jsonb_array_elements(a.items) x JOIN public.mock_items i ON i.id = (x->>'item')::uuid
    ), '[]'::jsonb)
  )
  FROM public.mock_attempts a WHERE a.id = p_attempt;
$$;
REVOKE ALL ON FUNCTION public.mock_paper_json(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mock_paper_json(uuid) TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- What the student sees on the "Mock board exams" card
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.mock_status()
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
      'price_paise', (SELECT price_paise FROM public.task_prices WHERE task = 'mock_subject'));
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

-- ---------------------------------------------------------------------------------------------------------------------
-- Start (or resume) a paper
--   -> { status: started | resumed | marking, paper } | { status: locked | not_ready | no_credits, ... }
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.start_mock_paper(p_paper text)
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

  -- Fee first (Rs 0 while testing: charge_task then records nothing and returns ok).
  v_charge := public.charge_task(CASE WHEN p_paper = 'final' THEN 'mock_final' ELSE 'mock_subject' END, 'mock:' || p_paper);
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

-- ---------------------------------------------------------------------------------------------------------------------
-- Review: only a FINISHED paper of the student's own (answers, keys, schemes with NCERT pages, marks, summary)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.mock_review(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt AND student_id = (SELECT auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'attempt_not_found' USING ERRCODE = 'P0002'; END IF;
  IF a.status <> 'done' THEN RAISE EXCEPTION 'not_finished' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object(
    'attempt_id', a.id, 'paper', a.paper, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
    'limit_seconds', a.limit_seconds, 'overtime', a.overtime, 'fee_paise', a.fee_paise, 'score', a.score,
    'max_score', a.max_score, 'summary', a.summary, 'counted', a.counted,
    'questions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'n', (x->>'n')::int, 'item_id', i.id, 'subject', i.subject_code, 'chapter_id', i.chapter_id,
        'chapter_number', c.number, 'kind', i.kind, 'marks', i.marks, 'stem', i.stem, 'options', i.options,
        'answer_index', i.answer_index, 'explanation', i.explanation, 'citations', i.citations,
        'points', i.points, 'parts', i.parts,
        'answers', coalesce((
          SELECT jsonb_agg(jsonb_build_object('part', m.part, 'selected_index', m.selected_index, 'answer_text', m.answer_text,
            'status', m.status, 'max_marks', m.max_marks, 'marks_awarded', m.marks_awarded, 'point_marks', m.point_marks, 'nice', m.nice)
            ORDER BY m.part)
          FROM public.mock_answers m WHERE m.attempt_id = a.id AND m.item_id = i.id), '[]'::jsonb)
      ) ORDER BY (x->>'n')::int)
      FROM jsonb_array_elements(a.items) x
      JOIN public.mock_items i ON i.id = (x->>'item')::uuid
      JOIN public.chapters c ON c.id = i.chapter_id
    ), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.mock_review(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mock_review(uuid) TO authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Closed book also during an open mock paper (same signature: the 8 AI functions already call it)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chapter_test_open(p_student uuid)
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
  ) OR EXISTS (
    SELECT 1 FROM public.mock_attempts m
    WHERE m.student_id = p_student AND m.status = 'started'
      AND now() <= m.started_at + make_interval(secs => m.limit_seconds + 30)
  );
$$;
REVOKE ALL ON FUNCTION public.chapter_test_open(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chapter_test_open(uuid) TO service_role;
