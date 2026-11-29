-- Supabase port (2026-11-29): things InsForge provided built in, created here before migration 1.
--
-- * pgvector: InsForge had it in `public`; Supabase keeps extensions in the `extensions` schema
--   (document_chunks.embedding is extensions.vector(768); nullable and unused: keyword-only search).
-- * updated_at trigger function: InsForge shipped system.update_updated_at(). Ours lives in the
--   `private` schema, which the Data API does not expose and client roles cannot use.

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.update_updated_at() FROM PUBLIC, anon, authenticated;
