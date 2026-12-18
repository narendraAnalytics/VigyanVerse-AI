// Teacher accounts (owner 2026-12-17/18) sign in with a Teacher ID + password. The account itself uses a platform inbox
// (@vigyanverseai.live) that receives the 6-digit set-password codes; the server turns the ID into that inbox
// (auth route teacher-sign-in / teacher-code / teacher-reset, migration teacher-email-sign-in). The browser never sees it.
// Keep the pattern in step with backend/scripts/make-teacher.ts.
export const TEACHER_ID = /^[a-z0-9][a-z0-9.-]{2,29}$/;

export const cleanTeacherId = (raw: string) => raw.trim().toLowerCase();
