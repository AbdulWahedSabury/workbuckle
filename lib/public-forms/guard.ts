import 'server-only';

import type { z } from 'zod';
import { formValues } from '@/lib/admin/form';
import { CAPTCHA_FIELD } from '@/lib/captcha/config';
import { verifyCaptcha } from '@/lib/captcha/verify';
import type { ApplicationErrorCode } from '@/lib/jobs/submit-application';
import { clientIp } from '@/lib/rate-limit';
import { getMaintenance } from '@/lib/site-settings';
import { cvFileSchema } from '@/schemas/AdminSchemas';

/** A refusal with an English message (Server Actions translate it by code for other languages). */
export type PublicFormRefusal = { ok: false; code: ApplicationErrorCode; message: string };

export type PublicCvSubmission<S extends z.ZodTypeAny> = { ok: true; fields: z.output<S>; file: File } | PublicFormRefusal;

interface PublicCvCheckOptions<S extends z.ZodTypeAny> {
  /** Validates the form's text fields. */
  schema: S;
  /** A limiter from createRateLimiter, keyed by the visitor's IP. */
  allow: (key: string) => Promise<boolean>;
}

export const refuse = (code: ApplicationErrorCode, message: string): PublicFormRefusal => ({ ok: false, code, message });

/**
 * The checks every public "details + CV" form runs before saving anything, in order:
 * maintenance mode, the fields and the CV ("cv"), the rate limit, then the captcha.
 */
export async function checkPublicCvSubmission<S extends z.ZodTypeAny>(
  formData: FormData,
  requestHeaders: Headers,
  { schema, allow }: PublicCvCheckOptions<S>
): Promise<PublicCvSubmission<S>> {
  if ((await getMaintenance()).on) return refuse('server_error', 'The site is under maintenance. Please try again later.');

  const fields = schema.safeParse(formValues(formData));
  const file = cvFileSchema.safeParse(formData.get('cv'));
  if (!fields.success || !file.success) {
    const problems = [
      ...(fields.success ? [] : Object.values(fields.error.flatten().fieldErrors).flat()),
      ...(file.success ? [] : [file.error.issues[0].message]),
    ];
    return refuse('invalid', [...new Set(problems)].join(' '));
  }
  if (!(await allow(clientIp(requestHeaders)))) {
    return refuse('rate_limited', 'Too many requests from your network. Please try again later.');
  }
  if (!(await verifyCaptcha(formData.get(CAPTCHA_FIELD)))) {
    return refuse('captcha_failed', 'We could not verify that you are human. Please try again.');
  }
  return { ok: true, fields: fields.data, file: file.data };
}
