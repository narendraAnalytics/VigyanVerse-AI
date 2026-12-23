import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Learn & Play',
  description: 'Learn and play with Cell Rescue: a 3D mission game inside a living leaf cell, for CBSE Class 10 Life Processes.',
  robots: { index: false, follow: true },
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL.
export default function Page() {
  return null;
}
