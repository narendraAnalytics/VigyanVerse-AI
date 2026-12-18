'use client';

// Teacher sign in (owner 2026-12-17/18): Teacher ID + password. No Google, no "create account": teacher accounts are
// made by the owner's script (backend/scripts/make-teacher.ts) with a PLATFORM inbox and no known password. The first
// password and a forgotten one both come the same way: "First time here or forgot your password?" mails a 6-digit code
// to the teacher's VigyanVerse inbox, the teacher types it and chooses their own password (SetPasswordForm).
// A wrong login never says whether a Teacher ID exists.
// The sign-in itself is the STAFF DOOR pop-up (components/teacher/StaffDoor.tsx): the Home page logo opens it, and
// /teacher opens it when signed out. This page shows the staff room once a teacher is signed in.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GraduationCap, KeyRound, Loader2 } from 'lucide-react';
import { authPost, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { PASSWORD_HINT, passwordStrongEnough } from '@/lib/password-rules';
import { TEACHER_ID, cleanTeacherId } from '@/lib/teacher-id';
import { openStaffDoor } from '@/lib/staff-door';
import { usePreview } from '@/components/book/page-context';
import { Card, ErrorText, Field, PasswordField } from './Account';

export function TeacherLeft() {
  return (
    <div>
      <p className="flex items-center gap-2 text-sm uppercase tracking-[0.2em] text-ink-faint">
        <GraduationCap aria-hidden className="h-5 w-5 text-gold-deep" /> Staff room
      </p>
      <h2 className="mt-3 font-display text-4xl leading-tight">For teachers</h2>
      <p className="mt-3 max-w-[40ch] text-ink-soft">
        See your students&rsquo; Exam Hall papers and chapter checks. You can correct a mark and add a note; the
        student sees it as &ldquo;Checked by your teacher&rdquo;.
      </p>
      <p className="mt-4 max-w-[40ch] text-sm text-ink-faint">
        Teacher accounts are made by VigyanVerse. Students sign in on the <Link href="/sign-in" className="underline underline-offset-4">student page</Link>.
      </p>
    </div>
  );
}

/** Where the signed-in person stands: only 'ready' teachers see the teacher pages. Cached per account. */
export type TeacherStatus = 'loading' | 'signed-out' | 'not-teacher' | 'temp' | 'ready';
const tempSeen = new Map<string, boolean>();
/** The staff door saved a new password (or signed in again): read the flag fresh next time. */
export const forgetTeacherPassword = () => tempSeen.clear();

export function useTeacherStatus(): [TeacherStatus, () => void] {
  const auth = useAuth();
  const preview = usePreview();
  const uid = auth.user?.id ?? null;
  const role = auth.profile?.role;
  const [temp, setTemp] = useState<boolean | null>(uid ? tempSeen.get(uid) ?? null : null);

  // Is this still the first password from the script? (user_metadata.temp_password)
  useEffect(() => {
    if (preview || !uid || role !== 'teacher') return;
    if (tempSeen.has(uid)) { setTemp(tempSeen.get(uid)!); return; }
    let live = true;
    void supabase().auth.getUser().then(({ data }) => {
      const t = !!(data.user?.user_metadata as { temp_password?: boolean } | undefined)?.temp_password;
      tempSeen.set(uid, t);
      if (live) setTemp(t);
    });
    return () => { live = false; };
  }, [preview, uid, role]);

  const passwordDone = () => { if (uid) tempSeen.set(uid, false); setTemp(false); };
  if (auth.loading) return ['loading', passwordDone];
  if (!auth.user) return ['signed-out', passwordDone];
  if (role !== 'teacher') return ['not-teacher', passwordDone];
  if (preview) return ['ready', passwordDone];
  if (temp === null) return ['loading', passwordDone];
  return [temp ? 'temp' : 'ready', passwordDone];
}

/** Shows the teacher page only to a ready teacher; everyone else gets the right next step. */
export function TeacherGate({ title, children }: { title: string; children: React.ReactNode }) {
  const preview = usePreview();
  const [status, passwordDone] = useTeacherStatus();
  const signedOut = status === 'signed-out';

  // Signed out: the staff door opens by itself (the link a teacher is given lands here).
  useEffect(() => {
    if (!preview && signedOut) openStaffDoor();
  }, [preview, signedOut]);

  if (status === 'loading') return <Card title={title}><p className="text-ink-faint">Opening the staff room…</p></Card>;
  if (status === 'signed-out') {
    return (
      <Card title={title}>
        <p className="text-ink-soft">Sign in with your Teacher ID to open the staff room.</p>
        <button type="button" className="ink-button mt-5" onClick={openStaffDoor}>
          <KeyRound aria-hidden className="h-4 w-4" /> Teacher sign in
        </button>
      </Card>
    );
  }
  if (status === 'not-teacher') {
    return (
      <Card title={title}>
        <p className="text-ink-soft">This page is for teachers. You are signed in with a student account.</p>
        <Link href="/learning" className="ink-button mt-5">Go to My Learning</Link>
      </Card>
    );
  }
  if (status === 'temp') {
    return <Card title="Choose your password"><FirstPasswordForm onDone={passwordDone} /></Card>;
  }
  return <>{children}</>;
}

/** Teacher ID + password. `onSignedIn(temp)`: temp = an old account still marked "choose your password". */
export function TeacherSignInForm({ onSignedIn, onIdChange, startId = '' }: { onSignedIn: (temp: boolean) => void; onIdChange?: (id: string) => void; startId?: string }) {
  const { refresh, signOut } = useAuth();
  const [id, setId] = useState(startId);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [noMatch, setNoMatch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const subject = passSubject(id);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setNoMatch(false);
    if (!TEACHER_ID.test(cleanTeacherId(id))) { setNoMatch(true); return; }
    setBusy(true);
    try {
      const r = await authPost<{ user: { id: string } }>('teacher-sign-in', { teacherId: cleanTeacherId(id), password });
      // Only teacher accounts use this door: anything else is signed out and gets the same neutral note.
      const { data } = await supabase().from('profiles').select('role').eq('id', r.user.id).maybeSingle();
      if ((data as { role: string } | null)?.role !== 'teacher') { await signOut(); setNoMatch(true); return; }
      const { data: u } = await supabase().auth.getUser();
      await refresh();
      onSignedIn(!!(u.user?.user_metadata as { temp_password?: boolean } | undefined)?.temp_password);
    } catch (err) {
      const e2 = err as Error & { code?: string };
      if (e2.code === 'invalid_credentials') setNoMatch(true);
      else setError(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <Field label="Teacher ID" hint={subject.name ? `${subject.name} teacher` : 'Your subject and name, like chemistry-meena'} autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus value={id}
        onChange={(e) => { setId(e.target.value); onIdChange?.(e.target.value); setNoMatch(false); }} />
      <PasswordField label="Password" autoComplete="current-password" required value={password}
        onChange={(e) => { setPassword(e.target.value); setNoMatch(false); }} />
      {noMatch && (
        <p role="alert" className="pencil-note mb-5 px-4 py-3 text-[0.98rem]">
          That Teacher ID and password do not match. Check for a small typo and try again.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <button className="ink-button w-full justify-center py-3 text-lg" disabled={busy || !id.trim() || !password}>
        {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Sign in
      </button>
    </form>
  );
}

export function FirstPasswordForm({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const same = password === again;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!same) { setError('The two passwords are not the same.'); return; }
    setBusy(true); setError(null);
    try {
      await authPost('teacher-password', { newPassword: password });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="mb-5 text-ink-soft">Choose your own password now; only you will know it.</p>
      <form onSubmit={submit} noValidate>
        <PasswordField label="New password" autoComplete="new-password" hint={PASSWORD_HINT} rules autoFocus value={password}
          onChange={(e) => setPassword(e.target.value)} />
        <PasswordField label="New password again" autoComplete="new-password" value={again}
          onChange={(e) => setAgain(e.target.value)} />
        <ErrorText>{error}</ErrorText>
        <button className="ink-button w-full justify-center py-3 text-lg" disabled={busy || !passwordStrongEnough(password) || !again}>
          {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Save my password
        </button>
      </form>
    </>
  );
}

/**
 * First password or a forgotten one (owner 2026-12-18): Teacher ID -> a 6-digit code mailed to the teacher's VigyanVerse
 * inbox -> code + own password. Ends signed in (`onDone`). The answer to "send" is the same for any Teacher ID.
 */
export function SetPasswordForm({ startId = '', onDone, onBack }: { startId?: string; onDone: () => void; onBack: () => void }) {
  const { refresh } = useAuth();
  const [id, setId] = useState(startId);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null); setNote(null);
    if (!TEACHER_ID.test(cleanTeacherId(id))) { setError('Check your Teacher ID (like science-meena).'); return; }
    setBusy(true);
    try {
      await authPost('teacher-code', { teacherId: cleanTeacherId(id) });
      if (sent) setNote('A new code is on its way. Use the newest email.');
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setNote(null);
    if (password !== again) { setError('The two passwords are not the same.'); return; }
    setBusy(true);
    try {
      await authPost('teacher-reset', { teacherId: cleanTeacherId(id), code, newPassword: password });
      forgetTeacherPassword();
      await refresh();
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!sent) {
    return (
      <form onSubmit={send} noValidate>
        <p className="mb-5 text-ink-soft">
          We will email a 6-digit code to your VigyanVerse teacher inbox. Then you choose your own password.
        </p>
        <Field label="Teacher ID" hint="Your subject and name, like chemistry-meena" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus value={id}
          onChange={(e) => setId(e.target.value)} />
        <ErrorText>{error}</ErrorText>
        <button className="ink-button w-full justify-center py-3 text-lg" disabled={busy || !id.trim()}>
          {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Email me a code
        </button>
        <button type="button" className="mt-4 text-sm text-ink-faint underline underline-offset-4" onClick={onBack}>Back to sign in</button>
      </form>
    );
  }

  return (
    <form onSubmit={save} noValidate>
      <p className="mb-5 text-ink-soft">
        If <strong>{cleanTeacherId(id)}</strong> is a VigyanVerse Teacher ID, a 6-digit code is on its way to its teacher
        inbox. It works for 1 hour. Not there? Check the spam folder.
      </p>
      <Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      <PasswordField label="Your new password" autoComplete="new-password" hint={PASSWORD_HINT} rules value={password}
        onChange={(e) => setPassword(e.target.value)} />
      <PasswordField label="New password again" autoComplete="new-password" value={again}
        onChange={(e) => setAgain(e.target.value)} />
      {note && <p className="mb-4 text-sm text-emerald">{note}</p>}
      <ErrorText>{error}</ErrorText>
      <button className="ink-button w-full justify-center py-3 text-lg" disabled={busy || code.length !== 6 || !passwordStrongEnough(password) || !again}>
        {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Save my password
      </button>
      <p className="mt-4 text-sm text-ink-faint">
        No email after a minute?{' '}
        <button type="button" className="underline underline-offset-4" disabled={busy} onClick={() => void send()}>Send a new code</button>
        {' '}·{' '}
        <button type="button" className="underline underline-offset-4" onClick={onBack}>Back to sign in</button>
      </p>
    </form>
  );
}

/** The subject at the start of a Teacher ID (science-..., physics-...) gives the pass its colour edge. */
export function passSubject(raw: string): { name: string | null; colors: string[] } {
  const all = ['var(--physics)', 'var(--chemistry)', 'var(--biology)'];
  const id = cleanTeacherId(raw);
  const head = id.split('-')[0];
  if (!id.includes('-')) return { name: null, colors: ['var(--gold)'] };
  if (head === 'science') return { name: 'Science', colors: all };
  if (head === 'physics') return { name: 'Physics', colors: [all[0]] };
  if (head === 'chemistry') return { name: 'Chemistry', colors: [all[1]] };
  if (head === 'biology') return { name: 'Biology', colors: [all[2]] };
  return { name: null, colors: ['var(--gold)'] };
}
