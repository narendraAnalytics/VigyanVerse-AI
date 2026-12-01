// Short narrated explainer videos (made in ../remotionvideos with Remotion, Soft Clay style).
// Files live in the PUBLIC Supabase Storage bucket `explainers` (NEXT_PUBLIC_VIDEO_BASE_URL; a later move, e.g. to
// Cloudflare R2, only changes that variable). Range requests work, so students can seek. Videos load only when the
// student presses play.
import type { Subject } from './api';

export interface Explainer {
  title: string;
  chapter: string;
  seconds: number;
  video: string;   // object key in the bucket
  poster: string;  // object key of the still shown before play
  tab?: string;    // short name for the Watch tab (defaults to the title)
}

export const EXPLAINERS: Partial<Record<Subject, Explainer>> = {
  physics: {
    title: 'Ohm’s law',
    chapter: 'Chapter 11, Electricity',
    seconds: 44,
    video: 'physics/ohms-law-720p.mp4',
    poster: 'physics/ohms-law-poster.jpg',
  },
  chemistry: {
    title: 'The hidden chemistry around us',
    tab: 'Chemistry around us',
    chapter: 'Chapters 1 to 4',
    seconds: 54,
    video: 'chemistry/chemistry-720p.mp4',
    poster: 'chemistry/chemistry-poster.jpg',
  },
  biology: {
    title: 'The science of life',
    tab: 'The science of life',
    chapter: 'Chapters 5 to 8 and 13',
    seconds: 49,
    video: 'biology/biology-720p.mp4',
    poster: 'biology/biology-poster.jpg',
  },
};

/** The Home page plate: the welcome video (Toy Blocks style). */
export const HOME_EXPLAINER: Explainer = {
  title: 'The secret behind a rainbow',
  chapter: 'Chapter 10, dispersion of light',
  seconds: 48,
  video: 'home/rainbow-720p.mp4',
  poster: 'home/rainbow-poster.jpg',
};

/** The sign-in page plate: two students sign in with Google or GitHub (Spotlight Stage style). */
export const SIGNIN_EXPLAINER: Explainer = {
  title: 'Welcome to VigyanVerse',
  chapter: 'sign in with Google or GitHub',
  seconds: 16,
  video: 'signin/signin-720p.mp4',
  poster: 'signin/signin-poster.jpg',
};

/**
 * Public video / poster link (plain string, no network call). NEXT_PUBLIC_VIDEO_BASE_URL = the folder that holds
 * the explainers files; when it is not set, the same Supabase public-bucket folder built from NEXT_PUBLIC_SUPABASE_URL.
 */
export function explainerUrl(key: string): string {
  const base = process.env.NEXT_PUBLIC_VIDEO_BASE_URL
    || (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '') + '/storage/v1/object/public/explainers';
  return base.replace(/\/+$/, '') + '/' + key.split('/').map(encodeURIComponent).join('/');
}
