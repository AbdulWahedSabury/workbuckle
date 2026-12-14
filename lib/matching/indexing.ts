import 'server-only';
import { embeddingSourceHash, sha256Hex } from '@/lib/hashes';
import { prisma } from '@/lib/prisma';
import { cvObjectPath } from '@/lib/cv-storage';
import { generateTalentProfile } from '@/lib/talent-pool/anonymize';
import { findStoredCvVector } from './cv-vectors';
import { removeUnusedCachedProfiles } from '@/lib/talent-pool/extraction-cache';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION, htmlToText, toVectorLiteral } from './vector';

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
  return embeddingSourceHash(`${EMBEDDING_MODEL}@${EMBEDDING_MODEL_VERSION}`, text);
}

/**
 * The job's stored embedding hash next to the one its current text and model
 * would give, without calling OpenAI. Null if the job no longer exists. Used by
 * scripts/verify-hashes.ts.
 */
export async function jobEmbeddingHashes(jobId: string): Promise<{ stored: string | null; current: string } | null> {
  const job = await jobText(jobId);
  return job ? { stored: job.embeddingHash, current: embeddingHash(job.text) } : null;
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
  if (!fresh && job.embeddingHash === hash) {
    const stored = await prisma.$queryRaw<{ present: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "job_embeddings" WHERE "job_id" = ${jobId}::uuid
        AND "model" = ${EMBEDDING_MODEL} AND "model_version" = ${EMBEDDING_MODEL_VERSION} AND "content_hash" = ${hash}) AS present`;
    if (stored[0]?.present) {
      await completeEmbeddingWork('job', jobId, hash);
      return;
    }
  }
  // Legacy job hashes contain the model name and exact source text. When that
  // hash still matches, the old vector's provenance is provable, so carry it
  // forward without an API call.
  const legacyHash = embeddingSourceHash(EMBEDDING_MODEL, job.text);
  if (!fresh && job.embeddingHash === legacyHash) {
    const copied = await prisma.$executeRaw`
      WITH source AS (
        UPDATE "jobs" SET "embedding_hash" = ${hash}
        WHERE "id" = ${jobId}::uuid AND "updated_at" = ${job.updatedAt}
          AND "embedding_hash" = ${legacyHash} AND "embedding" IS NOT NULL
        RETURNING "id", "embedding"
      )
      INSERT INTO "job_embeddings" ("id", "job_id", "model", "model_version", "embedding", "content_hash", "created_at")
      SELECT gen_random_uuid(), "id", ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, "embedding", ${hash}, now() FROM source
      ON CONFLICT ("job_id", "model", "model_version") DO UPDATE SET
        "embedding" = EXCLUDED."embedding", "content_hash" = EXCLUDED."content_hash", "created_at" = EXCLUDED."created_at"`;
    if (copied > 0) {
      await completeEmbeddingWork('job', jobId, hash);
      return;
    }
  }
  await markEmbeddingPending('job', jobId, hash);

  const embedText = await loadEmbedText();
  const vector = await embedText(job.text);
  const literal = vector ? toVectorLiteral(vector) : null;
  await prisma.$executeRaw`
    UPDATE "jobs"
    SET "embedding" = ${literal}::vector, "embedded_at" = now(), "embedding_hash" = ${vector ? hash : null}
    WHERE "id" = ${jobId}::uuid AND "updated_at" = ${job.updatedAt}`;
  if (vector) {
    await prisma.$executeRaw`
      INSERT INTO "job_embeddings" ("id", "job_id", "model", "model_version", "embedding", "content_hash", "created_at")
      SELECT gen_random_uuid(), ${jobId}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${literal}::vector, ${hash}, now()
      WHERE EXISTS (SELECT 1 FROM "jobs" WHERE "id" = ${jobId}::uuid AND "updated_at" = ${job.updatedAt})
      ON CONFLICT ("job_id", "model", "model_version") DO UPDATE SET
        "embedding" = EXCLUDED."embedding", "content_hash" = EXCLUDED."content_hash", "created_at" = EXCLUDED."created_at"`;
    await completeEmbeddingWork('job', jobId, hash);
  } else if (job.text.trim()) {
    throw new Error('Job embedding generation returned no vector.');
  }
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
  if (fileHash) await markEmbeddingPending('candidate', candidateId, fileHash);
  const reused = fileHash && text && !fresh ? await findStoredCvVector(fileHash) : null;
  const vector = reused?.vector ?? (text ? await (await loadEmbedText())(text) : null);
  const literal = vector ? toVectorLiteral(vector) : null;

  await prisma.$executeRaw`
    UPDATE "candidates"
    SET "cv_text" = ${text}, "cv_hash" = ${fileHash}, "embedding" = ${literal}::vector, "embedded_at" = now()
    WHERE "id" = ${candidateId}::uuid AND "cv_url" IS NOT DISTINCT FROM ${person.cvUrl}`;
  if (vector && fileHash) {
    await prisma.$executeRaw`
      INSERT INTO "candidate_embeddings" ("id", "candidate_id", "model", "model_version", "embedding", "content_hash", "created_at")
      SELECT gen_random_uuid(), ${candidateId}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${literal}::vector, ${fileHash}, now()
      WHERE EXISTS (SELECT 1 FROM "candidates" WHERE "id" = ${candidateId}::uuid AND "cv_url" IS NOT DISTINCT FROM ${person.cvUrl} AND "cv_hash" = ${fileHash})
      ON CONFLICT ("candidate_id", "model", "model_version") DO UPDATE SET
        "embedding" = EXCLUDED."embedding", "content_hash" = EXCLUDED."content_hash", "created_at" = EXCLUDED."created_at"`;
    await completeEmbeddingWork('candidate', candidateId, fileHash);
  } else if (fileHash && !text) {
    // Unreadable CVs are completed without a vector; they must not retry forever.
    await completeEmbeddingWork('candidate', candidateId, fileHash);
  } else if (fileHash && text) {
    throw new Error('Candidate embedding generation returned no vector.');
  }

  // The public talent pool shows an anonymised version of this CV text. A
  // failure here leaves the old profile; npm run talent:backfill can redo it.
  await generateTalentProfile(candidateId);
  // A replaced CV's cached extraction goes once no one else has that file.
  if (person.cvHash && person.cvHash !== fileHash) {
    await removeUnusedCachedProfiles([person.cvHash]).catch(() => console.error('Matching: could not clean up an unused CV extraction cache.'));
  }
}

/**
 * Index after the response is sent, so saving never waits on the model.
 * A failure is logged and leaves the old vector (or none); the backfill
 * script (npm run embeddings:backfill) can redo it.
 */
/** Record completion without logging source text, CV data, or model credentials. */
async function completeEmbeddingWork(entityType: 'candidate' | 'job', entityId: string, contentHash: string): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "embedding_work" SET "status" = 'COMPLETE', "last_error" = NULL, "updated_at" = now()
    WHERE "entity_type" = ${entityType} AND "entity_id" = ${entityId}::uuid
      AND "model" = ${EMBEDDING_MODEL} AND "model_version" = ${EMBEDDING_MODEL_VERSION}`;
  await prisma.$executeRaw`
    INSERT INTO "embedding_work" ("id", "entity_type", "entity_id", "model", "model_version", "content_hash", "status", "attempts", "available_at", "last_error", "created_at", "updated_at")
    VALUES (gen_random_uuid(), ${entityType}, ${entityId}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${contentHash}, 'COMPLETE', 1, now(), NULL, now(), now())
    ON CONFLICT ("entity_type", "entity_id", "model", "model_version", "content_hash") DO UPDATE SET "status" = 'COMPLETE', "attempts" = "embedding_work"."attempts" + 1, "last_error" = NULL, "updated_at" = now()`;
}

async function markEmbeddingPending(entityType: 'candidate' | 'job', entityId: string, contentHash: string): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "embedding_work" ("id", "entity_type", "entity_id", "model", "model_version", "content_hash", "status", "attempts", "available_at", "created_at", "updated_at")
    VALUES (gen_random_uuid(), ${entityType}, ${entityId}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${contentHash}, 'PENDING', 0, now(), now(), now())
    ON CONFLICT ("entity_type", "entity_id", "model", "model_version", "content_hash") DO UPDATE SET
      "status" = 'PENDING', "available_at" = now(), "updated_at" = now()`;
}

export async function recordEmbeddingFailure(entityType: 'candidate' | 'job', entityId: string, error: unknown): Promise<void> {
  void error;
  const message = 'Embedding generation failed';
  const updated = await prisma.$executeRaw`
    UPDATE "embedding_work" SET "status" = 'FAILED', "attempts" = "attempts" + 1,
      "available_at" = now() + LEAST(interval '1 day', interval '5 minutes' * power(2, LEAST("attempts", 8))),
      "last_error" = ${message}, "updated_at" = now()
    WHERE "entity_type" = ${entityType} AND "entity_id" = ${entityId}::uuid
      AND "model" = ${EMBEDDING_MODEL} AND "model_version" = ${EMBEDDING_MODEL_VERSION} AND "status" = 'PENDING'`;
  if (updated > 0) return;
  await prisma.$executeRaw`
    INSERT INTO "embedding_work" ("id", "entity_type", "entity_id", "model", "model_version", "content_hash", "status", "attempts", "available_at", "last_error", "created_at", "updated_at")
    VALUES (gen_random_uuid(), ${entityType}, ${entityId}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${sha256Hex(`${entityType}:${entityId}`)}, 'FAILED', 1, now() + interval '5 minutes', ${message}, now(), now())
    ON CONFLICT ("entity_type", "entity_id", "model", "model_version", "content_hash") DO UPDATE SET "status" = 'FAILED', "attempts" = "embedding_work"."attempts" + 1, "available_at" = now() + LEAST(interval '1 day', interval '5 minutes' * power(2, LEAST("embedding_work"."attempts", 8))), "last_error" = EXCLUDED."last_error", "updated_at" = now()`;
}

/** Builds the talent pool profile for a CV whose text and vector are already stored (the public Job Matching tool). */
