'use client';

// The staff door (owner 2026-12-17): the teacher sign-in as a pop-up, a staff pass hanging on a lanyard. Opened by the
// header logo on the Home page only (Header.tsx) and by /teacher when signed out. Close: the X, Esc or a click outside.
// The forms are shared with the /teacher page (components/sections/Teacher.tsx).
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { closeStaffDoor, staffDoor } from '@/lib/staff-door';
import { FirstPasswordForm, SetPasswordForm, TeacherSignInForm, forgetTeacherPassword, passSubject } from '@/components/sections/Teacher';
import './staff-door.css';

const STRAP_TEXT = 'VigyanVerse    '.repeat(6);

export function StaffDoor() {
  const { open } = useStore(staffDoor);
  return open ? <Door /> : null;
}

function Door() {
  const router = useRouter();
  const [step, setStep] = useState<'sign-in' | 'password' | 'code'>('sign-in');
  const [id, setId] = useState('');
  const cardRef = useRef<HTMLDivElement>(null);
  const subject = passSubject(id);

  // Esc closes; Tab stays inside the pass; focus goes back where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeStaffDoor(); return; }
      if (e.key !== 'Tab' || !cardRef.current) return;
      const items = [...cardRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, []);

  const finish = () => { forgetTeacherPassword(); closeStaffDoor(); router.push('/teacher'); };

  return (
    <div className="sd-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeStaffDoor(); }}>
      <div className="sd-swing" onMouseDown={(e) => { if (e.target === e.currentTarget) closeStaffDoor(); }}>
        <div aria-hidden className="sd-strap">{STRAP_TEXT}</div>
        <div aria-hidden className="sd-clip" />
        <div ref={cardRef} role="dialog" aria-modal="true" aria-labelledby="sd-title" className="sd-card">
          <div className="sd-head">
            <span aria-hidden className="sd-slot" />
            <button type="button" className="sd-close" aria-label="Close" onClick={closeStaffDoor}>
              <X aria-hidden className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-4 pr-10">
              <span className="sd-logo">
                <Image src="/logo.png" alt="" fill sizes="56px" className="object-contain p-1" />
              </span>
              <div>
                <h2 id="sd-title" className="font-display text-[1.9rem] leading-none">
                  {step === 'sign-in' ? 'Staff Room' : 'Your password'}
                </h2>
                <p className="mt-1.5 text-sm text-paper/75">
                  {step === 'sign-in' ? 'Teacher sign in, VigyanVerse AI' : step === 'code' ? 'A code to your teacher inbox' : 'One step before the staff room'}
                </p>
              </div>
            </div>
          </div>
          <div aria-hidden className="sd-strip">
            {subject.colors.map((c, i) => <span key={i} style={{ background: c }} />)}
          </div>
          <div className="sd-body">
            {step === 'sign-in'
              ? <TeacherSignInForm startId={id} onIdChange={setId} onSignedIn={(temp) => (temp ? setStep('password') : finish())} />
              : step === 'code'
                ? <SetPasswordForm startId={id} onDone={finish} onBack={() => setStep('sign-in')} />
                : <FirstPasswordForm onDone={finish} />}
          </div>
          {step === 'sign-in' && (
            <div className="sd-foot">
              <p>
                <button type="button" className="font-semibold text-emerald underline underline-offset-4" onClick={() => setStep('code')}>
                  First time here or forgot your password?
                </button>{' '}
                We email a code to your teacher inbox.
              </p>
              <p className="mt-2 text-ink-faint">
                A student? Close this and use <Link href="/sign-in" onClick={closeStaffDoor} className="underline underline-offset-4">Sign in</Link>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
