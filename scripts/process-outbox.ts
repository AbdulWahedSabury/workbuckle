import 'dotenv/config';
import { prisma } from '@/lib/prisma';
import { processAiMatchingBatch } from '@/lib/ai-matching/matching';
import { getOutboxMetrics, processOutboxBatch } from '@/lib/outbox/worker';

const confirmed = process.argv.includes('--yes');
const once = process.argv.includes('--once');
const batchArg = process.argv.find((arg) => arg.startsWith('--batch-size='));
const batchSize = Math.min(50, Math.max(1, Number(batchArg?.split('=')[1] ?? 10) || 10));
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function databaseHost(): string {
  try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; }
}

async function main() {
  const host = databaseHost();
  if (!['127.0.0.1', 'localhost'].includes(host) && !confirmed) {
    console.error(`DATABASE_URL points at ${host || 'an unknown host'}. Re-run with --yes to process production work.`);
    process.exitCode = 1;
    return;
  }
  let stopping = false;
  process.once('SIGINT', () => { stopping = true; });
  process.once('SIGTERM', () => { stopping = true; });
  do {
    const outbox = await processOutboxBatch({ batchSize });
    const matching = await processAiMatchingBatch(Math.min(25, batchSize));
    const [outboxBacklog, embeddingBacklog, matchingBacklog] = await Promise.all([
      getOutboxMetrics(),
      prisma.$queryRaw<{ entityType: string; status: string; count: number }[]>`
        SELECT entity_type AS "entityType", status::text AS status, count(*)::int AS count
        FROM "embedding_work" WHERE status <> 'COMPLETE' GROUP BY entity_type, status ORDER BY entity_type, status`,
      prisma.$queryRaw<{ entityType: string; status: string; count: number }[]>`
        SELECT entity_type AS "entityType", status::text AS status, count(*)::int AS count
        FROM "ai_matching_work" WHERE status <> 'COMPLETE' GROUP BY entity_type, status ORDER BY entity_type, status`,
    ]);
    console.log(JSON.stringify({ at: new Date().toISOString(), outbox, matching, backlog: { outbox: outboxBacklog, embeddings: embeddingBacklog, matching: matchingBacklog } }));
    if (once || stopping) break;
    if (!outbox.claimed && !matching.processed) await delay(2000);
  } while (!stopping);
}

main().catch(() => {
  console.error('Outbox worker stopped. Events remain durable and can be retried after restart.');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
