import 'server-only';
import { prisma } from '@/lib/prisma';
import { applicationNotification } from './notifications';
import { CONSUMER, type OutboxMessage } from './worker';

/**
 * Delivers the admin alert for a just-saved application at once, instead of waiting for
 * the next cron run (up to a minute). The outbox event (from the job_applications insert
 * trigger) stays the source of truth:
 * - it is taken only while still PENDING, with SKIP LOCKED, so this never runs alongside
 *   the worker on the same event;
 * - the alert's row id is the event id, so a retry can never show it twice;
 * - on any failure the event goes back to PENDING and the cron delivers it as before.
 * Never throws: a missed alert must not fail the application.
 */
export async function deliverApplicationAlertNow(applicationId: string): Promise<void> {
  let claimedId: string | null = null;
  try {
    const [message] = await prisma.$queryRaw<OutboxMessage[]>`
      UPDATE "outbox_events" SET status = 'PROCESSING', started_at = now(), attempts = attempts + 1
      WHERE id = (
        SELECT id FROM "outbox_events"
        WHERE event_type = 'application.notify' AND aggregate_id = ${applicationId} AND status = 'PENDING'
        ORDER BY created_at LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id::text AS id, event_type AS "eventType", aggregate_id AS "aggregateId", payload, attempts`;
    if (!message) return;
    claimedId = message.id;

    await applicationNotification(message);
    await prisma.$transaction(async (tx) => {
      await tx.outboxDelivery.createMany({ data: [{ eventId: message.id, consumer: CONSUMER }], skipDuplicates: true });
      await tx.outboxEvent.updateMany({
        where: { id: message.id, status: 'PROCESSING' },
        data: { status: 'COMPLETE', processedAt: new Date(), startedAt: null, lastError: null },
      });
    });
  } catch {
    console.error('Immediate application alert failed; the outbox cron will deliver it.');
    if (claimedId) {
      await prisma.outboxEvent
        .updateMany({ where: { id: claimedId, status: 'PROCESSING' }, data: { status: 'PENDING', startedAt: null } })
        .catch(() => {});
    }
  }
}
