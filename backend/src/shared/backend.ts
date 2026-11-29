// Supabase clients for the Edge Functions (replaces @insforge/sdk, 2026-11-29).
//
// The functions were written against InsForge's `{ database, storage }` client shape. Supabase's query builder
// is the same PostgREST chain (from().select().eq(), rpc()), so `database` IS the Supabase client; `storage`
// is a thin shim for the three calls we use (upload / download / remove). Agents, shared code and the unit
// tests keep working unchanged.
//
//   userBackend(token)  acts AS the student: RLS applies to every query (identity = verified token).
//   adminBackend()      secret key, bypasses RLS: only for server-only writes (answer keys, marks, refunds...).
//
// Keys: Supabase gives Edge Functions SUPABASE_URL and the new keys as JSON dictionaries
// (SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS, key "default"); the legacy SUPABASE_SERVICE_ROLE_KEY /
// SUPABASE_ANON_KEY are the fallback. Local scripts and tests may set SUPABASE_SECRET_KEY / SUPABASE_PUBLISHABLE_KEY.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readEnv, requireEnv } from './env.ts';

function keyFromJson(jsonVar: string): string | undefined {
  const raw = readEnv(jsonVar);
  if (!raw) return undefined;
  try {
    const keys = JSON.parse(raw) as Record<string, unknown>;
    const pick = keys.default ?? Object.values(keys)[0];
    return typeof pick === 'string' ? pick : undefined;
  } catch {
    return undefined;
  }
}

function secretKey(): string {
  const key = readEnv('SUPABASE_SECRET_KEY') ?? keyFromJson('SUPABASE_SECRET_KEYS') ?? readEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new Error('Missing Supabase secret key (SUPABASE_SECRET_KEYS / SUPABASE_SERVICE_ROLE_KEY)');
  return key;
}

function publishableKey(): string {
  const key = readEnv('SUPABASE_PUBLISHABLE_KEY') ?? keyFromJson('SUPABASE_PUBLISHABLE_KEYS') ?? readEnv('SUPABASE_ANON_KEY');
  if (!key) throw new Error('Missing Supabase publishable key (SUPABASE_PUBLISHABLE_KEYS / SUPABASE_ANON_KEY)');
  return key;
}

export interface StorageBucket {
  upload(path: string, file: Blob): Promise<{ data: { key: string; path: string } | null; error: unknown }>;
  download(path: string): Promise<{ data: Blob | null; error: unknown }>;
  remove(path: string): Promise<unknown>;
}

export interface Backend {
  database: SupabaseClient;
  storage: { from(bucket: string): StorageBucket };
}

function wrap(sb: SupabaseClient): Backend {
  return {
    database: sb,
    storage: {
      from(bucket: string): StorageBucket {
        const b = sb.storage.from(bucket);
        return {
          async upload(path, file) {
            const r = await b.upload(path, file, { contentType: file.type || undefined });
            return { data: r.data ? { key: r.data.path, path: r.data.path } : null, error: r.error };
          },
          download: (path) => b.download(path),
          remove: (path) => b.remove([path]),
        };
      },
    },
  };
}

const serverAuth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/** A client that acts as the caller (their access token), so table RLS applies. */
export function userBackend(token: string): Backend {
  return wrap(createClient(requireEnv('SUPABASE_URL'), publishableKey(), {
    auth: serverAuth,
    global: { headers: { Authorization: `Bearer ${token}` } },
  }));
}

let admin: Backend | null = null;
/** Secret-key client (bypasses RLS). Server-only writes; never return its data to the wrong student. */
export function adminBackend(): Backend {
  admin ??= wrap(createClient(requireEnv('SUPABASE_URL'), secretKey(), { auth: serverAuth }));
  return admin;
}
