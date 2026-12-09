// "Show personal info" on a talent pool profile: the visitor asks the team for the candidate's
// details. Validated again in the Server Action (lib/talent-pool/actions.ts): anyone can POST to it.
// Payment will gate this later; for now the request only reaches the admins.
import { z } from 'zod';

export const TALENT_CONTACT_LIMITS = { title: 150, short: 120, email: 255, phone: 40 } as const;

export const talentContactRequestSchema = z.object({
  candidateId: z.string().uuid(),
  title: z.string().trim().min(3).max(TALENT_CONTACT_LIMITS.title),
  name: z.string().trim().min(1).max(TALENT_CONTACT_LIMITS.short),
  email: z.string().trim().email().max(TALENT_CONTACT_LIMITS.email),
  phone: z
    .string()
    .trim()
    .max(TALENT_CONTACT_LIMITS.phone)
    .refine((value) => value === '' || /^\+?[0-9\s\-()]{7,20}$/.test(value))
    .default(''),
});

export type TalentContactRequest = z.infer<typeof talentContactRequestSchema>;

/** Form field names, shared by the form that posts and the action that reads. */
export const TALENT_CONTACT_FIELDS = {
  candidateId: 'candidateId',
  title: 'title',
  name: 'name',
  email: 'email',
  phone: 'phone',
  /** Honeypot: hidden from people, filled by bots. Must not look like an autofill field. */
  honeypot: 'contact_me_by_fax_only',
} as const;

export type TalentContactResult =
  | { status: 'success' }
  | { status: 'invalid' | 'captcha' | 'rate_limited' | 'not_found' | 'failed' };
