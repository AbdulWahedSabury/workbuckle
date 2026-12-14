import 'server-only';
// Database side of the structured-salary backfill (scripts/backfill-salaries.ts).
// Writes only rows a person reviewed (lib/jobs/salary-backfill.ts), and only when
// the job still has no structured salary and still has the salary text that was
// reviewed. Never touches jobs.salary itself.

import { prisma } from '@/lib/prisma';
import type { BackfillJob, BackfillRow } from '@/lib/jobs/salary-backfill';

/** Jobs that still rely on the legacy text, oldest id first, keyset-paginated. */
export async function jobsWithoutStructuredSalary(afterId: string | null, take: number): Promise<BackfillJob[]> {
  return prisma.job.findMany({
    where: { salaryPeriod: null, ...(afterId && { id: { gt: afterId } }) },
    select: { id: true, status: true, title: true, salary: true },
    orderBy: { id: 'asc' },
    take,
  });
}

export type BackfillOutcome = 'applied' | 'would_apply' | 'missing' | 'already_structured' | 'text_changed';

export type BackfillResult = { line: number; jobId: string; outcome: BackfillOutcome };

const toData = ({ salaryMin, salaryMax, salaryCurrency, salaryPeriod }: BackfillRow) => ({
  salaryMin,
  salaryMax,
  salaryCurrency,
  salaryPeriod,
});

/** Why a row can't be written (or null when it can), read inside `tx`. */
async function blocker(
  tx: Pick<typeof prisma, 'job'>,
  row: BackfillRow
): Promise<Exclude<BackfillOutcome, 'applied' | 'would_apply'> | null> {
  const job = await tx.job.findUnique({ where: { id: row.jobId }, select: { salary: true, salaryPeriod: true } });
  if (!job) return 'missing';
  if (job.salaryPeriod !== null) return 'already_structured';
  if (job.salary !== row.salaryText) return 'text_changed';
  return null;
}

/**
 * Dry run unless `commit`. With `commit`, every write happens in one transaction:
 * a CHECK violation (or any error) rolls back the whole file, so a file is applied
 * completely or not at all. Each update is also conditional on the reviewed state
 * (no structured salary yet, same text), so a concurrent edit is skipped, not overwritten.
 */
export async function applySalaryBackfill(rows: BackfillRow[], commit: boolean): Promise<BackfillResult[]> {
  if (!commit) {
    const results: BackfillResult[] = [];
    for (const row of rows) {
      const blocked = await blocker(prisma, row);
      results.push({ line: row.line, jobId: row.jobId, outcome: blocked ?? 'would_apply' });
    }
    return results;
  }
  return prisma.$transaction(
    async (tx) => {
      const results: BackfillResult[] = [];
      for (const row of rows) {
        const { count } = await tx.job.updateMany({
          where: { id: row.jobId, salaryPeriod: null, salary: row.salaryText },
          data: toData(row),
        });
        const outcome = count === 1 ? 'applied' : ((await blocker(tx, row)) ?? 'text_changed');
        results.push({ line: row.line, jobId: row.jobId, outcome });
      }
      return results;
    },
    { timeout: 120_000 }
  );
}

/** Constraint names the legacy-column removal depends on (prisma/CONSTRAINTS.md). */
export const SALARY_CONSTRAINTS = [
  'jobs_salary_amount_context_check',
  'jobs_salary_currency_check',
  'jobs_salary_negotiable_check',
  'jobs_salary_period_check',
  'jobs_salary_range_check',
  'jobs_salary_shape_check',
] as const;

export type SalaryBackfillStatus = {
  total: number;
  structured: number;
  textOnly: number;
  byPeriod: Record<string, number>;
  /** Structured jobs whose legacy text is not blank: the site still shows the text for these. */
  textOverrides: number;
  /** Translations with their own salary text (shown instead of the structured salary). */
  translationTexts: number;
  /** Each salary CHECK and whether Postgres has validated it against every row. */
  constraints: { name: string; validated: boolean }[];
  /** First text-only job ids, for follow-up. */
  textOnlySample: string[];
};

/** Read-only progress and verification report. */
export async function salaryBackfillStatus(sampleSize = 20): Promise<SalaryBackfillStatus> {
  const [total, groups, textOverrides, translationTexts, constraints, sample] = await Promise.all([
    prisma.job.count(),
    prisma.job.groupBy({ by: ['salaryPeriod'], _count: { _all: true } }),
    prisma.job.count({ where: { salaryPeriod: { not: null }, salary: { not: '' } } }),
    prisma.jobTranslation.count({ where: { salary: { not: '' } } }),
    prisma.$queryRaw<{ name: string; validated: boolean }[]>`
      SELECT conname AS name, convalidated AS validated
      FROM pg_constraint
      WHERE conrelid = 'public.jobs'::regclass AND conname LIKE 'jobs\\_salary\\_%'
      ORDER BY conname`,
    prisma.job.findMany({ where: { salaryPeriod: null }, select: { id: true }, orderBy: { id: 'asc' }, take: sampleSize }),
  ]);
  const byPeriod: Record<string, number> = {};
  for (const g of groups) byPeriod[g.salaryPeriod ?? 'none'] = g._count._all;
  const textOnly = byPeriod.none ?? 0;
  return {
    total,
    structured: total - textOnly,
    textOnly,
    byPeriod,
    textOverrides,
    translationTexts,
    constraints,
    textOnlySample: sample.map((job) => job.id),
  };
}

/**
 * The gate for dropping jobs.salary: every job structured, every salary CHECK present
 * and validated, and no job or translation whose site text still comes from free text.
 * Returns the reasons it isn't safe yet; empty means the data is ready (the code that
 * reads jobs.salary still has to be removed first, see prisma/CONSTRAINTS.md).
 */
export function legacyRemovalBlockers(status: SalaryBackfillStatus): string[] {
  const reasons: string[] = [];
  if (status.textOnly > 0) reasons.push(`${status.textOnly} job(s) have no structured salary.`);
  for (const name of SALARY_CONSTRAINTS) {
    const found = status.constraints.find((c) => c.name === name);
    if (!found) reasons.push(`Constraint ${name} is missing.`);
    else if (!found.validated) reasons.push(`Constraint ${name} is not validated.`);
  }
  if (status.textOverrides > 0) {
    reasons.push(`${status.textOverrides} structured job(s) still show their salary text: move extras (e.g. "+ tips") to Benefits, then blank the text.`);
  }
  if (status.translationTexts > 0) {
    reasons.push(`${status.translationTexts} translation(s) have their own salary text.`);
  }
  return reasons;
}
