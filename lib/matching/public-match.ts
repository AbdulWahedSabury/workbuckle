import 'server-only';

import { randomBytes, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createAdminNotification } from '@/lib/admin/actions/notifications';
import { formValues, isUniqueViolation } from '@/lib/admin/form';
import { CAPTCHA_FIELD } from '@/lib/captcha/config';
import { verifyCaptcha } from '@/lib/captcha/verify';
import { InvalidCvFileError, removeCv, uploadCv } from '@/lib/cv-storage';
import { getPublishedJobSummaries } from '@/lib/jobs/public-jobs';
import type { ApplicationErrorCode } from '@/lib/jobs/submit-application';
import type { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import { getMaintenance } from '@/lib/site-settings';
import { applicationSchema, cvFileSchema } from '@/schemas/AdminSchemas';
import type { PublicJobSummary } from '@/types/job';
import type { z } from 'zod';
import { findStoredCvVector } from './cv-vectors';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION, matchPercent, toVectorLiteral } from './vector';
import { sha256Hex } from '@/lib/hashes';
import { enqueueOutboxEvent } from '@/lib/outbox/worker';

// Request handlers only save a matching request. Extraction, parsing and model calls run in workers.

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
  | { ok: true; pending: true; readable: true; matches: []; requestToken: string }
  | { ok: false; code: ApplicationErrorCode; message: string };

type MatchFields = z.infer<typeof applicationSchema>;

// Same budget as job applications: each attempt can store a 10 MB file and runs the model.
const allowMatch = createRateLimiter('job-matching', 10, 60 * 60 * 1000);

const fail = (code: ApplicationErrorCode, message: string): PublicMatchResult => ({ ok: false, code, message });

/**
 * Checks the form, saves the CV, and returns a short-lived polling token. All
 * extraction and embedding work is performed by the outbox worker.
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

  const saved = await savePerson(fields.data, file.data, locale);
  if (saved.kind === 'upload_failed') return fail('upload_failed', 'We could not upload your CV. Please try again.');
  if (saved.kind === 'skipped') return fail('server_error', 'We could not create a new matching request for these details. Please contact Work Buckle.');
  return { ok: true, pending: true, readable: true, matches: [], requestToken: saved.requestToken };
}

type SavedMatch = { kind: 'saved'; requestToken: string } | { kind: 'skipped' } | { kind: 'upload_failed' };

/**
 * Saves a new person to the talent pool with this CV and queues the matching. As on
 * the public application form, a profile already behind this email is never
 * overwritten: an open person without a CV whose name and phone match gets
 * this one; anyone else is left as is and the admin is told. They still get matches,
 * from the CV just sent, so the answer never shows whether an email is on file.
 */
async function savePerson(fields: MatchFields, file: File, locale: string): Promise<SavedMatch> {
  const existing = await prisma.candidate.findUnique({
    where: { email: fields.email },
    select: { id: true, status: true, firstName: true, lastName: true, phone: true, cvUrl: true },
  });
  const sameDetails = existing ? detailsMatch(existing, fields) : true;
  const keepProfile = existing !== null && (existing.status !== 'open' || existing.cvUrl !== null || !sameDetails);

  let upload: { path: string; url: string };
  try {
    upload = await uploadCv(file);
  } catch (error) {
    if (error instanceof InvalidCvFileError) return { kind: 'upload_failed' };
    console.error('Job matching CV upload failed.');
    return { kind: 'upload_failed' };
  }

  if (keepProfile) return matchWithoutSaving(fields, upload.path, sameDetails, locale);
  const personId = await storePerson(fields, upload, existing?.id ?? null).catch(async (error: unknown) => {
    // Don't leave someone's CV in storage with no record pointing at it.
    await removeCv(upload.path);
    throw error;
  });
  // Null: someone else saved this email first.
  if (!personId) return matchWithoutSaving(fields, upload.path, sameDetails, locale);
  const requestToken = await queueMatch(personId, locale);
  await notifyNew(personId, fields);
  return { kind: 'saved', requestToken };
}

/** Queues matches for a CV whose sender is already on file, leaving their profile as it is. */
async function matchWithoutSaving(
  fields: MatchFields,
  cvPath: string,
  sameDetails: boolean,
  locale: string,
): Promise<SavedMatch> {
  try {
    const person = await prisma.candidate.findUnique({ where: { email: fields.email }, select: { id: true } });
    if (person) {
      const requestToken = await queueMatch(person.id, locale, cvPath);
      await notifyExisting(person.id, fields, sameDetails);
      return { kind: 'saved', requestToken };
    }
  } catch (error) {
    await removeCv(cvPath);
    throw error;
  }
  await removeCv(cvPath); // The person was deleted meanwhile.
  return { kind: 'skipped' };
}

