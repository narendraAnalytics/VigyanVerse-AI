-- SCAN EXAM PAPER, PHASE 1: "WRITE ON PAPER" MODE (owner-approved design 2026-12-13: scanexam.txt; build plan
-- scanexam-plan.md Task 1). The student writes a mock paper by hand, photographs the pages, and a background AI
-- examiner reads + marks it (queue `exam_scan` drained every minute by the exam-scan-worker Edge Function; the cron jobs
-- come in a later migration, after the worker is deployed).
--
--   mock_attempts.mode       'typed' (as before, instant) | 'paper' (new). Same fee in both modes.
--   paper 'chapter'          NEW optional per-chapter written test (Rs 5, 19 marks, 35 min, paper mode only, opens
--                            after the chapter's after-class check). Unlocks nothing, blocks nothing.
--   paper-mode states        started -> (hand in / time up) uploading -> (send / upload window over) reading ->
--                            marking -> done | failed (refund, by the worker). uploading + no pages by the deadline =
--                            expired, NO refund (owner 2026-12-13). Upload window = 30 min after the timer ENDS
--                            (server clock); one-time "Extend 15 min" when <= 5 min are left (max 45 min).
--   mock_scan_pages          one row per photographed page: the storage key, then the reader's transcript (TEXT is
--                            kept for re-checks; the PHOTO is deleted once the paper is marked, through the Storage
--                            API: SQL deletes on storage.objects are blocked by Supabase's protect_objects_delete).
--   bucket exam-scans        private, JPEG only, 4 MB. Path <student uid>/<attempt id>/<file>.jpg. The student may
--                            add (max 40), list and delete pages of their OWN attempt only while it is uploading.
--   queue exam_scan          messages {attempt, step:'read', page}. The worker reaches it only through the
--                            exam_scan_read / _archive / _send wrappers (service_role only), so pgmq_public is never
--                            exposed to the Data API.
-- Typed papers and the 10-question before / after checks are UNCHANGED.

CREATE EXTENSION IF NOT EXISTS pgmq;

-- ---------------------------------------------------------------------------------------------------------------------
-- Price: chapter written test Rs 5 (paper mode of a subject / final paper costs the same as typed: mock_<paper>)
-- ---------------------------------------------------------------------------------------------------------------------
INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('mock_chapter', 500, 'Written test (chapter)', 44)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label, sort = EXCLUDED.sort;

-- ---------------------------------------------------------------------------------------------------------------------
-- Attempts and answers: new columns
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE public.mock_attempts
  ADD COLUMN mode            text NOT NULL DEFAULT 'typed' CHECK (mode IN ('typed', 'paper')),
  ADD COLUMN chapter_id      uuid REFERENCES public.chapters(id) ON DELETE CASCADE,
  ADD COLUMN upload_deadline timestamptz,
  ADD COLUMN upload_extended boolean NOT NULL DEFAULT false,
  -- answer parts the examiner found on the pages but could not match to a question: [{label, text}]
  ADD COLUMN scan_unmatched  jsonb CHECK (scan_unmatched IS NULL OR jsonb_typeof(scan_unmatched) = 'array'),
  -- why a paper failed (shown to the student): 'no_labels' | 'unreadable' | 'gave_up'
  ADD COLUMN fail_reason     text CHECK (char_length(fail_reason) <= 60);

ALTER TABLE public.mock_attempts DROP CONSTRAINT mock_attempts_paper_check;
ALTER TABLE public.mock_attempts ADD CONSTRAINT mock_attempts_paper_check
  CHECK (paper IN ('biology', 'chemistry', 'physics', 'final', 'chapter'));
ALTER TABLE public.mock_attempts DROP CONSTRAINT mock_attempts_status_check;
ALTER TABLE public.mock_attempts ADD CONSTRAINT mock_attempts_status_check
  CHECK (status IN ('started', 'uploading', 'reading', 'marking', 'done', 'expired', 'failed'));
ALTER TABLE public.mock_attempts
  ADD CONSTRAINT mock_attempts_chapter_pair CHECK ((paper = 'chapter') = (chapter_id IS NOT NULL)),
  ADD CONSTRAINT mock_attempts_chapter_paper_mode CHECK (paper <> 'chapter' OR mode = 'paper'),
  ADD CONSTRAINT mock_attempts_scan_states CHECK (mode = 'paper' OR status NOT IN ('uploading', 'reading', 'failed')),
  ADD CONSTRAINT mock_attempts_upload_deadline CHECK (status <> 'uploading' OR upload_deadline IS NOT NULL);

-- one open paper at a time (open now also covers uploading + reading)
DROP INDEX public.mock_attempts_one_open;
CREATE UNIQUE INDEX mock_attempts_one_open ON public.mock_attempts (student_id)
  WHERE status IN ('started', 'uploading', 'reading', 'marking');
-- the sweep finds upload windows that are over
CREATE INDEX mock_attempts_uploading_idx ON public.mock_attempts (upload_deadline) WHERE status = 'uploading';
CREATE INDEX mock_attempts_chapter_idx ON public.mock_attempts (student_id, chapter_id) WHERE chapter_id IS NOT NULL;

GRANT SELECT (mode, chapter_id, upload_deadline, upload_extended, fail_reason) ON public.mock_attempts TO authenticated;

ALTER TABLE public.mock_answers
  ADD COLUMN rechecked            boolean NOT NULL DEFAULT false,
  ADD COLUMN marks_before_recheck numeric(4, 1) CHECK (marks_before_recheck >= 0);

-- ---------------------------------------------------------------------------------------------------------------------
-- Pages
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE public.mock_scan_pages (
  attempt_id   uuid NOT NULL REFERENCES public.mock_attempts(id) ON DELETE CASCADE,
  page_no      smallint NOT NULL CHECK (page_no BETWEEN 1 AND 40),
  storage_key  text NOT NULL CHECK (char_length(storage_key) <= 300),
  status       text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'read', 'failed')),
  tries        smallint NOT NULL DEFAULT 0 CHECK (tries >= 0),
  -- the reader's output: [{label, text, unsure}] segments in page order (text only, never the photo)
  transcript   jsonb CHECK (transcript IS NULL OR jsonb_typeof(transcript) = 'array'),
  read_by      text CHECK (char_length(read_by) <= 80),
  created_at   timestamptz NOT NULL DEFAULT now(),
  read_at      timestamptz,
  -- when the photo was removed from the bucket (the row and its text stay)
  deleted_at   timestamptz,
  PRIMARY KEY (attempt_id, page_no),
  UNIQUE (attempt_id, storage_key)
);
ALTER TABLE public.mock_scan_pages ENABLE ROW LEVEL SECURITY;
-- no client policy / grant: students see page counts through mock_status() only
GRANT ALL ON public.mock_scan_pages TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- Bucket + policies
-- ---------------------------------------------------------------------------------------------------------------------
-- Versioning stays DISABLED (Supabase Storage versioning, public alpha Dec 2026, keeps a deleted file as an earlier
-- version): a deleted page photo must really be gone. Never turn it on for this bucket.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types, versioning_status)
VALUES ('exam-scans', 'exam-scans', false, 4194304, ARRAY['image/jpeg'], 'DISABLED')
ON CONFLICT (id) DO NOTHING;

