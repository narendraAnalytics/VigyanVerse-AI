import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Students', description: "A teacher's students and their results.", robots: { index: false, follow: false } };

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
