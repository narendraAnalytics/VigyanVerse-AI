-- Partner enquiry form (owner 2026-12-01): spam limit for the public `partner-enquiry` Edge Function.
-- The enquiry itself is only emailed, never stored. This table keeps ONE row per accepted enquiry: a SHA-256 of
-- (day + caller address), never the address itself, and the time. Rows older than a day are deleted on every call.
-- Only the server (service_role, the function's secret-key client) can touch it: no client grants, RLS on, no policy.
CREATE TABLE public.partner_enquiry_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  address_hash text NOT NULL CHECK (char_length(address_hash) = 64),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX partner_enquiry_log_created_at_idx ON public.partner_enquiry_log (created_at);
ALTER TABLE public.partner_enquiry_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_enquiry_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.partner_enquiry_log TO service_role;

-- 'ok' (and the enquiry is counted), 'slow_down' (this address hit p_per_hour in the last hour) or 'busy'
-- (p_per_day enquiries from everyone in the last 24 h). One transaction-level lock keeps the count exact.
CREATE FUNCTION public.partner_enquiry_allow(p_address_hash text, p_per_hour int, p_per_day int)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('partner_enquiry_allow'));
  DELETE FROM public.partner_enquiry_log WHERE created_at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.partner_enquiry_log
      WHERE address_hash = p_address_hash AND created_at > now() - interval '1 hour') >= p_per_hour THEN
    RETURN 'slow_down';
  END IF;
  IF (SELECT count(*) FROM public.partner_enquiry_log) >= p_per_day THEN
    RETURN 'busy';
  END IF;
  INSERT INTO public.partner_enquiry_log (address_hash) VALUES (p_address_hash);
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.partner_enquiry_allow(text, int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_enquiry_allow(text, int, int) TO service_role;
