import 'server-only';
import { removeCv } from '@/lib/cv-storage';
import { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';

/** Receipt name for this app's handlers; shared with the immediate path in deliver-now.ts. */
export const CONSUMER = 'workbuckle-worker-v1';
const MAX_ATTEMPTS = 8;
const LEASE_MINUTES = 10;

export type OutboxMessage = {
  id: string;
  eventType: string;
  aggregateId: string;
  payload: Prisma.JsonValue;
  attempts: number;
};
export type OutboxHandler = (message: OutboxMessage) => Promise<void>;

type WorkerOptions = {
  batchSize?: number;
  handlers?: Record<string, OutboxHandler>;
  consumer?: string;
  maxAttempts?: number;
};

/**
 * Atomically leases due events. A dead worker's lease is reclaimable on restart.
 * Attempts are counted by startAttempt, not here, so an event that was only leased
 * in the same batch as one that killed the worker doesn't use up a retry.
 */
async function claim(batchSize: number): Promise<OutboxMessage[]> {
  return prisma.$queryRaw<OutboxMessage[]>`
    WITH next_events AS (
      SELECT id FROM "outbox_events"
      WHERE ((status IN ('PENDING', 'FAILED') AND available_at <= now())
        OR (status = 'PROCESSING' AND started_at < now() - (${LEASE_MINUTES} * interval '1 minute')))
      ORDER BY available_at, created_at
      FOR UPDATE SKIP LOCKED
      LIMIT ${batchSize}
    )
    UPDATE "outbox_events" e
    SET status = 'PROCESSING', started_at = now()
    FROM next_events n WHERE e.id = n.id
    RETURNING e.id::text AS id, e.event_type AS "eventType", e.aggregate_id::text AS "aggregateId",
      e.payload, e.attempts`;
}

/**
 * Counts an attempt before the handler runs and returns the new total. An event that
 * kills the process (e.g. a crafted CV that exhausts memory) never reaches the catch
 * below, so this count is what stops it from being retried forever.
 */
async function startAttempt(id: string): Promise<number> {
  const [row] = await prisma.$queryRaw<{ attempts: number }[]>`
    UPDATE "outbox_events" SET attempts = attempts + 1, started_at = now()
    WHERE id = ${id}::uuid AND status = 'PROCESSING'
    RETURNING attempts`;
  if (!row) throw new Error('Outbox event is no longer leased.');
  return row.attempts;
}

/** Processes one bounded batch; a successful event is recorded once per consumer. */
export async function processOutboxBatch(options: WorkerOptions = {}): Promise<{ claimed: number; processed: number; failed: number; dead: number }> {
  const batchSize = Math.min(50, Math.max(1, Math.trunc(options.batchSize ?? 10)));
  const consumer = options.consumer ?? CONSUMER;
  const handlers = options.handlers ?? await loadHandlers();
  const maxAttempts = Math.max(1, options.maxAttempts ?? MAX_ATTEMPTS);
  const messages = await claim(batchSize);
  let processed = 0;
  let failed = 0;
  let dead = 0;

  for (const message of messages) {
    const receipt = await prisma.outboxDelivery.findUnique({
      where: { eventId_consumer: { eventId: message.id, consumer } },
      select: { id: true },
    });
    if (receipt) {
      await complete(message.id);
      processed += 1;
      continue;
    }

    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let attempts = message.attempts;
    try {
      attempts = await startAttempt(message.id);
      // Only possible when earlier attempts died without being recorded as failures.
      if (attempts > maxAttempts) throw new Error('Retry limit reached.');
      const handler = handlers[message.eventType];
      if (!handler) throw new Error('Unsupported outbox event type.');
      heartbeat = setInterval(() => {
        void prisma.$executeRaw`UPDATE "outbox_events" SET started_at = now() WHERE id = ${message.id}::uuid AND status = 'PROCESSING'`;
      }, 60_000);
      heartbeat.unref?.();
      await handler({ ...message, attempts });
      await prisma.$transaction(async (tx) => {
        await tx.outboxDelivery.createMany({ data: [{ eventId: message.id, consumer }], skipDuplicates: true });
        await tx.outboxEvent.updateMany({
          where: { id: message.id, status: 'PROCESSING' },
          data: { status: 'COMPLETE', processedAt: new Date(), startedAt: null, lastError: null },
        });
      });
      processed += 1;
    } catch {
      const isDead = attempts >= maxAttempts;
      await prisma.$executeRaw`
        UPDATE "outbox_events"
        SET status = ${isDead ? 'DEAD' : 'FAILED'}::"OutboxEventStatus", started_at = NULL,
          last_error = ${isDead ? 'Retry limit reached' : 'Event processing failed'},
          available_at = CASE WHEN ${isDead} THEN available_at ELSE now() +
            LEAST(interval '1 day', interval '15 seconds' * power(2, LEAST(attempts - 1, 12))) END
        WHERE id = ${message.id}::uuid AND status = 'PROCESSING'`;
      if (isDead && message.eventType === 'public.match.process') {
        const { requestId, cvPath } = message.payload as { requestId?: unknown; cvPath?: unknown };
        // A CV sent only for matching is on no profile, so nothing else would ever delete it.
        if (typeof cvPath === 'string') await removeCv(cvPath);
        if (typeof requestId === 'string') {
          await prisma.publicMatchRequest.updateMany({ where: { id: requestId, status: 'pending' }, data: { status: 'failed' } });
        }
      }
      if (isDead && message.eventType === 'talent.search.embed') {
        const searchId = (message.payload as { searchId?: unknown }).searchId;
        if (typeof searchId === 'string') {
          await prisma.talentSearchRequest.updateMany({ where: { id: searchId, status: 'PENDING' }, data: { status: 'FAILED' } });
        }
      }
      if (isDead) dead += 1;
      else failed += 1;
      // Only identifiers and event types are logged; payloads can never leak to logs.
      console.error(`Outbox event ${message.id} (${message.eventType}) ${isDead ? 'moved to dead letter' : 'scheduled for retry'}.`);
    } finally {
      if (heartbeat) clearInterval(heartbeat);
    }
  }
  return { claimed: messages.length, processed, failed, dead };
}

async function complete(id: string): Promise<void> {
  await prisma.$executeRaw`UPDATE "outbox_events" SET status = 'COMPLETE', processed_at = now(), started_at = NULL WHERE id = ${id}::uuid`;
}

async function loadHandlers(): Promise<Record<string, OutboxHandler>> {
  const [{ indexCandidate, indexJob, recordEmbeddingFailure }, { processAiMatchingBatch }, email, notifications, publicMatching, outboxEmails, talentSearch] = await Promise.all([
    import('@/lib/matching/indexing'),
    import('@/lib/ai-matching/matching'),
    import('@/lib/admin/candidate-profile-email'),
    import('./notifications'),
    import('@/lib/matching/public-match'),
    import('./emails'),
    import('@/lib/talent-pool/match-talent'),
  ]);
  return {
    'candidate.cv.process': async (message) => {
      const payload = message.payload as { candidateId?: unknown };
      if (typeof payload.candidateId !== 'string' || payload.candidateId !== message.aggregateId) throw new Error('Invalid candidate event.');
      try { await indexCandidate(payload.candidateId); }
      catch (error) { await recordEmbeddingFailure('candidate', payload.candidateId, error); throw error; }
      await processAiMatchingBatch(5);
    },
    'job.index': async (message) => {
      const payload = message.payload as { jobId?: unknown };
      if (typeof payload.jobId !== 'string' || payload.jobId !== message.aggregateId) throw new Error('Invalid job event.');
      try { await indexJob(payload.jobId); }
      catch (error) { await recordEmbeddingFailure('job', payload.jobId, error); throw error; }
      await processAiMatchingBatch(5);
    },
    'ai.match.process': async () => { await processAiMatchingBatch(5); },
    'application.notify': notifications.applicationNotification,
    'contact.email.send': outboxEmails.sendWebsiteContactEmail,
    'talent.contact.email': outboxEmails.sendTalentContactEmail,
    'talent.search.embed': async (message) => {
      const payload = message.payload as { searchId?: unknown };
      if (typeof payload.searchId !== 'string' || payload.searchId !== message.aggregateId) throw new Error('Invalid talent search event.');
      await talentSearch.processTalentSearch(payload.searchId);
    },
    'public.match.process': async (message) => {
      const payload = message.payload as { requestId?: unknown; candidateId?: unknown; cvPath?: unknown };
      if (typeof payload.requestId !== 'string' || typeof payload.candidateId !== 'string') throw new Error('Invalid public match event.');
      await publicMatching.processPublicMatchRequest(
        payload.requestId,
        payload.candidateId,
        typeof payload.cvPath === 'string' ? payload.cvPath : undefined,
      );
      await processAiMatchingBatch(5);
    },
    'application.profile-email': async (message) => {
      const result = await email.sendCandidateProfileEmail(message.aggregateId, message.id);
      if (result.error) throw new Error('Profile email delivery failed.');
    },
  };
}

/** Queue an event from an application transaction. Prefer database triggers for domain writes. */
export async function enqueueOutboxEvent(
  tx: Prisma.TransactionClient,
  eventType: string,
  aggregateId: string,
  payload: Prisma.InputJsonValue,
): Promise<void> {
  await tx.outboxEvent.create({ data: { eventType, aggregateId, payload } });
}

/** Counts by status and age are safe operational metrics; no payload is returned. */
export async function getOutboxMetrics() {
  return prisma.$queryRaw<{ status: string; eventType: string; count: number; oldestAt: Date | null }[]>`
    SELECT status::text AS status, event_type AS "eventType", count(*)::int AS count,
      min(created_at) AS "oldestAt"
    FROM "outbox_events"
    WHERE status <> 'COMPLETE'
    GROUP BY status, event_type ORDER BY status, event_type`;
}
