import { NextResponse, type NextRequest } from 'next/server';
import { serverClient } from '@/lib/supabase-server';

// Keeps the Supabase auth cookies fresh before a page renders. getClaims() verifies the token and
// refreshes it when it is about to expire (never trust getSession() on the server).
export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request });
  await serverClient(request, response).auth.getClaims();
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.png|robots.txt|sitemap.xml|.*\\.(?:png|jpg|svg|webp|ico|mp4)$).*)'],
};
