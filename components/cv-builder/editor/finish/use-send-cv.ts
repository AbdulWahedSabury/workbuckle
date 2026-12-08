"use client";

// The state behind "Send your CV to Work Buckle": consent, the captcha token, and the send itself
// (same PDF as the download, posted to sendCvToTeam in lib/cv-builder/actions.ts).
import { useRef, useState } from "react";
import type { CaptchaHandle } from "@/components/form/CaptchaWidget";
import { makeCvPdf } from "@/components/cv-builder/document/make-pdf";
import { CAPTCHA_ENABLED, CAPTCHA_FIELD } from "@/lib/captcha/config";
import { sendCvToTeam } from "@/lib/cv-builder/actions";
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import { cvFileName, type CvData } from "@/lib/cv-builder/model";
import { CV_SEND_FIELDS } from "@/schemas/CvSendSchema";

export type SendStatus = "idle" | "sending" | "sent" | "failed" | "captcha";

const buildForm = (cv: CvData, pdf: Blob, captcha: string | null): FormData => {
  const { personal } = cv;
  const form = new FormData();
  form.set(CV_SEND_FIELDS.firstName, personal.firstName);
  form.set(CV_SEND_FIELDS.lastName, personal.lastName);
  form.set(CV_SEND_FIELDS.email, personal.email);
  form.set(CV_SEND_FIELDS.phone, personal.phone);
  form.set(CV_SEND_FIELDS.headline, personal.headline);
  form.set(CV_SEND_FIELDS.consent, "true");
  form.set(CV_SEND_FIELDS.file, pdf, cvFileName(personal));
  if (captcha) form.set(CAPTCHA_FIELD, captcha);
  return form;
};

export function useSendCv(cv: CvData, documentCopy: CvDocumentCopy) {
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [status, setStatus] = useState<SendStatus>("idle");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  const changeConsent = (checked: boolean): void => {
    setConsent(checked);
    if (checked) setConsentError(false);
  };

  const send = async (): Promise<void> => {
    if (!consent) return setConsentError(true);
    if (CAPTCHA_ENABLED && !captchaToken) return setStatus("captcha");
    setStatus("sending");
    try {
      const pdf = await makeCvPdf(cv, documentCopy);
      const result = await sendCvToTeam(buildForm(cv, pdf, captchaToken));
      setStatus(result.status === "success" ? "sent" : result.status === "captcha" ? "captcha" : "failed");
    } catch {
      setStatus("failed");
    } finally {
      // A token works once.
      captchaRef.current?.reset();
      setCaptchaToken(null);
    }
  };

  return { consent, consentError, changeConsent, status, send, captchaRef, setCaptchaToken };
}
