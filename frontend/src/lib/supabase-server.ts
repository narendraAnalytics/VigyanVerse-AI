// Server-side Supabase client for route handlers and src/proxy.ts (2026-11-29).
// Reads the auth cookies from the request and writes refreshed / new ones onto the response, together
// with the no-cache headers @supabase/ssr asks for (a cached response must never carry a session cookie).
import { createServerClient } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';

export function serverClient(request: NextRequest, response: NextResponse) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet, headers) => {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, String(value));
        },
      },
    },
  );
}
