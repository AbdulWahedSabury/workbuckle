'use server';

// Server Action behind "Show personal info" on a talent pool profile
// (components/sections/talent_pool/ContactRequestForm.tsx). Anyone can POST to it, so it is
// rate limited, checks the captcha (when enabled) and validates every field again.
// TODO: payment goes here before the request is accepted.
import { headers } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { CAPTCHA_FIELD } from '@/lib/captcha/config';
import { verifyCaptcha } from '@/lib/captcha/verify';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import { isListedTalent, notifyTalentContactRequest } from '@/lib/talent-pool/contact-request';
import { submitTalentPoolJoin, type TalentPoolJoinResult } from '@/lib/talent-pool/join';
import { defaultLocale } from '@/types/locale';
import {
  TALENT_CONTACT_FIELDS,
  talentContactRequestSchema,
  type TalentContactResult,
} from '@/schemas/TalentContactRequestSchema';

const allowContactRequest = createRateLimiter('talent-contact-request', 5, 60 * 60 * 1000);

const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
};

export async function requestTalentContact(form: FormData): Promise<TalentContactResult> {
  // Honeypot filled: answer like a success so the bot moves on.
  if (text(form, TALENT_CONTACT_FIELDS.honeypot).trim() !== '') return { status: 'success' };
  if (!(await allowContactRequest(clientIp(await headers())))) return { status: 'rate_limited' };
  if (!(await verifyCaptcha(form.get(CAPTCHA_FIELD)))) return { status: 'captcha' };

  const parsed = talentContactRequestSchema.safeParse({
    candidateId: text(form, TALENT_CONTACT_FIELDS.candidateId),
    title: text(form, TALENT_CONTACT_FIELDS.title),
    name: text(form, TALENT_CONTACT_FIELDS.name),
    email: text(form, TALENT_CONTACT_FIELDS.email),
    phone: text(form, TALENT_CONTACT_FIELDS.phone),
  });
  if (!parsed.success) return { status: 'invalid' };
  if (!(await isListedTalent(parsed.data.candidateId))) return { status: 'not_found' };

  const delivered = await notifyTalentContactRequest(parsed.data);
  return { status: delivered ? 'success' : 'failed' };
}

/**
 * "Join our talent pool" on /tools (components/tools/talent-pool/TalentPoolForm.tsx).
 * Refusals keep their detailed English message on the English site; other languages get
 * the translated message for the error code.
 */
export async function joinTalentPool(form: FormData): Promise<TalentPoolJoinResult> {
  const result = await submitTalentPoolJoin(form, await headers());
  if (result.ok) return result;
  const locale = await getLocale();
  if (locale === defaultLocale) return result;
  const t = await getTranslations({ locale, namespace: 'apply.errors' });
  return { ...result, message: t(result.code) };
}
