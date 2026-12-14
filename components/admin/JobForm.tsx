"use client";

import { useActionState } from "react";
import Link from "next/link";
import { initialActionState, type ActionState } from "@/lib/admin/action-state";
import type { SelectOption } from "@/lib/admin/queries";
import { JOB_STATUSES, type JobStatus } from "@/schemas/AdminSchemas";
import { SALARY_CURRENCIES, SALARY_PERIODS, type SalaryPeriod } from "@/constants/salary";
import { defaultLocale, type Locale } from "@/types/locale";
import LocalizedField from "./LocalizedField";
import { FormMessage, SelectField, TextField } from "./fields";
import { useActionErrorToast } from "./useActionErrorToast";
import { SubmitButton } from "./buttons";
import RichTextEditor from "./RichTextEditor";
import SearchableSelectField from "./SearchableSelectField";
import { fieldsetClass, legendClass, secondaryLinkClass } from "./styles";

export type JobFormValues = {
  title: string;
  /** Legacy salary text; '' shows the structured salary instead. */
  salary: string;
  /** Structured salary as typed: amounts like "1400" or "12.50", '' when not set. */
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  salaryPeriod: string;
  experience: string;
  totalPositions: string;
  clientId: string;
  cityId: string;
  jobTypeId: string;
  jobCategoryId: string;
  positionId: string;
  campaignId: string;
  description: string;
  responsibilities: string;
  requirements: string;
  benefits: string;
  status: string;
  /** Saved translations keyed by form field name, e.g. { title_el: "…" }. */
  translations?: Record<string, string>;
};

export type JobFormOptions = {
  cities: SelectOption[];
  clients: SelectOption[];
  jobTypes: SelectOption[];
  categories: SelectOption[];
  positions: SelectOption[];
  campaigns: SelectOption[];
};

const STATUS_LABELS: Record<JobStatus, string> = {
  draft: "Draft — not visible",
  published: "Published",
  closed: "Closed — no longer hiring",
};

const statusOptions = JOB_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }));

const PERIOD_LABELS: Record<SalaryPeriod, string> = {
  hour: "Per hour",
  day: "Per day",
  week: "Per week",
  month: "Per month",
  year: "Per year",
  negotiable: "Negotiable (no amounts)",
};

const periodOptions = [
  { value: "", label: "Not set" },
  ...SALARY_PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] })),
];

const currencyOptions = SALARY_CURRENCIES.map((value) => ({ value, label: value }));

const SALARY_TEXT_HINT =
  "Optional. When filled in, the site shows this text exactly as written instead of the amounts above, so keep the two in step. Leave blank to show the amounts, formatted for each language.";

const RICH_TEXT_FIELDS = [
  {
    name: "description",
    label: "Description",
    placeholder: "What the role is and who it suits…",
  },
  {
    name: "responsibilities",
    label: "Responsibilities",
    placeholder: "Day-to-day duties, ideally as a bulleted list…",
  },
  {
    name: "requirements",
    label: "Requirements",
    placeholder: "Skills, languages, certificates…",
  },
  {
    name: "benefits",
    label: "Benefits",
    placeholder: "Accommodation, meals, transport, bonuses…",
  },
] as const;

/** "2 of 3 filled · 1 remaining" once someone is hired; closes automatically when full. */
function capacityHint(filled: number, total: number) {
  if (!filled) return "The job closes automatically once this many candidates are hired.";
  const remaining = Math.max(0, total - filled);
  return `${filled} of ${total} filled · ${remaining} remaining. Can't be lower than ${filled}.`;
}

/** Hint for an empty select, pointing at the page where its options are managed. */
function emptyHint(options: SelectOption[], what: string, href: string) {
  return options.length ? undefined : (
    <>
      No {what} yet —{" "}
      <Link href={href} className="font-semibold text-primary-dark underline underline-offset-2">
        add one first
      </Link>
      .
    </>
  );
}

