"use client";

// The month and year grid inside CvDateField's popover: year arrows, twelve months, "Year only".
// Months are named by the browser in the page language (Intl), so no month names live in lang/.
import type { JSX } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { focusRing } from "@/components/cv-builder/ui/styles";
import type { CvDatePickerCopy } from "@/lib/cv-builder/copy";
import { CV_FIRST_YEAR, formatCvDate, parseCvDate } from "@/lib/cv-builder/dates";
import type { Locale } from "@/types/locale";
import { cn } from "@/lib/utils";

const INTL_LOCALE: Record<Locale, string> = { en: "en-GB", el: "el-GR" };

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

const navButtonClass = cn(
  "grid size-11 cursor-pointer place-items-center rounded-xl text-ink transition-colors hover:bg-gray-3 disabled:pointer-events-none disabled:opacity-40",
  focusRing,
);

type MonthPickerProps = {
  copy: CvDatePickerCopy;
  locale: Locale;
  /** The field's text, so the chosen month is marked. */
  value: string;
  year: number;
  lastYear: number;
  onYearChange: (year: number) => void;
  onChoose: (value: string) => void;
};

export const MonthPicker = ({ copy, locale, value, year, lastYear, onYearChange, onChoose }: MonthPickerProps): JSX.Element => {
  const chosen = parseCvDate(value);
  const intl = INTL_LOCALE[locale];
  const shortMonth = new Intl.DateTimeFormat(intl, { month: "short" });
  const longMonth = new Intl.DateTimeFormat(intl, { month: "long", year: "numeric" });
  /** Mid-month, so no time zone can move the date into the next or previous month. */
  const monthDate = (month: number): Date => new Date(year, month - 1, 15);

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label={copy.previousYear} disabled={year <= CV_FIRST_YEAR} className={navButtonClass} onClick={() => onYearChange(year - 1)}>
          <ChevronLeftIcon aria-hidden="true" className="size-5" />
        </button>
        <p aria-live="polite" className="font-heading text-xl font-semibold text-ink">
          {year}
        </p>
        <button type="button" aria-label={copy.nextYear} disabled={year >= lastYear} className={navButtonClass} onClick={() => onYearChange(year + 1)}>
          <ChevronRightIcon aria-hidden="true" className="size-5" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1">
        {MONTHS.map((month) => {
          const selected = chosen?.year === year && chosen.month === month;
          return (
            <button
              key={month}
              type="button"
              aria-pressed={selected}
              aria-label={longMonth.format(monthDate(month))}
              className={cn(
                "min-h-11 cursor-pointer rounded-xl px-2 font-body text-base transition-colors",
                selected ? "bg-primary font-bold text-on-primary" : "text-ink hover:bg-gray-3",
                focusRing,
              )}
              onClick={() => onChoose(formatCvDate(month, year))}
            >
              {shortMonth.format(monthDate(month))}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        aria-pressed={chosen?.year === year && chosen.month === null}
        className={cn("mt-2 min-h-11 w-full cursor-pointer rounded-xl border border-ink/15 px-3 font-body text-base font-medium text-ink transition-colors hover:border-ink", focusRing)}
        onClick={() => onChoose(String(year))}
      >
        {copy.yearOnly} ({year})
      </button>
    </>
  );
};
