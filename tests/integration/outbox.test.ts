import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { processOutboxBatch, type OutboxHandler } from '@/lib/outbox/worker';
import { enqueueOutboxEvent } from '@/lib/outbox/worker';
import { resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

async function event() {
  const aggregateId = randomUUID();
  return prisma.outboxEvent.create({ data: { eventType: 'test.success', aggregateId, payload: { aggregateId } } });
}

describe('transactional outbox worker', () => {
  it('rolls an event back with the surrounding domain transaction', async () => {
    const aggregateId = randomUUID();
    await expect(prisma.$transaction(async (tx) => {
      await enqueueOutboxEvent(tx, 'test.success', aggregateId, { aggregateId });
      throw new Error('rollback');
    })).rejects.toThrow('rollback');
    expect(await prisma.outboxEvent.count({ where: { aggregateId } })).toBe(0);
  });

  it('processes a successful event once and records its consumer receipt', async () => {
    const message = await event();
    const handler = vi.fn<OutboxHandler>(async () => undefined);
    const handlers = { 'test.success': handler };
    expect(await processOutboxBatch({ handlers, consumer: 'test-consumer' })).toMatchObject({ claimed: 1, processed: 1, failed: 0 });
    expect(await processOutboxBatch({ handlers, consumer: 'test-consumer' })).toMatchObject({ claimed: 0, processed: 0 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(await prisma.outboxDelivery.count({ where: { eventId: message.id, consumer: 'test-consumer' } })).toBe(1);
    expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: 'COMPLETE', attempts: 1 });
  });

  it('reclaims a worker-crashed lease after the timeout', async () => {
    const message = await event();
    await prisma.$executeRaw`UPDATE "outbox_events" SET status = 'PROCESSING', started_at = now() - interval '11 minutes', attempts = 1 WHERE id = ${message.id}::uuid`;
    const handler = vi.fn<OutboxHandler>(async () => undefined);
    await expect(processOutboxBatch({ handlers: { 'test.success': handler } })).resolves.toMatchObject({ processed: 1 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: 'COMPLETE', attempts: 2 });
  });

  it('gives up on an event that keeps killing the worker, without running it again', async () => {
    const message = await event();
    await prisma.$executeRaw`UPDATE "outbox_events" SET status = 'PROCESSING', started_at = now() - interval '11 minutes', attempts = 8 WHERE id = ${message.id}::uuid`;
    const handler = vi.fn<OutboxHandler>(async () => undefined);
    expect(await processOutboxBatch({ handlers: { 'test.success': handler } })).toMatchObject({ claimed: 1, dead: 1 });
    expect(handler).not.toHaveBeenCalled();
    expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: 'DEAD' });
  });

  it('counts an attempt only when an event starts, not while it waits in a batch', async () => {
    const ids = [(await event()).id, (await event()).id];
    const waiting: number[] = [];
    const handler = vi.fn<OutboxHandler>(async ({ id }) => {
      if (waiting.length) return;
      const other = ids.find((candidate) => candidate !== id);
      waiting.push((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: other } })).attempts);
    });
    expect(await processOutboxBatch({ handlers: { 'test.success': handler } })).toMatchObject({ claimed: 2, processed: 2 });
    expect(waiting).toEqual([0]);
    expect(await prisma.outboxEvent.count({ where: { status: 'COMPLETE', attempts: 1 } })).toBe(2);
  });

  it('backs off after failure and retries successfully', async () => {
    const message = await event();
    const handler = vi.fn<OutboxHandler>()
      .mockRejectedValueOnce(new Error('private CV text must not be logged'))
      .mockResolvedValueOnce(undefined);
    const handlers = { 'test.success': handler };
    expect(await processOutboxBatch({ handlers })).toMatchObject({ failed: 1, dead: 0 });
    expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: 'FAILED', attempts: 1 });
    // In the past: available_at is TIMESTAMPTZ(3), so now() can round up past the next claim's now().
    await prisma.$executeRaw`UPDATE "outbox_events" SET available_at = now() - interval '1 second' WHERE id = ${message.id}::uuid`;
    expect(await processOutboxBatch({ handlers })).toMatchObject({ processed: 1, failed: 0 });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('moves an event to dead letter after the retry limit', async () => {
    const message = await event();
    const handler = vi.fn<OutboxHandler>().mockRejectedValue(new Error('failure'));
    const result = await processOutboxBatch({ handlers: { 'test.success': handler }, maxAttempts: 1 });
    expect(result).toMatchObject({ dead: 1, failed: 0 });
    expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: 'DEAD', attempts: 1 });
  });
});