export default function JobForm({
  action,
  initialJob,
  options,
  filledPositions = 0,
  submitLabel,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  initialJob?: JobFormValues;
  options: JobFormOptions;
  /** Hires already made for this job (edit only). */
  filledPositions?: number;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  useActionErrorToast(state);
  // After a failed submit, show what was typed rather than the saved values.
  const v = state.values;
  const errors = state.errors ?? {};
  const value = (field: Exclude<keyof JobFormValues, "translations">) =>
    v ? v[field] : initialJob?.[field];
  /** English comes from the job's own fields, other languages from its translations. */
  const localizedValue = (
    field: Exclude<keyof JobFormValues, "translations">,
    locale: Locale,
    name: string
  ) => (locale === defaultLocale ? value(field) : v ? v[name] : initialJob?.translations?.[name]);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FormMessage message={state.message} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Main column: what candidates read. */}
        <div className="flex min-w-0 flex-col gap-6">
          <fieldset className={fieldsetClass}>
            <legend className={legendClass}>Basics</legend>
            <LocalizedField label="Job title" field="title" errors={errors} required>
              {(input) => (
                <TextField
                  name={input.name}
                  label={input.label}
                  required={input.required}
                  hideLabel
                  placeholder={input.locale === defaultLocale ? "Front desk receptionist" : undefined}
                  defaultValue={localizedValue("title", input.locale, input.name)}
                  error={errors[input.name]}
                />
              )}
            </LocalizedField>
            <SalaryFields value={value} errors={errors} isNew={!initialJob} />
            <div className="grid gap-5 sm:grid-cols-2">
              <LocalizedField label="Salary text" field="salary" errors={errors} hint={SALARY_TEXT_HINT}>
                {(input) => (
                  <TextField
                    name={input.name}
                    label={input.label}
                    required={input.required}
                    hideLabel
                    placeholder={input.locale === defaultLocale ? "€1,200 – €1,500 / month + tips" : undefined}
                    defaultValue={localizedValue("salary", input.locale, input.name)}
                    error={errors[input.name]}
                  />
                )}
              </LocalizedField>
              <LocalizedField label="Experience" field="experience" errors={errors} required>
                {(input) => (
                  <TextField
                    name={input.name}
                    label={input.label}
                    required={input.required}
                    hideLabel
                    placeholder={input.locale === defaultLocale ? "1+ year in hospitality" : undefined}
                    defaultValue={localizedValue("experience", input.locale, input.name)}
                    error={errors[input.name]}
                  />
                )}
              </LocalizedField>
            </div>
            <TextField
              name="totalPositions"
              label="Number of openings"
              type="number"
              required
              defaultValue={value("totalPositions") ?? "1"}
              error={errors.totalPositions}
              hint={capacityHint(filledPositions, Number(value("totalPositions") ?? 1))}
            />
          </fieldset>

          <fieldset className={fieldsetClass}>
            <legend className={legendClass}>Job details</legend>
            {RICH_TEXT_FIELDS.map((field) => (
              <LocalizedField
                key={field.name}
                label={field.label}
                field={field.name}
                errors={errors}
                required
              >
                {(input) => (
                  <RichTextEditor
                    name={input.name}
                    label={input.label}
                    required={input.required}
                    hideLabel
                    placeholder={input.locale === defaultLocale ? field.placeholder : undefined}
                    defaultValue={localizedValue(field.name, input.locale, input.name)}
                    error={errors[input.name]}
                  />
                )}
              </LocalizedField>
            ))}
          </fieldset>
        </div>

        {/* Side column: settings, kept in view while writing on large screens. */}
        <div className="flex flex-col gap-6 lg:sticky lg:top-6">
          <fieldset className={fieldsetClass}>
            <legend className={legendClass}>Publishing</legend>
            <SelectField
              name="status"
              label="Status"
              required
              options={statusOptions}
              defaultValue={value("status") ?? "draft"}
              error={errors.status}
            />
          </fieldset>

          <fieldset className={fieldsetClass}>
            <legend className={legendClass}>Classification</legend>
            <SelectField name="clientId" label="Client" placeholder="Choose a client" required options={options.clients} defaultValue={value("clientId")} error={errors.clientId} hint={emptyHint(options.clients, "clients", "/admin/clients/new")} />
            <SelectField
              name="jobTypeId"
              label="Job type"
              placeholder="Choose a job type"
              required
              options={options.jobTypes}
              defaultValue={value("jobTypeId")}
              error={errors.jobTypeId}
              hint={emptyHint(options.jobTypes, "job types", "/admin/job-types/new")}
            />
            <SelectField
              name="jobCategoryId"
              label="Category"
              placeholder="Choose a category"
              required
              options={options.categories}
              defaultValue={value("jobCategoryId")}
              error={errors.jobCategoryId}
              hint={emptyHint(options.categories, "active categories", "/admin/categories")}
            />
            <SelectField
              name="positionId"
              label="Position"
              placeholder="Choose a position"
              required
              options={options.positions}
              defaultValue={value("positionId")}
              error={errors.positionId}
              hint={emptyHint(options.positions, "positions", "/admin/positions/new")}
            />
            <SelectField
              name="cityId"
              label="City"
              placeholder="Choose a city"
              required
              options={options.cities}
              defaultValue={value("cityId")}
              error={errors.cityId}
              hint={emptyHint(options.cities, "cities", "/admin/cities/new")}
            />
            <SearchableSelectField
              name="campaignId"
              label="Campaign"
              placeholder="Search campaigns"
              emptyLabel="No campaign"
              options={options.campaigns}
              defaultValue={value("campaignId")}
              error={errors.campaignId}
              hint={
                options.campaigns.length ? (
                  "Optional. Lists this job under a campaign on the site."
                ) : (
                  <>
                    Optional. No campaigns yet —{" "}
                    <Link
                      href="/admin/campaigns/new"
                      className="font-semibold text-primary-dark underline underline-offset-2"
                    >
                      create one
                    </Link>
                    .
                  </>
                )
              }
            />
          </fieldset>

          <div className="flex items-center gap-3">
            <SubmitButton>{submitLabel}</SubmitButton>
            <Link href="/admin/jobs" className={secondaryLinkClass}>
              Cancel
            </Link>
          </div>
        </div>
      </div>
    </form>
  );
}


