// Admin (secret-key) Supabase client for LOCAL scripts: ingestion, evals, smoke tests. It is the same
// adminBackend() the Edge Functions use, so it bypasses RLS: never use it to act as a student.
//
// Needs SUPABASE_URL + SUPABASE_SECRET_KEY: from backend/.env, or else from supabase-backend/.env (which already
// holds them). backend/.env wins when both set a name. Never print the key.
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { adminBackend, type Backend } from '../src/shared/backend.ts';

config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
config({ path: fileURLToPath(new URL('../../supabase-backend/.env', import.meta.url)), quiet: true });

export function adminClient(): Backend {
  return adminBackend();
}
