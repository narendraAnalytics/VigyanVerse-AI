-- SCHOOLS, TASK 1: tables + access rules for "Scan a whole class's papers (for schools)" (= Scan Exam Paper phase 2).
-- Plan: forschools.txt. Design reviewed + approved 2026-12-17 (Way A: separate school tables, the live student Exam
-- Hall tables are NOT touched; one teacher owns a class; report links 60 days; NO automatic year-end deletion).
-- Screens, the invite function, uploads, the worker and billing come in later tasks: this migration only adds the
-- tables, the rules and the guarded steps that change them.
--
-- WHO MAY DO WHAT
--   teacher  = profiles.role 'teacher' + an ACTIVE school_teachers row at an APPROVED school. Sees ONLY the classes they
--              own at THAT school: removal, a paused school or a move to another school cuts access at once (every
--              check asks all of it). Reads by RLS; marks, approval and report links change ONLY through the
--              SECURITY DEFINER steps below, which check the same thing.
--   owner    = admin: reads schools, teachers and the audit log; NEVER roll lists, readings or marks (accuracy numbers
--              only, school_accuracy()).
--   server   = service_role (Edge Functions). NOT "ALL" as elsewhere: the default privileges from grant-service-role are
--              REVOKED on these tables and the worker gets only the columns it writes. It can never read class_students
--              (names, emails), the logs or report links. Admin actions (Task 2) go through server-only steps.
--   students, anon = nothing.
-- LOGS: school_audit_log + mark_changes are written only inside the steps below; no client or server role may INSERT,
--   UPDATE or DELETE them (grants + trigger). mark_changes go only together with their class (school_class_delete).
-- REPORT LINKS: a 43-character random code; only its SHA-256 is stored. Opened only through report_link_open()
--   (server-only): live = not turned off, not expired (60 days), booklet approved.
-- RETENTION: a class records year_ends_on (30 June after its school year). Nothing is deleted automatically: the
--   teacher downloads the data (school_class_exported) and asks for deletion (school_class_ask_delete); the owner's
--   server step school_class_delete does it, after every page photo is gone, and logs it.

-- =====================================================================================================================
-- Tables
-- =====================================================================================================================
CREATE TABLE public.schools (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  city          text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 2 AND 60),
  state         text NOT NULL CHECK (char_length(btrim(state)) BETWEEN 2 AND 60),
  board_code    text NOT NULL DEFAULT 'CBSE' REFERENCES public.boards(code) ON UPDATE CASCADE,
  contact_email text NOT NULL CHECK (char_length(contact_email) <= 254 AND contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status        text NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'paused', 'closed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- One row per teacher account (a teacher belongs to one school at a time).
CREATE TABLE public.school_teachers (
  profile_id   uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  school_id    uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  subject_note text CHECK (char_length(subject_note) <= 60),
  status       text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'removed')),
  invited_at   timestamptz NOT NULL DEFAULT now(),
  joined_at    timestamptz,
  removed_at   timestamptz,
  CONSTRAINT school_teachers_removed CHECK ((status = 'removed') = (removed_at IS NOT NULL)),
  CONSTRAINT school_teachers_joined CHECK (status <> 'active' OR joined_at IS NOT NULL)
);
CREATE INDEX school_teachers_school_idx ON public.school_teachers (school_id);

-- Plain ids, no foreign keys: the log outlives what it describes. Never names or emails in detail.
CREATE TABLE public.school_audit_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id  uuid,
  class_id   uuid,
  profile_id uuid,
  action     text NOT NULL CHECK (action IN ('school_added', 'school_status', 'teacher_invited', 'teacher_joined',
                                             'teacher_removed', 'teacher_moved', 'class_created', 'class_moved',
                                             'class_exported', 'class_delete_asked', 'class_deleted',
                                             'booklet_reopened')),
  detail     text CHECK (char_length(detail) <= 200),
  done_by    uuid,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_audit_log_school_idx ON public.school_audit_log (school_id, at DESC);

CREATE TABLE public.school_classes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id            uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  -- NULL only if the teacher's account was deleted: the class stays with the school until the owner moves it
  teacher_id           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  name                 text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 30),
  academic_year        text NOT NULL CHECK (academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  year_ends_on         date NOT NULL,
  consent_confirmed_at timestamptz NOT NULL,
  exported_at          timestamptz,
  delete_asked_at      timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_classes_teacher_idx ON public.school_classes (teacher_id);
CREATE INDEX school_classes_school_idx ON public.school_classes (school_id);
CREATE UNIQUE INDEX school_classes_name_key ON public.school_classes (teacher_id, academic_year, lower(btrim(name)));

-- The roll list: minors' personal data. Only the class's teacher reads it; never the AI worker, never the owner.
CREATE TABLE public.class_students (
  class_id      uuid NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
  roll_no       text NOT NULL CHECK (roll_no ~ '^[A-Za-z0-9][A-Za-z0-9/-]{0,11}$'),
  student_name  text NOT NULL CHECK (char_length(btrim(student_name)) BETWEEN 1 AND 80),
  student_email text CHECK (student_email IS NULL OR (char_length(student_email) <= 254
                            AND student_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, roll_no)
);

-- A VigyanVerse paper given to the whole class (fixed question list, like mock_attempts.items). Created in Task 5.
CREATE TABLE public.class_tests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id     uuid NOT NULL REFERENCES public.school_classes(id) ON DELETE CASCADE,
  title        text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  paper        text NOT NULL CHECK (paper IN ('biology', 'chemistry', 'physics', 'final', 'chapter')),
  chapter_id   uuid REFERENCES public.chapters(id),
  -- [{"n": 1, "item": "<uuid>", "subject": "biology"}] in paper order
  items        jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) > 0),
  max_score    numeric(6, 1) NOT NULL CHECK (max_score > 0),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'marking', 'review', 'closed')),
  -- the teacher's estimate of marking the class by hand (for "hours saved", shown as an estimate)
  hand_minutes smallint CHECK (hand_minutes BETWEEN 1 AND 6000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  closed_at    timestamptz,
  CONSTRAINT class_tests_chapter_pair CHECK ((paper = 'chapter') = (chapter_id IS NOT NULL)),
  UNIQUE (id, class_id)
);
CREATE INDEX class_tests_class_idx ON public.class_tests (class_id);

