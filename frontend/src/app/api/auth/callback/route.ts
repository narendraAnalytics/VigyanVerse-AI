// OAuth return (Google / GitHub, Supabase PKCE): exchange the ?code for a session on the server.
import { NextResponse, type NextRequest } from 'next/server';
import { serverClient } from '@/lib/supabase-server';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (!code) return NextResponse.redirect(new URL('/sign-in?error=oauth_failed', request.url));

  // The home page shows a "finish your bookplate" button for accounts that have no profile yet.
  const response = NextResponse.redirect(new URL('/', request.url));
  const { data, error } = await serverClient(request, response).auth.exchangeCodeForSession(code);
  if (error || !data.user) return NextResponse.redirect(new URL('/sign-in?error=oauth_failed', request.url));
  return response;
}
