import { describe, expect, it, vi } from 'vitest';
import {
  ENQUIRY_TO, EnquiryBody, addressHash, buildEnquiryEmail, clientAddress, escapeHtml, istTime, looksLikeBot, sendWithResend,
} from '../src/shared/partner-enquiry.ts';

const good = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  organisation: 'Bright Minds School',
  role: 'school',
  message: 'We would like to run a pilot with our Class 10 students next term.',
  website: '',
  elapsedMs: 45_000,
};

describe('EnquiryBody', () => {
  it('accepts a normal enquiry and trims it', () => {
    const r = EnquiryBody.parse({ ...good, name: '  Asha   Rao ', email: ' asha@example.com ' });
    expect(r.name).toBe('Asha Rao');
    expect(r.email).toBe('asha@example.com');
  });

  it('organisation and honeypot are optional', () => {
    const { organisation: _o, website: _w, elapsedMs: _e, ...rest } = good;
    const r = EnquiryBody.parse(rest);
    expect(r.organisation).toBe('');
    expect(r.website).toBe('');
  });

  it('removes line breaks from one-line fields (subject header safety)', () => {
    const r = EnquiryBody.parse({ ...good, name: 'Asha\r\nBcc: x@evil.test', organisation: 'A\nB' });
    expect(r.name).toBe('Asha Bcc: x@evil.test');
    expect(r.organisation).toBe('A B');
  });

  it('keeps line breaks in the message', () => {
    const r = EnquiryBody.parse({ ...good, message: 'Line one is long enough.\r\nLine two.' });
    expect(r.message).toBe('Line one is long enough.\nLine two.');
  });

  it.each([
    ['bad email', { email: 'not-an-email' }],
    ['short name', { name: 'A' }],
    ['short message', { message: 'Hi there' }],
    ['long message', { message: 'x'.repeat(2001) }],
    ['unknown role', { role: 'investor-bot' }],
  ])('rejects %s', (_label, patch) => {
    expect(EnquiryBody.safeParse({ ...good, ...patch }).success).toBe(false);
  });
});

describe('looksLikeBot', () => {
  it('a person is not a bot', () => expect(looksLikeBot(EnquiryBody.parse(good))).toBe(false));
  it('honeypot filled', () => expect(looksLikeBot(EnquiryBody.parse({ ...good, website: 'http://spam.test' }))).toBe(true));
  it('sent too fast', () => expect(looksLikeBot(EnquiryBody.parse({ ...good, elapsedMs: 800 }))).toBe(true));
});

describe('buildEnquiryEmail', () => {
  it('always goes to the site inbox and replies to the sender', () => {
    const mail = buildEnquiryEmail(EnquiryBody.parse(good));
    expect(mail.to).toEqual([ENQUIRY_TO]);
    expect(mail.reply_to).toBe('asha@example.com');
    expect(mail.from).toContain('no-reply@vigyanverseai.live');
    expect(mail.subject).toBe('Partnership enquiry: Asha Rao, Bright Minds School (School / coaching centre)');
    expect(mail.text).toContain('pilot with our Class 10 students');
  });

  it('escapes HTML from the form', () => {
    const mail = buildEnquiryEmail(EnquiryBody.parse({ ...good, message: '<script>alert(1)</script> and more text here' }));
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('escapeHtml covers quotes', () => expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;'));

  it('shows the time in IST', () => {
    expect(istTime(new Date('2026-12-01T06:46:00Z'))).toBe('01 Dec 2026, 12:16 pm IST');
    expect(istTime(new Date('2026-12-01T19:00:00Z'))).toBe('02 Dec 2026, 12:30 am IST'); // past midnight in India
    expect(istTime(new Date('2026-12-01T00:05:00Z'))).toBe('01 Dec 2026, 5:35 am IST');
    const mail = buildEnquiryEmail(EnquiryBody.parse(good), ENQUIRY_TO, new Date('2026-12-01T06:46:00Z'));
    expect(mail.text).toContain('Sent: 01 Dec 2026, 12:16 pm IST');
    expect(mail.html).not.toContain('UTC');
  });
});

describe('address hashing', () => {
  it('uses the first forwarded address', () => {
    const req = new Request('https://x.test', { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } });
    expect(clientAddress(req)).toBe('203.0.113.7');
  });

  it('is 64 hex chars and changes with the day', async () => {
    const a = await addressHash('203.0.113.7', new Date('2026-12-01T10:00:00Z'));
    const b = await addressHash('203.0.113.7', new Date('2026-12-02T10:00:00Z'));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });
});

describe('sendWithResend', () => {
  const mail = buildEnquiryEmail(EnquiryBody.parse(good));

  it('posts to Resend with the key and returns the id', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'em_123' }), { status: 200 }));
    await expect(sendWithResend(mail, 're_key', fetchImpl as unknown as typeof fetch)).resolves.toBe('em_123');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_key');
    expect(JSON.parse(String(init.body)).to).toEqual([ENQUIRY_TO]);
  });

  it('throws on a Resend error without the form text', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ name: 'validation_error', message: 'bad' }), { status: 422 }));
    await expect(sendWithResend(mail, 're_key', fetchImpl as unknown as typeof fetch)).rejects.toThrow('resend 422 validation_error');
  });
});
