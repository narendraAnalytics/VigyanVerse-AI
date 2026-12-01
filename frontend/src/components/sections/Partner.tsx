'use client';

// "Work with us" (/partner, owner 2026-12-01): the left page invites partners, the right page is a printed school
// form that is filled in by hand (Kalam ink) and stamped RECEIVED when it reaches our desk.
import { useEffect, useId, type ReactNode } from 'react';
import clsx from 'clsx';
import { Handshake, Loader2, Mail, Send } from 'lucide-react';
import { Bindu, Speech } from '@/components/mascot/Bindu';
import { usePreview } from '@/components/book/page-context';
import { useStore } from '@/lib/store';
import { BUSINESS } from '@/lib/policies';
import {
  MESSAGE_MAX, MESSAGE_MIN, PARTNER_COPY as COPY, PARTNER_ROLES, editPartnerForm, newPartnerForm, partnerForm,
  sendPartnerForm, startPartnerForm, type PartnerRole,
} from '@/lib/partner';

const C = 'var(--story)';

export function PartnerLeft() {
  return (
    <div className="pl-10">
      <h1 data-page-heading tabIndex={-1} className="flex items-center gap-2.5 font-display text-[clamp(1.7rem,2.4vw,2.4rem)] leading-tight text-ink outline-none">
        <Handshake aria-hidden className="h-7 w-7 shrink-0" style={{ color: C }} /> {COPY.heading}
      </h1>
      <p className="mt-2 max-w-[48ch] text-ink-soft">{COPY.intro}</p>
      <ol className="mt-5 space-y-3">
        {COPY.ideas.map((idea, i) => (
          <li key={idea.title} className="flex gap-3">
            <span className="w-6 shrink-0 font-display italic" style={{ color: C }}>{String.fromCharCode(97 + i)}.</span>
            <span>
              <span className="block font-display text-lg leading-snug">{idea.title}</span>
              <span className="block max-w-[46ch] text-[0.94rem] leading-snug text-ink-soft">{idea.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-6 max-w-[48ch] border-l-2 pl-4 text-[0.92rem] text-ink-soft" style={{ borderColor: C }}>
        Prefer email?{' '}
        <a href={`mailto:${BUSINESS.email}?subject=Partnership`} className="inline-flex items-center gap-1 text-emerald underline decoration-gold underline-offset-4 hover:text-emerald-deep">
          <Mail aria-hidden className="h-4 w-4" /> {BUSINESS.email}
        </a>
      </p>
      <div className="mt-7 flex items-end gap-3">
        <Bindu size={56} />
        <Speech className="mb-4 max-w-[28ch]">Fill it in like a school form. I&rsquo;ll carry it to the office!</Speech>
      </div>
    </div>
  );
}

/** Today as a form date: 01 / 12 / 2026. */
function formDate(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())} / ${p(d.getMonth() + 1)} / ${d.getFullYear()}`;
}

const stampDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();

export function PartnerRight() {
  const preview = usePreview();
  const f = useStore(partnerForm);
  const id = useId();
  useEffect(() => {
    if (!preview) startPartnerForm();
  }, [preview]);

  const sent = f.status === 'sent';
  const locked = sent || f.status === 'sending' || preview;
  const bad = (field: string) => f.badFields.includes(field);
  const tab = preview ? -1 : undefined;
  const msgLen = f.message.trim().length;

  return (
    <div className="pl-10 pb-4">
      <form
        noValidate
        aria-labelledby={`${id}-title`}
        onSubmit={(e) => {
          e.preventDefault();
          void sendPartnerForm();
        }}
        className="partner-sheet relative max-w-[40rem] px-5 pb-5 pt-4 sm:px-7"
      >
        {/* letterhead */}
        <header className="flex items-center gap-3 border-b-[3px] border-double border-ink/60 pb-3">
          <img src="/logo.png" alt="" width={52} height={52} className="h-[52px] w-[52px] shrink-0 rounded-full border border-gold/70 bg-paper p-0.5" />
          <div className="min-w-0 flex-1 text-center">
            <p className="font-display text-[0.72rem] uppercase tracking-[0.32em] text-ink-soft">VigyanVerse AI</p>
            <h2 id={`${id}-title`} className="font-display text-[clamp(1.15rem,1.9vw,1.45rem)] uppercase leading-tight tracking-[0.06em] text-ink">
              {COPY.formTitle}
            </h2>
            <p className="text-[0.7rem] text-ink-faint">vigyanverseai.live &middot; Form P-1</p>
          </div>
          <span className="hidden shrink-0 border border-ink/50 px-1.5 py-0.5 text-center font-display text-[0.62rem] uppercase leading-tight text-ink-soft sm:block">
            Office<br />copy
          </span>
        </header>

        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-[0.8rem] text-ink-soft">
          <span>Please write clearly. Fields marked <span className="text-pencil">*</span> are needed.</span>
          <span>Date: <span className="font-hand text-[1rem] text-emerald-deep">{formDate()}</span></span>
        </div>

        <fieldset disabled={locked} className="mt-3 space-y-3.5">
          <Line n={1} label="Full name" required htmlFor={`${id}-name`} bad={bad('name')}>
            <input
              id={`${id}-name`} name="name" autoComplete="name" maxLength={80} tabIndex={tab}
              value={f.name} onChange={(e) => editPartnerForm({ name: e.target.value })}
              aria-invalid={bad('name') || undefined} className="form-ink w-full"
            />
          </Line>
          <Line n={2} label="Email address" required htmlFor={`${id}-email`} bad={bad('email')}>
            <input
              id={`${id}-email`} name="email" type="email" autoComplete="email" inputMode="email" maxLength={120} tabIndex={tab}
              value={f.email} onChange={(e) => editPartnerForm({ email: e.target.value })}
              aria-invalid={bad('email') || undefined} placeholder="we reply here" className="form-ink w-full"
            />
          </Line>
          <Line n={3} label="School / company" htmlFor={`${id}-org`} bad={bad('organisation')}>
            <input
              id={`${id}-org`} name="organisation" autoComplete="organization" maxLength={120} tabIndex={tab}
              value={f.organisation} onChange={(e) => editPartnerForm({ organisation: e.target.value })}
              placeholder="if any" className="form-ink w-full"
            />
          </Line>

          <div role="radiogroup" aria-labelledby={`${id}-role`} aria-invalid={bad('role') || undefined}>
            <p id={`${id}-role`} className={clsx('form-label', bad('role') && 'text-pencil')}>
              <span className="form-num">4.</span> I am a <span className="text-pencil">*</span>
              <span className="ml-1.5 normal-case tracking-normal text-ink-faint">(tick one)</span>
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5 pl-6">
              {PARTNER_ROLES.map((r) => (
                <label key={r.id} className="inline-flex cursor-pointer items-center gap-1.5 text-[0.9rem] text-ink">
                  <input
                    type="radio" name="role" value={r.id} tabIndex={tab}
                    checked={f.role === r.id} onChange={() => editPartnerForm({ role: r.id as PartnerRole })}
                    className="peer sr-only"
                  />
                  <span aria-hidden className="tick-box">
                    {f.role === r.id && <span className="font-hand text-[1.25rem] leading-none text-emerald-deep">&#10003;</span>}
                  </span>
                  {r.label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor={`${id}-msg`} className={clsx('form-label', bad('message') && 'text-pencil')}>
              <span className="form-num">5.</span> How would you like to work with us? <span className="text-pencil">*</span>
            </label>
            <textarea
              id={`${id}-msg`} name="message" rows={6} maxLength={MESSAGE_MAX} tabIndex={tab}
              value={f.message} onChange={(e) => editPartnerForm({ message: e.target.value })}
              aria-invalid={bad('message') || undefined} aria-describedby={`${id}-msg-count`}
              className={clsx('form-ink form-lines mt-1 w-full resize-y', bad('message') && 'form-bad')}
            />
            <p id={`${id}-msg-count`} className={clsx('text-right text-[0.72rem]', msgLen > 0 && msgLen < MESSAGE_MIN ? 'text-pencil' : 'text-ink-faint')}>
              {msgLen < MESSAGE_MIN ? `At least ${MESSAGE_MIN} characters · ` : ''}{msgLen} / {MESSAGE_MAX}
            </p>
          </div>

          {/* honeypot: hidden from people and screen readers; bots fill it in */}
          <div aria-hidden className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden">
            <label>Website <input name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => editPartnerForm({ website: e.target.value })} /></label>
          </div>
        </fieldset>

        <p className="mt-3 border-t border-dashed border-ink/30 pt-2 text-[0.76rem] italic leading-snug text-ink-soft">
          <span className="not-italic font-semibold">Declaration:</span> I would like VigyanVerse AI to reply to me by email. {COPY.privacy}
        </p>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            {sent ? (
              <div role="status" className="max-w-[30ch]">
                <p className="font-hand text-xl leading-tight text-emerald">Thank you, {f.name.trim().split(/\s+/)[0]}!</p>
                <p className="mt-0.5 text-[0.85rem] text-ink-soft">
                  Your form is on our desk. We reply to <span className="[overflow-wrap:anywhere]">{f.email.trim()}</span> {BUSINESS.replyTime}.
                </p>
                <button type="button" onClick={newPartnerForm} tabIndex={tab} className="mt-1.5 text-[0.82rem] text-emerald underline decoration-gold underline-offset-4 hover:text-emerald-deep">
                  Fill in another form
                </button>
              </div>
            ) : (
              <>
                <button
                  type="submit" disabled={locked} tabIndex={tab}
                  className="inline-flex items-center gap-2 rounded-sm border border-emerald bg-emerald px-5 py-2 font-display text-[1rem] text-paper shadow-[0_2px_0_var(--emerald-deep)] transition hover:-translate-y-px hover:bg-emerald-deep active:translate-y-0 disabled:cursor-wait disabled:opacity-70"
                >
                  {f.status === 'sending' ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
                  {f.status === 'sending' ? 'Sending…' : 'Submit form'}
                </button>
                {f.error && <p role="alert" className="mt-2 max-w-[38ch] text-[0.84rem] leading-snug text-pencil">{f.error}</p>}
              </>
            )}
          </div>

          {/* office box: the RECEIVED stamp lands here once the email is accepted */}
          <div className="relative w-[11.5rem] shrink-0 border border-dashed border-ink/45 px-2.5 pb-2 pt-1.5 text-[0.7rem] text-ink-faint">
            <p className="font-display uppercase tracking-[0.16em]">For office use only</p>
            <p className="mt-1.5 flex items-baseline gap-1">Received:
              <span className="min-w-0 flex-1 border-b border-dotted border-ink/40 font-hand text-[0.9rem] text-emerald-deep">
                {sent && f.sentAt ? stampDate(f.sentAt) : ' '}
              </span>
            </p>
            <p className="mt-1 flex items-baseline gap-1">Reply by:
              <span className="min-w-0 flex-1 border-b border-dotted border-ink/40 font-hand text-[0.9rem] text-emerald-deep">{sent ? 'email' : ' '}</span>
            </p>
            {sent && f.sentAt && (
              <span aria-hidden className="received-stamp">
                <span className="text-[1rem] tracking-[0.2em]">RECEIVED</span>
                <span className="text-[0.52rem] tracking-[0.16em]">VIGYANVERSE AI</span>
              </span>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function Line({ n, label, required, htmlFor, bad, children }: {
  n: number; label: string; required?: boolean; htmlFor: string; bad: boolean; children: ReactNode;
}) {
  return (
    <div className={clsx('flex flex-col gap-0.5 sm:flex-row sm:items-end sm:gap-3', bad && 'form-bad')}>
      <label htmlFor={htmlFor} className={clsx('form-label shrink-0 whitespace-nowrap sm:w-[12.5rem]', bad && 'text-pencil')}>
        <span className="form-num">{n}.</span> {label}
        {required && <span className="text-pencil"> *</span>}
      </label>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

