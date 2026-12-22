"use client";

import { useTranslations } from "next-intl";

import CaptchaWidget from "@/components/form/CaptchaWidget";
import ContactFields from "@/components/form/public-cv/ContactFields";
import CvUploadField from "@/components/form/public-cv/CvUploadField";
import FormErrorAlert from "@/components/form/public-cv/FormErrorAlert";
import SubmitButton from "@/components/form/public-cv/SubmitButton";
import FormTextAreaField from "./FormTextAreaField";
import ApplicationSuccessCard from "./ApplicationSuccessCard";
import { useApplicationForm } from "./useApplicationForm";

export interface ApplicationFormProps {
  jobId: string;
}

export default function ApplicationForm({ jobId }: ApplicationFormProps) {
  const f = useTranslations('form');
  const t = useTranslations('apply');

  const {
    formData,
    updateField,
    setResume,
    resetForm,
    handleSubmit,
    isFormValid,
    submitted,
    isSubmitting,
    errorMessage,
    captchaRef,
    setCaptchaToken,
  } = useApplicationForm(jobId);

  if (submitted) {
    return (
      <ApplicationSuccessCard firstName={formData.firstName} onSubmitAnother={resetForm} />
    );
  }

  return (
    <div className="rounded-card border border-line bg-white p-6 shadow-sm sm:p-8 lg:p-10">
      <h2 className="mb-6 border-b border-line pb-4 text-lg font-bold text-ink sm:text-xl">
        {t("heading")}
      </h2>

      <FormErrorAlert message={errorMessage} />

      <form onSubmit={handleSubmit} className="space-y-6">
        <ContactFields values={formData} onChange={updateField} />
        <CvUploadField resume={formData.resume} onChange={setResume} />

        <FormTextAreaField
          name="coverLetter"
          label={t("fields.cover_letter.label")}
          placeholder={t("fields.cover_letter.placeholder")}
          value={formData.coverLetter}
          onChange={(value) => updateField("coverLetter", value)}
        />

        <CaptchaWidget ref={captchaRef} onToken={setCaptchaToken} />

        <div className="pt-2">
          <SubmitButton
            label={f("btn")}
            submittingLabel={f("processing")}
            isSubmitting={isSubmitting}
            disabled={!isFormValid}
          />
        </div>
      </form>
    </div>
  );
}
