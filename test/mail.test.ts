import { describe, expect, it, vi } from 'vitest';
import { buildMailgunRequest, mailgunConfig, sendMail } from '../src/mail/mailgun';
import { inquiryConfirmation, inquiryNotification, sendInquiryEmails } from '../src/routes/inquiries';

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
  it('rejects an API URL given as the domain', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(mailgunConfig({ MAILGUN_API_KEY: 'k', MAILGUN_DOMAIN: 'https://api.mailgun.net' })).toBeNull();
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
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
    expect(n.text).toContain('Name: Smith, "Promo"');
    expect(n.text).toContain('Email: p@venue.com');
    expect(n.text).toContain('Subject: Booking');
    expect(n.text).toContain('Want you for a festival slot.');
    expect(n.tags).toEqual(['inquiry', 'booking']);
  });
});

const inquiry = { name: 'Sam', email: 'sam@fan.com', subject: 'merch', message: 'Do you ship shirts abroad?\nThanks!' } as const;

describe('inquiryConfirmation', () => {
  it('thanks the sender, quotes their message and replies to the band', () => {
    const c = inquiryConfirmation(inquiry, 'manacle@manacle.net');
    expect(c.to).toBe('sam@fan.com');
    expect(c.subject).toBe('Confirmation: We received your message');
    expect(c.replyTo).toBe('manacle@manacle.net');
    expect(c.text).toContain('Hi Sam,');
    expect(c.text).toContain('Subject: Merch');
    expect(c.text).toContain('> Do you ship shirts abroad?\n> Thanks!');
    expect(c.text).toContain('as soon as possible');
  });
});

describe('sendInquiryEmails', () => {
  async function recipientsOf(req: Request) {
    return (await req.formData()).getAll('to');
  }

  it('sends the band notification and the sender confirmation', async () => {
    const sent: unknown[] = [];
    await sendInquiryEmails(config, inquiry, 'manacle@manacle.net', async (req) => {
      sent.push(...(await recipientsOf(req)));
      return Response.json({ id: '<1@mg>' });
    });
    expect(sent.sort()).toEqual(['manacle@manacle.net', 'sam@fan.com']);
  });

  it('still sends the notification when the confirmation fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const delivered: unknown[] = [];
    await expect(
      sendInquiryEmails(config, inquiry, 'manacle@manacle.net', async (req) => {
        const [to] = await recipientsOf(req);
        if (to === 'sam@fan.com') throw new Error('network down');
        delivered.push(to);
        return Response.json({ id: '<1@mg>' });
      }),
    ).resolves.toBeUndefined();
    expect(delivered).toEqual(['manacle@manacle.net']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('logs API errors without throwing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await sendInquiryEmails(config, inquiry, 'manacle@manacle.net', async () => new Response('Bad', { status: 400 }));
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