-- Is <owner>/<attempt>/ the caller's own paper-mode attempt, still in its upload window? p_adding: also fewer than 40
-- pages so far. Used by the storage policies (runs as the caller; SECURITY DEFINER so it can read the columns the
-- student is not granted and count the folder).
CREATE FUNCTION public.exam_scan_folder_open(p_owner text, p_attempt text, p_adding boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT p_owner = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1 FROM public.mock_attempts a
      WHERE a.id::text = p_attempt AND a.student_id = (SELECT auth.uid()) AND a.mode = 'paper'
        AND a.status = 'uploading' AND now() <= a.upload_deadline + interval '2 minutes')
    AND (NOT p_adding OR (
      SELECT count(*) FROM storage.objects o
      WHERE o.bucket_id = 'exam-scans' AND o.name LIKE p_owner || '/' || p_attempt || '/%') < 40);
$$;
REVOKE ALL ON FUNCTION public.exam_scan_folder_open(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exam_scan_folder_open(text, text, boolean) TO authenticated;

-- upload (INSERT only: the browser uploads with upsert off), list / signed thumbnails (SELECT), remove a page
-- (DELETE + SELECT). No UPDATE: a page is replaced by delete + new upload.
CREATE POLICY exam_scans_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'exam-scans'
    AND array_length(storage.foldername(name), 1) = 2
    AND public.exam_scan_folder_open((storage.foldername(name))[1], (storage.foldername(name))[2], true));
