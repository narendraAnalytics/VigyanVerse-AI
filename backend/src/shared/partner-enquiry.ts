// Partner enquiry form (owner 2026-12-01): founders, startups, schools and educators write to the site inbox.
// Public (no sign-in). The message is only emailed, never stored; the spam limit keeps a hashed address + time
// (migration partner-enquiry-limit, rows deleted after a day).
import { z } from 'zod';

export const ENQUIRY_TO = 'admin@vigyanverseai.live';
export const ENQUIRY_FROM = 'VigyanVerse AI <no-reply@vigyanverseai.live>';
export const PER_ADDRESS_PER_HOUR = 3;
export const ALL_PER_DAY = 30; // Resend Free = 100 emails / day, shared with sign-up codes
export const MIN_FILL_MS = 3000; // a person needs longer than this to fill the form

export const ROLES = ['founder', 'startup', 'school', 'educator', 'other'] as const;
export const ROLE_LABEL: Record<(typeof ROLES)[number], string> = {
  founder: 'Founder',
  startup: 'Startup',
  school: 'School / coaching centre',
  educator: 'Educator / content creator',
  other: 'Other',
};

/** One line: no line breaks or control characters (they go into the subject line). */
const oneLine = (min: number, max: number) =>
  z.string().transform((s) => s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().min(min).max(max));

export const EnquiryBody = z.object({
  name: oneLine(2, 80),
  email: z.string().trim().max(120).pipe(z.email()),
  organisation: oneLine(0, 120).optional().default(''),
  role: z.enum(ROLES),
  message: z.string().transform((s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim())
    .pipe(z.string().min(20).max(2000)),
  /** Honeypot: hidden from people, bots fill it. */
  website: z.string().max(300).optional().default(''),
  /** How long the form was open (ms), from the browser. */
  elapsedMs: z.number().int().nonnegative().optional(),
});
export type Enquiry = z.infer<typeof EnquiryBody>;

/** Bots: the hidden field is filled, or the form was sent faster than a person can type. */
export function looksLikeBot(e: Enquiry): boolean {
  return e.website.trim() !== '' || (e.elapsedMs !== undefined && e.elapsedMs < MIN_FILL_MS);
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** India time for the email (owner 2026-12-01): "01 Dec 2026, 12:16 pm IST". IST = UTC + 5:30, no daylight saving. */
export function istTime(d: Date): string {
  const t = new Date(d.getTime() + 330 * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  const h24 = t.getUTCHours();
  const h12 = h24 % 12 || 12;
  return `${p(t.getUTCDate())} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${h12}:${p(t.getUTCMinutes())} ${h24 < 12 ? 'am' : 'pm'} IST`;
}

export interface EnquiryEmail {
  from: string;
  to: string[];
  reply_to: string;
  subject: string;
  text: string;
  html: string;
}

export function buildEnquiryEmail(e: Enquiry, to = ENQUIRY_TO, sentAt = new Date()): EnquiryEmail {
  const who = e.organisation ? `${e.name}, ${e.organisation}` : e.name;
  const role = ROLE_LABEL[e.role];
  const when = istTime(sentAt);
  const rows: [string, string][] = [
    ['Name', e.name],
    ['Email', e.email],
    ['Organisation', e.organisation || '-'],
    ['I am a', role],
    ['Sent', when],
  ];
  const text = [
    'New partnership enquiry from the form on vigyanverseai.live/partner.',
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    'Message:',
    e.message,
    '',
    'Press Reply to answer: it goes to the sender.',
  ].join('\n');
  const html =
    '<div style="font-family:Georgia,serif;color:#221e17;max-width:620px">' +
    '<p style="color:#1f5f5b;font-size:18px;margin:0 0 12px">New partnership enquiry</p>' +
    '<table style="border-collapse:collapse;font-size:14px">' +
    rows.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#7d7362">${escapeHtml(k)}</td><td style="padding:3px 0">${escapeHtml(v)}</td></tr>`).join('') +
    '</table>' +
    `<div style="margin-top:14px;padding:12px 14px;background:#f3e9d2;border-left:3px solid #c9a24a;white-space:pre-wrap;font-size:14px;line-height:1.5">${escapeHtml(e.message)}</div>` +
    '<p style="margin-top:14px;font-size:12px;color:#7d7362">Sent from the form on vigyanverseai.live/partner. Press Reply to answer the sender.</p>' +
    '</div>';
  return { from: ENQUIRY_FROM, to: [to], reply_to: e.email, subject: `Partnership enquiry: ${who} (${role})`, text, html };
}

/** The caller's address as the Supabase edge gateway passes it (first x-forwarded-for entry). */
export function clientAddress(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || req.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** SHA-256 of day + address: enough to count repeats today, useless for tracking anyone across days. */
export async function addressHash(address: string, now = new Date()): Promise<string> {
  const day = now.toISOString().slice(0, 10);
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vv-partner|${day}|${address}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Send through the Resend API. Returns Resend's email id, or throws (message has no form content). */
export async function sendWithResend(email: EnquiryEmail, apiKey: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(email),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; name?: string; message?: string };
  if (!res.ok || !body.id) throw new Error(`resend ${res.status} ${body.name ?? ''}`.trim());
  return body.id;
}
