// Text and fixed choices of the partnership form (/partner). No 'use client': the route's server HTML uses it too.

export const PARTNER_ROLES = [
  { id: 'founder', label: 'Founder' },
  { id: 'startup', label: 'Startup' },
  { id: 'school', label: 'School / coaching centre' },
  { id: 'educator', label: 'Educator / creator' },
  { id: 'other', label: 'Other' },
] as const;
export type PartnerRole = (typeof PARTNER_ROLES)[number]['id'];

/** Answer key for another school's question paper (owner 2026-12-21). Agreed by email: the website does not charge it. */
export const SCHOOL_KEY_PRICE = '₹50';

export const MESSAGE_MIN = 20;
export const MESSAGE_MAX = 2000;

export const PARTNER_COPY = {
  title: 'Work with us: answer keys for schools and partnerships',
  summary: `Schools: get a teacher-checked answer key for your science question paper (${SCHOOL_KEY_PRICE} a paper). Startups, founders and educators: send VigyanVerse AI a partnership enquiry.`,
  heading: 'Work with us',
  intro:
    'VigyanVerse AI is a small, growing study helper for Class 10 Science. We are open to working with people who care about how students learn.',
  ideas: [
    { title: 'Answer keys for schools', text: `Share your science question paper (a PDF or clear photos). You get a neat PDF answer key with the marks for every point, approved by our teacher. ${SCHOOL_KEY_PRICE} a paper: choose “School” in the form and write to us.` },
    { title: 'Schools and coaching centres', text: 'Try VigyanVerse AI with a class: a pilot, feedback sessions, or help for your teachers.' },
    { title: 'Startups and founders', text: 'Tools, content or services that could work together with VigyanVerse AI.' },
    { title: 'Educators and creators', text: 'Explainer videos, question banks, or reviewing science answers.' },
    { title: 'Support to grow', text: 'Mentoring, programmes or funding conversations.' },
  ],
  privacy: 'We use your details only to reply to you. The form is emailed to us and is not stored on this website.',
  formTitle: 'Partnership Enquiry Form',
};
