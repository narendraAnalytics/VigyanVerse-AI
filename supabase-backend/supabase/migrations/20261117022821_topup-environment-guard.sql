-- Security review 2026-11-17: credit a top-up only when the webhook's environment is the CURRENT
-- payment environment (wallet_settings). Without this, a pending 'test' top-up made before going
-- live could still be paid with test money afterwards and add real credit. Switching the setting
-- also fails every pending top-up of the other environment.
-- Supabase port (2026-11-29): the credit-side guard is already inside credit_topup() (wallet migration),
-- and the InsForge follow-up fix 20261117022959_topup-environment-guard-order is folded into it too.
-- Only the switch-side guard remains here.

CREATE OR REPLACE FUNCTION public.fail_other_environment_topups()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.payment_environment IS DISTINCT FROM OLD.payment_environment THEN
    UPDATE public.topups SET status = 'failed' WHERE status = 'pending' AND environment <> NEW.payment_environment;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fail_other_environment_topups() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER wallet_settings_environment_switch
  BEFORE UPDATE ON public.wallet_settings
  FOR EACH ROW EXECUTE FUNCTION public.fail_other_environment_topups();
