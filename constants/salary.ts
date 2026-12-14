// Structured salary vocabulary. Client-safe and dependency-free, so the public
// job filters can use it without bundling zod. Mirrors the CHECKs jobs_salary_*
// (prisma/CONSTRAINTS.md, "Structured salary"); validation is in schemas/AdminSchemas.ts.

/** How often the amounts are paid, or 'negotiable' (no amounts). Order = form order. */
export const SALARY_PERIODS = ['hour', 'day', 'week', 'month', 'year', 'negotiable'] as const;
export type SalaryPeriod = (typeof SALARY_PERIODS)[number];
export type PaidSalaryPeriod = Exclude<SalaryPeriod, 'negotiable'>;

export const isSalaryPeriod = (value: string): value is SalaryPeriod =>
  (SALARY_PERIODS as readonly string[]).includes(value);
export const isPaidSalaryPeriod = (value: string): value is PaidSalaryPeriod =>
  value !== 'negotiable' && isSalaryPeriod(value);

/** ISO 4217 codes offered by the app. The database accepts any 3-letter upper-case code. */
export const SALARY_CURRENCIES = ['EUR', 'GBP', 'USD', 'AED', 'SAR', 'QAR'] as const;
export type SalaryCurrency = (typeof SALARY_CURRENCIES)[number];

export const isSalaryCurrency = (value: string): value is SalaryCurrency =>
  (SALARY_CURRENCIES as readonly string[]).includes(value);
