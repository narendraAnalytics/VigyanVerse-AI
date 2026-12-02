-- Online Class: EXAM CORNER (owner 2026-12-02). Per chapter one 3-mark and one 5-mark CBSE-style question. Made ONCE
-- offline (backend/scripts/make-class-exams.ts): the writer picks exactly 3 / 5 of the chapter's VERIFIED key points
-- (with their NCERT quotes and pages) as the marking scheme and writes the question; code checks the points exist; a
-- reviewer model checks the question is answerable from them. Live: class-check action 'exam' marks the student's
-- answer point by point with the class-check agent (score = points covered, by code), then shows what was missing.
--   class_exams          students read id / chapter / marks / question only (the marking scheme stays server-only
--                        until an attempt, when the function returns the missed points with their pages)
--   class_exam_attempts  numbers only (never the answer text): best score per exam for "My progress"
--   prices               class_exam_voice Rs 2 (teacher's spoken feedback), class_exam Rs 1.50 (teacher muted);
--                        speaking the answer is class_dictate Rs 1 per 30 s, typing is free

CREATE TABLE public.class_exams (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id  uuid NOT NULL REFERENCES public.chapters(id) ON DELETE CASCADE,
  marks       smallint NOT NULL CHECK (marks IN (3, 5)),
  question    text NOT NULL CHECK (char_length(question) BETWEEN 15 AND 400),
  points      jsonb NOT NULL CHECK (jsonb_typeof(points) = 'array' AND jsonb_array_length(points) BETWEEN 3 AND 5),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (chapter_id, marks)
);
ALTER TABLE public.class_exams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_exams: signed-in read" ON public.class_exams FOR SELECT TO authenticated USING (true);
GRANT SELECT (id, chapter_id, marks, question) ON public.class_exams TO authenticated;
GRANT ALL ON public.class_exams TO service_role;

CREATE TABLE public.class_exam_attempts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_id     uuid NOT NULL REFERENCES public.class_exams(id) ON DELETE CASCADE,
  score       smallint NOT NULL CHECK (score >= 0),
  marks       smallint NOT NULL CHECK (marks IN (3, 5)),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (score <= marks)
);
CREATE INDEX class_exam_attempts_student_idx ON public.class_exam_attempts (student_id, exam_id, created_at DESC);
CREATE INDEX class_exam_attempts_exam_idx ON public.class_exam_attempts (exam_id);
ALTER TABLE public.class_exam_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_exam_attempts: read own" ON public.class_exam_attempts
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
GRANT SELECT ON public.class_exam_attempts TO authenticated;
GRANT ALL ON public.class_exam_attempts TO service_role;
GRANT USAGE ON SEQUENCE public.class_exam_attempts_id_seq TO service_role;

INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('class_exam_voice', 200, 'Online Class: exam answer marked, spoken feedback', 17),
  ('class_exam',       150, 'Online Class: exam answer marked (teacher muted)', 18)
ON CONFLICT (task) DO NOTHING;
