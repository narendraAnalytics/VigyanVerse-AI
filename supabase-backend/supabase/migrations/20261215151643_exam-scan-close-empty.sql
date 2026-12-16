-- Scan Exam Paper (owner 2026-12-15): "Close this paper (no refund)". A paper-mode paper that was handed in with NO pages
-- kept the student on its upload screen until the upload window ended (up to 30 min after the writing time), and no new
-- paper could start meanwhile (one open paper at a time). The student may now close it at once: only their own paper,
-- only while it is 'uploading', and only when no page photo exists (nothing uploaded, also not from the phone). It closes
-- exactly like an empty paper at the deadline: status 'expired', no result, no refund.
-- -> { status: 'expired' } | { error: 'not_uploading' | 'has_pages' }
CREATE FUNCTION public.scan_close_empty(p_attempt uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a public.mock_attempts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.mock_attempts WHERE id = p_attempt AND student_id = (SELECT auth.uid()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'attempt_not_found' USING ERRCODE = 'P0002'; END IF;
  IF a.mode <> 'paper' OR a.status <> 'uploading' THEN RETURN jsonb_build_object('error', 'not_uploading'); END IF;
  IF EXISTS (SELECT 1 FROM public.exam_scan_objects(a.id))
     OR EXISTS (SELECT 1 FROM public.mock_scan_pages s WHERE s.attempt_id = a.id) THEN
    RETURN jsonb_build_object('error', 'has_pages');
  END IF;
  UPDATE public.mock_attempts SET status = 'expired' WHERE id = a.id;
  RETURN jsonb_build_object('status', 'expired');
END;
$$;
REVOKE ALL ON FUNCTION public.scan_close_empty(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.scan_close_empty(uuid) TO authenticated;
