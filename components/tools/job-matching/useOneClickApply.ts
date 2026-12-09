// One-click applications from Job Matching results, with each job's progress.
// Usage:
//   const { statusOf, apply } = useOneClickApply({ captchaToken, onAttempt });
//   statusOf(job.id)   // undefined (idle), { state: "applying" } or { state: "failed", reason }
//   apply(job.id)      // sends with the details kept in this browser
//
// - With details kept (./applicant-storage.ts) it applies at once and marks the job applied in the
//   saved results, so the card says so after a refresh too.
// - Without them (expired, storage blocked) it opens the job's application form instead.
// - A captcha token works once, so onAttempt runs after every send to ask for a new one.
import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";

import { useRouter } from "@/i18n/navigation";
import { loadApplicant, sendApplication } from "./applicant-storage";
import { markApplied } from "./match-storage";

export type ApplyStatus =
  | { state: "applying" }
  /** `reason` is the server's message when it refused the application. */
  | { state: "failed"; reason: string | null };

export const applyFormHref = (jobId: string): string => `/jobs/${jobId}/apply`;

interface OneClickApplyOptions {
  captchaToken: string | null;
  /** Called after every send, whatever the answer: the captcha token is spent. */
  onAttempt: () => void;
}

export function useOneClickApply({ captchaToken, onAttempt }: OneClickApplyOptions) {
  const router = useRouter();
  const t = useTranslations("apply.errors");
  const [statuses, setStatuses] = useState<Record<string, ApplyStatus>>({});

  const setStatus = useCallback((jobId: string, status: ApplyStatus | undefined) => {
    setStatuses((current) => {
      const next = { ...current };
      if (status) next[jobId] = status;
      else delete next[jobId];
      return next;
    });
  }, []);

  const apply = useCallback(
    async (jobId: string) => {
      const applicant = await loadApplicant();
      if (!applicant) {
        router.push(applyFormHref(jobId));
        return;
      }
      setStatus(jobId, { state: "applying" });
      try {
        const result = await sendApplication(jobId, applicant, captchaToken);
        if (result.ok) {
          markApplied(jobId);
          setStatus(jobId, undefined);
        } else {
          setStatus(jobId, { state: "failed", reason: result.message });
        }
      } catch {
        setStatus(jobId, { state: "failed", reason: t("network") });
      } finally {
        onAttempt();
      }
    },
    [captchaToken, onAttempt, router, setStatus, t]
  );

  return { statusOf: (jobId: string): ApplyStatus | undefined => statuses[jobId], apply };
}
