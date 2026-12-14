// Structured salary end to end: the CHECKs from 20261214170000, the admin
// actions, public filtering and display, and the backfill's apply/verify steps.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@/lib/generated/prisma/client';
import { createJob as createJobAction, updateJob } from '@/lib/admin/actions/jobs';
import { EMPTY_JOBS_PARAMS, parseJobsParams } from '@/lib/jobs/jobs-params';
import { getPublishedJob, listPublishedJobsPage } from '@/lib/jobs/public-jobs';
import type { BackfillRow } from '@/lib/jobs/salary-backfill';
import {
  applySalaryBackfill,
  jobsWithoutStructuredSalary,
  legacyRemovalBlockers,
  salaryBackfillStatus,
} from '@/lib/jobs/salary-backfill-queries';
import { RedirectSignal } from '../setup/integration-mocks';
import { createJob, createJobFixtures, resetDatabase } from './helpers';

type Fixtures = Awaited<ReturnType<typeof createJobFixtures>>;

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

/** A published job with this structured salary ('' text unless given). */
async function jobWith(f: Fixtures, data: Prisma.JobUpdateInput & { salary?: string }, title?: string) {
  const job = await createJob(f, 1, title);
  return prisma.job.update({ where: { id: job.id }, data: { salary: '', ...data } });
}

function form(f: Fixtures, values: Record<string, string>) {
  const data = new FormData();
  const all: Record<string, string> = {
    title: 'Chef', salary: '', experience: '2 years', totalPositions: '1',
    clientId: f.client.id, cityId: f.city.id, jobTypeId: f.jobType.id, jobCategoryId: f.category.id,
    positionId: f.position.id, campaignId: '', description: '<p>d</p>', responsibilities: '<p>r</p>',
    requirements: '<p>q</p>', benefits: '<p>b</p>', status: 'published',
    salaryMin: '', salaryMax: '', salaryCurrency: 'EUR', salaryPeriod: '',
    ...values,
  };
  for (const [k, v] of Object.entries(all)) data.set(k, v);
  return data;
}

async function run<T>(action: () => Promise<T>): Promise<T | 'redirected'> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof RedirectSignal) return 'redirected';
    throw error;
  }
}

