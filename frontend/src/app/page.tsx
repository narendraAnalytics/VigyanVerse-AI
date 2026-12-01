import type { Metadata } from 'next';
import { HomePlainCopy } from '@/components/seo/PlainCopy';
import { SITE_URL } from '@/lib/site';

const DESCRIPTION =
  'CBSE Class 10 Science AI tutor: short answers from your NCERT textbook with page references, hints, and Physics, Chemistry and Biology practice quizzes.';

// One plain sentence saying what the site is, for search engines and AI summaries (Google's AI Overview said no
// website existed here, 2026-12-01). Keep it true: no claims about users, results or reviews.
const ABOUT =
  'VigyanVerse AI (vigyanverseai.live) is an online AI study helper for CBSE Class 10 Science in India. Students ask ' +
  'Physics, Chemistry and Biology questions and get short answers from the NCERT textbook with page references, ' +
  'Socratic hints, and practice quizzes with answers checked by code.';

export const metadata: Metadata = {
  title: { absolute: 'VigyanVerse AI: CBSE Class 10 Science AI Tutor (NCERT)' },
  description: DESCRIPTION,
  alternates: { canonical: '/' },
};

// Tells Google the site's name ("VigyanVerse AI") for the result header, the logo it may show, and what the site is.
// Legal name, email and address details stay on About / Contact (Razorpay checks those pages).
const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'VigyanVerse AI',
      alternateName: 'VigyanVerse',
      url: `${SITE_URL}/`,
      description: DESCRIPTION,
      inLanguage: 'en-IN',
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': 'EducationalOrganization',
      '@id': `${SITE_URL}/#organization`,
      name: 'VigyanVerse AI',
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/logo.png`,
      email: 'admin@vigyanverseai.live',
      description: ABOUT,
      areaServed: { '@type': 'Country', name: 'India' },
      knowsAbout: ['CBSE Class 10 Science', 'NCERT Science textbook', 'Physics', 'Chemistry', 'Biology'],
      audience: { '@type': 'EducationalAudience', educationalRole: 'student', audienceType: 'CBSE Class 10 students' },
    },
  ],
};

// The book (src/components/book/BookShell.tsx) draws this page from the URL; the plain copy
// below is the same text in the server HTML. The JSON-LD is built from constants only.
export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <HomePlainCopy />
    </>
  );
}
