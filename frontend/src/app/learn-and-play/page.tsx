import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Learn & Play',
  description: 'Learn and play: 3D mission games for CBSE Class 10 Science, free for students.',
  robots: { index: false, follow: true },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
