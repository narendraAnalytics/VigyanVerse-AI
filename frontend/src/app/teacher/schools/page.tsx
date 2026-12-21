import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Other schools', description: 'Answer keys for another school’s question paper.', robots: { index: false, follow: false } };

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