-- One student's answer booklet. class_id repeats the test's class (checked by the foreign keys) so the roll number
-- must be on that class's roll list.
CREATE TABLE public.booklets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id      uuid NOT NULL,
  class_id     uuid NOT NULL,
  roll_no      text NOT NULL,
  sheet_kind   text NOT NULL CHECK (sheet_kind IN ('ours', 'school')),
  status       text NOT NULL DEFAULT 'uploading'
                 CHECK (status IN ('uploading', 'queued', 'reading', 'marking', 'ready', 'approved', 'failed')),
  fail_reason  text CHECK (char_length(fail_reason) <= 60),
  -- answer parts found on the pages but not matched to a question: [{label, text}]
  unmatched    jsonb CHECK (unmatched IS NULL OR jsonb_typeof(unmatched) = 'array'),
  ai_score     numeric(6, 1) CHECK (ai_score >= 0),
  final_score  numeric(6, 1) CHECK (final_score >= 0),
  -- first upload + 2 days: the photos are deleted then, reviewed or not (owner 2026-12-17)
  photos_until timestamptz,
  uploaded_at  timestamptz,
  ready_at     timestamptz,
  approved_at  timestamptz,
  approved_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (test_id, roll_no),
  FOREIGN KEY (test_id, class_id) REFERENCES public.class_tests(id, class_id) ON DELETE CASCADE,
  -- a student with booklets cannot be removed from the roll list (school_class_delete removes booklets first)
  FOREIGN KEY (class_id, roll_no) REFERENCES public.class_students(class_id, roll_no) ON UPDATE CASCADE,
  CONSTRAINT booklets_approved CHECK ((status = 'approved') = (approved_at IS NOT NULL AND final_score IS NOT NULL))
);
CREATE INDEX booklets_class_idx ON public.booklets (class_id, roll_no);
CREATE INDEX booklets_test_status_idx ON public.booklets (test_id, status);

-- Same shape as mock_scan_pages (the live student feature).
CREATE TABLE public.booklet_pages (
  booklet_id  uuid NOT NULL REFERENCES public.booklets(id) ON DELETE CASCADE,
  page_no     smallint NOT NULL CHECK (page_no BETWEEN 1 AND 40),
  storage_key text NOT NULL CHECK (char_length(storage_key) <= 300),
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'read', 'failed')),
  tries       smallint NOT NULL DEFAULT 0 CHECK (tries >= 0),
  -- the reader's output: [{label, text, unsure}] segments in page order (text only, never the photo)
  transcript  jsonb CHECK (transcript IS NULL OR jsonb_typeof(transcript) = 'array'),
  read_by     text CHECK (char_length(read_by) <= 80),
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz,
  -- when the photo was removed from the bucket (the row and its text stay)
  deleted_at  timestamptz,
  PRIMARY KEY (booklet_id, page_no),
  UNIQUE (booklet_id, storage_key)
);

-- The AI's mark is never overwritten: the teacher's mark sits beside it (AI vs teacher accuracy).
CREATE TABLE public.booklet_answers (
  booklet_id     uuid NOT NULL REFERENCES public.booklets(id) ON DELETE CASCADE,
  item_id        uuid NOT NULL REFERENCES public.mock_items(id),
  part           text NOT NULL DEFAULT '' CHECK (part IN ('', 'A', 'B', 'C', 'D')),
  max_marks      smallint NOT NULL CHECK (max_marks BETWEEN 1 AND 5),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'marked', 'failed')),
  tries          smallint NOT NULL DEFAULT 0 CHECK (tries >= 0),
  answer_text    text CHECK (char_length(answer_text) <= 3000),
  selected_index smallint CHECK (selected_index BETWEEN 0 AND 3),
  ai_marks       numeric(4, 1) CHECK (ai_marks >= 0 AND ai_marks <= max_marks AND ai_marks * 2 = trunc(ai_marks * 2)),
  -- [{id, status, studentQuote}] per scheme point (same JSON as mock_answers.point_marks)
  ai_points      jsonb CHECK (ai_points IS NULL OR jsonb_typeof(ai_points) = 'array'),
  ai_note        text CHECK (char_length(ai_note) <= 400),
  ai_by          text CHECK (char_length(ai_by) <= 80),
  -- an unsure line on the page or an unsure examiner: never part of "Agree with all clear answers"
  ai_unsure      boolean NOT NULL DEFAULT false,
  teacher_marks  numeric(4, 1) CHECK (teacher_marks >= 0 AND teacher_marks <= max_marks
                                      AND teacher_marks * 2 = trunc(teacher_marks * 2)),
  teacher_note   text CHECK (char_length(teacher_note) <= 300),
  reviewed_at    timestamptz,
  reviewed_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (booklet_id, item_id, part),
  CONSTRAINT booklet_answers_reviewed CHECK ((teacher_marks IS NULL) = (reviewed_at IS NULL))
);
CREATE INDEX booklet_answers_item_idx ON public.booklet_answers (item_id);

