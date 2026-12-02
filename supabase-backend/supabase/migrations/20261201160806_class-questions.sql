-- Bindu's Class "go deeper" round (owner 2026-12-01): after a topic reaches 4 dots, Bindu asks 3 questions on it, one at
-- a time, like a viva in class. Questions are made ONCE offline (backend/scripts/make-class-questions.ts) with the answer
-- point and an NCERT quote that code verified.
--
--   class_questions   3 per topic. Students may read ONLY id, topic_id, position, question (column grant): the answer
--                     point and quote stay secret. Writes: admin script only.
--   class_answers     numbers only (never the student's words): which question, the result, the try number.
--   task_prices       class_answer_voice Rs 0.50 (Bindu speaks her feedback + the next question), class_answer Rs 0.30
--                     (Bindu muted). A 3-question round with voice = Rs 1.50 (owner OK 2026-12-01).

CREATE TABLE public.class_questions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id    uuid NOT NULL REFERENCES public.class_key_points(id) ON DELETE CASCADE,
  position    smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  question    text NOT NULL CHECK (char_length(question) BETWEEN 8 AND 300),
  answer      text NOT NULL CHECK (char_length(answer) BETWEEN 5 AND 400),
  quote       text NOT NULL CHECK (char_length(quote) BETWEEN 8 AND 600),
  page_start  smallint NOT NULL CHECK (page_start > 0),
  page_end    smallint NOT NULL,
  model       text CHECK (char_length(model) <= 60),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, position),
  CHECK (page_end >= page_start)
);

ALTER TABLE public.class_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_questions: signed-in read" ON public.class_questions
  FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.class_questions FROM anon, authenticated;
GRANT SELECT (id, topic_id, position, question) ON public.class_questions TO authenticated;
GRANT ALL ON public.class_questions TO service_role;

CREATE TABLE public.class_answers (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id   uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  question_id  uuid NOT NULL REFERENCES public.class_questions(id) ON DELETE CASCADE,
  result       text NOT NULL CHECK (result IN ('right', 'partly', 'not_yet')),
  try_no       smallint NOT NULL CHECK (try_no BETWEEN 1 AND 20),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX class_answers_student_idx ON public.class_answers (student_id, question_id, created_at DESC);
CREATE INDEX class_answers_question_idx ON public.class_answers (question_id);

ALTER TABLE public.class_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_answers: read own" ON public.class_answers
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));
REVOKE ALL ON public.class_answers FROM anon, authenticated;
GRANT SELECT ON public.class_answers TO authenticated;
GRANT ALL ON public.class_answers TO service_role;
GRANT USAGE ON SEQUENCE public.class_answers_id_seq TO service_role;

INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('class_answer_voice', 50, 'Bindu''s Class: answer a question, with Bindu''s voice', 13),
  ('class_answer',       30, 'Bindu''s Class: answer a question (Bindu muted)', 14)
ON CONFLICT (task) DO NOTHING;
