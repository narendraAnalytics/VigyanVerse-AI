-- STUDENT ROLL NUMBERS (owner 2026-12-09): one roll number per student, given AUTOMATICALLY when the students row
-- (the bookplate) is created, never changed, printed on every mock board exam paper (subject papers, retakes, final)
-- like a real board admit card. Shown as "VV-<roll_no>" (e.g. VV-100001).
--   - existing students are numbered in the order they joined (created_at), from 100001;
--   - new students take the next number from a sequence (column default); students cannot set or change it (the
--     INSERT / UPDATE column grants do not include roll_no), but read it with their own row (SELECT is granted).
ALTER TABLE public.students ADD COLUMN roll_no integer;

UPDATE public.students s SET roll_no = 100000 + r.n
FROM (SELECT profile_id, row_number() OVER (ORDER BY created_at, profile_id) AS n FROM public.students) r
WHERE r.profile_id = s.profile_id;

CREATE SEQUENCE public.student_roll_seq AS integer MINVALUE 100001 START 100001 OWNED BY public.students.roll_no;
SELECT setval('public.student_roll_seq', coalesce((SELECT max(roll_no) FROM public.students), 100000) + 1, false);

ALTER TABLE public.students
  ALTER COLUMN roll_no SET DEFAULT nextval('public.student_roll_seq'),
  ALTER COLUMN roll_no SET NOT NULL,
  ADD CONSTRAINT students_roll_no_key UNIQUE (roll_no);

-- The default runs as the inserting role: the student's own bookplate insert needs USAGE on the sequence.
GRANT USAGE ON SEQUENCE public.student_roll_seq TO authenticated, service_role;
