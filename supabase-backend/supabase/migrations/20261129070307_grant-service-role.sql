-- Found 2026-11-29 on the HOSTED project: new Supabase projects no longer auto-grant the Data API roles on objects
-- that migrations create in `public` ("auto_expose_new_tables" off). The ported migrations grant anon /
-- authenticated explicitly, but the server role was never named: the Edge Functions' secret-key client
-- (service_role: answer keys, marks, refunds, saved lessons, document reading, credit_topup) got
-- "permission denied" on the cloud while the local stack (auto-grant on) passed.
--
-- service_role is the trusted server (bypasses RLS by design); give it the access it always had on InsForge /
-- older Supabase projects, now and for future objects. Client roles are unchanged (explicit grants only).
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;

-- Students insert rows with identity ids themselves (messages; model_usage via reserve_turn / reserve_quiz /
-- reserve_ai_call, which run as the caller): make sure the identity sequences are usable without auto-grants.
GRANT USAGE ON SEQUENCE public.messages_id_seq, public.model_usage_id_seq TO authenticated;