-- The review log: one line per teacher decision. Added to, never changed.
CREATE TABLE public.mark_changes (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booklet_id   uuid NOT NULL,
  item_id      uuid NOT NULL,
  part         text NOT NULL,
  teacher_id   uuid NOT NULL,
  action       text NOT NULL CHECK (action IN ('agree', 'change', 'agree_all')),
  ai_marks     numeric(4, 1),
  marks_before numeric(4, 1),
  marks_after  numeric(4, 1) NOT NULL,
  note         text CHECK (char_length(note) <= 300),
  at           timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (booklet_id, item_id, part) REFERENCES public.booklet_answers(booklet_id, item_id, part) ON DELETE CASCADE
);
CREATE INDEX mark_changes_answer_idx ON public.mark_changes (booklet_id, item_id, part);

CREATE TABLE public.report_links (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booklet_id     uuid NOT NULL REFERENCES public.booklets(id) ON DELETE CASCADE,
  token_hash     bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  turned_off_at  timestamptz,
  sent_at        timestamptz,
  open_count     integer NOT NULL DEFAULT 0 CHECK (open_count >= 0),
  last_opened_at timestamptz
);
-- at most one link per booklet that is not turned off ("Send again" turns the old one off first)
CREATE UNIQUE INDEX report_links_one_live ON public.report_links (booklet_id) WHERE turned_off_at IS NULL;
CREATE INDEX report_links_booklet_idx ON public.report_links (booklet_id);

-- =====================================================================================================================
-- Triggers
-- =====================================================================================================================
CREATE TRIGGER schools_updated_at BEFORE UPDATE ON public.schools
  FOR EACH ROW EXECUTE FUNCTION private.update_updated_at();
CREATE TRIGGER school_classes_updated_at BEFORE UPDATE ON public.school_classes
  FOR EACH ROW EXECUTE FUNCTION private.update_updated_at();
CREATE TRIGGER class_students_updated_at BEFORE UPDATE ON public.class_students
  FOR EACH ROW EXECUTE FUNCTION private.update_updated_at();

-- Logs: nobody updates a line; only the owner role (inside the steps below, or the cascade of school_class_delete)
-- deletes lines. Grants already refuse the client / server roles: this is the second lock.
CREATE FUNCTION private.school_log_locked()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR current_user IN ('anon', 'authenticated', 'service_role') THEN
    RAISE EXCEPTION '% lines cannot be changed', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.school_log_locked() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER school_audit_log_locked BEFORE UPDATE OR DELETE ON public.school_audit_log
  FOR EACH ROW EXECUTE FUNCTION private.school_log_locked();
CREATE TRIGGER mark_changes_locked BEFORE UPDATE OR DELETE ON public.mark_changes
  FOR EACH ROW EXECUTE FUNCTION private.school_log_locked();

-- At most 60 roll numbers a class (the class row is locked so two pastes at once cannot pass 60 together).
CREATE FUNCTION private.class_students_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM 1 FROM public.school_classes WHERE id = NEW.class_id FOR UPDATE;
  IF (SELECT count(*) FROM public.class_students WHERE class_id = NEW.class_id) >= 60 THEN
    RAISE EXCEPTION 'class_full' USING ERRCODE = '23514', DETAIL = 'A class has at most 60 roll numbers.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.class_students_limit() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER class_students_limit BEFORE INSERT ON public.class_students
  FOR EACH ROW EXECUTE FUNCTION private.class_students_limit();

-- An approved booklet is locked for the worker (and any client role): only the teacher's reopen step unlocks it.
-- NOT security definer: current_user must be the caller (the worker), not the owner
CREATE FUNCTION private.booklet_locked_when_approved()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated', 'service_role') THEN
    IF TG_TABLE_NAME = 'booklets' THEN
      IF OLD.status = 'approved' THEN
        RAISE EXCEPTION 'booklet_approved' USING ERRCODE = '55000';
      END IF;
    ELSIF (SELECT b.status FROM public.booklets b WHERE b.id = NEW.booklet_id) = 'approved' THEN
      RAISE EXCEPTION 'booklet_approved' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.booklet_locked_when_approved() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER booklets_locked BEFORE UPDATE ON public.booklets
  FOR EACH ROW EXECUTE FUNCTION private.booklet_locked_when_approved();
