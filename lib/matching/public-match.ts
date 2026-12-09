import 'server-only';

import { revalidatePath } from 'next/cache';
import { createAdminNotification } from '@/lib/admin/actions/notifications';
import { formValues, isUniqueViolation } from '@/lib/admin/form';
import { CAPTCHA_FIELD } from '@/lib/captcha/config';
import { verifyCaptcha } from '@/lib/captcha/verify';
import { InvalidCvFileError, cvFileHash, readCvFile, removeCv, uploadCv } from '@/lib/cv-storage';
import { getPublishedJobSummaries } from '@/lib/jobs/public-jobs';
import type { ApplicationErrorCode } from '@/lib/jobs/submit-application';
import { prisma } from '@/lib/prisma';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import { getMaintenance } from '@/lib/site-settings';
import { applicationSchema, cvFileSchema } from '@/schemas/AdminSchemas';
import type { PublicJobSummary } from '@/types/job';
import type { z } from 'zod';
import { scheduleCandidateIndexing, scheduleTalentProfile } from './indexing';
import { findStoredCvVector } from './cv-vectors';
import { matchPercent, toVectorLiteral } from './vector';

// The public Job Matching tool (Mavromatis site, POST /api/match): a visitor
// sends their details and CV, joins the talent pool, and sees the published
// jobs their CV is closest to. The embedding client and PDF reader load only when a CV
// arrives, as in indexing.ts.
const loadEmbedText = async () => (await import('./embed')).embedText;
const loadCvTextFromBytes = async () => (await import('./cv-text')).cvTextFromBytes;

/** Jobs returned to the visitor. */
export const PUBLIC_MATCH_LIMIT = 5;

export type PublicJobMatch = PublicJobSummary & {
  /** 0–100 cosine similarity. Good for ranking; not a calibrated "chance of fit". */
  match: number;
};

/**
 * `readable` is false when no text could be read from the CV (a .doc or a
 * scanned PDF): the person is still saved, but there is nothing to match.
 */
export type PublicMatchResult =
  | { ok: true; readable: boolean; matches: PublicJobMatch[] }
  | { ok: false; code: ApplicationErrorCode; message: string };

type MatchFields = z.infer<typeof applicationSchema>;
type Cv = { ext: string; bytes: Buffer };

// Same budget as job applications: each attempt can store a 10 MB file and runs the model.
const allowMatch = createRateLimiter('job-matching', 10, 60 * 60 * 1000);

const fail = (code: ApplicationErrorCode, message: string): PublicMatchResult => ({ ok: false, code, message });

/**
 * Checks the form, reads and embeds the uploaded CV, saves the person (see
 * savePerson for who is saved), then ranks published jobs against the
 * uploaded CV. The results depend only on the uploaded file, so they reveal
 * nothing about any profile already behind the typed email.
 */
export async function submitPublicMatch(
  formData: FormData,
  requestHeaders: Headers,
  locale: string,
): Promise<PublicMatchResult> {
  if ((await getMaintenance()).on) return fail('server_error', 'The site is under maintenance. Please try again later.');

  const fields = applicationSchema.safeParse(formValues(formData));
  const file = cvFileSchema.safeParse(formData.get('cv'));
  if (!fields.success || !file.success) {
    const problems = [
      ...(fields.success ? [] : Object.values(fields.error.flatten().fieldErrors).flat()),
      ...(file.success ? [] : [file.error.issues[0].message]),
    ];
    return fail('invalid', [...new Set(problems)].join(' '));
  }
  if (!(await allowMatch(clientIp(requestHeaders)))) {
    return fail('rate_limited', 'Too many requests from your network. Please try again later.');
  }
  if (!(await verifyCaptcha(formData.get(CAPTCHA_FIELD)))) {
    return fail('captcha_failed', 'We could not verify that you are human. Please try again.');
  }

  let cv: Cv;
  try {
    cv = await readCvFile(file.data);
  } catch (error) {
    if (error instanceof InvalidCvFileError) return fail('invalid_cv', error.message);
    throw error;
  }

  const indexed = await readAndEmbed(cv);
  const { text, vector } = indexed;
  const saved = await savePerson(fields.data, file.data, indexed);
  if (saved === 'upload_failed') return fail('upload_failed', 'We could not upload your CV. Please try again.');

  const matches = vector ? await rankJobs(vector, locale) : [];
  return { ok: true, readable: text !== null, matches };
}

/**
 * The CV's text and vector. A failure in the reader or the model is logged and
 * treated as "no vector yet" (text kept when it was read), so the person is
 * still saved and the background indexing can retry.
 */
async function readAndEmbed(cv: Cv): Promise<Indexed> {
  const hash = cvFileHash(cv.bytes);
  // The same file embedded before (a returning visitor, or a CV already sent with an application):
  // its stored text and vector are reused, so OpenAI is not called again (./cv-vectors.ts).
  const stored = await findStoredCvVector(hash);
  if (stored) return { text: stored.text, vector: stored.vector, hash };

  let text: string | null = null;
  try {
    text = await (await loadCvTextFromBytes())(cv.bytes, cv.ext);
    const vector = text ? await (await loadEmbedText())(text) : null;
    return { text, vector, hash };
  } catch (error) {
    console.error('Job matching: could not read or embed an uploaded CV.', error);
    return { text, vector: null, hash, failed: true };
  }
}

