-- Supabase port (2026-11-29), runs after all ported migrations.
--
-- Supabase's default privileges give anon / authenticated ALL on new public tables, and the ported
-- migrations only revoke INSERT / UPDATE / DELETE on some of them. TRUNCATE ignores RLS, and client
-- roles never need TRUNCATE, REFERENCES or TRIGGER, so take those away from every public table.
-- (Row access stays with RLS + the column grants in each migration.)
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- Advisor 2026-11-29 (rls_enabled_no_policy, INFO): these tables are deny-all for client roles on purpose
-- (invites / attempts are RPC-only; wallet_settings is server-only). Say so explicitly, like question_keys.
CREATE POLICY "parent_invites: no client access" ON public.parent_invites
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "parent_invite_attempts: no client access" ON public.parent_invite_attempts
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "wallet_settings: no client access" ON public.wallet_settings
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Advisor 2026-11-29 (unindexed_foreign_keys, INFO).
CREATE INDEX topups_pack_code_idx ON public.topups (pack_code);
