"use client";

import { Briefcase, CheckCircle2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import CaptchaWidget from "@/components/form/CaptchaWidget";
import ConsentCheckbox, { privacyLink } from "@/components/form/public-cv/ConsentCheckbox";
import ContactFields from "@/components/form/public-cv/ContactFields";
import CvUploadField from "@/components/form/public-cv/CvUploadField";
import FormErrorAlert from "@/components/form/public-cv/FormErrorAlert";
import SubmitButton from "@/components/form/public-cv/SubmitButton";
import type { TalentPoolPositionOption } from "@/schemas/TalentPoolJoinSchema";
import { useTalentPoolForm } from "./useTalentPoolForm";

interface TalentPoolFormProps {
  positions: TalentPoolPositionOption[];
}

/** "Join our talent pool": details, optional position, CV and consent. */
export default function TalentPoolForm({ positions }: TalentPoolFormProps) {
  const t = useTranslations("pages.tools.talent_pool");
  const {
    form,
    updateField,
    setResume,
    consent,
    setConsent,
    handleSubmit,
    isFormValid,
    isSubmitting,
    isSubmitted,
    startOver,
    errorMessage,
    captchaRef,
    setCaptchaToken,
  } = useTalentPoolForm();

  if (isSubmitted) return <TalentPoolSuccess onStartOver={startOver} />;

  return (
    <div className="rounded-card border border-line bg-white p-6 shadow-sm sm:p-8 lg:p-10">
      <h2 className="mb-6 border-b border-line pb-4 text-lg font-bold text-ink sm:text-xl">{t("form_heading")}</h2>
      <FormErrorAlert message={errorMessage} />

      <form onSubmit={handleSubmit} className="space-y-6">
        <ContactFields
          values={form}
          onChange={updateField}
          linkedinSibling={
            <PositionSelect
              label={t("position_label")}
              placeholder={t("position_placeholder")}
              positions={positions}
              value={form.positionId}
              onChange={(value) => updateField("positionId", value)}
            />
          }
        />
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
          icon={UserPlus}
        />
      </form>
    </div>
  );
}

/** Replaces the form once the details are sent. */
function TalentPoolSuccess({ onStartOver }: { onStartOver: () => void }) {
  const t = useTranslations("pages.tools.talent_pool");
  return (
    <div role="status" className="rounded-card border border-line bg-white p-6 text-center shadow-sm sm:p-10">
      <CheckCircle2 className="mx-auto mb-4 size-12 text-primary-dark" aria-hidden="true" />
      <h2 className="mb-3 text-xl font-bold text-ink sm:text-2xl">{t("success_title")}</h2>
      <p className="mx-auto mb-6 max-w-xl text-base leading-relaxed text-gray-2">{t("success_message")}</p>
      <button
        type="button"
        onClick={onStartOver}
        className="text-sm font-semibold text-ink underline underline-offset-2 hover:text-primary-dark"
      >
        {t("success_again")}
      </button>
    </div>
  );
}

interface PositionSelectProps {
  label: string;
  placeholder: string;
  positions: TalentPoolPositionOption[];
  value: string;
  onChange: (value: string) => void;
}

/** Optional position picker, styled like FormTextField. */
function PositionSelect({ label, placeholder, positions, value, onChange }: PositionSelectProps) {
  return (
    <div>
      <label htmlFor="talent-position" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-2">
        {label}
      </label>
      <div className="relative">
        <Briefcase className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-gray-2" aria-hidden="true" />
        <select
          id="talent-position"
          name="positionId"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full appearance-none rounded-xl border border-line bg-gray-3/50 py-3 pr-4 pl-10 text-sm text-ink outline-none transition focus:border-ink focus:bg-white"
        >
          <option value="">{placeholder}</option>
          {positions.map((position) => (
            <option key={position.id} value={position.id}>
              {position.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
