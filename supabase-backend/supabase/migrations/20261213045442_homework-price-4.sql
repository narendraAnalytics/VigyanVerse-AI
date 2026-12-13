-- Check my homework now costs Rs 4 a check (owner 2026-12-13; was free since migration homework-check).
-- Still charged only after the photo is read and found to be science: unreadable, turned, face, no question or
-- not science stay free. Measured AI cost Rs 0.10-0.30 a check (Ember second look up to ~Rs 0.6).
UPDATE public.task_prices SET price_paise = 400 WHERE task = 'homework_check';
