// Validation for "Send your CV to Work Buckle", the CV Builder's last step. The Server Action
// (lib/cv-builder/actions.ts) checks every field and the file, because anyone can POST to it.
// Usage: cvSendSchema.safeParse(fields); isPdf(bytes).
//
// The PDF is made in the browser (components/cv-builder/document/render-pdf.tsx). A CV with a
// photo is about 150 to 300 KB, so MAX_CV_PDF_BYTES leaves plenty of room under the Server Action
// body limit in next.config.ts.
import { z } from 'zod';
import { CV_LIMITS } from '@/lib/cv-builder/model';

/** 2.5 MB. */
export const MAX_CV_PDF_BYTES = 2_500_000;

export const cvSendSchema = z.object({
  firstName: z.string().trim().min(1).max(CV_LIMITS.short),
  lastName: z.string().trim().min(1).max(CV_LIMITS.short),
  email: z.string().trim().email().max(CV_LIMITS.short),
  phone: z.string().trim().max(CV_LIMITS.short).default(''),
  headline: z.string().trim().max(CV_LIMITS.short).default(''),
  consent: z.literal(true),
});

export type CvSendFields = z.infer<typeof cvSendSchema>;

/** Form field names, shared by the panel that posts and the action that reads. */
export const CV_SEND_FIELDS = {
  firstName: 'firstName',
  lastName: 'lastName',
  email: 'email',
  phone: 'phone',
  headline: 'headline',
  consent: 'consent',
  file: 'file',
} as const;

export type CvSendResult =
  | { status: 'success' }
  | { status: 'invalid' | 'captcha' | 'rate_limited' | 'failed' };

/** Whether the bytes start like a PDF ("%PDF-"), whatever the browser said the type was. */
export const isPdf = (bytes: Uint8Array): boolean =>
  bytes.length > 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