CREATE TRIGGER booklet_answers_locked BEFORE INSERT OR UPDATE ON public.booklet_answers
  FOR EACH ROW EXECUTE FUNCTION private.booklet_locked_when_approved();

-- =====================================================================================================================
-- Who is asking (used by RLS and every teacher step)
-- =====================================================================================================================
-- The caller's school, only if they are a teacher with an ACTIVE row at an APPROVED school; else NULL.
CREATE FUNCTION public.school_teacher_school()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT t.school_id
  FROM public.school_teachers t JOIN public.schools s ON s.id = t.school_id
  WHERE t.profile_id = (SELECT auth.uid()) AND t.status = 'active' AND s.status = 'approved'
    AND public.current_user_role() = 'teacher';
$$;

-- Is this the caller's own class, at the school they are active at now?
CREATE FUNCTION public.school_my_class(p_class uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.school_classes c
    WHERE c.id = p_class AND c.teacher_id = (SELECT auth.uid()) AND c.school_id = public.school_teacher_school());
$$;

CREATE FUNCTION public.school_my_booklet(p_booklet uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.booklets b WHERE b.id = p_booklet AND public.school_my_class(b.class_id));
$$;

REVOKE ALL ON FUNCTION public.school_teacher_school() FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.school_my_class(uuid) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.school_my_booklet(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.school_teacher_school() TO authenticated;
GRANT EXECUTE ON FUNCTION public.school_my_class(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.school_my_booklet(uuid) TO authenticated;

-- =====================================================================================================================
-- RLS
-- =====================================================================================================================
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booklets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booklet_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booklet_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mark_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "schools: own school or admin" ON public.schools FOR SELECT TO authenticated
  USING (id = (SELECT public.school_teacher_school()) OR (SELECT public.is_admin()));
CREATE POLICY "school_teachers: own row or admin" ON public.school_teachers FOR SELECT TO authenticated
  USING (profile_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));
CREATE POLICY "school_audit_log: admin" ON public.school_audit_log FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()));

CREATE POLICY "school_classes: read own" ON public.school_classes FOR SELECT TO authenticated
  USING (public.school_my_class(id));
CREATE POLICY "school_classes: rename own" ON public.school_classes FOR UPDATE TO authenticated
  USING (public.school_my_class(id)) WITH CHECK (public.school_my_class(id));
-- only a class with no test yet (a setup mistake); a class with marks goes through ask-delete + the owner
CREATE POLICY "school_classes: delete own empty" ON public.school_classes FOR DELETE TO authenticated
  USING (public.school_my_class(id) AND NOT EXISTS (SELECT 1 FROM public.class_tests t WHERE t.class_id = school_classes.id));

CREATE POLICY "class_students: read own" ON public.class_students FOR SELECT TO authenticated
  USING (public.school_my_class(class_id));
CREATE POLICY "class_students: add own" ON public.class_students FOR INSERT TO authenticated
  WITH CHECK (public.school_my_class(class_id));
CREATE POLICY "class_students: edit own" ON public.class_students FOR UPDATE TO authenticated
  USING (public.school_my_class(class_id)) WITH CHECK (public.school_my_class(class_id));
CREATE POLICY "class_students: remove own" ON public.class_students FOR DELETE TO authenticated
  USING (public.school_my_class(class_id));

CREATE POLICY "class_tests: read own" ON public.class_tests FOR SELECT TO authenticated
  USING (public.school_my_class(class_id));
CREATE POLICY "booklets: read own" ON public.booklets FOR SELECT TO authenticated
  USING (public.school_my_class(class_id));
CREATE POLICY "booklet_pages: read own" ON public.booklet_pages FOR SELECT TO authenticated
  USING (public.school_my_booklet(booklet_id));
CREATE POLICY "booklet_answers: read own" ON public.booklet_answers FOR SELECT TO authenticated
  USING (public.school_my_booklet(booklet_id));
CREATE POLICY "mark_changes: read own" ON public.mark_changes FOR SELECT TO authenticated
  USING (public.school_my_booklet(booklet_id));
CREATE POLICY "report_links: read own" ON public.report_links FOR SELECT TO authenticated
  USING (public.school_my_booklet(booklet_id));

-- =====================================================================================================================
-- Grants (the hosted project has no auto-grants; grant-service-role's DEFAULT PRIVILEGES gave service_role ALL on
-- every new table, so it is taken back here and given only what the worker needs)
-- =====================================================================================================================
REVOKE ALL ON public.schools, public.school_teachers, public.school_audit_log, public.school_classes,
  public.class_students, public.class_tests, public.booklets, public.booklet_pages, public.booklet_answers,
  public.mark_changes, public.report_links FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.school_audit_log_id_seq, public.mark_changes_id_seq
  FROM PUBLIC, anon, authenticated, service_role;

-- teachers (rows limited by RLS) and the admin (schools, teachers, audit log)
GRANT SELECT ON public.schools, public.school_teachers, public.school_audit_log, public.school_classes,
  public.class_students, public.class_tests, public.booklets, public.booklet_pages, public.booklet_answers,
  public.mark_changes TO authenticated;
GRANT SELECT (id, booklet_id, created_at, expires_at, turned_off_at, sent_at, open_count, last_opened_at)
  ON public.report_links TO authenticated;
