import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { submitPublicApplication } from '@/lib/jobs/submit-application';
import { deliverApplicationAlertNow } from '@/lib/outbox/deliver-now';
import { processOutboxBatch } from '@/lib/outbox/worker';
import { applyForm, createApplication, createCandidate, createJob, createJobFixtures, requestHeaders, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const alertEvent = (applicationId: string) =>
  prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'application.notify', aggregateId: applicationId } });

describe('immediate admin alert for a new application', () => {
  it('public apply shows the alert at once, and the cron run afterwards adds no second one', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1, 'Bartender');
    expect(await submitPublicApplication(job.id, applyForm('now@candidate.test', 'Nora'), requestHeaders())).toEqual({ ok: true });

    const app = await prisma.jobApplication.findFirstOrThrow({ where: { jobId: job.id } });
    const event = await alertEvent(app.id);
    expect(event).toMatchObject({ status: 'COMPLETE', attempts: 1 });
    expect(await prisma.outboxDelivery.count({ where: { eventId: event.id } })).toBe(1);
    const alerts = await prisma.adminNotification.findMany({ where: { link: `/admin/candidates/${app.id}` } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ id: event.id, title: 'New job application', message: 'Nora Public applied for Bartender.' });

    await processOutboxBatch({ handlers: {} });
    expect(await prisma.adminNotification.count({ where: { link: `/admin/candidates/${app.id}` } })).toBe(1);
  });

  it('leaves an event the worker already holds alone', async () => {
    const f = await createJobFixtures();
    const app = await createApplication((await createCandidate('Held')).id, (await createJob(f, 1)).id);
    const event = await alertEvent(app.id);
    await prisma.outboxEvent.update({ where: { id: event.id }, data: { status: 'PROCESSING', startedAt: new Date() } });

    await deliverApplicationAlertNow(app.id);
    expect(await alertEvent(app.id)).toMatchObject({ status: 'PROCESSING', attempts: 0 });
    expect(await prisma.adminNotification.count({ where: { link: `/admin/candidates/${app.id}` } })).toBe(0);
  });

  it('hands the event back to the cron when delivery fails', async () => {
    const f = await createJobFixtures();
    const app = await createApplication((await createCandidate('Retry')).id, (await createJob(f, 1)).id);
    const event = await alertEvent(app.id);
    await prisma.$executeRaw`ALTER TABLE "admin_notifications" ADD CONSTRAINT "test_block_inserts" CHECK (false) NOT VALID`;
    try {
      await deliverApplicationAlertNow(app.id);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "admin_notifications" DROP CONSTRAINT "test_block_inserts"`;
    }
    expect(await alertEvent(app.id)).toMatchObject({ id: event.id, status: 'PENDING', startedAt: null });

    await deliverApplicationAlertNow(app.id);
    expect(await alertEvent(app.id)).toMatchObject({ status: 'COMPLETE' });
    expect(await prisma.adminNotification.count({ where: { link: `/admin/candidates/${app.id}` } })).toBe(1);
  });
});
