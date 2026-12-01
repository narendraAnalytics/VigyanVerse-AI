// Edge Function: partner enquiry form (public, no sign-in) -> ONE email to the site inbox through Resend.
// POST { name, email, organisation?, role, message, website (honeypot), elapsedMs }
//   200 { ok: true }                  sent (bots get the same reply, nothing is sent)
//   400 { error: 'invalid', fields }  a field is missing or too long
//   429 { error: 'slow_down' }        more than PER_ADDRESS_PER_HOUR from this address
//   503 { error: 'busy' }             the daily cap for all enquiries is reached
//   502 { error: 'send_failed' }      Resend refused or timed out
// The recipient is fixed in code (never from the request), so the form cannot mail anyone else.
// Secret: RESEND_API_KEY (a sending-only key, separate from the Auth SMTP key). Optional PARTNER_ENQUIRY_TO.
import { json, preflight, withCors } from '../../shared/http.ts';
import { adminBackend } from '../../shared/backend.ts';
import { readEnv } from '../../shared/env.ts';
import {
  ALL_PER_DAY, ENQUIRY_TO, EnquiryBody, PER_ADDRESS_PER_HOUR,
  addressHash, buildEnquiryEmail, clientAddress, looksLikeBot, sendWithResend,
} from '../../shared/partner-enquiry.ts';

export default withCors(async function (req: Request): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const parsed = EnquiryBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? 'form')))];
    return json({ error: 'invalid', fields }, 400);
  }
  const enquiry = parsed.data;
  if (looksLikeBot(enquiry)) return json({ ok: true });

  const apiKey = readEnv('RESEND_API_KEY');
  if (!apiKey) {
    console.error('partner-enquiry: RESEND_API_KEY is not set');
    return json({ error: 'send_failed' }, 502);
  }

  // Spam limit (atomic in SQL): per address per hour + all enquiries per day.
  const { data: verdict, error: limitError } = await adminBackend().database.rpc('partner_enquiry_allow', {
    p_address_hash: await addressHash(clientAddress(req)),
    p_per_hour: PER_ADDRESS_PER_HOUR,
    p_per_day: ALL_PER_DAY,
  });
  if (limitError) {
    console.error('partner-enquiry: limit check failed', limitError.code);
    return json({ error: 'send_failed' }, 502);
  }
  if (verdict === 'slow_down') return json({ error: 'slow_down' }, 429);
  if (verdict === 'busy') return json({ error: 'busy' }, 503);

  try {
    const to = readEnv('PARTNER_ENQUIRY_TO') ?? ENQUIRY_TO;
    const id = await sendWithResend(buildEnquiryEmail(enquiry, to), apiKey);
    console.log('partner-enquiry: sent', id, enquiry.role);
    return json({ ok: true });
  } catch (error) {
    console.error('partner-enquiry: send failed', error instanceof Error ? error.message : 'unknown');
    return json({ error: 'send_failed' }, 502);
  }
});
