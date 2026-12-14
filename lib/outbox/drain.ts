import 'server-only';
import { processAiMatchingBatch } from '@/lib/ai-matching/matching';
import { processOutboxBatch } from '@/lib/outbox/worker';

export type DrainTotals = { batches: number; claimed: number; processed: number; failed: number; dead: number; matched: number };

/**
 * Works through the outbox and the AI matching queue in small batches until both are
 * empty or `budgetMs` has passed. Used by the scheduled cron route on hosts without a
 * long-running process (Vercel). Small batches keep each step well inside the function
 * timeout; work cut off mid-batch keeps its lease and is reclaimed by a later run.
 */
export async function drainBackgroundWork(budgetMs: number, batchSize = 3): Promise<DrainTotals> {
  const started = Date.now();
  const totals: DrainTotals = { batches: 0, claimed: 0, processed: 0, failed: 0, dead: 0, matched: 0 };
  while (Date.now() - started < budgetMs) {
    const outbox = await processOutboxBatch({ batchSize });
    const matching = await processAiMatchingBatch(batchSize);
    totals.batches += 1;
    totals.claimed += outbox.claimed;
    totals.processed += outbox.processed;
    totals.failed += outbox.failed + matching.failed;
    totals.dead += outbox.dead;
    totals.matched += matching.processed;
    if (!outbox.claimed && !matching.processed) break;
  }
  return totals;
}
