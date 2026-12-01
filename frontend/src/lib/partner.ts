'use client';

// The partnership enquiry form (/partner, owner 2026-12-01). The form's state lives in a store, so the copy of the
// page drawn on a turning leaf shows the same thing. Sending goes through the public Edge Function `partner-enquiry`
// (Resend -> admin@vigyanverseai.live); the browser never sees a mail key and cannot choose the recipient.
import { supabase } from './supabase';
import { createStore } from './store';

import { MESSAGE_MAX, MESSAGE_MIN, type PartnerRole } from './partner-copy';
export { MESSAGE_MAX, MESSAGE_MIN, PARTNER_COPY, PARTNER_ROLES, type PartnerRole } from './partner-copy';

export interface PartnerForm {
  name: string;
  email: string;
  organisation: string;
  role: PartnerRole | '';
  message: string;
  website: string; // honeypot: people never see it
  openedAt: number | null;
  status: 'idle' | 'sending' | 'sent' | 'error';
  error: string | null;
  badFields: string[];
  sentAt: string | null;
  /** Shown in the thank-you after the fields are cleared (shared school computers: the next person sees an empty form). */
  sentName: string;
  sentEmail: string;
}

const EMPTY: PartnerForm = {
  name: '', email: '', organisation: '', role: '', message: '', website: '',
  openedAt: null, status: 'idle', error: null, badFields: [], sentAt: null, sentName: '', sentEmail: '',
};
export const partnerForm = createStore<PartnerForm>(EMPTY);

export function startPartnerForm() {
  if (partnerForm.get().openedAt === null) partnerForm.set({ openedAt: Date.now() });
}

export function editPartnerForm(patch: Partial<Pick<PartnerForm, 'name' | 'email' | 'organisation' | 'role' | 'message' | 'website'>>) {
  const s = partnerForm.get();
  const fixed = s.badFields.filter((f) => !(f in patch));
  // Typing after a send starts a new enquiry: the thank-you and the stamp go away (and the sender's details with them).
  const after = s.status === 'sent' ? { status: 'idle' as const, sentAt: null, sentName: '', sentEmail: '', openedAt: Date.now() } : {};
  partnerForm.set({
    ...patch, ...after, badFields: fixed,
    error: s.status === 'error' ? null : s.error,
    ...(s.status === 'error' ? { status: 'idle' as const } : {}),
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The same rules as the server (backend/src/shared/partner-enquiry.ts), so most mistakes show before sending. */
export function checkPartnerForm(f: PartnerForm): string[] {
  const bad: string[] = [];
  if (f.name.trim().length < 2 || f.name.trim().length > 80) bad.push('name');
  if (!EMAIL_RE.test(f.email.trim()) || f.email.trim().length > 120) bad.push('email');
  if (f.organisation.trim().length > 120) bad.push('organisation');
  if (!f.role) bad.push('role');
  const m = f.message.trim().length;
  if (m < MESSAGE_MIN || m > MESSAGE_MAX) bad.push('message');
  return bad;
}

const FIELD_NAMES: Record<string, string> = {
  name: 'your name', email: 'your email address', organisation: 'the organisation name', role: 'who you are', message: 'your message',
};

const ERRORS: Record<string, string> = {
  slow_down: 'You have sent a few forms already. Please wait an hour, or write to admin@vigyanverseai.live.',
  busy: 'Our inbox is very busy today. Please try again tomorrow, or write to admin@vigyanverseai.live.',
  send_failed: 'The form could not be sent just now. Try again in a minute, or write to admin@vigyanverseai.live.',
  offline: 'You seem to be offline. Check your connection and try again.',
};

export function badFieldsMessage(bad: string[]): string {
  const names = bad.map((b) => FIELD_NAMES[b] ?? b);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `Please check ${list}.`;
}

export async function sendPartnerForm(): Promise<void> {
  const f = partnerForm.get();
  if (f.status === 'sending' || f.status === 'sent') return;
  const bad = checkPartnerForm(f);
  if (bad.length) {
    partnerForm.set({ badFields: bad, status: 'error', error: badFieldsMessage(bad) });
    return;
  }
  partnerForm.set({ status: 'sending', error: null, badFields: [] });
  const { error } = await supabase().functions.invoke('partner-enquiry', {
    body: {
      name: f.name, email: f.email, organisation: f.organisation, role: f.role, message: f.message,
      website: f.website, elapsedMs: f.openedAt ? Date.now() - f.openedAt : undefined,
    },
    timeout: 30_000,
  });
  if (!error) {
    // Clear every field at once; keep only what the thank-you note needs.
    partnerForm.set({
      ...EMPTY, openedAt: Date.now(), status: 'sent', sentAt: new Date().toISOString(),
      sentName: f.name.trim().split(/\s+/)[0] ?? '', sentEmail: f.email.trim(),
    });
    return;
  }
  const ctx = (error as { context?: unknown }).context;
  let code = 'offline';
  let fields: string[] = [];
  if (ctx instanceof Response) {
    const body = (await ctx.clone().json().catch(() => ({}))) as { error?: string; fields?: string[] };
    code = body.error ?? 'send_failed';
    fields = Array.isArray(body.fields) ? body.fields.filter((x) => x in FIELD_NAMES) : [];
  }
  if (code === 'invalid' && fields.length) {
    partnerForm.set({ status: 'error', badFields: fields, error: badFieldsMessage(fields) });
  } else {
    partnerForm.set({ status: 'error', error: ERRORS[code] ?? ERRORS.send_failed });
  }
}
