import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { GET } from '@/app/api/cron/outbox/route';
import { createApplication, createCandidate, createJob, createJobFixtures, resetDatabase } from './helpers';

const SECRET = 'test-cron-secret-0123456789';

function cronRequest(authorization?: string): NextRequest {
  return new NextRequest('http://localhost/api/cron/outbox', authorization ? { headers: { authorization } } : undefined);
}

beforeEach(async () => {
  await resetDatabase();
  process.env.CRON_SECRET = SECRET;
});
afterEach(() => { delete process.env.CRON_SECRET; });
afterAll(() => prisma.$disconnect());

describe('outbox cron route', () => {
  it('answers 404 without the right secret, or when no secret is configured', async () => {
    expect((await GET(cronRequest())).status).toBe(404);
    expect((await GET(cronRequest('Bearer wrong'))).status).toBe(404);
    delete process.env.CRON_SECRET;
    expect((await GET(cronRequest(`Bearer ${SECRET}`))).status).toBe(404);
  });

  it('delivers the admin alert for a new application', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1);
    const app = await createApplication((await createCandidate('Cron')).id, job.id);
    expect(await prisma.outboxEvent.count({ where: { eventType: 'application.notify', aggregateId: app.id } })).toBe(1);

    const response = await GET(cronRequest(`Bearer ${SECRET}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ batches: expect.any(Number), processed: expect.any(Number) });
    expect(await prisma.outboxEvent.findFirstOrThrow({ where: { eventType: 'application.notify', aggregateId: app.id } }))
      .toMatchObject({ status: 'COMPLETE' });
    expect(await prisma.adminNotification.count({ where: { link: `/admin/candidates/${app.id}` } })).toBe(1);
  });
});
