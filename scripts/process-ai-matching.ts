import 'dotenv/config';
import { prisma } from '@/lib/prisma';
import { enqueueInitialAiMatchingJobs, processAiMatchingBatch } from '@/lib/ai-matching/matching';

const confirmed = process.argv.includes('--yes');
const batchArg = process.argv.find((arg) => arg.startsWith('--batch-size='));
const batchSize = Math.min(25, Math.max(1, Number(batchArg?.split('=')[1] ?? 5) || 5));

function databaseHost(): string {
  try { return new URL(process.env.DATABASE_URL ?? '').hostname; } catch { return ''; }
}

async function main() {
  const host = databaseHost();
  if (!['127.0.0.1', 'localhost'].includes(host) && !confirmed) {
    console.error(`DATABASE_URL points at ${host || 'an unknown host'}. Re-run with --yes to process matching work there.`);
    process.exitCode = 1;
    return;
  }
  const queued = await enqueueInitialAiMatchingJobs(batchSize * 20);
  const result = await processAiMatchingBatch(batchSize);
  const [statuses] = await prisma.$queryRaw<{ pending: number; processing: number; failed: number; complete: number }[]>`
    SELECT count(*) FILTER (WHERE status = 'PENDING')::int AS pending,
      count(*) FILTER (WHERE status = 'PROCESSING')::int AS processing,
      count(*) FILTER (WHERE status = 'FAILED')::int AS failed,
      count(*) FILTER (WHERE status = 'COMPLETE')::int AS complete
    FROM "ai_matching_work"`;
  console.log(JSON.stringify({ queued, ...result, statuses }));
}

main().catch(() => {
  console.error('AI matching worker stopped. Check database and worker logs; queued jobs remain retryable.');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
