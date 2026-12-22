// Job Matching for an email that is already on file: the visitor must not be able to tell, the
// saved profile stays as it is, and the CV sent for matching is deleted (lib/matching/public-match.ts).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeCv, uploadCv } from '@/lib/cv-storage';
import { sha256Hex } from '@/lib/hashes';
import { submitPublicMatch } from '@/lib/matching/public-match';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, EMBEDDING_MODEL_VERSION, toVectorLiteral } from '@/lib/matching/vector';
import { processOutboxBatch } from '@/lib/outbox/worker';
import { prisma } from '@/lib/prisma';
import { notifications } from '../setup/integration-mocks';
import { applyForm, createJob, createJobFixtures, requestHeaders, resetDatabase } from './helpers';

const cv = vi.hoisted(() => ({ read: vi.fn(), vector: [] as number[] }));
vi.mock('@/lib/matching/cv-text', () => ({ readStoredCv: cv.read }));
vi.mock('@/lib/matching/embed', () => ({ embedText: vi.fn(async () => cv.vector) }));
cv.vector = [1, ...new Array<number>(EMBEDDING_DIMENSIONS - 1).fill(0)];

const EMAIL = 'known@example.com';

async function savedPerson(status = 'open') {
  return prisma.candidate.create({
    data: { firstName: 'Saved', lastName: 'Person', phone: '+357 99 000000', email: EMAIL, status, cvUrl: 'private://old', cvPath: 'old/cv.pdf' },
  });
}

/** Leaves only matching events due, so a batch runs nothing else. */
const onlyMatching = () => prisma.outboxEvent.deleteMany({ where: { eventType: { not: 'public.match.process' } } });

const submit = (email = EMAIL) => submitPublicMatch(applyForm(email), requestHeaders(), 'en');

describe('Job Matching with an email already on file', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.mocked(uploadCv).mockClear();
    vi.mocked(removeCv).mockClear();
    cv.read.mockReset().mockResolvedValue({ fileHash: sha256Hex('new cv'), text: 'Chef' });
  });
  afterAll(() => prisma.$disconnect());

  it.each(['open', 'hired', 'inactive'])('answers exactly like a new visitor (%s profile)', async (status) => {
    const before = await savedPerson(status);
    const known = await submit();
    const unknown = await submit('new@example.com');
    const token = expect.stringMatching(/^[0-9a-f]{64}$/);
    expect(known).toEqual({ ok: true, pending: true, readable: true, matches: [], requestToken: token });
    expect(unknown).toEqual({ ok: true, pending: true, readable: true, matches: [], requestToken: token });
    expect(await prisma.candidate.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before);
    expect(notifications[0]).toMatchObject({ title: 'Job Matching: check the details' });
  });

  it('matches the CV just sent, then deletes it', async () => {
    const before = await savedPerson();
    const job = await createJob(await createJobFixtures(), 1, 'Chef');
    const vector = toVectorLiteral(cv.vector);
    const hash = sha256Hex('job');
    await prisma.$executeRaw`UPDATE "jobs" SET "embedding_hash" = ${hash} WHERE "id" = ${job.id}::uuid`;
    await prisma.$executeRaw`
      INSERT INTO "job_embeddings" ("id", "job_id", "model", "model_version", "embedding", "content_hash")
      VALUES (gen_random_uuid(), ${job.id}::uuid, ${EMBEDDING_MODEL}, ${EMBEDDING_MODEL_VERSION}, ${vector}::vector, ${hash})`;

    await submit();
    const { path } = await vi.mocked(uploadCv).mock.results[0].value;
    await onlyMatching();
    expect(await processOutboxBatch()).toMatchObject({ claimed: 1, processed: 1 });

    const request = await prisma.publicMatchRequest.findFirstOrThrow();
    expect(request).toMatchObject({ status: 'complete', result: { readable: true, matches: [{ id: job.id, match: 100 }] } });
    expect(cv.read).toHaveBeenCalledWith(path);
    expect(removeCv).toHaveBeenCalledWith(path);
    expect(await prisma.candidate.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before);
  });

  it('keeps the CV while a retry is due and deletes it when matching gives up', async () => {
    await savedPerson();
    cv.read.mockRejectedValue(new Error('unreadable'));
    await submit();
    const { path } = await vi.mocked(uploadCv).mock.results[0].value;
    await onlyMatching();
    expect(await processOutboxBatch()).toMatchObject({ failed: 1 });
    expect(removeCv).not.toHaveBeenCalled();

    await prisma.$executeRaw`UPDATE "outbox_events" SET available_at = now() - interval '1 second'`;
    expect(await processOutboxBatch({ maxAttempts: 2 })).toMatchObject({ dead: 1 });
    expect(removeCv).toHaveBeenCalledWith(path);
    expect(await prisma.publicMatchRequest.findFirstOrThrow()).toMatchObject({ status: 'failed' });
  });

  it('deletes the CV when a new person cannot be saved', async () => {
    // Passes validation, but PostgreSQL refuses a NUL character in text.
    const form = applyForm('new@example.com', 'Ma\u0000ria');
    await expect(submitPublicMatch(form, requestHeaders(), 'en')).rejects.toThrow();
    const { path } = await vi.mocked(uploadCv).mock.results[0].value;
    expect(removeCv).toHaveBeenCalledWith(path);
  });
});
