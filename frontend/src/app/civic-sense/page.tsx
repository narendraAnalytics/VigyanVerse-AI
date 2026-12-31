import type { Metadata } from 'next';
import { CIVIC } from '@/lib/civic-copy';

export const metadata: Metadata = {
  title: 'Civic Sense',
  description: 'What civic sense is, what the Constitution of India asks of every citizen, the four groups of waste, and civic games for students: clean an Indian lane in 3D in Clean City Mission, walk to school through busy traffic in Road Safety Hero, learn what a crowd does to a famous family in Respect Their Space, shop with a family’s money in Needs vs Wants, and ask before you help in Community Helper.',
  alternates: { canonical: '/civic-sense' },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL (components/civic/CivicSense.tsx); the plain copy
// below is the same text in the server HTML, for search engines and readers without JavaScript.
export default function Page() {
  return (
    <div hidden>
      <h1>{CIVIC.name}</h1>
      <p>{CIVIC.motto} {CIVIC.what} {CIVIC.why}</p>
      <h2>{CIVIC.duties.title}</h2>
      <p>{CIVIC.duties.intro}</p>
      <ul>{CIVIC.duties.list.map((d) => <li key={d.quote}>“{d.quote}”. {d.plain}</li>)}</ul>
      <h2>{CIVIC.waste.title}</h2>
      <p>{CIVIC.waste.intro}</p>
      <ul>{CIVIC.waste.list.map((w) => <li key={w.name}>{w.name}: {w.text}</li>)}</ul>
      <h2>{CIVIC.gamesTitle}</h2>
      <p>{CIVIC.gamesIntro}</p>
      <ul>{CIVIC.games.map((g) => <li key={g.key}>{g.name}: {g.goal} {CIVIC.todayLabel} {g.today} {g.mission ? 'You can play it now.' : 'Coming soon.'}</li>)}</ul>
    </div>
  );
}
