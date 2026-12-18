import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Papers', description: "Students' Exam Hall papers, checked by their teacher.", robots: { index: false, follow: false } };

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
