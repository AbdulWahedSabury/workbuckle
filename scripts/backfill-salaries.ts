// Structured-salary backfill: a person reviews every legacy salary string; this
// script only exports the worklist, validates the reviewed file and writes it.
//
//   npm run salary:backfill -- export salaries.csv            READ-ONLY. Jobs without a structured
//                                                             salary, with a suggestion where the text
//                                                             is a plain "€1,400 – €1,650 / month".
//   (fill salary_min, salary_max, salary_currency, salary_period by hand; leave a row blank to skip it)
//   npm run salary:backfill -- apply salaries.csv             Dry run: validates and reports, writes nothing.
//   npm run salary:backfill -- apply salaries.csv --commit    Writes, in one transaction.
//   npm run salary:backfill -- verify                         READ-ONLY. Progress, and whether jobs.salary
//                                                             could be removed. Exit code 1 while it can't.
//
// A database that isn't on this machine (production) also needs --yes for --commit.
// Suggestions are never applied: only the salary_* columns a person filled in are.
// A row is skipped, not overwritten, if the job already has a structured salary or
// its salary text changed since the export. Prints job ids, line numbers and reasons.
import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { BACKFILL_COLUMNS, exportRow, parseBackfillCsv, toCsv } from '@/lib/jobs/salary-backfill';
import {
  applySalaryBackfill,
  jobsWithoutStructuredSalary,
  legacyRemovalBlockers,
  salaryBackfillStatus,
  type BackfillOutcome,
} from '@/lib/jobs/salary-backfill-queries';
import { prisma } from '@/lib/prisma';

const PAGE = 500;
const [command, file] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const commit = process.argv.includes('--commit');
const confirmed = process.argv.includes('--yes');

function databaseHost(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    return '';
  }
}

async function exportCsv(path: string): Promise<void> {
  const rows: string[][] = [[...BACKFILL_COLUMNS]];
  let afterId: string | null = null;
  for (;;) {
    const jobs = await jobsWithoutStructuredSalary(afterId, PAGE);
    if (jobs.length === 0) break;
    rows.push(...jobs.map(exportRow));
    afterId = jobs[jobs.length - 1].id;
  }
  await writeFile(path, toCsv(rows), 'utf8');
  const suggested = rows.slice(1).filter((row) => row[7] !== '').length;
  console.log(`Wrote ${rows.length - 1} job(s) to ${path}; ${suggested} with a suggestion to check.`);
}

async function apply(path: string): Promise<boolean> {
  const parsed = parseBackfillCsv(await readFile(path, 'utf8'));
  for (const error of parsed.errors) {
    console.log(`  line ${error.line} ${error.jobId}: ${error.messages.join(' ')}`);
  }
  console.log(`Reviewed rows: ${parsed.rows.length} valid, ${parsed.errors.length} invalid, ${parsed.unreviewed} not reviewed (skipped).`);
  if (parsed.errors.length) {
    console.log('Nothing written: fix the invalid rows first.');
    return false;
  }
  if (commit && !confirmed && !['127.0.0.1', 'localhost'].includes(databaseHost())) {
    console.log(`Refusing to write to ${databaseHost() || 'an unknown host'} without --yes.`);
    return false;
  }

  const results = await applySalaryBackfill(parsed.rows, commit);
  const counts: Partial<Record<BackfillOutcome, number>> = {};
  for (const r of results) {
    counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
    if (r.outcome !== 'applied' && r.outcome !== 'would_apply') console.log(`  line ${r.line} ${r.jobId}: ${r.outcome}`);
  }
  console.log(commit ? 'Committed:' : 'Dry run (add --commit to write):', counts);
  return true;
}

async function verify(): Promise<boolean> {
  const status = await salaryBackfillStatus();
  console.log(`Jobs: ${status.total}; structured: ${status.structured}; text only: ${status.textOnly}`);
  console.log('By period:', status.byPeriod);
  console.log('Constraints:', Object.fromEntries(status.constraints.map((c) => [c.name, c.validated ? 'validated' : 'NOT VALID'])));
  if (status.textOnlySample.length) console.log('Text-only jobs (first ids):', status.textOnlySample.join(', '));
  const blockers = legacyRemovalBlockers(status);
  if (blockers.length === 0) {
    console.log('Data is ready for removing jobs.salary (see prisma/CONSTRAINTS.md for the code steps).');
    return true;
  }
  console.log('jobs.salary must stay:');
  for (const reason of blockers) console.log(`  - ${reason}`);
  return false;
}

async function main(): Promise<boolean> {
  if (command === 'export' && file) return exportCsv(file).then(() => true);
  if (command === 'apply' && file) return apply(file);
  if (command === 'verify') return verify();
  console.log('Usage: salary:backfill -- export <file.csv> | apply <file.csv> [--commit] [--yes] | verify');
  return false;
}

main()
  .then((ok) => {
    process.exitCode = ok ? 0 : 1;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
