'use client';

// The browser Supabase client (replaces the InsForge SDK client, 2026-11-29). One client per tab:
// it keeps the session in the `sb-<ref>-auth-token` cookies that the /api/auth routes and src/proxy.ts
// also read and refresh, so a sign-in on the server is seen here without a page reload.
// RLS decides what every query can see; the publishable key is safe in the browser.
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  client ??= createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
  return client;
}

/** Public reference data (chapters, packs, prices) before sign-in: the same client, read as anon. */
export const publicClient = supabase;
