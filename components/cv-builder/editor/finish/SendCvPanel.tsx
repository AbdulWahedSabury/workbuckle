"use client";

// "Send your CV to Work Buckle", in the editor's last step.
// - Emails the same PDF as the download to the recruitment inbox; replies go to the email on the CV.
// - Needs the email from the Contact step, a ticked consent box, and the captcha when it is on.
//   Until then the panel says what is missing.
// - Progress and the result are announced (role="status").
import { useId, type JSX } from "react";
import { SendIcon } from "lucide-react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { useSendCv, type SendStatus } from "@/components/cv-builder/editor/finish/use-send-cv";
import { ActionNotice, Spinner, StatusLine } from "@/components/cv-builder/ui/feedback";
import { Checkbox } from "@/components/cv-builder/ui/fields";
import { cardClass, focusRing, mutedTextClass, subheadingClass } from "@/components/cv-builder/ui/styles";
import CaptchaWidget from "@/components/form/CaptchaWidget";
import { ActionButton } from "@/components/ui/ActionButton";
import { Link } from "@/i18n/navigation";
import type { CvData } from "@/lib/cv-builder/model";
import { cn } from "@/lib/utils";

const PRIVACY_HREF = "/privacy";

type ConsentFieldProps = { checked: boolean; error: boolean; onChange: (checked: boolean) => void };

const ConsentField = ({ checked, error, onChange }: ConsentFieldProps): JSX.Element => {
  const { send: copy } = useCvEditor().copy;
  const id = useId();
  const showError = error && !checked;
  return (
    <div className="mt-4">
      <Checkbox
        id={`${id}-consent`}
        checked={checked}
        invalid={showError}
        describedBy={showError ? `${id}-consent-error` : undefined}
        onChange={onChange}
        className="text-gray-2"
        label={
          <>
            {copy.consent}{" "}
            <Link href={PRIVACY_HREF} className={cn("rounded-sm text-ink underline underline-offset-4", focusRing)}>
              {copy.privacyNotice}
            </Link>
          </>
        }
      />
      {showError && (
        <p id={`${id}-consent-error`} className="mt-1 font-body text-base font-medium text-red-700">
          {copy.consentRequired}
        </p>
      )}
    </div>
  );
};

const SendStatusLine = ({ status }: { status: SendStatus }): JSX.Element => {
  const { send: copy } = useCvEditor().copy;
  return (
    <div role="status" className="empty:hidden">
      {status === "sent" && <StatusLine tone="success">{copy.success}</StatusLine>}
      {status === "failed" && <StatusLine tone="error">{copy.failed}</StatusLine>}
      {status === "captcha" && <StatusLine tone="error">{copy.captchaRequired}</StatusLine>}
    </div>
  );
};

export const SendCvPanel = ({ cv }: { cv: CvData }): JSX.Element => {
  const { copy, goTo } = useCvEditor();
  const { consent, consentError, changeConsent, status, send, captchaRef, setCaptchaToken } = useSendCv(cv, copy.document);
  const hasEmail = cv.personal.email.trim() !== "";
  const sending = status === "sending";

  return (
    <div className={cn(cardClass, "p-5 md:p-6")}>
      <h3 className={subheadingClass}>{copy.send.title}</h3>
      <p className={cn("mt-2 max-w-[68ch]", mutedTextClass)}>{copy.send.text}</p>

      {!hasEmail ? (
        <div className="mt-5">
          <ActionNotice message={copy.send.emailRequired} action={copy.send.goToContact} onAction={() => goTo("contact")} />
        </div>
      ) : status === "sent" ? null : (
        <>
          <ConsentField checked={consent} error={consentError} onChange={changeConsent} />
          <div className="mt-3">
            <CaptchaWidget ref={captchaRef} onToken={setCaptchaToken} />
          </div>
          <ActionButton
            variant="dark"
            className="mt-4 w-full sm:w-auto"
            disabled={sending}
            chip={sending ? <Spinner /> : <SendIcon />}
            onClick={() => void send()}
          >
            {sending ? copy.send.sending : copy.send.send}
          </ActionButton>
        </>
      )}
      <SendStatusLine status={status} />
    </div>
  );
};
