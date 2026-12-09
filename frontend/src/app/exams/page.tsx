import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Exam Hall',
  description: 'VigyanVerse Exam Hall: mock CBSE Class 10 Science board papers (Biology, Chemistry, Physics and the full paper), marked with answers and revision tips.',
  robots: { index: false, follow: true },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
