import type { Metadata } from 'next';
import Link from 'next/link';
import { LIBRARY_COPY as COPY } from '@/lib/library-copy';

export const metadata: Metadata = {
  title: 'Knowledge Library',
  description: 'VigyanVerse AI Knowledge Library: ask any science question, see what your Class 10 NCERT textbook says with the chapter and page, then learn more beyond the page.',
  alternates: { canonical: '/library' },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL (Library.tsx); the plain copy below is
// the same text in the server HTML, for search engines and readers without JavaScript.
export default function Page() {
  return (
    <div hidden>
      <h1>{COPY.heading}</h1>
      <p>{COPY.tagline}</p>
      <p>{COPY.intro}</p>
      <ol>
        {COPY.steps.map((s) => <li key={s.title}>{s.title}: {s.text}</li>)}
      </ol>
      <p><Link href="/sign-in">Sign in to enter the Library</Link></p>
    </div>
  );
}
