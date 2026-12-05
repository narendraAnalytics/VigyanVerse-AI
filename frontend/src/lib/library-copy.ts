// Knowledge Library text, shared by the book page (Library.tsx) and the server HTML copy (app/library/page.tsx).
// No 'use client' here: a server component must read the real object.
export const LIBRARY_COPY = {
  heading: 'VigyanVerse AI Knowledge Library',
  tagline: 'Knowledge Library: Ask, Discover & Learn.',
  intro: 'A quiet room full of science. Ask what you wonder about, see what your Class 10 textbook says, then go beyond the page.',
  steps: [
    { title: 'Ask', text: 'Any science question: why the sky is blue, how a rocket reaches space, why onions make you cry.' },
    { title: 'Discover', text: 'What your NCERT textbook says, with the chapter and page, so it helps in the exam too.' },
    { title: 'Learn', text: 'More than the page: how it works, a real example from India, and one quick question to check yourself.' },
  ],
};