/** Published jobs with a position left, closest to `vector` first. */
async function rankJobs(vector: number[], locale: string): Promise<PublicJobMatch[]> {
  const literal = toVectorLiteral(vector);
  const rows = await prisma.$queryRaw<{ id: string; similarity: number }[]>`
    SELECT j.id, (1 - (j.embedding <=> ${literal}::vector))::float8 AS similarity
    FROM "jobs" j
    WHERE j.status = 'published'
      AND j.embedding IS NOT NULL
      AND j.filled_positions < j.total_positions
    ORDER BY j.embedding <=> ${literal}::vector
    LIMIT ${PUBLIC_MATCH_LIMIT}`;

  const similarity = new Map(rows.map((row) => [row.id, row.similarity]));
  const jobs = await getPublishedJobSummaries(rows.map((row) => row.id), locale);
  return jobs.map((job) => ({ ...job, match: matchPercent(similarity.get(job.id) ?? 0) }));
}

/** hash: SHA-256 of the CV file, so the talent profile can reuse a cached extraction. */
type Indexed = { text: string | null; vector: number[] | null; hash: string; failed?: true };

/**
 * Saves a new person to the talent pool with this CV. As on
 * the public application form, a profile already behind this email is never
 * overwritten: an open person without a CV whose name and phone match gets
 * this one; anyone else is left as is and the admin is told.
 */
async function savePerson(
  fields: MatchFields,
  file: File,
  indexed: Indexed,
): Promise<'saved' | 'skipped' | 'upload_failed'> {
  const existing = await prisma.candidate.findUnique({
    where: { email: fields.email },
    select: { id: true, status: true, firstName: true, lastName: true, phone: true, cvUrl: true },
  });
  const sameDetails = existing ? detailsMatch(existing, fields) : true;
  if (existing && (existing.status !== 'open' || existing.cvUrl || !sameDetails)) {
    await notifyExisting(existing.id, fields, sameDetails);
    return 'skipped';
  }

  let upload: { path: string; url: string };
  try {
    upload = await uploadCv(file);
  } catch (error) {
    console.error('Job matching: CV upload failed.', error);
    return 'upload_failed';
  }

  const personId = await storePerson(fields, upload, existing?.id ?? null);
  if (!personId) {
    await removeCv(upload.path);
    return 'skipped';
  }
  await storeIndex(personId, upload.url, indexed);
  await notifyNew(personId, fields);
  return 'saved';
}

/** Creates the person, or gives an existing CV-less one this CV. Null if someone else saved that email first. */
async function storePerson(
  fields: MatchFields,
  cv: { path: string; url: string },
  existingId: string | null,
): Promise<string | null> {
  const { firstName, lastName, phone, email, linkedin } = fields;
  if (existingId) {
    const filled = await prisma.candidate.updateMany({
      where: { id: existingId, cvUrl: null },
      data: { cvUrl: cv.url, cvPath: cv.path },
    });
    return filled.count === 1 ? existingId : null;
  }
  try {
    const person = await prisma.candidate.create({
      data: { firstName, lastName, phone, email, linkedin, cvUrl: cv.url, cvPath: cv.path },
      select: { id: true },
    });
    return person.id;
  } catch (error) {
    if (isUniqueViolation(error)) return null; // Two submits racing: the first one saved it.
    throw error;
  }
}

/**
 * Stores the text and vector computed for the visitor, so the person is
 * matched without a second run, then builds their anonymised talent pool
 * profile in the background. If reading or the model failed, background
 * indexing retries instead (and builds the profile itself).
 */
async function storeIndex(personId: string, cvUrl: string, indexed: Indexed): Promise<void> {
  if (indexed.failed) {
    scheduleCandidateIndexing(personId);
    return;
  }
  const literal = indexed.vector ? toVectorLiteral(indexed.vector) : null;
  await prisma.$executeRaw`
    UPDATE "candidates"
    SET "cv_text" = ${indexed.text}, "cv_hash" = ${indexed.hash}, "embedding" = ${literal}::vector, "embedded_at" = now()
    WHERE "id" = ${personId}::uuid AND "cv_url" = ${cvUrl}`;
  if (indexed.text) scheduleTalentProfile(personId);
}

const sameText = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
const samePhone = (a: string, b: string) => a.replace(/\D/g, '') === b.replace(/\D/g, '');

function detailsMatch(saved: { firstName: string; lastName: string; phone: string }, typed: MatchFields): boolean {
  return (
    sameText(`${saved.firstName} ${saved.lastName}`, `${typed.firstName} ${typed.lastName}`) &&
    samePhone(saved.phone, typed.phone)
  );
}

async function notifyNew(personId: string, typed: MatchFields): Promise<void> {
  await createAdminNotification({
    title: 'New talent pool sign-up',
    message: `${typed.firstName} ${typed.lastName} sent their CV through Job Matching.`,
    type: 'SUCCESS',
    link: `/admin/people/${personId}`,
  });
  revalidatePath('/admin/people');
  revalidatePath('/admin');
}

/** Someone used Job Matching with an email already on file; nothing was changed on the profile. */
async function notifyExisting(personId: string, typed: MatchFields, sameDetails: boolean): Promise<void> {
  await createAdminNotification({
    title: sameDetails ? 'Job Matching: returning candidate' : 'Job Matching: check the details',
    message: sameDetails
      ? `${typed.firstName} ${typed.lastName} used Job Matching again. Their saved profile and CV were kept.`
      : `Someone used Job Matching with ${typed.email} but different details (typed: ${typed.firstName} ${typed.lastName}, ${typed.phone}). The saved profile was not changed.`,
    type: sameDetails ? 'INFO' : 'WARNING',
    link: `/admin/people/${personId}`,
  });
}
