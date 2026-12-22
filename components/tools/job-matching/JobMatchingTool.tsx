"use client";

import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";

import CaptchaWidget from "@/components/form/CaptchaWidget";
import ConsentCheckbox, { privacyLink } from "@/components/form/public-cv/ConsentCheckbox";
import ContactFields from "@/components/form/public-cv/ContactFields";
import CvUploadField from "@/components/form/public-cv/CvUploadField";
import FormErrorAlert from "@/components/form/public-cv/FormErrorAlert";
import SubmitButton from "@/components/form/public-cv/SubmitButton";
import JobMatchResults from "./JobMatchResults";
import { clearApplicant } from "./applicant-storage";
import { clearMatches, useSavedMatches } from "./match-storage";
import { useJobMatchForm } from "./useJobMatchForm";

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
      <FormErrorAlert message={errorMessage} />

      <form onSubmit={handleSubmit} className="space-y-6">
        <ContactFields values={form} onChange={updateField} />
        <CvUploadField resume={form.resume} onChange={setResume} />
        <ConsentCheckbox checked={consent} onChange={setConsent}>
          {t.rich("consent", { privacy: privacyLink })}
        </ConsentCheckbox>
        <CaptchaWidget ref={captchaRef} onToken={setCaptchaToken} />
        <SubmitButton
          label={t("submit")}
          submittingLabel={t("submitting")}
          isSubmitting={isSubmitting}
          disabled={!isFormValid}
          icon={Sparkles}
        />
      </form>
    </div>
  );
}
