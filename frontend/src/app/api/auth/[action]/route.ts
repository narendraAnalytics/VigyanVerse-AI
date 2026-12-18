// Auth mutations run on the server (Supabase Auth since 2026-11-29; same actions and replies as the
// InsForge version, so the pages did not change). The session lands in the sb-<ref>-auth-token cookies.
// POST /api/auth/sign-in | sign-up | verify | resend | sign-out | forgot | reset | oauth | teacher-password
//      | teacher-sign-in | teacher-code | teacher-reset (Teacher ID -> platform inbox, migration teacher-email-sign-in)
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { serverClient } from '@/lib/supabase-server';
import { PASSWORD_HINT } from '@/lib/password-rules';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

const Email = z.string().trim().toLowerCase().email().max(200);
const Password = z.string().min(8).max(128);
const Code = z.string().trim().regex(/^\d{6}$/);
const TeacherId = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9.-]{2,29}$/, 'Check your Teacher ID.');

const schemas = {
  'sign-in': z.object({ email: Email, password: z.string().min(1).max(128) }),
  'sign-up': z.object({ email: Email, password: Password, name: z.string().trim().min(1).max(60) }),
  verify: z.object({ email: Email, otp: Code }),
  resend: z.object({ email: Email }),
  'sign-out': z.object({}).passthrough(),
  forgot: z.object({ email: Email }),
  reset: z.object({ email: Email, code: Code, newPassword: Password }),
  oauth: z.object({ provider: z.enum(['google', 'github']) }),
  'teacher-password': z.object({ newPassword: Password }),
  'teacher-sign-in': z.object({ teacherId: TeacherId, password: z.string().min(1).max(128) }),
  'teacher-code': z.object({ teacherId: TeacherId }),
  'teacher-reset': z.object({ teacherId: TeacherId, code: Code, newPassword: Password }),
} as const;

type Action = keyof typeof schemas;

function fail(message: string, status = 400, code = 'AUTH_ERROR') {
  return NextResponse.json({ error: code, message }, { status });
}

/** Supabase AuthError -> the app's { error, message } reply. */
function errorOf(error: { message?: string; status?: number; code?: string } | null | undefined, fallback: string) {
  const status = error?.status && error.status >= 400 && error.status < 500 ? error.status : 400;
  const message = error?.code === 'weak_password'
    ? PASSWORD_HINT
    : error?.code === 'over_email_send_rate_limit'
      ? 'Too many emails were sent. Wait a minute, then try again.'
      : error?.message ?? fallback;
  return fail(message, status, error?.code ?? 'AUTH_ERROR');
}

