export const SUBJECTS = ['booking', 'press', 'merch', 'general'] as const;
export type Subject = (typeof SUBJECTS)[number];

export interface Inquiry {
  name: string;
  email: string;
  subject: Subject;
  message: string;
}

export type ValidationResult =
  | { ok: true; value: Inquiry }
  | { ok: false; errors: Record<string, string> };

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateInquiry(input: Record<string, unknown>): ValidationResult {
  const str = (k: string) => (typeof input[k] === 'string' ? (input[k] as string).trim() : '');
  const name = str('name');
  const email = str('email');
  const subject = str('subject');
  const message = str('message');
  const errors: Record<string, string> = {};

  if (!name || name.length > 100) errors.name = 'Name is required (max 100 characters).';
  if (!EMAIL_RE.test(email) || email.length > 150) errors.email = 'A valid email is required.';
  if (!SUBJECTS.includes(subject as Subject)) errors.subject = 'Choose a valid inquiry type.';
  if (message.length < 10 || message.length > 3000) errors.message = 'Message must be 10–3000 characters.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, email, subject: subject as Subject, message } };
}
