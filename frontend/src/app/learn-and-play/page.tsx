import type { Metadata } from 'next';
import Link from 'next/link';
import { GAMES_COPY as COPY } from '@/lib/games-copy';

export const metadata: Metadata = {
  title: 'Learn & Play',
  description: 'Free 3D science games for CBSE Class 10 students: rescue a leaf cell, make oxygen for a space station, power a runner, check a scary video, and stop the superbugs.',
  alternates: { canonical: '/learn-and-play' },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL (CellRescue.tsx); the plain copy below is
// the same text in the server HTML, for search engines and readers without JavaScript. Playing needs a student account, except the Lunar Mission.
export default function Page() {
  return (
    <div hidden>
      <h1>{COPY.heading}</h1>
      <p>{COPY.mission}</p>
      <p>{COPY.why}</p>
      {[COPY.today, COPY.tomorrow, COPY.mistakes].map((p) => (
        <section key={p.title}>
          <h2>{p.title}</h2>
          <p>{p.text}</p>
        </section>
      ))}
      <ul>
        {Object.values(COPY.games).map((g) => <li key={g.name}>{g.name} ({g.subject}): {g.intro} {COPY.learn}: {g.learn.join('; ')}.</li>)}
      </ul>
      <p>The Lunar Mission is open to everyone. <Link href="/sign-in">Sign in to play</Link> the other missions.</p>
    </div>
  );
}