/**
 * Queues one matching request and returns its polling token. With `cvPath` the worker
 * matches that uploaded file and then deletes it, instead of using the person's saved CV.
 */
async function queueMatch(candidateId: string, locale: string, cvPath?: string): Promise<string> {
  const requestToken = randomBytes(32).toString('hex');
  const requestId = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.publicMatchRequest.create({
      data: {
        id: requestId,
        candidateId,
        tokenHash: sha256Hex(requestToken),
        locale,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    await enqueueOutboxEvent(tx, 'public.match.process', requestId, { requestId, candidateId, locale, ...(cvPath ? { cvPath } : {}) });
  });
  return requestToken;
}

/** Durable worker handler for one public matching request; `cvPath` as in queueMatch. */
export async function processPublicMatchRequest(requestId: string, candidateId: string, cvPath?: string): Promise<void> {
  const request = await prisma.publicMatchRequest.findUnique({ where: { id: requestId } });
  if (request && request.candidateId === candidateId && request.status !== 'complete') {
    const vector = cvPath ? await uploadedCvVector(cvPath) : await savedCvVector(candidateId);
    await completeRequest(requestId, vector ? { readable: true, matches: await closestJobs(vector, request.locale) } : { readable: false, matches: [] });
  }
  if (cvPath) await removeCv(cvPath);
}

/** The vector of the person's saved CV; null when it can't be read. Throws until it has been indexed. */
async function savedCvVector(candidateId: string): Promise<number[] | null> {
  const [row] = await prisma.$queryRaw<{ vector: string | null; unreadable: boolean }[]>`
    SELECT e.embedding::text AS vector, (c.embedded_at IS NOT NULL AND c.cv_text IS NULL) AS unreadable
    FROM "candidates" c LEFT JOIN "candidate_embeddings" e ON e.candidate_id = c.id
      AND e.model = ${EMBEDDING_MODEL} AND e.model_version = ${EMBEDDING_MODEL_VERSION} AND e.content_hash = c.cv_hash
    WHERE c.id = ${candidateId}::uuid LIMIT 1`;
  if (row?.vector) return JSON.parse(row.vector) as number[];
  if (row?.unreadable) return null;
  throw new Error('Candidate embedding is not ready.');
}

/** The vector of an uploaded CV that isn't saved on a profile; null when it can't be read. */
async function uploadedCvVector(cvPath: string): Promise<number[] | null> {
  // Loaded only here: these bring in the PDF reader, which pages importing this module don't need.
  const [{ readStoredCv }, { embedText }] = await Promise.all([import('./cv-text'), import('./embed')]);
  const { fileHash, text } = await readStoredCv(cvPath);
  if (!text) return null;
  return (await findStoredCvVector(fileHash))?.vector ?? embedText(text);
}

/** The published jobs with openings closest to `vector`, best first, with titles in `locale`. */
async function closestJobs(vector: number[], locale: string) {
  const literal = toVectorLiteral(vector);
  const ranked = await prisma.$queryRaw<{ id: string; similarity: number }[]>`
    SELECT j.id::text AS id, (1 - (e.embedding <=> ${literal}::vector))::float8 AS similarity
    FROM "job_embeddings" e JOIN "jobs" j ON j.id = e.job_id AND e.content_hash = j.embedding_hash
    WHERE j.status = 'published' AND j.filled_positions < j.total_positions
      AND e.model = ${EMBEDDING_MODEL} AND e.model_version = ${EMBEDDING_MODEL_VERSION}
    ORDER BY e.embedding <=> ${literal}::vector LIMIT ${PUBLIC_MATCH_LIMIT}`;
  const similarities = new Map(ranked.map((item) => [item.id, item.similarity]));
  const jobs = await getPublishedJobSummaries(ranked.map((item) => item.id), locale);
  return jobs.map((job) => ({ ...job, match: matchPercent(similarities.get(job.id) ?? 0) }));
}

/** Stores the result for the visitor's browser to pick up, unless the request expired. */
async function completeRequest(requestId: string, result: Prisma.InputJsonObject): Promise<void> {
  await prisma.publicMatchRequest.updateMany({
    where: { id: requestId, status: 'pending', expiresAt: { gt: new Date() } },
    data: { status: 'complete', result },
  });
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
