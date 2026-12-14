// Structured salary: form validation (ranges, currency, period), display text,
// the public pay filter params and the backfill's suggestion and CSV handling.
import { describe, expect, it } from 'vitest';
import el from '@/lang/el.json';
import en from '@/lang/en.json';
import { parseJobsParams, writeJobsParams } from '@/lib/jobs/jobs-params';
import { formatSalary, salaryDisplay, toPublicSalary, type PublicSalary } from '@/lib/jobs/salary';
import { BACKFILL_COLUMNS, parseBackfillCsv, parseCsv, suggestSalary, toCsv } from '@/lib/jobs/salary-backfill';
import { jobSchema, newJobSchema, structuredSalarySchema } from '@/schemas/AdminSchemas';

const job = {
  title: 'Waiter',
  salary: '',
  experience: '1 year',
  totalPositions: '1',
  clientId: crypto.randomUUID(),
  cityId: crypto.randomUUID(),
  jobTypeId: crypto.randomUUID(),
  jobCategoryId: crypto.randomUUID(),
  positionId: crypto.randomUUID(),
  description: '<p>x</p>',
  responsibilities: '<p>x</p>',
  requirements: '<p>x</p>',
  benefits: '<p>x</p>',
  status: 'draft',
};

const salary = (s: Record<string, string>) => ({ ...job, salaryMin: '', salaryMax: '', salaryCurrency: '', salaryPeriod: '', ...s });

/** Field → first error message, or {} when valid. */
function errorsOf(schema: typeof jobSchema | typeof newJobSchema, input: Record<string, string>) {
  const result = schema.safeParse(input);
  return result.success ? {} : Object.fromEntries(Object.entries(result.error.flatten().fieldErrors).map(([k, v]) => [k, v?.[0]]));
}

describe('salary ranges', () => {
  it('accepts a range, a minimum only, a maximum only and a fixed amount', () => {
    for (const [min, max] of [['1400', '1650'], ['1400', ''], ['', '1650'], ['1500', '1500'], ['12.5', '13.75']]) {
      expect(errorsOf(jobSchema, salary({ salaryMin: min, salaryMax: max, salaryCurrency: 'EUR', salaryPeriod: 'month' })), `${min}-${max}`).toEqual({});
    }
  });

  it('refuses a minimum above the maximum', () => {
    expect(errorsOf(jobSchema, salary({ salaryMin: '2000', salaryMax: '1500', salaryCurrency: 'EUR', salaryPeriod: 'month' }))).toEqual({
      salaryMax: 'The maximum can’t be lower than the minimum.',
    });
  });

  it('compares amounts as numbers, not text', () => {
    expect(errorsOf(jobSchema, salary({ salaryMin: '900', salaryMax: '1200', salaryCurrency: 'EUR', salaryPeriod: 'month' }))).toEqual({});
  });

  it.each(['-1', '1,400', '1.400', '12.345', 'abc', '12345678901', '1e3'])('refuses the amount %s', (amount) => {
    expect(errorsOf(jobSchema, salary({ salaryMin: amount, salaryCurrency: 'EUR', salaryPeriod: 'month' })).salaryMin).toMatch(/Enter an amount/);
  });

  it('accepts the largest amount NUMERIC(12,2) holds', () => {
    expect(errorsOf(jobSchema, salary({ salaryMax: '9999999999.99', salaryCurrency: 'EUR', salaryPeriod: 'year' }))).toEqual({});
  });

  it('a paid period needs an amount', () => {
    expect(errorsOf(jobSchema, salary({ salaryCurrency: 'EUR', salaryPeriod: 'hour' })).salaryMin).toMatch(/minimum, a maximum or both/);
  });
});

describe('salary currency', () => {
  it('is required with an amount, and upper-cased', () => {
    expect(errorsOf(jobSchema, salary({ salaryMin: '1400', salaryPeriod: 'month' })).salaryCurrency).toBe('Choose a currency.');
    const parsed = jobSchema.parse(salary({ salaryMin: '1400', salaryCurrency: 'gbp', salaryPeriod: 'month' }));
    expect(parsed.salaryCurrency).toBe('GBP');
  });

  it('refuses codes the app does not offer', () => {
    expect(errorsOf(jobSchema, salary({ salaryMin: '1400', salaryCurrency: 'XYZ', salaryPeriod: 'month' })).salaryCurrency).toBe('Choose a currency.');
  });

  it('is dropped when there is no paid period, so the shape CHECK cannot trip', () => {
    const legacy = jobSchema.parse(salary({ salary: '€1,200 / month', salaryCurrency: 'EUR' }));
    expect([legacy.salaryCurrency, legacy.salaryPeriod]).toEqual([null, null]);
    const negotiable = jobSchema.parse(salary({ salaryCurrency: 'EUR', salaryPeriod: 'negotiable' }));
    expect([negotiable.salaryCurrency, negotiable.salaryPeriod]).toEqual([null, 'negotiable']);
  });
});

