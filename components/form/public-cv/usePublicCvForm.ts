import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import type { CaptchaHandle } from "@/components/form/CaptchaWidget";
import { CAPTCHA_ENABLED, CAPTCHA_FIELD } from "@/lib/captcha/config";
import type { PublicCvFields, PublicCvSubmitResult } from "./types";
import { useCvFileCheck } from "./useCvFileCheck";

interface PublicCvFormOptions<T extends PublicCvFields, R extends PublicCvSubmitResult> {
  /** The empty form; every string field is sent under its own name. */
  empty: T;
  /** The Server Action. Gets the fields, the CV as "cv" and the captcha token. */
  submit: (payload: FormData) => Promise<R>;
  /** Runs after a successful submit, before the form is cleared. */
  onSuccess?: (result: Extract<R, { ok: true }>, form: T) => void | Promise<void>;
}

/** Every string field under its name, the CV as "cv" (cvFileSchema) and the captcha token. */
function buildPayload(form: PublicCvFields, captchaToken: string | null): FormData {
  const payload = new FormData();
  for (const [name, value] of Object.entries(form)) {
    if (typeof value === "string") payload.append(name, value);
  }
  if (form.resume) payload.append("cv", form.resume, form.resume.name);
  if (captchaToken) payload.append(CAPTCHA_FIELD, captchaToken);
  return payload;
}

const isSuccess = <R extends PublicCvSubmitResult>(result: R): result is Extract<R, { ok: true }> => result.ok;

/**
 * State and submission for the public "details + CV + consent" forms (Job Matching,
 * talent pool): field values, the CV check, consent, captcha, errors and sending.
 */
export function usePublicCvForm<T extends PublicCvFields, R extends PublicCvSubmitResult>({
  empty,
  submit,
  onSuccess,
}: PublicCvFormOptions<T, R>) {
  const t = useTranslations("apply.errors");
  const checkCv = useCvFileCheck();
  const [form, setForm] = useState<T>(empty);
  const [consent, setConsent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  const updateField = useCallback(<K extends keyof T>(name: K, value: T[K]) => {
    setForm((prev) => ({ ...prev, [name]: value }));
  }, []);

  const setResume = useCallback(
    (file: File | null) => {
      const problem = checkCv(file);
      setForm((prev) => ({ ...prev, resume: problem ? null : file }));
      setErrorMessage(problem);
    },
    [checkCv]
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
        const result = await submit(buildPayload(form, captchaToken));
        if (!isSuccess(result)) {
          setErrorMessage(result.ok ? null : result.message);
          return;
        }
        await onSuccess?.(result, form);
        setForm(empty);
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
    [form, captchaToken, isFormValid, isSubmitting, submit, onSuccess, empty, t]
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