GRANT UPDATE (name) ON public.school_classes TO authenticated;
GRANT DELETE ON public.school_classes TO authenticated;
GRANT INSERT (class_id, roll_no, student_name, student_email), UPDATE (roll_no, student_name, student_email), DELETE
  ON public.class_students TO authenticated;

-- the AI worker: reads the paper and the pages, writes readings, AI marks and booklet progress. Nothing else.
GRANT SELECT ON public.class_tests, public.booklets, public.booklet_pages, public.booklet_answers TO service_role;
GRANT UPDATE (status, fail_reason, unmatched, ai_score, ready_at) ON public.booklets TO service_role;
GRANT UPDATE (status, tries, transcript, read_by, read_at, deleted_at) ON public.booklet_pages TO service_role;
GRANT INSERT (booklet_id, item_id, part, max_marks, status, tries, answer_text, selected_index, ai_marks, ai_points,
              ai_note, ai_by, ai_unsure),
      UPDATE (status, tries, answer_text, selected_index, ai_marks, ai_points, ai_note, ai_by, ai_unsure)
  ON public.booklet_answers TO service_role;

-- =====================================================================================================================
-- Teacher steps (signed-in teacher; each checks "my class, active, approved school")
-- =====================================================================================================================
CREATE FUNCTION public.school_class_create(p_name text, p_year text, p_consent boolean)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_school uuid := public.school_teacher_school();
  v_id     uuid;
BEGIN
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'not_a_teacher' USING ERRCODE = '42501';
  END IF;
  IF p_consent IS NOT TRUE THEN
    RAISE EXCEPTION 'consent_needed' USING ERRCODE = '22023', DETAIL = 'The school must confirm it has parent consent.';
  END IF;
  IF p_year IS NULL OR p_year !~ '^[0-9]{4}-[0-9]{2}$'
     OR (left(p_year, 4)::integer + 1) % 100 <> right(p_year, 2)::integer THEN
    RAISE EXCEPTION 'bad_year' USING ERRCODE = '22023', DETAIL = 'School year like 2026-27.';
  END IF;
  INSERT INTO public.school_classes (school_id, teacher_id, name, academic_year, year_ends_on, consent_confirmed_at)
  VALUES (v_school, auth.uid(), btrim(p_name), p_year, make_date(left(p_year, 4)::integer + 1, 6, 30), now())
  RETURNING id INTO v_id;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, done_by)
  VALUES (v_school, v_id, auth.uid(), 'class_created', auth.uid());
  RETURN v_id;
END;
$$;