describe('salary period', () => {
  it.each(['hour', 'day', 'week', 'month', 'year'])('accepts %s', (period) => {
    expect(errorsOf(jobSchema, salary({ salaryMin: '10', salaryCurrency: 'EUR', salaryPeriod: period }))).toEqual({});
  });

  it.each(['monthly', 'hourly', 'MONTH ', 'annual'])('refuses %s', (period) => {
    expect(errorsOf(jobSchema, salary({ salaryMin: '10', salaryCurrency: 'EUR', salaryPeriod: period })).salaryPeriod).toBe(
      'Choose how the salary is paid.'
    );
  });

  it('an amount needs a period', () => {
    expect(errorsOf(jobSchema, salary({ salary: 'x', salaryMin: '1400', salaryCurrency: 'EUR' })).salaryPeriod).toMatch(/how often/);
  });

  it('negotiable has no amounts', () => {
    expect(errorsOf(jobSchema, salary({ salaryPeriod: 'negotiable' }))).toEqual({});
    expect(errorsOf(jobSchema, salary({ salaryMin: '1400', salaryPeriod: 'negotiable' })).salaryMin).toMatch(/blank for a negotiable/);
  });
});

describe('legacy text during the transition', () => {
  it('an edited job may keep only its text; a job with neither is refused', () => {
    expect(errorsOf(jobSchema, salary({ salary: '€1,250 – €1,500 / month + tips' }))).toEqual({});
    expect(errorsOf(jobSchema, salary({})).salaryPeriod).toMatch(/or enter the salary text/);
  });

  it('a new job needs the structured salary; the text is optional', () => {
    expect(errorsOf(newJobSchema, salary({ salary: '€1,200 / month' })).salaryPeriod).toMatch(/Choose how the salary is paid/);
    expect(errorsOf(newJobSchema, salary({ salaryMin: '1200', salaryCurrency: 'EUR', salaryPeriod: 'month' }))).toEqual({});
  });

  it('the backfill schema always needs a period', () => {
    expect(structuredSalarySchema.safeParse({ salaryMin: '', salaryMax: '', salaryCurrency: '', salaryPeriod: '' }).success).toBe(false);
    expect(structuredSalarySchema.parse({ salaryMin: '', salaryMax: '', salaryCurrency: 'EUR', salaryPeriod: 'negotiable' })).toEqual({
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: 'negotiable',
    });
  });
});

describe('display', () => {
  const range = (s: Partial<PublicSalary>): PublicSalary => ({ min: 1400, max: 1650, currency: 'EUR', period: 'month', ...s });

  it('formats per language', () => {
    expect(formatSalary(range({}), 'en', en.jobs.salary)).toBe('€1,400 – €1,650 / month');
    expect(formatSalary(range({}), 'el', el.jobs.salary)).toBe('1.400 € – 1.650 € / μήνα');
  });

  it('handles open ranges, fixed amounts, decimals and negotiable', () => {
    expect(formatSalary(range({ max: null, period: 'hour', min: 14 }), 'en', en.jobs.salary)).toBe('From €14 / hour');
    expect(formatSalary(range({ min: null, max: 50000, period: 'year', currency: 'GBP' }), 'en', en.jobs.salary)).toBe('Up to £50,000 / year');
    expect(formatSalary(range({ min: 1500, max: 1500 }), 'en', en.jobs.salary)).toBe('€1,500 / month');
    expect(formatSalary(range({ min: 12.5, max: 14, period: 'hour' }), 'en', en.jobs.salary)).toBe('€12.50 – €14.00 / hour');
    expect(formatSalary({ min: null, max: null, currency: null, period: 'negotiable' }, 'el', el.jobs.salary)).toBe('Συζητήσιμος');
  });

  it('keeps legacy text exactly as written; blank text shows the structured salary', () => {
    expect(salaryDisplay('€1,250 – €1,500 / month + tips', range({}), 'en', en.jobs.salary)).toBe('€1,250 – €1,500 / month + tips');
    expect(salaryDisplay('  ', range({}), 'en', en.jobs.salary)).toBe('€1,400 – €1,650 / month');
    expect(salaryDisplay('', null, 'en', en.jobs.salary)).toBe('');
  });

  it('turns Prisma Decimals into plain numbers, and text-only rows into null', () => {
    const decimal = (v: string) => ({ toString: () => v });
    expect(toPublicSalary({ salaryMin: decimal('11.5'), salaryMax: null, salaryCurrency: 'EUR', salaryPeriod: 'hour' })).toEqual({
      min: 11.5,
      max: null,
      currency: 'EUR',
      period: 'hour',
    });
    expect(toPublicSalary({ salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null })).toBeNull();
  });
});

