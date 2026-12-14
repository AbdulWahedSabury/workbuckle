// Gradual, keyset-paginated embedding backfill. Each run processes at most one
// batch per entity, so cron/scheduled invocations provide bounded load and retries.
import 'dotenv/config';
import { prisma } from '@/lib/prisma';
import { indexCandidate, indexJob, recordEmbeddingFailure } from '@/lib/matching/indexing';
import { EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION } from '@/lib/matching/vector';

const confirmed = process.argv.includes('--yes');
const retryFailed = process.argv.includes('--retry-failed');
const batchArg = process.argv.find((arg) => arg.startsWith('--batch-size='));
const batchSize = Math.min(500, Math.max(1, Number(batchArg?.split('=')[1] ?? 100) || 100));

function databaseHost(): string {
  try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; }
}

async function run(label: 'job' | 'candidate', index: (id: string) => Promise<void>): Promise<void> {
  let afterId: string | null = null;
  let processed = 0;
  while (processed < batchSize) {
    const limit = Math.min(25, batchSize - processed);
    const ids: { id: string }[] = await prisma.$queryRaw<{ id: string }[]>`
      SELECT e.entity_id::text AS id FROM "embedding_work" e
      WHERE ${retryFailed} AND e.entity_type = ${label} AND e.status = 'FAILED' AND e.available_at <= now()
        AND (${afterId}::uuid IS NULL OR e.entity_id > ${afterId}::uuid)
      ORDER BY e.entity_id LIMIT ${limit}`;
    const missing: { id: string }[] = ids.length ? ids : await prisma.$queryRaw<{ id: string }[]>`
      SELECT j.id::text AS id FROM "jobs" j
      WHERE ${label === 'job'} AND (${afterId}::uuid IS NULL OR j.id > ${afterId}::uuid)
        AND NOT EXISTS (SELECT 1 FROM "job_embeddings" e WHERE e.job_id = j.id AND e.model = ${EMBEDDING_MODEL}
          AND e.model_version = ${EMBEDDING_MODEL_VERSION} AND e.content_hash = j.embedding_hash)
        AND NOT EXISTS (SELECT 1 FROM "embedding_work" w WHERE w.entity_type = 'job' AND w.entity_id = j.id
          AND w.model = ${EMBEDDING_MODEL} AND w.model_version = ${EMBEDDING_MODEL_VERSION}
          AND ((w.status IN ('PENDING', 'PROCESSING') AND w.updated_at > now() - interval '30 minutes') OR (w.status = 'FAILED' AND w.available_at > now())))
      UNION ALL
      SELECT c.id::text AS id FROM "candidates" c
      WHERE ${label === 'candidate'} AND c.cv_url IS NOT NULL AND c.cv_hash IS NOT NULL AND c.cv_text IS NOT NULL
        AND (${afterId}::uuid IS NULL OR c.id > ${afterId}::uuid)
        AND NOT EXISTS (SELECT 1 FROM "candidate_embeddings" e WHERE e.candidate_id = c.id AND e.model = ${EMBEDDING_MODEL}
          AND e.model_version = ${EMBEDDING_MODEL_VERSION} AND e.content_hash = c.cv_hash)
        AND NOT EXISTS (SELECT 1 FROM "embedding_work" w WHERE w.entity_type = 'candidate' AND w.entity_id = c.id
          AND w.model = ${EMBEDDING_MODEL} AND w.model_version = ${EMBEDDING_MODEL_VERSION}
          AND ((w.status IN ('PENDING', 'PROCESSING') AND w.updated_at > now() - interval '30 minutes') OR (w.status = 'FAILED' AND w.available_at > now())))
      ORDER BY id LIMIT ${limit}`;
    if (!missing.length) break;
    for (const { id } of missing) {
      afterId = id;
      try { await index(id); }
      catch (error) {
        await recordEmbeddingFailure(label, id, error);
        // Never log provider payloads, source text, CV data, or vectors.
        console.error(`  ${label} indexing failed for ${id}; retry scheduled.`);
      }
      processed += 1;
    }
  }
  console.log(`${label}: processed ${processed}; limit ${batchSize}`);
}

async function main() {
  const host = databaseHost();
  if (!['127.0.0.1', 'localhost'].includes(host) && !confirmed) {
    console.error(`DATABASE_URL points at ${host || 'an unknown host'}, not this machine. Re-run with --yes to index it.`);
    process.exitCode = 1;
    return;
  }
  console.log(`Embedding batch on ${host}: model=${EMBEDDING_MODEL}@${EMBEDDING_MODEL_VERSION}; batch-size=${batchSize}${retryFailed ? '; retrying failures' : ''}`);
  await run('job', (id) => indexJob(id));
  await run('candidate', (id) => indexCandidate(id));
  const metrics = await prisma.$queryRaw<{ entity_type: string; status: string; count: number }[]>`
    SELECT entity_type, status::text, count(*)::int AS count FROM "embedding_work" GROUP BY entity_type, status ORDER BY entity_type, status`;
  console.log('Embedding work status counts:', JSON.stringify(metrics));
}

main().catch((error: unknown) => {
  console.error('Embedding backfill stopped:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
