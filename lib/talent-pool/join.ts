import 'server-only';

import { revalidatePath, unstable_cache } from 'next/cache';
import { createAdminNotification } from '@/lib/admin/actions/notifications';
import { isUniqueViolation } from '@/lib/admin/form';
import { removeCv, uploadCv } from '@/lib/cv-storage';
import { prisma } from '@/lib/prisma';
import { PUBLIC_CACHE_SECONDS } from '@/lib/public-cache';
import { checkPublicCvSubmission, refuse, type PublicFormRefusal } from '@/lib/public-forms/guard';
import { createRateLimiter } from '@/lib/rate-limit';
import {
  talentPoolJoinSchema,
  type TalentPoolJoinFields,
  type TalentPoolPositionOption,
} from '@/schemas/TalentPoolJoinSchema';

// "Join our talent pool" on /tools. Saves the person and their CV; the database trigger on
// candidates queues CV indexing and the anonymised talent profile (outbox 'candidate.cv.process').

/** `message` is English; lib/talent-pool/actions.ts translates it for other languages. */
export type TalentPoolJoinResult = { ok: true } | PublicFormRefusal;

// Each attempt can store a 10 MB file, so the same budget as job applications.
const allowJoin = createRateLimiter('talent-pool-join', 10, 60 * 60 * 1000);

/** Positions offered on the form, by name. Cached across requests (lib/public-cache.ts). */
export const listTalentPoolPositions: () => Promise<TalentPoolPositionOption[]> = unstable_cache(
  () => prisma.position.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ['talent-pool-positions'],
  { revalidate: PUBLIC_CACHE_SECONDS }
);

/** Checks the form, rate limit and captcha, then saves the person. */
export async function submitTalentPoolJoin(formData: FormData, requestHeaders: Headers): Promise<TalentPoolJoinResult> {
  const checked = await checkPublicCvSubmission(formData, requestHeaders, { schema: talentPoolJoinSchema, allow: allowJoin });
  if (!checked.ok) return checked;
  return savePerson(checked.fields, checked.file);
}

/**
 * Same rule as Job Matching: a profile already behind this email is never overwritten.
 * The visitor still gets a success (so the form doesn't reveal which emails are on file)
 * and the admin is told to follow up.
 */
async function savePerson(fields: TalentPoolJoinFields, file: File): Promise<TalentPoolJoinResult> {
  const existing = await prisma.candidate.findUnique({ where: { email: fields.email }, select: { id: true } });
  if (existing) {
    await notifyExisting(existing.id, fields);
    return { ok: true };
  }

  let upload: { path: string; url: string };
  try {
    upload = await uploadCv(file);
  } catch {
    console.error('Talent pool CV upload failed.');
    return refuse('upload_failed', 'We could not upload your CV. Please try again.');
  }

  const personId = await createPerson(fields, upload).catch(async (error: unknown) => {
    // Don't leave someone's CV in storage with no record pointing at it.
    await removeCv(upload.path);
    throw error;
  });
  if (!personId) {
    // Two submits racing on one email: the first one saved it.
    await removeCv(upload.path);
    return { ok: true };
  }
  await notifyNew(personId, fields);
  return { ok: true };
}

/** Creates the person with the chosen position. Null if that email was saved meanwhile. */
async function createPerson(fields: TalentPoolJoinFields, cv: { path: string; url: string }): Promise<string | null> {
  const { firstName, lastName, phone, email, linkedin, positionId } = fields;
  const position = positionId
    ? await prisma.position.findUnique({ where: { id: positionId }, select: { id: true } })
    : null;
  try {
    const person = await prisma.candidate.create({
      data: {
        firstName,
        lastName,
        phone,
        email,
        linkedin,
        cvUrl: cv.url,
        cvPath: cv.path,
        ...(position ? { positions: { create: { positionId: position.id } } } : {}),
      },
      select: { id: true },
    });
    return person.id;
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

async function notifyNew(personId: string, typed: TalentPoolJoinFields): Promise<void> {
  await createAdminNotification({
    title: 'New talent pool sign-up',
    message: `${typed.firstName} ${typed.lastName} joined the talent pool from the Tools page.`,
    type: 'SUCCESS',
    link: `/admin/people/${personId}`,
  });
  revalidatePath('/admin/people');
  revalidatePath('/admin');
}

/** Someone used the form with an email already on file; nothing was changed on the profile. */
async function notifyExisting(personId: string, typed: TalentPoolJoinFields): Promise<void> {
  await createAdminNotification({
    title: 'Talent pool: returning sign-up',
    message: `Someone sent the talent pool form again with ${typed.email} (typed: ${typed.firstName} ${typed.lastName}, ${typed.phone}). The saved profile and CV were kept; contact them if the CV needs updating.`,
    type: 'INFO',
    link: `/admin/people/${personId}`,
  });
}
