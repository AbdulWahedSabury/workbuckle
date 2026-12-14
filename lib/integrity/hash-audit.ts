// Checks the SHA-256 columns against their original sources, for scripts/verify-hashes.ts.
//
// A stored hash is only ever replaced by one recomputed from its source: the CV
// file in storage (candidates.cv_hash) or the job's current text and embedding
// model (jobs.embedding_hash). Nothing here derives a hash from another hash or
// pads a short one. A row whose hash can't be trusted is marked for re-indexing
// (hash and embedded_at set to NULL); the normal indexing (lib/matching/indexing.ts)
// then rebuilds the hash, text and vector from the original source. The vector
// already stored stays in use until then.
import 'server-only';
import { prisma } from '@/lib/prisma';
import { cvObjectPath } from '@/lib/cv-storage';
import { compareStoredHash, isSha256Hex, sha256Hex, type StoredHashStatus } from '@/lib/hashes';

/** The database's own rule, so the SQL filters agree with isSha256Hex. */
const SHA256_HEX_SQL = '^[0-9a-f]{64}$';

export type MalformedHashCounts = { candidates: number; jobs: number; cvExtractions: number; orphanExtractions: number };

/**
 * Rows whose hash is present but not a full lower-case SHA-256. Works on CHAR(64)
 * and VARCHAR(64) columns alike: CHAR padding is dropped by the text cast, so a
 * short value counts as malformed instead of hiding behind blanks.
 */
export async function countMalformedHashes(): Promise<MalformedHashCounts> {
  const [row] = await prisma.$queryRaw<{ candidates: bigint; jobs: bigint; cv_extractions: bigint; orphans: bigint }[]>`
    SELECT
      (SELECT count(*) FROM "candidates" WHERE "cv_hash" IS NOT NULL AND "cv_hash"::text !~ ${SHA256_HEX_SQL}) AS candidates,
      (SELECT count(*) FROM "jobs" WHERE "embedding_hash" IS NOT NULL AND "embedding_hash"::text !~ ${SHA256_HEX_SQL}) AS jobs,
      (SELECT count(*) FROM "cv_extractions" WHERE "file_hash"::text !~ ${SHA256_HEX_SQL}) AS cv_extractions,
      (SELECT count(*) FROM "cv_extractions" e
        WHERE NOT EXISTS (SELECT 1 FROM "candidates" c WHERE c."cv_hash" = e."file_hash")) AS orphans`;
  return {
    candidates: Number(row.candidates),
    jobs: Number(row.jobs),
    cvExtractions: Number(row.cv_extractions),
    orphanExtractions: Number(row.orphans),
  };
}

export type CandidateHashRow = { id: string; cvHash: string | null; cvPath: string | null; cvUrl: string | null };

/**
 * One page of candidates to check, in id order (keyset pagination, so it scales).
 * onlyMalformed: just rows whose stored hash breaks the format; otherwise every
 * row with a CV or a hash.
 */
export async function candidateHashPage(afterId: string | null, take: number, onlyMalformed: boolean): Promise<CandidateHashRow[]> {
  return prisma.$queryRaw<CandidateHashRow[]>`
    SELECT "id", "cv_hash"::text AS "cvHash", "cv_path" AS "cvPath", "cv_url" AS "cvUrl"
    FROM "candidates"
    WHERE (${afterId}::uuid IS NULL OR "id" > ${afterId}::uuid)
      AND CASE WHEN ${onlyMalformed}
        THEN "cv_hash" IS NOT NULL AND "cv_hash"::text !~ ${SHA256_HEX_SQL}
        ELSE "cv_hash" IS NOT NULL OR "cv_url" IS NOT NULL END
    ORDER BY "id"
    LIMIT ${take}`;
}

/** no-file: no CV in our bucket to hash. unreadable: the download failed (missing object, network). */
export type CandidateHashStatus = StoredHashStatus | 'no-file' | 'unreadable';

/**
 * Recomputes the CV's hash from its file in storage and compares it with the
 * stored one. A malformed stored hash is reported without downloading: it can't
 * equal any file's hash, whether or not the file is still there.
 */
export async function checkCandidateHash(
  row: CandidateHashRow,
  readFile: (objectPath: string) => Promise<Uint8Array>,
): Promise<CandidateHashStatus> {
  if (row.cvHash !== null && !isSha256Hex(row.cvHash)) return 'malformed';
  const objectPath = row.cvUrl ? cvObjectPath({ cvPath: row.cvPath, cvUrl: row.cvUrl }) : null;
  if (!objectPath) return 'no-file';
  let bytes: Uint8Array;
  try {
    bytes = await readFile(objectPath);
  } catch {
    return 'unreadable';
  }
  return compareStoredHash(row.cvHash, sha256Hex(bytes));
}

/**
 * Marks a candidate's CV for re-indexing: cv_hash and embedded_at to NULL. Only
 * if the row still has the CV and hash that were checked, so a concurrent upload
 * or re-index wins. Returns whether the row was changed.
 */
export async function markCandidateForReindex(row: CandidateHashRow): Promise<boolean> {
  const changed = await prisma.$executeRaw`
    UPDATE "candidates" SET "cv_hash" = NULL, "embedded_at" = NULL
    WHERE "id" = ${row.id}::uuid
      AND "cv_hash"::text IS NOT DISTINCT FROM ${row.cvHash}
      AND "cv_path" IS NOT DISTINCT FROM ${row.cvPath}
      AND "cv_url" IS NOT DISTINCT FROM ${row.cvUrl}`;
  return changed === 1;
}

/** Ids of jobs with a stored embedding hash, in id order. */
export async function jobIdsWithEmbeddingHash(afterId: string | null, take: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "jobs"
    WHERE "embedding_hash" IS NOT NULL AND (${afterId}::uuid IS NULL OR "id" > ${afterId}::uuid)
    ORDER BY "id"
    LIMIT ${take}`;
  return rows.map((r) => r.id);
}

/**
 * Marks a job for re-embedding: embedding_hash and embedded_at to NULL, only if
 * the hash is still the one checked. The hash records what the stored vector was
 * made from, which can't be known after the fact, so it is never recomputed in place.
 */
export async function markJobForReindex(jobId: string, storedHash: string): Promise<boolean> {
  const changed = await prisma.$executeRaw`
    UPDATE "jobs" SET "embedding_hash" = NULL, "embedded_at" = NULL
    WHERE "id" = ${jobId}::uuid AND "embedding_hash" = ${storedHash}`;
  return changed === 1;
}
