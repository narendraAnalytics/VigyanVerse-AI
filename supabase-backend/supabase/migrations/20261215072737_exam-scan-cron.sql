-- Scan Exam Paper: the every-minute timers (scanexam.txt 6.3; scanexam-plan.md Task 6). Apply AFTER the
-- exam-scan-worker function is deployed and its secret EXAM_SCAN_WORKER_SECRET is set.
--   exam-scan-sweep   every minute: close upload windows that are over (send the pages or expire the paper) and hand in
--                     paper-mode papers whose time ran out (public.exam_scan_sweep, migration exam-scan).
--   exam-scan-worker  every minute, ONLY when there is work (a queue message, or a photo older than 24 h): POST to the
--                     worker function with header x-worker-secret. URL and secret come from Supabase Vault
--                     (exam_scan_worker_url, exam_scan_worker_secret), set by the OWNER in the dashboard, never in the
--                     repo. Without them the job does nothing. pg_net is fire-and-forget: the worker replies 202 at once.
-- Plus exam_scan_stale_objects(): the worker's 24 h safety net lists old photos with it (SQL cannot delete them:
-- protect_objects_delete; the worker removes them through the Storage API).

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Photos older than 24 h in exam-scans, oldest first.
CREATE FUNCTION public.exam_scan_stale_objects(p_limit integer)
RETURNS TABLE (name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT o.name FROM storage.objects o
  WHERE o.bucket_id = 'exam-scans' AND o.created_at < now() - interval '24 hours'
  ORDER BY o.created_at
  LIMIT least(greatest(p_limit, 1), 100);
$$;
REVOKE ALL ON FUNCTION public.exam_scan_stale_objects(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exam_scan_stale_objects(integer) TO service_role;

-- Re-runnable: drop the jobs first if they exist.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('exam-scan-sweep', 'exam-scan-worker');

SELECT cron.schedule('exam-scan-sweep', '* * * * *', $job$ SELECT public.exam_scan_sweep(); $job$);

SELECT cron.schedule('exam-scan-worker', '* * * * *', $job$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'exam_scan_worker_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-worker-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'exam_scan_worker_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000)
  WHERE EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'exam_scan_worker_url')
    AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'exam_scan_worker_secret')
    AND (EXISTS (SELECT 1 FROM pgmq.q_exam_scan)
         OR EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'exam-scans' AND created_at < now() - interval '24 hours'));
$job$);
