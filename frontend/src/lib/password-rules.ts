// The password rule the app shows and checks. It must match Supabase Auth
// (Authentication -> Sign In / Providers -> Email): minimum length 8, "Lowercase, uppercase letters,
// digits and symbols" (owner 2026-12-01). Supabase is the real gate; this only guides the student.

/** The symbols Supabase counts for its "symbols" requirement. */
const SYMBOLS = /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/;

export const PASSWORD_RULES = [
  { label: '8 or more characters', test: (p: string) => p.length >= 8 },
  { label: 'A capital letter (A-Z)', test: (p: string) => /[A-Z]/.test(p) },
  { label: 'A small letter (a-z)', test: (p: string) => /[a-z]/.test(p) },
  { label: 'A number (0-9)', test: (p: string) => /\d/.test(p) },
  { label: 'A symbol, like @ # ! $', test: (p: string) => SYMBOLS.test(p) },
] as const;

export const PASSWORD_HINT = 'Use at least 8 characters with a capital letter, a small letter, a number and a symbol (like @ # !).';

export function passwordStrongEnough(p: string): boolean {
  return PASSWORD_RULES.every((r) => r.test(p));
}
