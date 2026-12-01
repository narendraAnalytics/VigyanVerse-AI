import type { Metadata } from 'next';
import Link from 'next/link';
import { PARTNER_COPY as COPY, PARTNER_ROLES } from '@/lib/partner-copy';
import { BUSINESS } from '@/lib/policies';

export const metadata: Metadata = { title: COPY.title, description: COPY.summary, alternates: { canonical: '/partner' } };

// The book (src/components/book/BookShell.tsx) draws this page from the URL (Partner.tsx); the plain copy below is
// the same text in the server HTML, for search engines and readers without JavaScript.
export default function Page() {
  return (
    <div hidden>
      <h1>{COPY.heading}</h1>
      <p>{COPY.intro}</p>
      <ul>
        {COPY.ideas.map((i) => <li key={i.title}>{i.title}: {i.text}</li>)}
      </ul>
      <h2>{COPY.formTitle}</h2>
      <p>Name, email address, school or company, who you are ({PARTNER_ROLES.map((r) => r.label).join(', ')}) and how you would like to work with us.</p>
      <p>{COPY.privacy}</p>
      <p>Prefer email? <a href={`mailto:${BUSINESS.email}?subject=Partnership`}>{BUSINESS.email}</a> · <Link href="/contact">Contact us</Link></p>
    </div>
  );
}