describe('pay filter params', () => {
  it('reads period, min_pay and currency from the URL', () => {
    const params = parseJobsParams({ period: 'Month', min_pay: '1500', currency: 'gbp' });
    expect([params.period, params.minPay, params.currency]).toEqual(['month', 1500, 'GBP']);
    expect(writeJobsParams(params).toString()).toBe('period=month&min_pay=1500&currency=GBP');
  });

  it('drops a minimum without a paid period, and anything malformed', () => {
    expect(parseJobsParams({ min_pay: '1500' }).minPay).toBe(0);
    expect(parseJobsParams({ period: 'negotiable', min_pay: '1500' }).minPay).toBe(0);
    expect(parseJobsParams({ period: 'month', min_pay: '-5' }).minPay).toBe(0);
    expect(parseJobsParams({ period: 'month', min_pay: '12.5' }).minPay).toBe(0);
    expect(parseJobsParams({ period: 'weekly', currency: 'eu' })).toMatchObject({ period: '', currency: '' });
  });
});

describe('backfill suggestions (never applied by themselves)', () => {
  it.each([
    ['€1,400 – €1,650 / month', { salaryMin: '1400', salaryMax: '1650', salaryCurrency: 'EUR', salaryPeriod: 'month' }],
    ['€14 – €17 / hour', { salaryMin: '14', salaryMax: '17', salaryCurrency: 'EUR', salaryPeriod: 'hour' }],
    ['£30,000 per year', { salaryMin: '30000', salaryMax: '30000', salaryCurrency: 'GBP', salaryPeriod: 'year' }],
    ['1500 EUR - 1800 EUR / mo', { salaryMin: '1500', salaryMax: '1800', salaryCurrency: 'EUR', salaryPeriod: 'month' }],
    ['€12.5 / hr', { salaryMin: '12.50', salaryMax: '12.50', salaryCurrency: 'EUR', salaryPeriod: 'hour' }],
  ])('suggests for the plain string %s', (text, expected) => {
    expect(suggestSalary(text).suggestion).toEqual(expected);
  });

  it.each([
    '€1,250 – €1,500 / month + tips',
    '€1,400 net / month',
    'Negotiable',
    '$15 / hour',
    '€1.400 / month',
    '€1,400 – £1,650 / month',
    '€1,650 – €1,400 / month',
    '€1,400 – €1,650',
    'Competitive',
    '',
  ])('gives no suggestion for the ambiguous %j', (text) => {
    const { suggestion, note } = suggestSalary(text);
    expect(suggestion).toBeNull();
    expect(note).not.toBe('');
  });
});

describe('backfill CSV', () => {
  const header = [...BACKFILL_COLUMNS];
  const id = () => crypto.randomUUID();
  const row = (jobId: string, text: string, filled: [string, string, string, string]) => [
    jobId, 'published', 'Waiter', text, '', '', '', '', '', ...filled,
  ];

  it('round-trips commas, quotes, line breaks and the Excel BOM', () => {
    const rows = [header, row(id(), 'A "quoted", text\nover two lines', ['1', '2', 'EUR', 'month'])];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it('keeps valid reviewed rows, skips blank ones, and reports invalid ones without writing', () => {
    const [a, b, c] = [id(), id(), id()];
    const csv = toCsv([
      header,
      row(a, '€1,400 – €1,650 / month', ['1400', '1650', 'eur', 'Month']),
      row(b, '€14 / hour', ['', '', '', '']),
      row(c, 'Up to you', ['2000', '1500', 'EUR', 'month']),
      row(a, 'dup', ['', '', '', 'negotiable']),
      row('not-an-id', 'x', ['', '', '', 'negotiable']),
    ]);
    const parsed = parseBackfillCsv(csv);
    expect(parsed.unreviewed).toBe(1);
    expect(parsed.rows).toEqual([
      { jobId: a, salaryText: '€1,400 – €1,650 / month', line: 2, salaryMin: '1400', salaryMax: '1650', salaryCurrency: 'EUR', salaryPeriod: 'month' },
    ]);
    expect(parsed.errors.map((e) => [e.line, e.messages.join(' ')])).toEqual([
      [4, 'salaryMax: The maximum can’t be lower than the minimum.'],
      [5, 'job_id: listed twice.'],
      [6, 'job_id: not a job id.'],
    ]);
  });

  it('refuses a file without the expected columns', () => {
    expect(parseBackfillCsv('job_id,salary_min\n').errors[0].messages[0]).toMatch(/Missing columns/);
  });
});
