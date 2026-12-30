// The book's sections, in reading order. The order decides which way a page turns.
// Main sections appear in the navbar (bookmark ribbons); the others are front-matter pages
// (account, bookplate, parent permission slip) reached by links.

export type SectionId =
  | 'home' | 'physics' | 'chemistry' | 'biology' | 'story' | 'partner' | 'tutor' | 'class' | 'learning' | 'library' | 'exams' | 'game' | 'civic'
  | 'sign-in' | 'sign-up' | 'reset-password' | 'onboarding' | 'parent' | 'wallet'
  | 'teacher' | 'teacher-students' | 'teacher-papers' | 'teacher-chapters' | 'teacher-schools'
  | 'about' | 'contact' | 'faq' | 'pricing' | 'terms' | 'privacy' | 'refunds';

export interface Section {
  id: SectionId;
  path: string;
  label: string;
  /** Position in the book: front matter is negative, so turning to it goes backwards. */
  order: number;
  color: string;
  main: boolean;
}

export const SECTIONS: Section[] = [
  // Teachers (owner 2026-12-17): their OWN navbar (TEACHER_SECTIONS), never the student pages. Sign-in = the staff door
  // pop-up (Home logo, or /teacher signed out). Orders sit before the front matter so turns between them go forward.
  { id: 'teacher', path: '/teacher', label: 'Staff room', order: -10, color: 'var(--emerald)', main: false },
  { id: 'teacher-students', path: '/teacher/students', label: 'Students', order: -9, color: 'var(--physics)', main: false },
  { id: 'teacher-papers', path: '/teacher/papers', label: 'Papers', order: -8, color: 'var(--chemistry)', main: false },
  { id: 'teacher-chapters', path: '/teacher/chapters', label: 'Weak chapters', order: -7, color: 'var(--biology)', main: false },
  { id: 'teacher-schools', path: '/teacher/schools', label: 'Other schools', order: -6, color: 'var(--story)', main: false },
  { id: 'sign-in', path: '/sign-in', label: 'Sign in', order: -5, color: 'var(--emerald)', main: false },
  { id: 'sign-up', path: '/sign-up', label: 'Create account', order: -4, color: 'var(--emerald)', main: false },
  { id: 'reset-password', path: '/reset-password', label: 'Reset password', order: -3, color: 'var(--emerald)', main: false },
  { id: 'onboarding', path: '/onboarding', label: 'Your bookplate', order: -2, color: 'var(--gold-deep)', main: false },
  { id: 'parent', path: '/parent', label: 'Parent permission', order: -1, color: 'var(--gold-deep)', main: false },
  { id: 'home', path: '/', label: 'Home', order: 0, color: 'var(--emerald)', main: true },
  { id: 'physics', path: '/physics', label: 'Physics', order: 1, color: 'var(--physics)', main: true },
  { id: 'chemistry', path: '/chemistry', label: 'Chemistry', order: 2, color: 'var(--chemistry)', main: true },
  { id: 'biology', path: '/biology', label: 'Biology', order: 3, color: 'var(--biology)', main: true },
  { id: 'story', path: '/story', label: 'Our Story', order: 4, color: 'var(--story)', main: true },
  // Reached from "Work with us" on Our Story and the Contact page (owner 2026-12-01).
  { id: 'partner', path: '/partner', label: 'Work with us', order: 4.5, color: 'var(--story)', main: false },
  { id: 'tutor', path: '/tutor', label: 'AI Tutor', order: 5, color: 'var(--tutor)', main: true },
  { id: 'learning', path: '/learning', label: 'My Learning', order: 6, color: 'var(--learning)', main: true },
  // Knowledge Library (owner 2026-12-05): NOT in the navbar (it was full, labels were cut off): reached from the red
  // index tab on the book's right edge (components/library/LibraryTab.tsx) and the Home contents. Visible signed out
  // (the animated closed book + "Sign in to enter"); entering needs sign-in.
  { id: 'library', path: '/library', label: 'Library', order: 6.3, color: 'var(--library)', main: false },
  // Bindu's Class (owner 2026-12-01): shown signed OUT too (a preview + "Sign in to join the class"); using it needs sign-in. Last in the navbar (owner 2026-12-02).
  { id: 'class', path: '/class', label: 'Online Class', order: 6.5, color: 'var(--class)', main: true },
  // Exam Hall (owner 2026-12-09): the mock board exams on their own page, right after Online Class, signed in only;
  // only while the mock exams are open (NEXT_PUBLIC_MOCK_OPEN, baked in at build time).
  { id: 'exams', path: '/exams', label: 'Exam Hall', order: 6.6, color: 'var(--exams)', main: process.env.NEXT_PUBLIC_MOCK_OPEN === '1' },
  // Learn & Play (owner 2026-12-23): the games page, free; in the navbar once signed in, and for everyone on the violet tab
  // under the Library's (owner 2026-12-25); playing needs a sign-in. First game: Cell Rescue (Life Processes).
  { id: 'game', path: '/learn-and-play', label: 'Learn & Play', order: 6.7, color: 'var(--game)', main: true },
  // Civic Sense (owner 2026-12-30): its own page, for everyone; on the green tab under Learn & Play's.
  { id: 'civic', path: '/civic-sense', label: 'Civic Sense', order: 6.8, color: '#8e1d3f', main: false },
  // Back matter: reached from the balance pill and the account menu (signed in).
  { id: 'wallet', path: '/wallet', label: 'Credits', order: 7, color: 'var(--emerald)', main: false },
  // The fine print (policy pages), linked from the footer under the book on every page.
  { id: 'about', path: '/about', label: 'About us', order: 8, color: 'var(--gold-deep)', main: false },
  { id: 'contact', path: '/contact', label: 'Contact us', order: 9, color: 'var(--gold-deep)', main: false },
  { id: 'faq', path: '/faq', label: 'FAQ', order: 9.5, color: 'var(--gold-deep)', main: false },
  { id: 'pricing', path: '/pricing', label: 'Pricing', order: 10, color: 'var(--gold-deep)', main: false },
  { id: 'terms', path: '/terms', label: 'Terms and Conditions', order: 11, color: 'var(--gold-deep)', main: false },
  { id: 'privacy', path: '/privacy', label: 'Privacy Policy', order: 12, color: 'var(--gold-deep)', main: false },
  { id: 'refunds', path: '/refunds', label: 'Cancellation and Refund Policy', order: 13, color: 'var(--gold-deep)', main: false },
];

