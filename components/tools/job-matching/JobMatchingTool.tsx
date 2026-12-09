"use client";

import { AlertCircle, Link2, Loader2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import CaptchaWidget from "@/components/form/CaptchaWidget";
import FormTextField from "@/components/jobs/apply/FormTextField";
import ResumeDropzone from "@/components/jobs/apply/ResumeDropzone";
import { NAME_FIELDS, RESUME_ACCEPT, RESUME_MAX_MB } from "@/components/jobs/apply/applyConfig";
import { Link } from "@/i18n/navigation";
import type { ApplicationTextFieldName } from "@/components/jobs/apply/types";
import JobMatchResults from "./JobMatchResults";
import { clearApplicant } from "./applicant-storage";
import { clearMatches, useSavedMatches } from "./match-storage";
import { useJobMatchForm, type JobMatchTextField } from "./useJobMatchForm";

/** The shared apply-form rows; this form has every field in them except a cover letter. */
const isMatchField = (name: ApplicationTextFieldName): name is JobMatchTextField => name !== "coverLetter";

/** "Match another CV": forgets the results and the kept details, so the form shows again. */
function startOver(): void {
  clearMatches();
  void clearApplicant();
}

/**
 * Job Matching: the visitor's saved results (kept a day in this browser) or the form. Nothing
 * shows until the browser storage has been read, so the form never flashes before saved results.
 */
export default function JobMatchingTool() {
  const saved = useSavedMatches();
  if (saved === undefined) return <div aria-busy="true" className="min-h-96" />;
  if (saved) return <JobMatchResults outcome={saved} onStartOver={startOver} />;
  return <JobMatchForm />;
}

/** The details, CV and consent; a successful match saves the results, which replaces this form. */
function JobMatchForm() {
  const a = useTranslations("apply");
  const t = useTranslations("pages.job_matching");
  const {
    form,
    updateField,
    setResume,
    consent,
    setConsent,
    handleSubmit,
    isFormValid,
    isSubmitting,
    errorMessage,
    captchaRef,
    setCaptchaToken,
  } = useJobMatchForm();

  return (
    <div className="rounded-card border border-line bg-white p-6 shadow-sm sm:p-8 lg:p-10">
      <h2 className="mb-6 border-b border-line pb-4 text-lg font-bold text-ink sm:text-xl">{t("form_heading")}</h2>

      {errorMessage && (
        <div role="alert" className="mb-6 flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="size-5 flex-none text-rose-600" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {NAME_FIELDS.map((row, rowIndex) => (
          <div key={rowIndex} className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {row.map(({ name, messageKey, ...field }) =>
              isMatchField(name) ? (
                <FormTextField
                  key={name}
                  name={name}
                  label={a(`fields.${messageKey}.label`)}
                  type={field.type}
                  placeholder={a(`fields.${messageKey}.placeholder`)}
                  icon={field.icon}
                  required={field.required}
                  autoComplete={field.autoComplete}
                  value={form[name]}
                  onChange={(value) => updateField(name, value)}
                />
              ) : null
            )}
          </div>
        ))}

        <FormTextField
          name="linkedin"
          label={a("fields.linkedin.label")}
          type="url"
          placeholder={a("fields.linkedin.placeholder")}
          icon={Link2}
          value={form.linkedin}
          onChange={(value) => updateField("linkedin", value)}
        />

        <ResumeDropzone
          label={a("fields.resume.label")}
          resume={form.resume}
          accept={RESUME_ACCEPT}
          hint={a("fields.resume.hint", { size: RESUME_MAX_MB })}
          required
          onFileSelect={setResume}
          onClear={() => setResume(null)}
        />

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4 text-sm leading-relaxed text-gray-2">
          <input
            type="checkbox"
            name="consent"
            required
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-0.5 size-5 flex-none cursor-pointer accent-primary"
          />
          <span>
            {t.rich("consent", {
              privacy: (chunks) => (
                <Link href="/privacy" className="font-semibold text-ink underline underline-offset-2 hover:text-primary-dark">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>

        <CaptchaWidget ref={captchaRef} onToken={setCaptchaToken} />

        <button
          type="submit"
          disabled={!isFormValid || isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink py-4 text-center text-sm font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              <span>{t("submitting")}</span>
            </>
          ) : (
            <>
              <Sparkles className="size-5" aria-hidden="true" />
              <span>{t("submit")}</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
