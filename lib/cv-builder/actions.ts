'use server';

// Server Action behind "Send your CV to Work Buckle" in the CV Builder's last step
// (components/cv-builder/editor/SendCvPanel.tsx). Anyone can POST to it, so it is rate limited,
// checks the captcha (when enabled), and validates every field and the file again.
// Usage: const result = await sendCvToTeam(formData); fields named by CV_SEND_FIELDS.
import { headers } from 'next/headers';
import { CAPTCHA_FIELD } from '@/lib/captcha/config';
import { verifyCaptcha } from '@/lib/captcha/verify';
import { cvFileName } from '@/lib/cv-builder/model';
import { sendCvEmail } from '@/lib/cv-builder/send-email';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import {
  CV_SEND_FIELDS,
  MAX_CV_PDF_BYTES,
  cvSendSchema,
  isPdf,
  type CvSendResult,
} from '@/schemas/CvSendSchema';

const allowCvSend = createRateLimiter('cv-builder-send', 5, 60 * 60 * 1000);

const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
};

const parseFields = (form: FormData) =>
  cvSendSchema.safeParse({
    firstName: text(form, CV_SEND_FIELDS.firstName),
    lastName: text(form, CV_SEND_FIELDS.lastName),
    email: text(form, CV_SEND_FIELDS.email),
    phone: text(form, CV_SEND_FIELDS.phone),
    headline: text(form, CV_SEND_FIELDS.headline),
    consent: form.get(CV_SEND_FIELDS.consent) === 'true',
  });

/** The uploaded PDF's bytes, or null when it is missing, too large or not a PDF. */
const readPdf = async (form: FormData): Promise<Buffer | null> => {
  const file = form.get(CV_SEND_FIELDS.file);
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_CV_PDF_BYTES) return null;
  const pdf = Buffer.from(await file.arrayBuffer());
  return isPdf(pdf) ? pdf : null;
};

export async function sendCvToTeam(form: FormData): Promise<CvSendResult> {
  if (!(await allowCvSend(clientIp(await headers())))) return { status: 'rate_limited' };
  if (!(await verifyCaptcha(form.get(CAPTCHA_FIELD)))) return { status: 'captcha' };

  const parsed = parseFields(form);
  const pdf = await readPdf(form);
  if (!parsed.success || !pdf) return { status: 'invalid' };

  // The file name is rebuilt from the name, never taken from the upload.
  const fileName = cvFileName(parsed.data);
  try {
    await sendCvEmail({ fields: parsed.data, pdf, fileName });
  } catch (error) {
    // Logged without names, emails or CV content; SMTP errors can include account details.
    console.error('CV builder email failed:', error instanceof Error ? error.message : 'Unknown error');
    return { status: 'failed' };
  }
  return { status: 'success' };
}