describe('database CHECKs', () => {
  it.each([
    ['a negotiable salary with an amount', { salaryMin: 1400, salaryCurrency: 'EUR', salaryPeriod: 'negotiable' }, 'jobs_salary_negotiable_check'],
    ['a paid period without an amount', { salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'jobs_salary_shape_check'],
    ['a currency without a period', { salaryCurrency: 'EUR' }, 'jobs_salary_shape_check'],
    ['the old spelling "monthly"', { salaryMin: 1, salaryCurrency: 'EUR', salaryPeriod: 'monthly' }, 'jobs_salary_period_check'],
  ] as const)('refuses %s', async (_label, data, constraint) => {
    await expect(jobWith(await createJobFixtures(), data)).rejects.toThrow(constraint);
  });

  it('accepts negotiable, with or without a currency, and the NUMERIC(12,2) maximum', async () => {
    const f = await createJobFixtures();
    await expect(jobWith(f, { salaryPeriod: 'negotiable' })).resolves.toBeTruthy();
    await expect(jobWith(f, { salaryPeriod: 'negotiable', salaryCurrency: 'EUR' })).resolves.toBeTruthy();
    const max = await jobWith(f, { salaryMax: '9999999999.99', salaryCurrency: 'EUR', salaryPeriod: 'year' });
    expect(max.salaryMax?.toString()).toBe('9999999999.99');
  });
});

describe('admin actions', () => {
  it('a new job needs a structured salary; the text may stay blank', async () => {
    const f = await createJobFixtures();
    const refused = await run(() => createJobAction({}, form(f, { salary: '€1,500 / month' })));
    expect(refused !== 'redirected' && refused.errors?.salaryPeriod?.[0]).toMatch(/Choose how the salary is paid/);

    expect(await run(() => createJobAction({}, form(f, { salaryMin: '1500', salaryMax: '1800', salaryPeriod: 'month' })))).toBe('redirected');
    const job = await prisma.job.findFirstOrThrow({ where: { title: 'Chef' } });
    expect([job.salary, job.salaryMin?.toString(), job.salaryMax?.toString(), job.salaryCurrency, job.salaryPeriod]).toEqual([
      '', '1500', '1800', 'EUR', 'month',
    ]);
  });

  it('an existing text-only job can still be edited without converting it', async () => {
    const f = await createJobFixtures();
    const legacy = await createJob(f, 1);
    expect(await run(() => updateJob(legacy.id, {}, form(f, { title: 'Renamed', salary: '€1,200' })))).toBe('redirected');
    const row = await prisma.job.findUniqueOrThrow({ where: { id: legacy.id } });
    expect([row.title, row.salary, row.salaryPeriod, row.salaryCurrency]).toEqual(['Renamed', '€1,200', null, null]);
  });

  it('a negotiable salary drops the currency the form posts', async () => {
    const f = await createJobFixtures();
    expect(await run(() => createJobAction({}, form(f, { salaryPeriod: 'negotiable' })))).toBe('redirected');
    const job = await prisma.job.findFirstOrThrow({ where: { title: 'Chef' } });
    expect([job.salaryPeriod, job.salaryCurrency, job.salaryMin]).toEqual(['negotiable', null, null]);
  });
});

describe('public display and API shape', () => {
  it('shows legacy text as written, else the structured salary per language', async () => {
    const f = await createJobFixtures();
    const legacy = await createJob(f, 1, 'Legacy');
    const structured = await jobWith(f, { salaryMin: 1400, salaryMax: 1650, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'New');

    const en = await getPublishedJob(structured.id, 'en');
    expect(en?.salary).toBe('€1,400 – €1,650 / month');
    expect(en?.salaryRange).toEqual({ min: 1400, max: 1650, currency: 'EUR', period: 'month' });
    expect((await getPublishedJob(structured.id, 'el'))?.salary).toBe('1.400 € – 1.650 € / μήνα');

    const old = await getPublishedJob(legacy.id, 'el');
    expect([old?.salary, old?.salaryRange]).toEqual(['€1,200', null]);
  });
});

describe('public pay filters', () => {
  it('match by period, minimum pay and currency, leaving out text-only jobs', async () => {
    const f = await createJobFixtures();
    await createJob(f, 1, 'Text only');
    await jobWith(f, { salaryMin: 1200, salaryMax: 1400, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'Low');
    await jobWith(f, { salaryMin: 1600, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'From 1600');
    await jobWith(f, { salaryMax: 1500, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'Up to 1500');
    await jobWith(f, { salaryMin: 2000, salaryMax: 2500, salaryCurrency: 'GBP', salaryPeriod: 'month' }, 'GBP');
    await jobWith(f, { salaryMin: 14, salaryMax: 17, salaryCurrency: 'EUR', salaryPeriod: 'hour' }, 'Hourly');
    await jobWith(f, { salaryPeriod: 'negotiable' }, 'Negotiable');

    const titles = async (query: Record<string, string>) =>
      (await listPublishedJobsPage(parseJobsParams(query), 'en', 50)).rows.map((r) => r.title).sort();

    expect(await titles({})).toHaveLength(7);
    expect(await titles({ period: 'month' })).toEqual(['From 1600', 'GBP', 'Low', 'Up to 1500']);
    // EUR by default; the maximum counts, or the minimum when there is no maximum.
    expect(await titles({ period: 'month', min_pay: '1400' })).toEqual(['From 1600', 'Low', 'Up to 1500']);
    expect(await titles({ period: 'month', min_pay: '1500' })).toEqual(['From 1600', 'Up to 1500']);
    expect(await titles({ period: 'month', min_pay: '1500', currency: 'GBP' })).toEqual(['GBP']);
    expect(await titles({ period: 'hour', min_pay: '15' })).toEqual(['Hourly']);
    expect(await titles({ period: 'negotiable' })).toEqual(['Negotiable']);
    // A minimum without a period is ignored rather than comparing hours with months.
    expect(await titles({ min_pay: '1500' })).toHaveLength(7);
  });

  it('combine with the text search', async () => {
    const f = await createJobFixtures();
    await jobWith(f, { salaryMin: 1600, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'Head Chef');
    await jobWith(f, { salaryMin: 1600, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'Waiter');
    await jobWith(f, { salaryMin: 900, salaryCurrency: 'EUR', salaryPeriod: 'month' }, 'Sous Chef');
    const page = await listPublishedJobsPage({ ...EMPTY_JOBS_PARAMS, search: 'chef', period: 'month', minPay: 1000 }, 'en');
    expect(page.rows.map((r) => r.title)).toEqual(['Head Chef']);
    expect(page.total).toBe(1);
  });
});

describe('backfill', () => {
  const reviewed = (jobId: string, salaryText: string, s: Partial<BackfillRow> = {}): BackfillRow => ({
    jobId, salaryText, line: 2, salaryMin: '1200', salaryMax: null, salaryCurrency: 'EUR', salaryPeriod: 'month', ...s,
  });

  it('dry run writes nothing; commit writes and keeps the text', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1);
    expect((await jobsWithoutStructuredSalary(null, 10)).map((j) => j.id)).toEqual([job.id]);

    expect(await applySalaryBackfill([reviewed(job.id, '€1,200')], false)).toEqual([{ line: 2, jobId: job.id, outcome: 'would_apply' }]);
    expect((await prisma.job.findUniqueOrThrow({ where: { id: job.id } })).salaryPeriod).toBeNull();

    expect(await applySalaryBackfill([reviewed(job.id, '€1,200')], true)).toEqual([{ line: 2, jobId: job.id, outcome: 'applied' }]);
    const row = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect([row.salary, row.salaryMin?.toString(), row.salaryPeriod]).toEqual(['€1,200', '1200', 'month']);
    expect(await jobsWithoutStructuredSalary(null, 10)).toEqual([]);
  });

  it('skips jobs edited since the export, already structured or deleted', async () => {
    const f = await createJobFixtures();
    const edited = await createJob(f, 1);
    const done = await jobWith(f, { salary: '€1,200', salaryPeriod: 'negotiable' });
    const missing = crypto.randomUUID();
    const results = await applySalaryBackfill(
      [reviewed(edited.id, '€1,100'), reviewed(done.id, '€1,200'), reviewed(missing, 'x')],
      true
    );
    expect(results.map((r) => r.outcome)).toEqual(['text_changed', 'already_structured', 'missing']);
    expect((await prisma.job.findUniqueOrThrow({ where: { id: done.id } })).salaryPeriod).toBe('negotiable');
  });

  it('rolls the whole file back when a row breaks a CHECK', async () => {
    const f = await createJobFixtures();
    const [a, b] = [await createJob(f, 1), await createJob(f, 1)];
    // Bypasses the schema on purpose: a negotiable row with an amount.
    const bad = reviewed(b.id, '€1,200', { salaryPeriod: 'negotiable' });
    await expect(applySalaryBackfill([reviewed(a.id, '€1,200'), bad], true)).rejects.toThrow('jobs_salary_negotiable_check');
    expect(await prisma.job.count({ where: { salaryPeriod: { not: null } } })).toBe(0);
  });

  it('verify blocks removing jobs.salary until every job is structured and its text blank', async () => {
    const f = await createJobFixtures();
    const job = await createJob(f, 1);
    let status = await salaryBackfillStatus();
    expect([status.total, status.textOnly, status.textOnlySample]).toEqual([1, 1, [job.id]]);
    expect(status.constraints.every((c) => c.validated)).toBe(true);
    expect(legacyRemovalBlockers(status)).toEqual(['1 job(s) have no structured salary.']);

    await prisma.job.update({ where: { id: job.id }, data: { salaryMin: 1200, salaryCurrency: 'EUR', salaryPeriod: 'month' } });
    status = await salaryBackfillStatus();
    expect(legacyRemovalBlockers(status)).toEqual([expect.stringMatching(/still show their salary text/)]);

    await prisma.job.update({ where: { id: job.id }, data: { salary: '' } });
    expect(legacyRemovalBlockers(await salaryBackfillStatus())).toEqual([]);
  });
});
