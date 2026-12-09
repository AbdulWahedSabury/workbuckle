import 'server-only';
import { prisma } from '@/lib/prisma';

// Reuses an embedding already stored for the same CV file (same SHA-256), so a file that was
// embedded once is never sent to OpenAI again: a returning visitor on Job Matching, the same CV
// sent with an application and then through matching, or indexing that runs again on an unchanged
// file. The text is reused with the vector, so the two always describe the same file.
//
// A stored vector was made by whatever embedding model was set when it was stored. After changing
// OPENAI_EMBEDDING_MODEL, re-embed everything with `npm run embeddings:backfill -- --force`, which
// skips this reuse.

export interface StoredCvVector {
  text: string;
  vector: number[];
}

/** The text and vector of any person whose CV is this file, or null when it was never embedded. */
export async function findStoredCvVector(fileHash: string): Promise<StoredCvVector | null> {
  const rows = await prisma.$queryRaw<{ cv_text: string; embedding: string }[]>`
    SELECT "cv_text", "embedding"::text AS "embedding" FROM "candidates"
    WHERE "cv_hash" = ${fileHash} AND "embedding" IS NOT NULL AND "cv_text" IS NOT NULL
    LIMIT 1`;
  const row = rows[0];
  if (!row) return null;
  try {
    const vector: unknown = JSON.parse(row.embedding);
    if (!Array.isArray(vector) || !vector.every((n): n is number => typeof n === 'number')) return null;
    return { text: row.cv_text, vector };
  } catch {
    return null;
  }
}
