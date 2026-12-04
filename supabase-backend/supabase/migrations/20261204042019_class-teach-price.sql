-- Online Class: the TEACHING of a section is paid (owner 2026-12-04: "add a price for teaching also", Rs 2, charged
-- ONCE per section). Until now the recorded lesson was free and credits were checked only at the first AI step.
-- Rs 2 is taken the first time a section's lesson starts (class-check action 'teach'); after that "Say it again",
-- continuing after "Stop here", the re-teach and "Hear the lesson again" are free for that section, on any device.
-- The lesson voices are pre-recorded files (no Sarvam call per play): the price is for the class, not an AI cost.
INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('class_teach', 200, 'Online Class: a section''s lesson (once)', 14)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label;

-- One row per (student, section) whose lesson is paid. The PRIMARY KEY makes "once" hold under a double tap: the
-- function claims the row first (INSERT ... ON CONFLICT DO NOTHING) and only the request that made it charges.
-- Written only by class-check (service role); a student may read their own rows (the app marks paid sections).
CREATE TABLE public.class_lesson_paid (
  student_id uuid NOT NULL REFERENCES public.students(profile_id) ON DELETE CASCADE,
  topic_id   uuid NOT NULL REFERENCES public.class_key_points(id) ON DELETE CASCADE,
  charge_id  bigint,
  paid_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, topic_id)
);

ALTER TABLE public.class_lesson_paid ENABLE ROW LEVEL SECURITY;
CREATE POLICY "class_lesson_paid: read own" ON public.class_lesson_paid
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()));

REVOKE ALL ON public.class_lesson_paid FROM anon, authenticated;
GRANT SELECT ON public.class_lesson_paid TO authenticated;
GRANT ALL ON public.class_lesson_paid TO service_role;
