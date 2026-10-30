import { describe, expect, it } from 'vitest';
import { parseInbound } from '../src/mail/inbound';
import { buildMailgunRequest, mailgunConfig, sendMail } from '../src/mail/mailgun';
import { inquiryNotification } from '../src/routes/inquiries';

const config = { apiKey: 'key-123', domain: 'mg.manacle.net', from: 'MANACLE <noreply@mg.manacle.net>' };

describe('mailgunConfig', () => {
  it('is null until key and domain are both set', () => {
    expect(mailgunConfig({})).toBeNull();
    expect(mailgunConfig({ MAILGUN_API_KEY: 'k' })).toBeNull();
    expect(mailgunConfig({ MAILGUN_API_KEY: 'k', MAILGUN_DOMAIN: 'mg.manacle.net' })).toEqual({
      apiKey: 'k',
      domain: 'mg.manacle.net',
      from: 'MANACLE <noreply@mg.manacle.net>',
      apiBase: 'https://api.mailgun.net',
    });
  });
});

describe('buildMailgunRequest', () => {
  it('posts the message form with basic auth to the domain endpoint', async () => {
    const req = buildMailgunRequest({ ...config, apiBase: 'https://api.eu.mailgun.net/' }, {
      to: ['a@x.com', 'b@x.com'],
      subject: 'Hi\r\nBcc: evil@x.com',
      text: 'Body',
      replyTo: 'fan@x.com',
      tags: ['inquiry'],
    });
    expect(req.method).toBe('POST');
    expect(req.url).toBe('https://api.eu.mailgun.net/v3/mg.manacle.net/messages');
    expect(req.headers.get('authorization')).toBe(`Basic ${btoa('api:key-123')}`);
    const form = await req.formData();
    expect(form.get('from')).toBe(config.from);
    expect(form.getAll('to')).toEqual(['a@x.com', 'b@x.com']);
    expect(form.get('subject')).toBe('Hi Bcc: evil@x.com');
    expect(form.get('text')).toBe('Body');
    expect(form.get('h:Reply-To')).toBe('fan@x.com');
    expect(form.getAll('o:tag')).toEqual(['inquiry']);
    expect(form.has('html')).toBe(false);
  });
});

describe('sendMail', () => {
  const msg = { to: 'a@x.com', subject: 's', text: 't' };
  it('returns the Mailgun message id', async () => {
    const r = await sendMail(config, msg, async () => Response.json({ id: '<1@mg>', message: 'Queued' }));
    expect(r).toEqual({ ok: true, id: '<1@mg>' });
  });
  it('reports API errors', async () => {
    const r = await sendMail(config, msg, async () => new Response('Forbidden', { status: 401 }));
    expect(r).toEqual({ ok: false, status: 401, error: 'Forbidden' });
  });
});

describe('inquiryNotification', () => {
  it('addresses the band and sets Reply-To to the sender', () => {
    const n = inquiryNotification(
      { name: 'Smith, "Promo"', email: 'p@venue.com', subject: 'booking', message: 'Want you for a festival slot.' },
      'booking@manacle.net',
    );
    expect(n.to).toBe('booking@manacle.net');
    expect(n.subject).toBe('[Booking] New inquiry from Smith, "Promo"');
    expect(n.replyTo).toBe('"Smith, Promo" <p@venue.com>');
    expect(n.text).toContain('Want you for a festival slot.');
    expect(n.tags).toEqual(['inquiry', 'booking']);
  });
});

describe('parseInbound', () => {
  it('extracts headers and bodies from a raw message', async () => {
    const raw = [
      'From: "Venue Booker" <booker@venue.com>',
      'To: booking@manacle.net',
      'Subject: Re: [Booking] New inquiry',
      'Message-ID: <abc@venue.com>',
      'In-Reply-To: <xyz@mg.manacle.net>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Saturday works for us.',
      '',
    ].join('\r\n');
    const m = await parseInbound(raw, { from: 'bounce@venue.com', to: 'booking@manacle.net', rawSize: raw.length });
    expect(m).toMatchObject({
      envelopeFrom: 'bounce@venue.com',
      envelopeTo: 'booking@manacle.net',
      fromName: 'Venue Booker',
      fromAddress: 'booker@venue.com',
      subject: 'Re: [Booking] New inquiry',
      messageId: '<abc@venue.com>',
      inReplyTo: '<xyz@mg.manacle.net>',
      html: null,
      attachmentCount: 0,
      rawSize: raw.length,
    });
    expect(m.text?.trim()).toBe('Saturday works for us.');
  });
});
