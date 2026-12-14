import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import type { CaptchaHandle } from "@/components/form/CaptchaWidget";
import { RESUME_EXTENSIONS, RESUME_MAX_BYTES, RESUME_MAX_MB } from "@/components/jobs/apply/applyConfig";
import { CAPTCHA_ENABLED, CAPTCHA_FIELD } from "@/lib/captcha/config";
import { matchJobs } from "@/lib/jobs/actions";
import { saveApplicant } from "./applicant-storage";
import { saveMatches } from "./match-storage";

export interface JobMatchFormData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  linkedin: string;
  resume: File | null;
}

export type JobMatchTextField = Exclude<keyof JobMatchFormData, "resume">;

const EMPTY_FORM: JobMatchFormData = { firstName: "", lastName: "", email: "", phone: "", linkedin: "", resume: null };

const resumeExtension = (file: File): string => file.name.split(".").pop()?.toLowerCase() ?? "";

/** Fields named as submitPublicMatch expects them (applicationSchema and cvFileSchema). */
function buildPayload(form: JobMatchFormData, captchaToken: string | null): FormData {
  const payload = new FormData();
  payload.append("firstName", form.firstName);
  payload.append("lastName", form.lastName);
  payload.append("email", form.email);
  payload.append("phone", form.phone);
  payload.append("linkedin", form.linkedin);
  if (form.resume) payload.append("cv", form.resume, form.resume.name);
  if (captchaToken) payload.append(CAPTCHA_FIELD, captchaToken);
  return payload;
}

/**
 * Owns the Job Matching form: field state, consent, CV checks and submission. A successful match
 * is saved in this browser (./match-storage.ts) with the details and CV (./applicant-storage.ts),
 * which swaps the form for the results.
 */
export function useJobMatchForm() {
  const t = useTranslations("apply.errors");
  const [form, setForm] = useState<JobMatchFormData>(EMPTY_FORM);
  const [consent, setConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  const updateField = useCallback((name: JobMatchTextField, value: string) => {
    setForm((prev) => ({ ...prev, [name]: value }));
  }, []);

  const setResume = useCallback(
    (file: File | null) => {
      const problem =
        file && !RESUME_EXTENSIONS.includes(resumeExtension(file))
          ? t("resume_type")
          : file && file.size > RESUME_MAX_BYTES
            ? t("resume_size", { size: RESUME_MAX_MB })
            : null;
      setForm((prev) => ({ ...prev, resume: problem ? null : file }));
      setErrorMessage(problem);
    },
    [t]
  );

  const isFormValid = useMemo(
    () =>
      Boolean(
        form.firstName.trim() &&
          form.lastName.trim() &&
          form.email.trim() &&
          form.phone.trim() &&
          form.resume &&
          consent &&
          (!CAPTCHA_ENABLED || captchaToken)
      ),
    [form, consent, captchaToken]
  );

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (isSubmitting || !isFormValid) return;
      setErrorMessage(null);
      setIsSubmitting(true);
      try {
        const result = await matchJobs(buildPayload(form, captchaToken));
        if (!result.ok) {
          setErrorMessage(result.message);
          return;
        }
        const { resume, ...details } = form;
        if (resume) await saveApplicant({ ...details, cv: resume });
        saveMatches({ readable: result.readable, matches: result.matches, pending: result.pending, requestToken: result.requestToken });
        setForm(EMPTY_FORM);
        setConsent(false);
      } catch {
        // Expected failures come back as results; a throw means the request didn't get through.
        setErrorMessage(t("network"));
      } finally {
        setIsSubmitting(false);
        // The token is spent whatever the answer was.
        captchaRef.current?.reset();
      }
    },
    [form, captchaToken, isFormValid, isSubmitting, t]
  );

  return {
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
  };
}
