import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Online Class',
  description: 'VigyanVerse Online Class: AI science teachers teach Class 10 Physics, Chemistry and Biology chapter by chapter from the NCERT book, answer your doubts and check what you understood.',
  robots: { index: false, follow: true },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
