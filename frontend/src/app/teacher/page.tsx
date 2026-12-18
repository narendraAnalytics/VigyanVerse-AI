import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Staff room', description: 'The staff room for VigyanVerse AI teachers.', robots: { index: false, follow: false } };

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
