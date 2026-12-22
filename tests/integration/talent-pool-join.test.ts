// "Join the Talent Pool" (/tools/join-talent-pool): lib/talent-pool/join.ts end to end against
// the test database, with CV storage, notifications and the cache mocked (tests/setup/integration-mocks.ts).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { removeCv, uploadCv } from '@/lib/cv-storage';
import { listTalentPoolPositions, submitTalentPoolJoin } from '@/lib/talent-pool/join';
import { notifications } from '../setup/integration-mocks';
import { applyForm, requestHeaders, resetDatabase } from './helpers';

function joinForm(email: string, extra: Record<string, string> = {}) {
  const form = applyForm(email, 'Maria');
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return form;
}

describe('talent pool sign-up', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.mocked(uploadCv).mockClear();
  });
  afterAll(() => prisma.$disconnect());

  it('saves a new person with their CV and chosen position, queues CV processing and alerts the admin', async () => {
    const waiter = await prisma.position.create({ data: { name: 'Waiter', slug: 'waiter' } });
    const form = joinForm(' Maria@Example.com ', { linkedin: 'https://linkedin.com/in/maria', positionId: waiter.id });

    expect(await submitTalentPoolJoin(form, requestHeaders())).toEqual({ ok: true });

    const person = await prisma.candidate.findUniqueOrThrow({
      where: { email: 'maria@example.com' },
      include: { positions: true },
    });
    expect(person).toMatchObject({ firstName: 'Maria', lastName: 'Public', status: 'open', linkedin: 'https://linkedin.com/in/maria' });
    expect(person.cvPath).toMatch(/^test\//);
    expect(person.positions.map((p) => p.positionId)).toEqual([waiter.id]);
    // Database trigger queues indexing and the anonymised profile.
    expect(await prisma.outboxEvent.count({ where: { eventType: 'candidate.cv.process', aggregateId: person.id } })).toBe(1);
    expect(notifications).toEqual([expect.objectContaining({ title: 'New talent pool sign-up' })]);
  });

  it('saves without a position when none is chosen or the id is unknown', async () => {
    expect(await submitTalentPoolJoin(joinForm('a@example.com', { positionId: '' }), requestHeaders())).toEqual({ ok: true });
    expect(await submitTalentPoolJoin(joinForm('b@example.com', { positionId: randomUUID() }), requestHeaders())).toEqual({ ok: true });
    expect(await prisma.candidate.count()).toBe(2);
    expect(await prisma.candidatePosition.count()).toBe(0);
  });

  it('never overwrites a profile already behind the email, answers ok and tells the admin', async () => {
    await prisma.candidate.create({
      data: { firstName: 'Old', lastName: 'Name', phone: '+357 99 000000', email: 'maria@example.com', cvUrl: 'x', cvPath: 'old/cv.pdf' },
    });

    expect(await submitTalentPoolJoin(joinForm('maria@example.com'), requestHeaders())).toEqual({ ok: true });

    const person = await prisma.candidate.findUniqueOrThrow({ where: { email: 'maria@example.com' } });
    expect(person).toMatchObject({ firstName: 'Old', cvPath: 'old/cv.pdf' });
    expect(uploadCv).not.toHaveBeenCalled();
    expect(notifications).toEqual([expect.objectContaining({ title: 'Talent pool: returning sign-up' })]);
  });

  it('removes the uploaded CV when the person cannot be saved', async () => {
    vi.mocked(removeCv).mockClear();
    // Passes validation, but PostgreSQL refuses a NUL character in text.
    const form = joinForm('f@example.com', { firstName: 'Ma\u0000ria' });
    await expect(submitTalentPoolJoin(form, requestHeaders())).rejects.toThrow();
    expect(removeCv).toHaveBeenCalledWith(expect.stringMatching(/^test\//));
  });

  it('refuses bad details, a missing CV and a wrong file type without saving', async () => {
    const badEmail = await submitTalentPoolJoin(joinForm('not-an-email'), requestHeaders());
    const noCv = joinForm('c@example.com');
    noCv.delete('cv');
    const wrongType = joinForm('d@example.com');
    wrongType.set('cv', new File(['hello'], 'cv.txt', { type: 'text/plain' }));
    const badPosition = joinForm('e@example.com', { positionId: 'waiter' });

    for (const result of [
      badEmail,
      await submitTalentPoolJoin(noCv, requestHeaders()),
      await submitTalentPoolJoin(wrongType, requestHeaders()),
      await submitTalentPoolJoin(badPosition, requestHeaders()),
    ]) {
      expect(result).toMatchObject({ ok: false, code: 'invalid' });
    }
    expect(await prisma.candidate.count()).toBe(0);
    expect(uploadCv).not.toHaveBeenCalled();
  });

  it('rate limits one network after 10 attempts', async () => {
    const headers = requestHeaders();
    for (let i = 0; i < 10; i++) {
      expect(await submitTalentPoolJoin(joinForm(`p${i}@example.com`), headers)).toEqual({ ok: true });
    }
    expect(await submitTalentPoolJoin(joinForm('p10@example.com'), headers)).toMatchObject({ ok: false, code: 'rate_limited' });
    expect(await prisma.candidate.count()).toBe(10);
  });

  it('lists positions by name for the form', async () => {
    await prisma.position.createMany({ data: [{ name: 'Waiter', slug: 'waiter' }, { name: 'Chef', slug: 'chef' }] });
    expect((await listTalentPoolPositions()).map((p) => p.name)).toEqual(['Chef', 'Waiter']);
  });
});
