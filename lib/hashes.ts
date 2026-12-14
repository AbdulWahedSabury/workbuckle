// SHA-256 helpers for the hash columns: candidates.cv_hash, cv_extractions.file_hash
// and jobs.embedding_hash. Pure (no database or storage), so unit tests run them directly.
import { createHash } from 'node:crypto';

/** A SHA-256 digest in lower-case hexadecimal is always 64 characters: the columns are VARCHAR(64). */
export const SHA256_HEX_LENGTH = 64;

/** Same rule as the database CHECK constraints (prisma/CONSTRAINTS.md). */
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** SHA-256 of `input` as lower-case hex. Strings are hashed as UTF-8. */
export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/** True only for a complete lower-case hex SHA-256: no padding, no truncation, no upper case. */
export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX.test(value);
}

/**
 * Identifies what a job's vector was made from: the embedding model and the exact
 * text. The format (model, newline, text) is fixed: changing it would make every
 * stored jobs.embedding_hash look stale and re-embed every job.
 */
export function embeddingSourceHash(model: string, text: string): string {
  return sha256Hex(`${model}\n${text}`);
}

/**
 * How a stored hash compares with one recomputed from the original source.
 * - ok: identical.
 * - missing: nothing stored.
 * - malformed: not a full SHA-256 (truncated, padded, upper-case, ...). Never
 *   "repaired" by guessing; only a hash recomputed from the source replaces it.
 * - mismatch: a well-formed hash of something else (the source changed since).
 */
export type StoredHashStatus = 'ok' | 'missing' | 'malformed' | 'mismatch';

export function compareStoredHash(stored: string | null, recomputed: string): StoredHashStatus {
  if (stored === null) return 'missing';
  if (!isSha256Hex(stored)) return 'malformed';
  return stored === recomputed ? 'ok' : 'mismatch';
}
