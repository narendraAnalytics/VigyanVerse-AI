-- ONE marking scheme per homework question (owner 2026-12-19: the same photo got 3 / 2.5 / 2 marks over three runs because
-- the AI judge wrote new marking points every time). The first good scheme for a question is kept and reused for every
-- later check of that question BY THE SAME STUDENT (security review 2026-12-19: never shared across students, so one
-- student's photo cannot change another student's marks). Only the homework-check Edge Function (service_role) uses it.
-- question_key = SHA-256 of the normalised question text + total marks; rows go with the account (ON DELETE CASCADE).
CREATE TABLE public.homework_schemes (
  student_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_key text NOT NULL CHECK (question_key ~ '^[0-9a-f]{64}$'),
  total_marks numeric(4,1) NOT NULL CHECK (total_marks > 0 AND total_marks <= 10),
  scheme jsonb NOT NULL CHECK (jsonb_typeof(scheme) = 'array' AND jsonb_array_length(scheme) BETWEEN 1 AND 12),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, question_key)
);
ALTER TABLE public.homework_schemes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.homework_schemes FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.homework_schemes TO service_role;
COMMENT ON TABLE public.homework_schemes IS 'Check my homework: one fixed marking scheme per student and question (first good one kept). service_role only.';
