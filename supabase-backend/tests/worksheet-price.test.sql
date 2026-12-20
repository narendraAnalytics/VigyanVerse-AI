-- Rolled-back check of migration 20261220052623_worksheet-price. Run (owner OK):
--   (echo 'BEGIN;'; cat supabase/migrations/20261220052623_worksheet-price.sql tests/worksheet-price.test.sql) > <scratch>/t.sql
--   npx supabase db query --remote --file <scratch>/t.sql --yes
-- Ends with RAISE EXCEPTION 'ALL_TESTS_PASSED', so nothing is ever kept; any other error = a failed check.
DO $$
DECLARE v record;
BEGIN
  SELECT * INTO v FROM public.task_prices WHERE task = 'worksheet_check';
  IF NOT FOUND OR v.price_paise <> 400 THEN RAISE EXCEPTION 'worksheet_check price missing or wrong'; END IF;
  IF (SELECT price_paise FROM public.task_prices WHERE task = 'homework_check') <> 400 THEN RAISE EXCEPTION 'homework_check changed'; END IF;
  RAISE EXCEPTION 'ALL_TESTS_PASSED';
END $$;