-- Set one answer's mark (also "Agree": the AI's mark). Writes the log line in the same step.
CREATE FUNCTION public.school_mark_set(p_booklet uuid, p_item uuid, p_part text, p_marks numeric, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
  a        public.booklet_answers%ROWTYPE;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_action text;
BEGIN
  IF NOT public.school_my_booklet(p_booklet) THEN
    RAISE EXCEPTION 'not_your_booklet' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.booklets WHERE id = p_booklet FOR UPDATE;
  IF v_status <> 'ready' THEN
    RAISE EXCEPTION 'booklet_not_ready' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  SELECT * INTO a FROM public.booklet_answers
  WHERE booklet_id = p_booklet AND item_id = p_item AND part = coalesce(p_part, '') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_answer' USING ERRCODE = 'P0002';
  END IF;
  IF p_marks IS NULL OR p_marks < 0 OR p_marks > a.max_marks OR p_marks * 2 <> trunc(p_marks * 2) THEN
    RAISE EXCEPTION 'bad_mark' USING ERRCODE = '22023', DETAIL = 'From 0 to the question''s marks, in half steps.';
  END IF;
  IF char_length(v_note) > 300 THEN
    RAISE EXCEPTION 'note_too_long' USING ERRCODE = '22023';
  END IF;
  v_action := CASE WHEN a.teacher_marks IS NULL AND p_marks = a.ai_marks THEN 'agree' ELSE 'change' END;
  INSERT INTO public.mark_changes (booklet_id, item_id, part, teacher_id, action, ai_marks, marks_before, marks_after, note)
  VALUES (p_booklet, a.item_id, a.part, auth.uid(), v_action, a.ai_marks, coalesce(a.teacher_marks, a.ai_marks),
          p_marks, v_note);
  UPDATE public.booklet_answers
  SET teacher_marks = p_marks, teacher_note = v_note, reviewed_at = now(), reviewed_by = auth.uid()
  WHERE booklet_id = p_booklet AND item_id = a.item_id AND part = a.part;
  RETURN jsonb_build_object('marks', p_marks, 'action', v_action);
END;
$$;

-- "Agree with all clear answers": every unchecked answer the AI marked without any unsure line. Returns how many.
CREATE FUNCTION public.school_agree_all_clear(p_booklet uuid)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
  v_n      integer;
BEGIN
  IF NOT public.school_my_booklet(p_booklet) THEN
    RAISE EXCEPTION 'not_your_booklet' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.booklets WHERE id = p_booklet FOR UPDATE;
  IF v_status <> 'ready' THEN
    RAISE EXCEPTION 'booklet_not_ready' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  INSERT INTO public.mark_changes (booklet_id, item_id, part, teacher_id, action, ai_marks, marks_before, marks_after)
  SELECT a.booklet_id, a.item_id, a.part, auth.uid(), 'agree_all', a.ai_marks, a.ai_marks, a.ai_marks
  FROM public.booklet_answers a
  WHERE a.booklet_id = p_booklet AND a.teacher_marks IS NULL AND a.status = 'marked' AND NOT a.ai_unsure
    AND a.ai_marks IS NOT NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.booklet_answers
  SET teacher_marks = ai_marks, reviewed_at = now(), reviewed_by = auth.uid()
  WHERE booklet_id = p_booklet AND teacher_marks IS NULL AND status = 'marked' AND NOT ai_unsure
    AND ai_marks IS NOT NULL;
  RETURN v_n;
END;
$$;

-- Approve a booklet: every answer must have the teacher's mark. Returns the final score.
CREATE FUNCTION public.school_booklet_approve(p_booklet uuid)
RETURNS numeric
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
  v_total  numeric;
  v_left   integer;
  v_all    integer;
BEGIN
  IF NOT public.school_my_booklet(p_booklet) THEN
    RAISE EXCEPTION 'not_your_booklet' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.booklets WHERE id = p_booklet FOR UPDATE;
  IF v_status <> 'ready' THEN
    RAISE EXCEPTION 'booklet_not_ready' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  SELECT count(*), count(*) FILTER (WHERE teacher_marks IS NULL), coalesce(sum(teacher_marks), 0)
  INTO v_all, v_left, v_total
  FROM public.booklet_answers WHERE booklet_id = p_booklet;
  IF v_all = 0 OR v_left > 0 THEN
    RAISE EXCEPTION 'not_all_checked' USING ERRCODE = '55000', DETAIL = v_left || ' answers still to check';
  END IF;
  UPDATE public.booklets
  SET status = 'approved', final_score = v_total, approved_at = now(), approved_by = auth.uid()
  WHERE id = p_booklet;
  RETURN v_total;
END;
$$;

-- Reopen an approved booklet to fix a mark: its report links stop working until it is approved again.
CREATE FUNCTION public.school_booklet_reopen(p_booklet uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
  v_class  uuid;
BEGIN
  IF NOT public.school_my_booklet(p_booklet) THEN
    RAISE EXCEPTION 'not_your_booklet' USING ERRCODE = '42501';
  END IF;
  SELECT status, class_id INTO v_status, v_class FROM public.booklets WHERE id = p_booklet FOR UPDATE;
  IF v_status <> 'approved' THEN
    RAISE EXCEPTION 'booklet_not_approved' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  UPDATE public.booklets SET status = 'ready', final_score = NULL, approved_at = NULL, approved_by = NULL
  WHERE id = p_booklet;
  UPDATE public.report_links SET turned_off_at = now() WHERE booklet_id = p_booklet AND turned_off_at IS NULL;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, detail, done_by)
  SELECT c.school_id, c.id, auth.uid(), 'booklet_reopened', p_booklet::text, auth.uid()
  FROM public.school_classes c WHERE c.id = v_class;
  RETURN true;
END;
$$;

-- A new private report link for an approved booklet (60 days). Turns any older link off. Returns the code ONCE; only
-- its SHA-256 is stored.
CREATE FUNCTION public.report_link_create(p_booklet uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_status text;
  v_token  text;
BEGIN
  IF NOT public.school_my_booklet(p_booklet) THEN
    RAISE EXCEPTION 'not_your_booklet' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.booklets WHERE id = p_booklet FOR UPDATE;
  IF v_status <> 'approved' THEN
    RAISE EXCEPTION 'booklet_not_approved' USING ERRCODE = '55000', DETAIL = v_status;
  END IF;
  UPDATE public.report_links SET turned_off_at = now() WHERE booklet_id = p_booklet AND turned_off_at IS NULL;
  v_token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  INSERT INTO public.report_links (booklet_id, token_hash, created_by, expires_at)
  VALUES (p_booklet, extensions.digest(v_token, 'sha256'), auth.uid(), now() + interval '60 days');
  RETURN v_token;
END;
$$;

CREATE FUNCTION public.report_link_turn_off(p_link uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_booklet uuid;
BEGIN
  SELECT booklet_id INTO v_booklet FROM public.report_links WHERE id = p_link;
  IF v_booklet IS NULL OR NOT public.school_my_booklet(v_booklet) THEN
    RAISE EXCEPTION 'not_your_link' USING ERRCODE = '42501';
  END IF;
  UPDATE public.report_links SET turned_off_at = now() WHERE id = p_link AND turned_off_at IS NULL;
  RETURN true;
END;
$$;

-- The teacher downloaded the class's data (the download itself reads the rows the teacher may read).
CREATE FUNCTION public.school_class_exported(p_class uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.school_my_class(p_class) THEN
    RAISE EXCEPTION 'not_your_class' USING ERRCODE = '42501';
  END IF;
  UPDATE public.school_classes SET exported_at = now() WHERE id = p_class;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, done_by)
  SELECT school_id, id, auth.uid(), 'class_exported', auth.uid() FROM public.school_classes WHERE id = p_class;
  RETURN true;
END;
$$;

-- The teacher asks for the class to be deleted (the owner's server step does it).
CREATE FUNCTION public.school_class_ask_delete(p_class uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.school_my_class(p_class) THEN
    RAISE EXCEPTION 'not_your_class' USING ERRCODE = '42501';
  END IF;
  UPDATE public.school_classes SET delete_asked_at = now() WHERE id = p_class;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, done_by)
  SELECT school_id, id, auth.uid(), 'class_delete_asked', auth.uid() FROM public.school_classes WHERE id = p_class;
  RETURN true;
END;
$$;

-- Owner only (is_admin): AI vs teacher agreement over all reviewed answers. Numbers only, never names.
CREATE FUNCTION public.school_accuracy()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'answers', count(*),
      'exact', count(*) FILTER (WHERE teacher_marks = ai_marks),
      'within_1', count(*) FILTER (WHERE abs(teacher_marks - ai_marks) <= 1),
      'avg_gap', round(coalesce(avg(abs(teacher_marks - ai_marks)), 0), 2))
    FROM public.booklet_answers WHERE teacher_marks IS NOT NULL AND ai_marks IS NOT NULL);
END;
$$;

-- =====================================================================================================================
-- Server-only steps (service_role: the school-admin and report Edge Functions of Tasks 2 and 9; p_by = the admin's
-- profile id, checked by the function before the call)
-- =====================================================================================================================
CREATE FUNCTION public.school_add(p_name text, p_city text, p_state text, p_contact_email text, p_by uuid)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.schools (name, city, state, contact_email)
  VALUES (btrim(p_name), btrim(p_city), btrim(p_state), lower(btrim(p_contact_email)))
  RETURNING id INTO v_id;
  INSERT INTO public.school_audit_log (school_id, action, done_by) VALUES (v_id, 'school_added', p_by);
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.school_set_status(p_school uuid, p_status text, p_by uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  UPDATE public.schools SET status = p_status WHERE id = p_school;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_school' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.school_audit_log (school_id, action, detail, done_by) VALUES (p_school, 'school_status', p_status, p_by);
  RETURN true;
END;
$$;

-- A teacher invited to a school (the account itself is made by Supabase Auth's invite in Task 2). Sets the teacher
-- role. Refuses a student account (it has a bookplate). A teacher already at another school MOVES: their classes
-- stay with the old school (no access any more) until the owner moves them.
CREATE FUNCTION public.school_teacher_invited(p_profile uuid, p_school uuid, p_subject text, p_by uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_old public.school_teachers%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.schools WHERE id = p_school AND status = 'approved') THEN
    RAISE EXCEPTION 'school_not_approved' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.students WHERE profile_id = p_profile) THEN
    RAISE EXCEPTION 'student_account' USING ERRCODE = '22023', DETAIL = 'A student account cannot become a teacher.';
  END IF;
  -- a new invited account has no profile yet: make it (the teacher sets their own name later)
  INSERT INTO public.profiles (id, role, display_name) VALUES (p_profile, 'teacher', 'Teacher') ON CONFLICT (id) DO NOTHING;
  UPDATE public.profiles SET role = 'teacher' WHERE id = p_profile AND role IN ('student', 'parent', 'teacher');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_profile_or_admin' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_old FROM public.school_teachers WHERE profile_id = p_profile FOR UPDATE;
  IF FOUND THEN
    UPDATE public.school_teachers
    SET school_id = p_school, subject_note = nullif(btrim(coalesce(p_subject, '')), ''), status = 'invited',
        invited_at = now(), joined_at = NULL, removed_at = NULL
    WHERE profile_id = p_profile;
  ELSE
    INSERT INTO public.school_teachers (profile_id, school_id, subject_note)
    VALUES (p_profile, p_school, nullif(btrim(coalesce(p_subject, '')), ''));
  END IF;
  INSERT INTO public.school_audit_log (school_id, profile_id, action, detail, done_by)
  VALUES (p_school, p_profile,
          CASE WHEN v_old.school_id IS NOT NULL AND v_old.school_id <> p_school THEN 'teacher_moved'
               ELSE 'teacher_invited' END,
          CASE WHEN v_old.school_id IS NOT NULL AND v_old.school_id <> p_school THEN 'from ' || v_old.school_id END,
          p_by);
  RETURN true;
END;
$$;

-- The invited teacher signed in and set a password (Task 3).
CREATE FUNCTION public.school_teacher_joined(p_profile uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_school uuid;
BEGIN
  UPDATE public.school_teachers SET status = 'active', joined_at = now()
  WHERE profile_id = p_profile AND status = 'invited'
  RETURNING school_id INTO v_school;
  IF v_school IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public.school_audit_log (school_id, profile_id, action, done_by)
  VALUES (v_school, p_profile, 'teacher_joined', p_profile);
  RETURN true;
END;
$$;

-- Remove a teacher: access ends at once; their classes stay with the school for the owner to move.
CREATE FUNCTION public.school_teacher_remove(p_profile uuid, p_by uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_school uuid;
BEGIN
  UPDATE public.school_teachers SET status = 'removed', removed_at = now()
  WHERE profile_id = p_profile AND status <> 'removed'
  RETURNING school_id INTO v_school;
  IF v_school IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public.school_audit_log (school_id, profile_id, action, done_by)
  VALUES (v_school, p_profile, 'teacher_removed', p_by);
  RETURN true;
END;
$$;

-- Move a class to another ACTIVE teacher of the SAME school (a teacher left, or changed classes).
CREATE FUNCTION public.school_class_transfer(p_class uuid, p_teacher uuid, p_by uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_school uuid;
  v_from   uuid;
BEGIN
  SELECT school_id, teacher_id INTO v_school, v_from FROM public.school_classes WHERE id = p_class FOR UPDATE;
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'no_class' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.school_teachers
                 WHERE profile_id = p_teacher AND school_id = v_school AND status = 'active') THEN
    RAISE EXCEPTION 'teacher_not_at_school' USING ERRCODE = '22023';
  END IF;
  UPDATE public.school_classes SET teacher_id = p_teacher WHERE id = p_class;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, detail, done_by)
  VALUES (v_school, p_class, p_teacher, 'class_moved', CASE WHEN v_from IS NOT NULL THEN 'from ' || v_from END, p_by);
  RETURN true;
END;
$$;

-- Delete a class and everything in it (roll list, tests, booklets, readings, marks, review log, report links). Only
-- after the teacher asked, and only when every page photo is already gone from storage (the caller removes photos
-- through the Storage API first and sets deleted_at). The audit line stays.
CREATE FUNCTION public.school_class_delete(p_class uuid, p_by uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  c public.school_classes%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.school_classes WHERE id = p_class FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_class' USING ERRCODE = 'P0002';
  END IF;
  IF c.delete_asked_at IS NULL THEN
    RAISE EXCEPTION 'delete_not_asked' USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.booklet_pages p JOIN public.booklets b ON b.id = p.booklet_id
             WHERE b.class_id = p_class AND p.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'photos_left' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.school_audit_log (school_id, class_id, profile_id, action, detail, done_by)
  VALUES (c.school_id, c.id, c.teacher_id, 'class_deleted',
          CASE WHEN c.exported_at IS NULL THEN 'not downloaded' ELSE 'downloaded ' || to_char(c.exported_at, 'YYYY-MM-DD') END,
          p_by);
  -- booklets first (with their pages, answers, review log, links): the roll list they point at goes with the class
  DELETE FROM public.booklets WHERE class_id = p_class;
  DELETE FROM public.school_classes WHERE id = p_class;
  RETURN true;
END;
$$;

-- Open a report link (the report page's server step). Returns the booklet id, or NULL if the code is wrong, turned
-- off, expired or the booklet is not approved. Counts the opening (time only: no address, no device).
CREATE FUNCTION public.report_link_open(p_token text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_link    uuid;
  v_booklet uuid;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{43}$' THEN
    RETURN NULL;
  END IF;
  SELECT l.id, l.booklet_id INTO v_link, v_booklet
  FROM public.report_links l JOIN public.booklets b ON b.id = l.booklet_id
  WHERE l.token_hash = extensions.digest(p_token, 'sha256') AND l.turned_off_at IS NULL AND l.expires_at > now()
    AND b.status = 'approved';
  IF v_link IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.report_links SET open_count = open_count + 1, last_opened_at = now() WHERE id = v_link;
  RETURN v_booklet;
END;
$$;

CREATE FUNCTION public.report_link_sent(p_link uuid)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  UPDATE public.report_links SET sent_at = now() WHERE id = p_link RETURNING true;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Step grants: teacher steps to signed-in users (each checks the caller); server steps to service_role only
-- ---------------------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.school_class_create(text, text, boolean), public.school_mark_set(uuid, uuid, text, numeric, text),
  public.school_agree_all_clear(uuid), public.school_booklet_approve(uuid), public.school_booklet_reopen(uuid),
  public.report_link_create(uuid), public.report_link_turn_off(uuid), public.school_class_exported(uuid),
  public.school_class_ask_delete(uuid), public.school_accuracy()
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.school_class_create(text, text, boolean), public.school_mark_set(uuid, uuid, text, numeric, text),
  public.school_agree_all_clear(uuid), public.school_booklet_approve(uuid), public.school_booklet_reopen(uuid),
  public.report_link_create(uuid), public.report_link_turn_off(uuid), public.school_class_exported(uuid),
  public.school_class_ask_delete(uuid), public.school_accuracy()
  TO authenticated;

REVOKE ALL ON FUNCTION public.school_add(text, text, text, text, uuid), public.school_set_status(uuid, text, uuid),
  public.school_teacher_invited(uuid, uuid, text, uuid), public.school_teacher_joined(uuid),
  public.school_teacher_remove(uuid, uuid), public.school_class_transfer(uuid, uuid, uuid),
  public.school_class_delete(uuid, uuid), public.report_link_open(text), public.report_link_sent(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.school_add(text, text, text, text, uuid), public.school_set_status(uuid, text, uuid),
  public.school_teacher_invited(uuid, uuid, text, uuid), public.school_teacher_joined(uuid),
  public.school_teacher_remove(uuid, uuid), public.school_class_transfer(uuid, uuid, uuid),
  public.school_class_delete(uuid, uuid), public.report_link_open(text), public.report_link_sent(uuid)
  TO service_role;
