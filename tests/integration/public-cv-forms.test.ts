// The shared checks behind the public "details + CV" forms (lib/public-forms/guard.ts) and the
// Job Matching submit that uses them (lib/matching/public-match.ts).
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/prisma';
import { uploadCv } from '@/lib/cv-storage';
import { submitPublicMatch } from '@/lib/matching/public-match';
import { checkPublicCvSubmission } from '@/lib/public-forms/guard';
import { applicationSchema } from '@/schemas/AdminSchemas';
import { notifications } from '../setup/integration-mocks';
import { applyForm, requestHeaders, resetDatabase } from './helpers';

const allowAll = async () => true;

describe('public CV form checks', () => {
  beforeEach(async () => {
    await resetDatabase();
    vi.mocked(uploadCv).mockClear();
  });
  afterAll(() => prisma.$disconnect());

  it('returns the parsed fields and the CV when everything is valid', async () => {
    const checked = await checkPublicCvSubmission(applyForm(' Ann@Example.com '), requestHeaders(), {
      schema: applicationSchema,
      allow: allowAll,
    });
    expect(checked).toMatchObject({ ok: true, fields: { email: 'ann@example.com', firstName: 'Applicant' } });
    expect(checked.ok && checked.file.name).toBe('cv.pdf');
  });

  it('collects field and CV problems into one invalid message', async () => {
    const form = applyForm('nope');
    form.delete('cv');
    const checked = await checkPublicCvSubmission(form, requestHeaders(), { schema: applicationSchema, allow: allowAll });
    expect(checked).toMatchObject({ ok: false, code: 'invalid' });
    expect(!checked.ok && checked.message).toContain('Enter a valid email address.');
    expect(!checked.ok && checked.message).toContain('Upload your CV.');
  });

  it('refuses when the limiter says no, after validating', async () => {
    const allow = vi.fn(async () => false);
    expect(await checkPublicCvSubmission(applyForm('nope'), requestHeaders(), { schema: applicationSchema, allow })).toMatchObject({
      code: 'invalid',
    });
    expect(allow).not.toHaveBeenCalled();
    expect(await checkPublicCvSubmission(applyForm('a@example.com'), requestHeaders(), { schema: applicationSchema, allow })).toMatchObject({
      ok: false,
      code: 'rate_limited',
    });
  });

  it('Job Matching still saves the person, queues the match and returns a polling token', async () => {
    const result = await submitPublicMatch(applyForm('match@example.com'), requestHeaders(), 'en');
    expect(result).toMatchObject({ ok: true, pending: true, matches: [] });
    expect(result.ok && result.requestToken).toMatch(/^[0-9a-f]{64}$/);
    const person = await prisma.candidate.findUniqueOrThrow({ where: { email: 'match@example.com' } });
    expect(await prisma.publicMatchRequest.count({ where: { candidateId: person.id } })).toBe(1);
    expect(notifications).toEqual([expect.objectContaining({ title: 'New talent pool sign-up' })]);
  });

  it('Job Matching still refuses bad input before uploading anything', async () => {
    expect(await submitPublicMatch(applyForm('nope'), requestHeaders(), 'en')).toMatchObject({ ok: false, code: 'invalid' });
    expect(uploadCv).not.toHaveBeenCalled();
    expect(await prisma.candidate.count()).toBe(0);
  });
});
