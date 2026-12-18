import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Weak chapters', description: "The chapters a teacher's class finds hardest.", robots: { index: false, follow: false } };

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