type FieldValue = (field: Exclude<keyof JobFormValues, "translations">) => string | undefined;

/**
 * The structured salary: period, currency and a min/max range. Required for new
 * jobs; existing jobs may keep relying on their salary text until converted.
 */
function SalaryFields({
  value,
  errors,
  isNew,
}: {
  value: FieldValue;
  errors: NonNullable<ActionState["errors"]>;
  isNew: boolean;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <SelectField
        name="salaryPeriod"
        label="Salary paid"
        required={isNew}
        options={periodOptions}
        defaultValue={value("salaryPeriod") ?? ""}
        error={errors.salaryPeriod}
        hint={
          isNew
            ? "How often the amounts are paid, or Negotiable."
            : "Not set: the site shows the salary text. Set it to make this job searchable by pay."
        }
      />
      <SelectField
        name="salaryCurrency"
        label="Currency"
        options={currencyOptions}
        defaultValue={value("salaryCurrency") || "EUR"}
        error={errors.salaryCurrency}
        hint="Ignored for Negotiable."
      />
      <TextField
        name="salaryMin"
        label="Minimum"
        placeholder="1200"
        defaultValue={value("salaryMin")}
        error={errors.salaryMin}
        hint="Per period, e.g. 1200 or 12.50 (no commas). Leave blank for “up to”."
      />
      <TextField
        name="salaryMax"
        label="Maximum"
        placeholder="1500"
        defaultValue={value("salaryMax")}
        error={errors.salaryMax}
        hint="Leave blank for “from”. Same as the minimum for a fixed amount."
      />
    </div>
  );
}