/** Teacher ID -> the account's platform inbox (migration teacher-email-sign-in); null = not an active teacher. */
async function teacherInbox(supabase: ReturnType<typeof serverClient>, teacherId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('teacher_sign_in_email', { p_teacher_id: teacherId });
  return error || typeof data !== 'string' ? null : data;
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!(action in schemas)) return fail('Unknown action', 404, 'NOT_FOUND');
  const parsed = schemas[action as Action].safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check the form and try again.');
  const body = parsed.data as Record<string, string>;

  // Cookies written by Supabase go on `response`; reply() copies them (and the no-cache headers).
  const response = NextResponse.json({ ok: true });
  const supabase = serverClient(request, response);
  const reply = (payload: unknown, status = 200) => NextResponse.json(payload, { status, headers: response.headers });

  switch (action as Action) {
    case 'sign-in': {
      const { data, error } = await supabase.auth.signInWithPassword({ email: body.email, password: body.password });
      if (error || !data.user) {
        if (error?.code === 'email_not_confirmed') {
          await supabase.auth.resend({ type: 'signup', email: body.email, options: { emailRedirectTo: `${APP_URL}/sign-in` } });
          return fail('Verify your email first. We sent you a 6-digit code.', 403, 'EMAIL_NOT_VERIFIED');
        }
        if (error?.code === 'invalid_credentials') return fail('Email or password is not right.', 400, error.code);
        return errorOf(error, 'Email or password is not right.');
      }
      return reply({ user: { id: data.user.id, email: data.user.email } });
    }
    case 'sign-up': {
      const { data, error } = await supabase.auth.signUp({
        email: body.email,
        password: body.password,
        options: { data: { name: body.name }, emailRedirectTo: `${APP_URL}/sign-in` },
      });
      if (error) return errorOf(error, 'Could not create the account.');
      // No session yet = the 6-digit code was emailed and must be typed in first.
      return reply({ requireEmailVerification: !data.session, user: data.user ? { id: data.user.id } : null });
    }
    case 'verify': {
      const { data, error } = await supabase.auth.verifyOtp({ email: body.email, token: body.otp, type: 'signup' });
      if (error || !data.user) return errorOf(error, 'That code is not right or has expired.');
      return reply({ user: { id: data.user.id, email: data.user.email } });
    }
    case 'resend': {
      await supabase.auth.resend({ type: 'signup', email: body.email, options: { emailRedirectTo: `${APP_URL}/sign-in` } });
      // Same answer whether or not the email exists.
      return reply({ ok: true });
    }
    case 'sign-out': {
      await supabase.auth.signOut();
      return reply({ ok: true });
    }
    case 'forgot': {
      await supabase.auth.resetPasswordForEmail(body.email, { redirectTo: `${APP_URL}/reset-password` });
      return reply({ ok: true });
    }
    case 'reset': {
      // The 6-digit recovery code signs the user in for this request only; change the password, then sign out
      // so they sign in with the new password (same as before).
      const verified = await supabase.auth.verifyOtp({ email: body.email, token: body.code, type: 'recovery' });
      if (verified.error || !verified.data.session) return errorOf(verified.error, 'That code is not right or has expired.');
      const done = await supabase.auth.updateUser({ password: body.newPassword });
      if (done.error) return errorOf(done.error, 'Could not change the password.');
      await supabase.auth.signOut();
      return reply({ ok: true });
    }
    case 'teacher-password': {
      // A signed-in TEACHER replaces the first password the owner's script gave them (owner 2026-12-17: Teacher ID +
      // password, no email). Clears the temp_password mark in the same call.
      const { data: who } = await supabase.auth.getUser();
      if (!who.user) return fail('Sign in first.', 401, 'NOT_SIGNED_IN');
      const role = await supabase.from('profiles').select('role').eq('id', who.user.id).maybeSingle();
      if (role.data?.role !== 'teacher') return fail('Only teacher accounts change their password here.', 403, 'NOT_A_TEACHER');
      const done = await supabase.auth.updateUser({ password: body.newPassword, data: { temp_password: false } });
      if (done.error) return errorOf(done.error, 'Could not change the password.');
      return reply({ ok: true });
    }
    case 'teacher-sign-in': {
      // Teacher ID + password (owner 2026-12-17/18). The ID is turned into the account's platform inbox on the server;
      // an unknown ID and a wrong password give the same neutral answer.
      const email = await teacherInbox(supabase, body.teacherId);
      if (!email) return fail('Teacher ID or password is not right.', 400, 'invalid_credentials');
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: body.password });
      if (error || !data.user) {
        if (!error || error.code === 'invalid_credentials') return fail('Teacher ID or password is not right.', 400, 'invalid_credentials');
        return errorOf(error, 'Teacher ID or password is not right.');
      }
      return reply({ user: { id: data.user.id } });
    }
    case 'teacher-code': {
      // "First time here or forgot your password?": a 6-digit code to the teacher's platform inbox. Same answer always.
      const email = await teacherInbox(supabase, body.teacherId);
      // (A second code within a minute is silently not sent: the screen says to wait a minute.)
      if (email) await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${APP_URL}/teacher` });
      return reply({ ok: true });
    }
    case 'teacher-reset': {
      // The code signs the teacher in; they choose their own password and stay signed in (straight to the staff room).
      const email = await teacherInbox(supabase, body.teacherId);
      if (!email) return fail('That code is not right or has expired.', 400, 'otp_expired');
      const verified = await supabase.auth.verifyOtp({ email, token: body.code, type: 'recovery' });
      if (verified.error || !verified.data.session) return errorOf(verified.error, 'That code is not right or has expired.');
      const role = await supabase.from('profiles').select('role').eq('id', verified.data.session.user.id).maybeSingle();
      if (role.data?.role !== 'teacher') {
        await supabase.auth.signOut();
        return fail('That code is not right or has expired.', 400, 'otp_expired');
      }
      const done = await supabase.auth.updateUser({ password: body.newPassword, data: { temp_password: false } });
      if (done.error) return errorOf(done.error, 'Could not save the password.');
      return reply({ user: { id: verified.data.session.user.id } });
    }
    case 'oauth': {
      // PKCE: the code verifier goes into a cookie through serverClient(); /api/auth/callback finishes it.
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: body.provider as 'google' | 'github',
        options: {
          redirectTo: `${APP_URL}/api/auth/callback`, skipBrowserRedirect: true,
          // Always show Google's "Choose an account" (2026-12-08): without it Google silently reused the account last
          // used in the browser, so on a shared family / school computer a student could land in someone else's account.
          ...(body.provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
        },
      });
      if (error || !data.url) return errorOf(error, 'Could not start sign-in.');
      return reply({ url: data.url });
    }
  }
}
