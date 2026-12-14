import "server-only";
// Salary words per language, read from lang/*.json on the server (the files are
// too large to ship to the browser just for this). Both languages are checked
// against `SalaryLabels` at build time, so a missing Greek label fails the typecheck.
import el from "@/lang/el.json";
import en from "@/lang/en.json";
import { salaryDisplay, toPublicSalary, type SalaryLabels } from "@/lib/jobs/salary";
import { defaultLocale, locales, type Locale } from "@/types/locale";

const LABELS = {
  en: en.jobs.salary,
  el: el.jobs.salary,
} satisfies Record<Locale, SalaryLabels>;

export function salaryLabels(locale: string): SalaryLabels {
  return (locales as readonly string[]).includes(locale) ? LABELS[locale as Locale] : LABELS[defaultLocale];
}

/** A job row's salary as the site shows it in `locale` (legacy text first, else the structured salary). */
export function jobSalaryText(row: Parameters<typeof toPublicSalary>[0] & { salary: string }, locale: string): string {
  return salaryDisplay(row.salary, toPublicSalary(row), locale, salaryLabels(locale));
}
