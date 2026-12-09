import 'server-only';
import { createHash } from 'node:crypto';
import { after } from 'next/server';
import { prisma } from '@/lib/prisma';
import { cvObjectPath } from '@/lib/cv-storage';
import { generateTalentProfile } from '@/lib/talent-pool/anonymize';
import { findStoredCvVector } from './cv-vectors';
import { removeUnusedCachedProfiles } from '@/lib/talent-pool/extraction-cache';
import { EMBEDDING_MODEL, htmlToText, toVectorLiteral } from './vector';

// The embedding client and the PDF reader (pdf.js with a native canvas) are
// loaded only when something is actually indexed. Admin pages import this module
// through their Server Actions; a static import would load those native
// libraries on every page view, and a host that can't load them would then fail
// the whole page instead of just the indexing.
const loadEmbedText = async () => (await import('./embed')).embedText;
const loadReadStoredCv = async () => (await import('./cv-text')).readStoredCv;

const DEFAULT_LOCALE = 'en';

/** The job's English text, labelled so the model sees what each part is. */
async function jobText(jobId: string): Promise<{ text: string; updatedAt: Date; embeddingHash: string | null } | null> {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
      title: true,
      experience: true,
      description: true,
      responsibilities: true,
      requirements: true,
      updatedAt: true,
      embeddingHash: true,
      position: { select: { name: true } },
      jobType: { select: { name: true } },
      jobCategory: { select: { translations: { where: { locale: DEFAULT_LOCALE }, select: { name: true } } } },
    },
  });
  if (!job) return null;
  const parts = [
    `Job title: ${job.title}`,
    job.position && `Position: ${job.position.name}`,
    job.jobCategory.translations[0] && `Category: ${job.jobCategory.translations[0].name}`,
    `Job type: ${job.jobType.name}`,
    job.experience && `Experience: ${job.experience}`,
    `Requirements: ${htmlToText(job.requirements)}`,
    `Responsibilities: ${htmlToText(job.responsibilities)}`,
    `Description: ${htmlToText(job.description)}`,
  ];
  return { text: parts.filter(Boolean).join('\n'), updatedAt: job.updatedAt, embeddingHash: job.embeddingHash };
}

/** Identifies what a job's vector was made from: the model and the exact text. */
function embeddingHash(text: string): string {
  return createHash('sha256').update(`${EMBEDDING_MODEL}\n${text}`).digest('hex');
}

/**
 * Embeds a job and stores the vector, unless the job changed meanwhile (that
 * save schedules its own run). Skips the OpenAI call when the text and model
 * are the same as for the stored vector, e.g. a save that only changed the
 * status or the number of openings. `fresh` embeds it again regardless.
 */
export async function indexJob(jobId: string, { fresh = false }: { fresh?: boolean } = {}): Promise<void> {
  const job = await jobText(jobId);
  if (!job) return;
  const hash = embeddingHash(job.text);
  if (!fresh && job.embeddingHash === hash) return;

  const embedText = await loadEmbedText();
  const vector = await embedText(job.text);
  const literal = vector ? toVectorLiteral(vector) : null;
  await prisma.$executeRaw`
    UPDATE "jobs"
    SET "embedding" = ${literal}::vector, "embedded_at" = now(), "embedding_hash" = ${vector ? hash : null}
    WHERE "id" = ${jobId}::uuid AND "updated_at" = ${job.updatedAt}`;
}

/**
 * Extracts and embeds a person's CV. A CV with no readable text (old .doc,
 * scanned PDF) is stored as "indexed, no vector", so it shows as not indexed
 * instead of being retried forever. Skipped if the CV was replaced meanwhile.
 * A file embedded before (same hash) reuses that vector (./cv-vectors.ts);
 * `fresh` embeds it again, e.g. after changing the embedding model.
 */
export async function indexCandidate(candidateId: string, { fresh = false }: { fresh?: boolean } = {}): Promise<void> {
  const person = await prisma.candidate.findUnique({
    where: { id: candidateId },
    select: { cvPath: true, cvUrl: true, cvHash: true },
  });
  if (!person) return;

  const objectPath = person.cvUrl ? cvObjectPath({ cvPath: person.cvPath, cvUrl: person.cvUrl }) : null;
  const { fileHash, text } = objectPath ? await (await loadReadStoredCv())(objectPath) : { fileHash: null, text: null };
  const reused = fileHash && text && !fresh ? await findStoredCvVector(fileHash) : null;
  const vector = reused?.vector ?? (text ? await (await loadEmbedText())(text) : null);
  const literal = vector ? toVectorLiteral(vector) : null;

  await prisma.$executeRaw`
    UPDATE "candidates"
    SET "cv_text" = ${text}, "cv_hash" = ${fileHash}, "embedding" = ${literal}::vector, "embedded_at" = now()
    WHERE "id" = ${candidateId}::uuid AND "cv_url" IS NOT DISTINCT FROM ${person.cvUrl}`;

  // The public talent pool shows an anonymised version of this CV text. A
  // failure here leaves the old profile; npm run talent:backfill can redo it.
  await generateTalentProfile(candidateId).catch(logFailure('talent profile', candidateId));
  // A replaced CV's cached extraction goes once no one else has that file.
  if (person.cvHash && person.cvHash !== fileHash) {
    await removeUnusedCachedProfiles([person.cvHash]).catch(logFailure('CV extraction cache for', candidateId));
  }
}

function logFailure(kind: string, id: string) {
  return (error: unknown) => console.error(`Matching: could not index ${kind} ${id}.`, error);
}

/**
 * Index after the response is sent, so saving never waits on the model.
 * A failure is logged and leaves the old vector (or none); the backfill
 * script (npm run embeddings:backfill) can redo it.
 */
export function scheduleJobIndexing(jobId: string): void {
  after(() => indexJob(jobId).catch(logFailure('job', jobId)));
}

export function scheduleCandidateIndexing(candidateId: string): void {
  after(() => indexCandidate(candidateId).catch(logFailure('candidate', candidateId)));
}

/** Builds the talent pool profile for a CV whose text and vector are already stored (the public Job Matching tool). */
export function scheduleTalentProfile(candidateId: string): void {
  after(() => generateTalentProfile(candidateId).catch(logFailure('talent profile', candidateId)));
}