CREATE POLICY exam_scans_select ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'exam-scans'
    AND public.exam_scan_folder_open((storage.foldername(name))[1], (storage.foldername(name))[2], false));
CREATE POLICY exam_scans_delete ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'exam-scans'
    AND public.exam_scan_folder_open((storage.foldername(name))[1], (storage.foldername(name))[2], false));

-- ---------------------------------------------------------------------------------------------------------------------
-- Queue + worker wrappers (service_role only)
-- ---------------------------------------------------------------------------------------------------------------------
SELECT pgmq.create('exam_scan');

-- Up to p_qty messages, each hidden from other readers for p_vt seconds. read_ct lets the worker give up on a message
-- that keeps failing (poison message) instead of retrying it forever.
CREATE FUNCTION public.exam_scan_read(p_qty integer, p_vt integer)
RETURNS jsonb
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('msg_id', r.msg_id, 'read_ct', r.read_ct, 'message', r.message)
    ORDER BY r.msg_id), '[]'::jsonb)
  FROM pgmq.read('exam_scan', greatest(p_vt, 30), least(greatest(p_qty, 1), 20)) r;
$$;
REVOKE ALL ON FUNCTION public.exam_scan_read(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_scan_read(integer, integer) TO service_role;

CREATE FUNCTION public.exam_scan_archive(p_msg_id bigint)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT pgmq.archive('exam_scan', p_msg_id);
$$;
REVOKE ALL ON FUNCTION public.exam_scan_archive(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_scan_archive(bigint) TO service_role;

CREATE FUNCTION public.exam_scan_send(p_message jsonb, p_delay integer DEFAULT 0)
RETURNS bigint
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT pgmq.send('exam_scan', p_message, greatest(p_delay, 0));
$$;
REVOKE ALL ON FUNCTION public.exam_scan_send(jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_scan_send(jsonb, integer) TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- Chapter written test: the bank mix and the paper
-- ---------------------------------------------------------------------------------------------------------------------
-- 2 x short2, 2 x short3, 1 x long5, 1 x case of that chapter = 4 + 6 + 5 + 4 = 19 marks. Items come from the same bank
-- as the subject papers (mock_items, any slot / version whose chapter is this one).
CREATE FUNCTION public.mock_chapter_ready(p_chapter uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT count(*) FILTER (WHERE kind = 'short2') >= 2 AND count(*) FILTER (WHERE kind = 'short3') >= 2
     AND count(*) FILTER (WHERE kind = 'long5') >= 1 AND count(*) FILTER (WHERE kind = 'case') >= 1
  FROM public.mock_items WHERE chapter_id = p_chapter AND active;
$$;
REVOKE ALL ON FUNCTION public.mock_chapter_ready(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mock_chapter_ready(uuid) TO service_role;

-- [{n, item, subject}] in paper order; per kind the items this student has seen least, then at random. NULL when the
-- bank is not ready.
CREATE FUNCTION public.mock_chapter_items(p_student uuid, p_chapter uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_items jsonb := '[]'::jsonb;
  v_n integer := 0;
  r record;
BEGIN
  IF NOT public.mock_chapter_ready(p_chapter) THEN RETURN NULL; END IF;
  FOR r IN
    WITH need(kind, k, ord) AS (VALUES ('short2', 2, 1), ('short3', 2, 2), ('long5', 1, 3), ('case', 1, 4)),
    ranked AS (
      SELECT i.id, i.subject_code, i.kind, n.ord, n.k,
             row_number() OVER (PARTITION BY i.kind ORDER BY s.seen, random()) AS rn
      FROM public.mock_items i
      JOIN need n ON n.kind = i.kind
      LEFT JOIN LATERAL (
        SELECT count(*) AS seen FROM public.mock_attempts x, jsonb_array_elements(x.items) e
        WHERE x.student_id = p_student AND (e->>'item')::uuid = i.id
      ) s ON true
      WHERE i.chapter_id = p_chapter AND i.active
    )
    SELECT id, subject_code FROM ranked WHERE rn <= k ORDER BY ord, rn
  LOOP
    v_n := v_n + 1;
    v_items := v_items || jsonb_build_object('n', v_n, 'item', r.id, 'subject', r.subject_code);
  END LOOP;
  RETURN v_items;
END;
$$;
REVOKE ALL ON FUNCTION public.mock_chapter_items(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mock_chapter_items(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.mock_limit_seconds(p_paper text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  -- 3 hours for 80 marks: Biology 30 marks ~70 min, Chemistry / Physics 25 marks ~60 min; chapter test 19 marks 35 min
  SELECT CASE p_paper WHEN 'biology' THEN 4200 WHEN 'chemistry' THEN 3600 WHEN 'physics' THEN 3600
                      WHEN 'chapter' THEN 2100 ELSE 10800 END;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The student's view of a paper: + mode, chapter, upload window
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mock_paper_json(p_attempt uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'attempt_id', a.id, 'paper', a.paper, 'status', a.status, 'started_at', a.started_at,
    'limit_seconds', a.limit_seconds, 'fee_paise', a.fee_paise,
    'mode', a.mode, 'chapter_id', a.chapter_id, 'chapter_number', ch.number, 'chapter_title', ch.title_en,
    'submitted_at', a.submitted_at, 'upload_deadline', a.upload_deadline, 'upload_extended', a.upload_extended,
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
  FROM public.mock_attempts a
  LEFT JOIN public.chapters ch ON ch.id = a.chapter_id
  WHERE a.id = p_attempt;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Pages -> queue (internal helpers; no client grant)
-- ---------------------------------------------------------------------------------------------------------------------
-- The attempt's uploaded objects, oldest first.
CREATE FUNCTION public.exam_scan_objects(p_attempt uuid)
RETURNS TABLE (name text, created_at timestamptz, size bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT o.name, o.created_at, (o.metadata->>'size')::bigint
  FROM public.mock_attempts a
  JOIN storage.objects o ON o.bucket_id = 'exam-scans' AND o.name LIKE a.student_id::text || '/' || a.id::text || '/%'
  WHERE a.id = p_attempt
  ORDER BY o.created_at, o.name;
$$;
REVOKE ALL ON FUNCTION public.exam_scan_objects(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_scan_objects(uuid) TO service_role;

-- Pages in the given order -> page rows + one 'read' job each -> status reading. The caller holds the attempt's row lock.
CREATE FUNCTION public.exam_scan_enqueue(p_attempt uuid, p_keys text[])
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_i integer;
BEGIN
  FOR v_i IN 1 .. coalesce(array_length(p_keys, 1), 0) LOOP
    INSERT INTO public.mock_scan_pages (attempt_id, page_no, storage_key) VALUES (p_attempt, v_i, p_keys[v_i]);
    PERFORM pgmq.send('exam_scan', jsonb_build_object('attempt', p_attempt, 'step', 'read', 'page', v_i));
  END LOOP;
  UPDATE public.mock_attempts SET status = 'reading' WHERE id = p_attempt;
  RETURN coalesce(array_length(p_keys, 1), 0);
END;
$$;
REVOKE ALL ON FUNCTION public.exam_scan_enqueue(uuid, text[]) FROM PUBLIC, anon, authenticated;

-- The upload window is over: send whatever was uploaded (oldest first, max 40), or end the paper as not handed in
-- (expired, NO refund). Returns the new status. The caller holds the attempt's row lock.
CREATE FUNCTION public.exam_scan_close(p_attempt uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_keys text[];
BEGIN
  SELECT array_agg(name ORDER BY created_at, name) INTO v_keys
  FROM (SELECT name, created_at FROM public.exam_scan_objects(p_attempt) LIMIT 40) o;
  IF coalesce(array_length(v_keys, 1), 0) = 0 THEN
    UPDATE public.mock_attempts SET status = 'expired' WHERE id = p_attempt;
    RETURN 'expired';
  END IF;
  PERFORM public.exam_scan_enqueue(p_attempt, v_keys);
  RETURN 'reading';
END;
$$;
REVOKE ALL ON FUNCTION public.exam_scan_close(uuid) FROM PUBLIC, anon, authenticated;

-- A paper-mode attempt whose writing time ran out without "Hand in": hand it in at the end of the time.
CREATE FUNCTION public.exam_scan_auto_hand_in(p_attempt uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  UPDATE public.mock_attempts
  SET status = 'uploading', overtime = false,
      submitted_at = started_at + make_interval(secs => limit_seconds),
      upload_deadline = started_at + make_interval(secs => limit_seconds) + interval '30 minutes'
  WHERE id = p_attempt AND mode = 'paper' AND status = 'started';
$$;
REVOKE ALL ON FUNCTION public.exam_scan_auto_hand_in(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Start (or resume) a paper: + mode, + chapter written test
--   -> { status: started | resumed | marking | uploading | with_examiner, paper }
--    | { status: locked | not_ready | no_credits | other_open, ... }
-- ---------------------------------------------------------------------------------------------------------------------
DROP FUNCTION public.start_mock_paper(text);

CREATE FUNCTION public.start_mock_paper(p_paper text, p_mode text DEFAULT 'typed', p_chapter uuid DEFAULT NULL)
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
  v_ch_number smallint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_paper NOT IN ('biology', 'chemistry', 'physics', 'final', 'chapter') THEN RAISE EXCEPTION 'bad_paper' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_mode, '') NOT IN ('typed', 'paper') THEN RAISE EXCEPTION 'bad_mode' USING ERRCODE = '22023'; END IF;
  IF (p_paper = 'chapter') <> (p_chapter IS NOT NULL) THEN RAISE EXCEPTION 'bad_chapter' USING ERRCODE = '22023'; END IF;
  -- the chapter test is a written test: paper mode only
  IF p_paper = 'chapter' AND p_mode <> 'paper' THEN RAISE EXCEPTION 'bad_mode' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE profile_id = v_uid) THEN RAISE EXCEPTION 'students only' USING ERRCODE = '42501'; END IF;

  -- An open paper: resume it, show its upload screen, or report that the examiner has it. A writing time that ran
  -- out closes a typed paper (expired) and hands in a paper-mode one (its upload window then runs from the end of time).
  SELECT * INTO a FROM public.mock_attempts
  WHERE student_id = v_uid AND status IN ('started', 'uploading', 'reading', 'marking') FOR UPDATE;
  IF FOUND THEN
    IF a.mode = 'paper' AND a.status IN ('reading', 'marking') THEN
      RETURN jsonb_build_object('status', 'with_examiner', 'paper', public.mock_paper_json(a.id));
    END IF;
    IF a.status = 'marking' THEN
      RETURN jsonb_build_object('status', 'marking', 'paper', public.mock_paper_json(a.id));
    END IF;
    IF a.status = 'started' AND now() <= a.started_at + make_interval(secs => a.limit_seconds + 120) THEN
      IF a.paper <> p_paper OR a.chapter_id IS DISTINCT FROM p_chapter THEN
        RETURN jsonb_build_object('status', 'other_open', 'open_paper', a.paper, 'open_chapter', a.chapter_id);
      END IF;
      RETURN jsonb_build_object('status', 'resumed', 'paper', public.mock_paper_json(a.id));
    END IF;
    IF a.status = 'started' AND a.mode = 'typed' THEN
      UPDATE public.mock_attempts SET status = 'expired' WHERE id = a.id;
    ELSE
      IF a.status = 'started' THEN PERFORM public.exam_scan_auto_hand_in(a.id); END IF;
      SELECT * INTO a FROM public.mock_attempts WHERE id = a.id;
      IF now() <= a.upload_deadline + interval '2 minutes' THEN
        RETURN jsonb_build_object('status', 'uploading', 'paper', public.mock_paper_json(a.id));
      END IF;
      IF public.exam_scan_close(a.id) = 'reading' THEN
        RETURN jsonb_build_object('status', 'with_examiner', 'paper', public.mock_paper_json(a.id));
      END IF;
      -- no pages: expired, a new paper may start
    END IF;
  END IF;

  IF p_paper = 'chapter' THEN
    SELECT c.number INTO v_ch_number FROM public.chapters c
    WHERE c.id = p_chapter AND c.id IN (SELECT public.chapter_tests_ready());
    IF NOT FOUND OR NOT public.mock_chapter_ready(p_chapter) THEN RETURN jsonb_build_object('status', 'not_ready'); END IF;
    -- opens after the chapter's after-class check (optional: it unlocks nothing)
    IF NOT EXISTS (SELECT 1 FROM public.chapter_gains g
                   WHERE g.student_id = v_uid AND g.chapter_id = p_chapter AND g.post_score IS NOT NULL) THEN
      RETURN jsonb_build_object('status', 'locked');
    END IF;
  ELSE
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
  END IF;

  -- Fee first: Rs 10 a subject paper, Rs 50 the final, Rs 5 a chapter written test (task mock_<paper>); same in both modes.
  v_charge := public.charge_task('mock_' || p_paper,
    'mock:' || p_paper || CASE WHEN p_paper = 'chapter' THEN ':' || v_ch_number ELSE '' END || ':' || p_mode);
  IF NOT coalesce((v_charge->>'ok')::boolean, false) THEN
    RETURN jsonb_build_object('status', 'no_credits', 'balance_paise', v_charge->'balance_paise', 'price_paise', v_charge->'price_paise');
  END IF;

  IF p_paper = 'chapter' THEN
    v_items := public.mock_chapter_items(v_uid, p_chapter);
  ELSE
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
  END IF;

  INSERT INTO public.mock_attempts (student_id, paper, mode, chapter_id, items, fee_paise, charge_id, limit_seconds)
  VALUES (v_uid, p_paper, p_mode, p_chapter, v_items, coalesce((v_charge->>'price_paise')::integer, 0),
          (v_charge->>'charge_id')::bigint, public.mock_limit_seconds(p_paper))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('status', 'started', 'paper', public.mock_paper_json(v_id));
END;
$$;
REVOKE ALL ON FUNCTION public.start_mock_paper(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_mock_paper(text, text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Paper mode: hand in, extend, list uploads, send
-- ---------------------------------------------------------------------------------------------------------------------
-- "Pens down": started -> uploading. The upload window ends 30 min after the writing timer ENDS (not after the tap).
-- A repeat call returns the same window. -> { status, upload_deadline, upload_extended }
CREATE FUNCTION public.scan_hand_in(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt AND student_id = (SELECT auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'attempt_not_found' USING ERRCODE = 'P0002'; END IF;
  IF a.mode <> 'paper' THEN RAISE EXCEPTION 'bad_mode' USING ERRCODE = '22023'; END IF;
  IF a.status = 'started' THEN
    UPDATE public.mock_attempts
    SET status = 'uploading', submitted_at = now(),
        overtime = now() > started_at + make_interval(secs => limit_seconds + 120),
        upload_deadline = started_at + make_interval(secs => limit_seconds) + interval '30 minutes'
    WHERE id = a.id
    RETURNING * INTO a;
  END IF;
  IF a.status = 'uploading' AND now() > a.upload_deadline + interval '2 minutes' THEN
    PERFORM public.exam_scan_close(a.id);
    SELECT * INTO a FROM public.mock_attempts WHERE id = a.id;
  END IF;
  RETURN jsonb_build_object('status', a.status, 'upload_deadline', a.upload_deadline, 'upload_extended', a.upload_extended);
END;
$$;
REVOKE ALL ON FUNCTION public.scan_hand_in(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scan_hand_in(uuid) TO authenticated;

-- One-time "Extend 15 min", only when 5 minutes or less are left.
-- -> { upload_deadline } | { error: not_uploading | already_extended | too_early }
CREATE FUNCTION public.scan_extend(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt AND student_id = (SELECT auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'attempt_not_found' USING ERRCODE = 'P0002'; END IF;
  IF a.status <> 'uploading' OR now() > a.upload_deadline + interval '2 minutes' THEN
    RETURN jsonb_build_object('error', 'not_uploading');
  END IF;
  IF a.upload_extended THEN RETURN jsonb_build_object('error', 'already_extended'); END IF;
  IF a.upload_deadline - now() > interval '5 minutes' THEN RETURN jsonb_build_object('error', 'too_early'); END IF;
  UPDATE public.mock_attempts SET upload_deadline = upload_deadline + interval '15 minutes', upload_extended = true
  WHERE id = a.id RETURNING * INTO a;
  RETURN jsonb_build_object('upload_deadline', a.upload_deadline);
END;
$$;
REVOKE ALL ON FUNCTION public.scan_extend(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scan_extend(uuid) TO authenticated;

-- The pages uploaded so far (any device), oldest first: [{ key, created_at, size }]
CREATE FUNCTION public.scan_uploads(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.mock_attempts WHERE id = p_attempt AND student_id = (SELECT auth.uid())) THEN
    RAISE EXCEPTION 'attempt_not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('key', o.name, 'created_at', o.created_at, 'size', o.size)
                   ORDER BY o.created_at, o.name)
                   FROM public.exam_scan_objects(p_attempt) o), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.scan_uploads(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scan_uploads(uuid) TO authenticated;

-- "Send to my AI examiner": the pages in the student's order -> queue. Idempotent: a second call (double tap, a second
-- device) returns the same result without new rows or jobs. -> { status, pages } | { error: not_uploading, status }
CREATE FUNCTION public.scan_send(p_attempt uuid, p_keys text[])
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
  v_n integer := coalesce(array_length(p_keys, 1), 0);
  v_status text;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt AND student_id = (SELECT auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'attempt_not_found' USING ERRCODE = 'P0002'; END IF;
  IF a.mode <> 'paper' THEN RAISE EXCEPTION 'bad_mode' USING ERRCODE = '22023'; END IF;
  IF a.status IN ('reading', 'marking', 'done', 'failed') THEN
    RETURN jsonb_build_object('status', a.status, 'pages', (SELECT count(*) FROM public.mock_scan_pages WHERE attempt_id = a.id));
  END IF;
  IF a.status <> 'uploading' THEN RETURN jsonb_build_object('error', 'not_uploading', 'status', a.status); END IF;
  IF now() > a.upload_deadline + interval '2 minutes' THEN
    v_status := public.exam_scan_close(a.id);
    RETURN jsonb_build_object('status', v_status, 'pages', (SELECT count(*) FROM public.mock_scan_pages WHERE attempt_id = a.id));
  END IF;
  IF v_n NOT BETWEEN 1 AND 40
     OR (SELECT count(DISTINCT k) FROM unnest(p_keys) k) <> v_n
     OR EXISTS (SELECT 1 FROM unnest(p_keys) k
                WHERE k IS NULL OR k NOT IN (SELECT o.name FROM public.exam_scan_objects(a.id) o)) THEN
    RAISE EXCEPTION 'bad_pages' USING ERRCODE = '22023';
  END IF;
  PERFORM public.exam_scan_enqueue(a.id, p_keys);
  RETURN jsonb_build_object('status', 'reading', 'pages', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.scan_send(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scan_send(uuid, text[]) TO authenticated;

-- Cron (every minute, later migration): close upload windows that are over, and paper-mode papers whose writing time
-- and upload window both ran out without a hand-in. -> { closed, sent, expired }
CREATE FUNCTION public.exam_scan_sweep()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  r record;
  v_sent integer := 0;
  v_expired integer := 0;
BEGIN
  FOR r IN
    SELECT id, status FROM public.mock_attempts
    WHERE (status = 'uploading' AND now() > upload_deadline + interval '2 minutes')
       OR (status = 'started' AND mode = 'paper'
           AND now() > started_at + make_interval(secs => limit_seconds) + interval '32 minutes')
    FOR UPDATE SKIP LOCKED
  LOOP
    IF r.status = 'started' THEN PERFORM public.exam_scan_auto_hand_in(r.id); END IF;
    IF public.exam_scan_close(r.id) = 'reading' THEN v_sent := v_sent + 1; ELSE v_expired := v_expired + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('closed', v_sent + v_expired, 'sent', v_sent, 'expired', v_expired);
END;
$$;
REVOKE ALL ON FUNCTION public.exam_scan_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_scan_sweep() TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- The Exam Hall card: + chapter written tests, + paper-mode fields per attempt
-- ---------------------------------------------------------------------------------------------------------------------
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
    -- per assessed chapter: the optional written test (ready = enough written questions in the bank; unlocked = the
    -- after-class check is done)
    'chapter_tests', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'chapter_id', c.id, 'number', c.number, 'title', c.title_en, 'subject', c.subject_code,
        'ready', public.mock_chapter_ready(c.id),
        'unlocked', EXISTS (SELECT 1 FROM public.chapter_gains g
                            WHERE g.student_id = v_uid AND g.chapter_id = c.id AND g.post_score IS NOT NULL),
        'done_count', (SELECT count(*) FROM public.mock_attempts x
                       WHERE x.student_id = v_uid AND x.chapter_id = c.id AND x.status = 'done'),
        'last_attempt', (SELECT jsonb_build_object('id', x.id, 'status', x.status, 'score', x.score, 'max_score', x.max_score)
                         FROM public.mock_attempts x WHERE x.student_id = v_uid AND x.chapter_id = c.id
                         ORDER BY x.started_at DESC LIMIT 1)
      ) ORDER BY c.number)
      FROM public.chapters c WHERE c.id IN (SELECT public.chapter_tests_ready())), '[]'::jsonb),
    'chapter_price_paise', (SELECT price_paise FROM public.task_prices WHERE task = 'mock_chapter'),
    'attempts', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'paper', a.paper, 'status', a.status, 'score', a.score,
        'max_score', a.max_score, 'counted', a.counted, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
        'mode', a.mode, 'chapter_id', a.chapter_id, 'upload_deadline', a.upload_deadline,
        'upload_extended', a.upload_extended, 'fail_reason', a.fail_reason,
        'pages_total', p.total, 'pages_read', p.read)
        ORDER BY a.started_at DESC)
      FROM public.mock_attempts a
      CROSS JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (WHERE s.status <> 'waiting') AS read
        FROM public.mock_scan_pages s WHERE s.attempt_id = a.id
      ) p
      WHERE a.student_id = v_uid), '[]'::jsonb));
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Review: + mode, unmatched parts, fail reason, re-check fields. A failed paper shows only its reason (refunded; no
-- keys or schemes).
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mock_review(p_attempt uuid)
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
  IF a.status NOT IN ('done', 'failed') THEN RAISE EXCEPTION 'not_finished' USING ERRCODE = 'P0001'; END IF;
  RETURN jsonb_build_object(
    'attempt_id', a.id, 'paper', a.paper, 'status', a.status, 'mode', a.mode, 'chapter_id', a.chapter_id,
    'started_at', a.started_at, 'submitted_at', a.submitted_at,
    'limit_seconds', a.limit_seconds, 'overtime', a.overtime, 'fee_paise', a.fee_paise, 'score', a.score,
    'max_score', a.max_score, 'summary', a.summary, 'counted', a.counted,
    'unmatched', coalesce(a.scan_unmatched, '[]'::jsonb), 'fail_reason', a.fail_reason,
    'questions', CASE WHEN a.status = 'failed' THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'n', (x->>'n')::int, 'item_id', i.id, 'subject', i.subject_code, 'chapter_id', i.chapter_id,
        'chapter_number', c.number, 'kind', i.kind, 'marks', i.marks, 'stem', i.stem, 'options', i.options,
        'answer_index', i.answer_index, 'explanation', i.explanation, 'citations', i.citations,
        'points', i.points, 'parts', i.parts,
        'answers', coalesce((
          SELECT jsonb_agg(jsonb_build_object('part', m.part, 'selected_index', m.selected_index, 'answer_text', m.answer_text,
            'status', m.status, 'max_marks', m.max_marks, 'marks_awarded', m.marks_awarded, 'point_marks', m.point_marks,
            'nice', m.nice, 'rechecked', m.rechecked, 'marks_before_recheck', m.marks_before_recheck)
            ORDER BY m.part)
          FROM public.mock_answers m WHERE m.attempt_id = a.id AND m.item_id = i.id), '[]'::jsonb)
      ) ORDER BY (x->>'n')::int)
      FROM jsonb_array_elements(a.items) x
      JOIN public.mock_items i ON i.id = (x->>'item')::uuid
      JOIN public.chapters c ON c.id = i.chapter_id
    ), '[]'::jsonb) END);
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Closed book also while the pages are being photographed (the answers are written; no AI help before they are sent)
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
    WHERE m.student_id = p_student AND (
      (m.status = 'started' AND now() <= m.started_at + make_interval(secs => m.limit_seconds + 30))
      OR (m.status = 'uploading' AND now() <= m.upload_deadline + interval '2 minutes'))
  );
$$;
