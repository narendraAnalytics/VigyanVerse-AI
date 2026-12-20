-- "Check a worksheet" gets its OWN charge (owner 2026-12-20: a separate "Worksheet checks" line on the monthly receipt).
-- Same price as Check my homework: Rs 4 for each worksheet question that is checked (at most 3, Rs 12), charged only
-- once that question is read and found to be science. Worksheets charged before this migration stay under
-- homework_check ("Homework checks"). Deploy order: this migration FIRST, then the homework-check function
-- (charge_task raises bad_task for a task that has no price row).
INSERT INTO public.task_prices (task, price_paise, label, sort) VALUES
  ('worksheet_check', 400, 'Worksheet check: per question checked', 26)
ON CONFLICT (task) DO UPDATE SET price_paise = EXCLUDED.price_paise, label = EXCLUDED.label, sort = EXCLUDED.sort;