export const MAIN_SECTIONS = SECTIONS.filter((s) => s.main);

/** Sections that only appear in the navbar (and arrow-key / swipe order) once signed in. */
export const SIGNED_IN_ONLY: SectionId[] = ['tutor', 'learning', 'exams', 'game'];

/** The teacher's navbar, in order. */
export const TEACHER_SECTIONS: SectionId[] = ['teacher', 'teacher-students', 'teacher-papers', 'teacher-chapters', 'teacher-schools'];
/** The textbook subjects a teacher can read too (owner 2026-12-17), shown after the teacher items in their navbar. */
export const TEACHER_SUBJECTS: SectionId[] = ['physics', 'chemistry', 'biology'];
/** Pages a signed-in teacher may open besides their own: the subjects and the fine print. Anything else -> /teacher. */
export const TEACHER_ALSO_OPEN: SectionId[] = [...TEACHER_SUBJECTS, 'about', 'contact', 'faq', 'pricing', 'terms', 'privacy', 'refunds'];

export const isTeacherSection = (id: SectionId) => TEACHER_SECTIONS.includes(id);

export function visibleSections(signedIn: boolean, teacher = false): Section[] {
  if (teacher) return [...TEACHER_SECTIONS, ...TEACHER_SUBJECTS].map(sectionById);
  return signedIn ? MAIN_SECTIONS : MAIN_SECTIONS.filter((s) => !SIGNED_IN_ONLY.includes(s.id));
}

export function sectionForPath(pathname: string): Section {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return SECTIONS.find((s) => s.path === clean) ?? SECTIONS.find((s) => s.id === 'home')!;
}

export function sectionById(id: SectionId): Section {
  return SECTIONS.find((s) => s.id === id)!;
}
