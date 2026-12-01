'use client';

import Link from 'next/link';
import { ExplainerVideo } from '@/components/labs/ExplainerVideo';
import { HOME_EXPLAINER } from '@/lib/explainers';
import { Bindu, Speech } from '@/components/mascot/Bindu';
import { useAuth, nextSetupStep } from '@/lib/auth';
import { usePageLayout, usePreview } from '@/components/book/page-context';
import { ImageOff, LogIn, PenLine, RotateCcw } from 'lucide-react';
import { useStore } from '@/lib/store';
import { INTRO_VIDEO, introVideo, playIntroAgain } from '@/lib/intro-video';
import { HOME_ABOUT, HOME_BADGES, HOME_CONTENTS as CONTENTS, HOME_HEADING, HOME_INTRO, HOME_NOTICE, HOME_PROMISES as PROMISES } from '@/lib/site-copy';

const BADGE_ICONS = { signin: LogIn, text: PenLine, noimage: ImageOff } as const;

export function HomeLeft() {
  const layout = usePageLayout();
  const preview = usePreview();
  const { seen } = useStore(introVideo);
  return (
    <div className={layout === 'single' ? 'flex flex-col pl-10' : 'flex h-full min-h-[22rem] flex-col pl-10'}>
      <h1 data-page-heading tabIndex={-1} className="font-display text-[clamp(1.6rem,min(2.6vw,4.6vh),3rem)] leading-[1.08] text-ink outline-none">
        {HOME_HEADING}
      </h1>
      <p className="mt-2 max-w-[46ch] text-ink-soft">{HOME_INTRO}</p>
      {/* Google brand verification: purpose + how Google sign-in is used, on the first screen. The full NCII sentence is
          in the footer (always on screen) and in "What VigyanVerse AI is" on the right page. */}
      <div className="mt-3 max-w-[62ch]">
        <p className="text-[0.85rem] leading-snug text-ink">
          {HOME_NOTICE}{' '}
          <Link
            href="/privacy"
            tabIndex={preview ? -1 : undefined}
            className="whitespace-nowrap text-[0.78rem] text-ink-soft underline decoration-emerald/50 underline-offset-2 hover:text-emerald"
          >
            Privacy Policy
          </Link>
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="How VigyanVerse AI uses AI and your Google account">
          {HOME_BADGES.map((b) => {
            const Icon = BADGE_ICONS[b.icon];
            return (
              <li
                key={b.icon}
                className="inline-flex items-center gap-1 rounded-full border border-emerald/35 bg-emerald/[0.06] px-2.5 py-0.5 text-[0.72rem] leading-5 text-emerald"
              >
                <Icon className="h-3 w-3 shrink-0" aria-hidden />
                {b.text}
              </li>
            );
          })}
        </ul>
      </div>
      {/* the welcome video (was the 3D hero): plays only when the student presses play */}
      <div className={layout === 'single' ? 'relative mt-4' : 'relative mt-4 flex-1'}>
        <ExplainerVideo explainer={HOME_EXPLAINER} color="var(--emerald)" />
      </div>
      {/* the intro video (it played once on the first visit): watch it again, with sound */}
      <button
        type="button"
        onClick={playIntroAgain}
        tabIndex={preview ? -1 : undefined}
        className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald/40 px-3 py-1 font-display text-sm text-emerald hover:bg-emerald/10"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
        {seen ? 'Watch the intro again' : 'Watch the intro'} <span className="text-ink-soft">· {Math.round(INTRO_VIDEO.seconds / 60)} min</span>
      </button>
    </div>
  );
}

export function HomeRight() {
  const auth = useAuth();
  const step = auth.loading ? null : nextSetupStep(auth);
  return (
    <div className="pl-10">
      {!auth.loading && auth.user && (
        <div className="mb-6 border-l-2 border-emerald bg-emerald/5 px-4 py-3" role="status">
          <p className="font-hand text-2xl leading-tight text-emerald">Welcome, {auth.profile?.display_name ?? auth.user.name ?? auth.user.email.split('@')[0]}!</p>
          <p className="mt-0.5 text-sm text-ink-soft">
            You are signed in.
            {step ? ' One more step to finish setting up.' : ' Pick a chapter, or ask the tutor.'}
          </p>
        </div>
      )}
      <h2 className="font-display text-3xl">Contents</h2>
      <ol className="mt-5 space-y-4">
        {CONTENTS.map((c) => (
          <li key={c.n}>
            <Link href={c.href} className="group block rounded-sm outline-offset-4">
              <span className="flex items-baseline">
                <span className="w-9 shrink-0 font-display italic text-gold-deep">{c.n}</span>
                <span className="font-display text-xl group-hover:text-emerald">{c.title}</span>
                <span aria-hidden className="leader" />
                <span className="font-display italic text-ink-soft">{c.page}</span>
              </span>
              <span className="ml-9 block text-[0.92rem] text-ink-soft">{c.about}</span>
            </Link>
          </li>
        ))}
      </ol>

      <section aria-labelledby="honest" className="relative mt-9 border-l-2 border-gold pl-5">
        <h3 id="honest" className="font-display text-xl">How the answers stay honest</h3>
        <ul className="mt-3 space-y-2 text-[0.95rem] text-ink-soft">
          {PROMISES.map((p) => (
            <li key={p} className="flex gap-2">
              <span aria-hidden className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rotate-45 bg-gold" />
              {p}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="about-app" className="mt-9 border-l-2 border-emerald/60 pl-5">
        <h3 id="about-app" className="font-display text-xl">{HOME_ABOUT.heading}</h3>
        <p className="mt-2 text-[0.95rem] text-ink-soft">{HOME_ABOUT.purpose}</p>
        <h4 className="mt-4 font-display text-lg">{HOME_ABOUT.googleHeading}</h4>
        <p className="mt-1 text-[0.95rem] text-ink-soft">{HOME_ABOUT.google}</p>
        <p className="mt-2 text-[0.95rem] text-ink-soft">{HOME_ABOUT.noImages}</p>
        <p className="mt-2 text-[0.95rem]">
          <Link href="/privacy" className="text-emerald underline underline-offset-4">Privacy Policy</Link>
          <span aria-hidden className="text-ink-faint"> · </span>
          <Link href="/terms" className="text-emerald underline underline-offset-4">Terms</Link>
        </p>
      </section>

      <div className="relative mt-9 flex flex-wrap items-center gap-3">
        {auth.loading ? null : !auth.user ? (
          <>
            <Link href="/sign-in" className="ink-button">Sign in</Link>
            <span aria-hidden className="font-hand absolute -top-7 right-2 -rotate-6 text-lg text-pencil sm:right-10">start here</span>
          </>
        ) : step && step !== '/sign-in' ? (
          <Link href={step} className="ink-button">{step === '/parent' ? 'Open the permission slip' : 'Finish your bookplate'}</Link>
        ) : (
          <Link href="/learning" className="ink-button">Continue to My Learning</Link>
        )}
      </div>

      <div className="mt-8 flex items-end gap-3">
        <Bindu size={64} />
        <Speech className="mb-5 max-w-[28ch]">Hi, I’m Bindu. Pick a chapter from the contents, or ask me anything.</Speech>
      </div>
    </div>
  );
}
