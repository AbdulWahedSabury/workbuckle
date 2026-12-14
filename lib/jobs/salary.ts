// Client-safe: turns a job's structured salary into display text and API data.
// The words come from lang/*.json ("jobs.salary"), passed in as `SalaryLabels`
// (lib/jobs/salary-labels.ts loads them on the server).

import { isSalaryPeriod, type PaidSalaryPeriod, type SalaryPeriod } from "@/constants/salary";

/** A job's structured salary as the API returns it: plain numbers, never Prisma Decimals. */
export type PublicSalary = {
  /** Major units (euros, not cents); null when only a maximum is given, or negotiable. */
  min: number | null;
  max: number | null;
  /** ISO 4217, e.g. "EUR"; null when negotiable. */
  currency: string | null;
  period: SalaryPeriod;
};

/** lang/*.json → jobs.salary. `{amount}`, `{min}` and `{max}` are replaced. */
export type SalaryLabels = {
  negotiable: string;
  range: string;
  from: string;
  up_to: string;
  per: Record<PaidSalaryPeriod, string>;
};

/** Anything Prisma returns for a NUMERIC column (Decimal), or a plain string/number. */
type Amount = { toString(): string } | string | number | null;

type StoredSalary = {
  salaryMin: Amount;
  salaryMax: Amount;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
};

const toNumber = (value: Amount): number | null => (value === null ? null : Number(value.toString()));

/** The row's structured salary, or null while the job still relies on its legacy text. */
export function toPublicSalary(row: StoredSalary): PublicSalary | null {
  if (!row.salaryPeriod || !isSalaryPeriod(row.salaryPeriod)) return null;
  return {
    min: toNumber(row.salaryMin),
    max: toNumber(row.salaryMax),
    currency: row.salaryCurrency,
    period: row.salaryPeriod,
  };
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);

/** "€1,400 – €1,650 / month", "From €14 / hour", "Negotiable"; in Greek "1.400 € – 1.650 € / μήνα". */
export function formatSalary(salary: PublicSalary, locale: string, labels: SalaryLabels): string {
  if (salary.period === "negotiable" || !salary.currency) return labels.negotiable;
  const amounts = [salary.min, salary.max].filter((n): n is number => n !== null);
  if (amounts.length === 0) return labels.negotiable;

  const cents = amounts.some((n) => !Number.isInteger(n));
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: salary.currency,
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
  const { min, max } = salary;
  const amount =
    min !== null && max !== null
      ? min === max
        ? money.format(min)
        : fill(labels.range, { min: money.format(min), max: money.format(max) })
      : min !== null
        ? fill(labels.from, { amount: money.format(min) })
        : fill(labels.up_to, { amount: money.format(max as number) });
  return `${amount} ${labels.per[salary.period]}`;
}

/**
 * What the site shows: the legacy text exactly as written while it isn't blank
 * (so existing jobs read the same during the transition), else the structured
 * salary formatted for `locale`. '' when the job has neither.
 */
export function salaryDisplay(
  text: string,
  salary: PublicSalary | null,
  locale: string,
  labels: SalaryLabels
): string {
  if (text.trim()) return text;
  return salary ? formatSalary(salary, locale, labels) : "";
}
