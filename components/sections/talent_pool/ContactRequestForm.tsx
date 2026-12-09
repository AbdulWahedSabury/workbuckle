"use client";

import { useId, useRef, useState, type FormEvent, type JSX } from "react";
import { useTranslations } from "next-intl";
import CaptchaWidget, { type CaptchaHandle } from "@/components/form/CaptchaWidget";
import { Button } from "@/components/ui/button";
import { CAPTCHA_ENABLED, CAPTCHA_FIELD } from "@/lib/captcha/config";
import { requestTalentContact } from "@/lib/talent-pool/actions";
import { TALENT_CONTACT_FIELDS, TALENT_CONTACT_LIMITS } from "@/schemas/TalentContactRequestSchema";

type Status = "idle" | "sending" | "sent" | "invalid" | "captcha" | "rate_limited" | "not_found" | "failed";

const INPUT_CLASS =
  "h-11 w-full rounded-xl bg-neutral-100 px-4 text-sm font-medium outline-none ring-0 transition focus:border-primary/50 focus:ring-2 focus:ring-primary";

interface FieldProps {
  id: string;
  name: string;
  label: string;
  type?: "text" | "email" | "tel";
  required?: boolean;
  maxLength: number;
  autoComplete?: string;
  placeholder?: string;
}

function Field({ id, label, required = false, ...input }: FieldProps): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      <input id={id} required={required} className={INPUT_CLASS} {...input} />
    </div>
  );
}

/** Asks the team for a candidate's personal details: request title plus who is asking. */
export default function ContactRequestForm({ candidateId }: { candidateId: string }): JSX.Element {
  const t = useTranslations("pages.talent_pool.contact_request");
  const id = useId();
  const [status, setStatus] = useState<Status>("idle");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (CAPTCHA_ENABLED && !captchaToken) return setStatus("captcha");
    const form = new FormData(event.currentTarget);
    form.set(TALENT_CONTACT_FIELDS.candidateId, candidateId);
    if (captchaToken) form.set(CAPTCHA_FIELD, captchaToken);
    setStatus("sending");
    try {
      const result = await requestTalentContact(form);
      setStatus(result.status === "success" ? "sent" : result.status);
    } catch {
      setStatus("failed");
    } finally {
      // A token works once.
      captchaRef.current?.reset();
      setCaptchaToken(null);
    }
  };

  if (status === "sent") {
    return (
      <p role="status" className="rounded-xl bg-primary/10 p-4 text-sm font-medium text-ink">
        {t("success")}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-ink/10 p-4 sm:p-5">
      <p className="text-sm text-gray-2">{t("intro")}</p>
      <Field
        id={`${id}-title`}
        name={TALENT_CONTACT_FIELDS.title}
        label={t("title")}
        placeholder={t("title_placeholder")}
        maxLength={TALENT_CONTACT_LIMITS.title}
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-name`} name={TALENT_CONTACT_FIELDS.name} label={t("name")} autoComplete="name" maxLength={TALENT_CONTACT_LIMITS.short} required />
        <Field id={`${id}-email`} name={TALENT_CONTACT_FIELDS.email} label={t("email")} type="email" autoComplete="email" maxLength={TALENT_CONTACT_LIMITS.email} required />
      </div>
      <Field id={`${id}-phone`} name={TALENT_CONTACT_FIELDS.phone} label={t("phone")} type="tel" autoComplete="tel" maxLength={TALENT_CONTACT_LIMITS.phone} />
      {/* Honeypot: off-screen and skipped by keyboard and screen readers. */}
      <input type="text" name={TALENT_CONTACT_FIELDS.honeypot} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
      <CaptchaWidget ref={captchaRef} onToken={setCaptchaToken} />
      {status !== "idle" && status !== "sending" && (
        <p role="alert" className="text-sm text-red-600">
          {t(`errors.${status}`)}
        </p>
      )}
      <Button type="submit" size="lg" disabled={status === "sending"} className="self-start rounded-full">
        {status === "sending" ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}
