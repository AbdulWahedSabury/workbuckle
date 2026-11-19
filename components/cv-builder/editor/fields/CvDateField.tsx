"use client";

// A CV date: a text field with a month and year picker beside it.
// Usage: <CvDateField id="job-1-start" label={…} placeholder="MM/YYYY" value={…} onChange={(v) => …} />
//
// - Saves the same text as typing does: "04/2021" for a month, "2021" for "Year only". Typing still
//   works, so any format the visitor knows ("Summer 2019") is kept as written.
// - The picker opens on the date already in the field, or on this year.
// - A Radix Popover: focus moves into it, Escape closes it and focus returns to the button.
import { useState, type JSX } from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDaysIcon } from "lucide-react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { MonthPicker } from "@/components/cv-builder/editor/fields/MonthPicker";
import { focusRing, inputClass, labelClass } from "@/components/cv-builder/ui/styles";
import { CV_YEARS_AHEAD, clampCvYear, parseCvDate } from "@/lib/cv-builder/dates";
import { CV_LIMITS } from "@/lib/cv-builder/model";
import { cn } from "@/lib/utils";

type CvDateFieldProps = {
  id: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
};

export const CvDateField = ({ id, label, placeholder, value, onChange }: CvDateFieldProps): JSX.Element => {
  const { copy, locale } = useCvEditor();
  const [open, setOpen] = useState(false);
  const thisYear = new Date().getFullYear();
  const lastYear = thisYear + CV_YEARS_AHEAD;
  const [year, setYear] = useState(thisYear);

  const openChange = (next: boolean): void => {
    if (next) setYear(clampCvYear(parseCvDate(value)?.year ?? thisYear, lastYear));
    setOpen(next);
  };

  const choose = (next: string): void => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          value={value}
          maxLength={CV_LIMITS.date}
          autoComplete="off"
          placeholder={placeholder}
          className={cn(inputClass, "pr-14")}
          onChange={(event) => onChange(event.target.value)}
        />
        <Popover.Root open={open} onOpenChange={openChange}>
          <Popover.Trigger
            type="button"
            aria-label={`${copy.datePicker.open}: ${label}`}
            className={cn(
              "absolute top-0.5 right-0.5 grid size-11 cursor-pointer place-items-center rounded-xl text-gray-2 transition-colors hover:text-ink",
              focusRing,
            )}
          >
            <CalendarDaysIcon aria-hidden="true" className="size-5" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={6}
              collisionPadding={16}
              aria-label={label}
              className="z-50 w-72 rounded-2xl border border-ink/10 bg-white p-3 text-ink shadow-lg shadow-ink/10"
            >
              <MonthPicker
                copy={copy.datePicker}
                locale={locale}
                value={value}
                year={year}
                lastYear={lastYear}
                onYearChange={(next) => setYear(clampCvYear(next, lastYear))}
                onChoose={choose}
              />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </div>
  );
};
