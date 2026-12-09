"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, FileWarning, RotateCcw, SearchX, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import CaptchaWidget, { type CaptchaHandle } from "@/components/form/CaptchaWidget";
import { Link } from "@/i18n/navigation";
import { CAPTCHA_ENABLED } from "@/lib/captcha/config";
import JobMatchCard from "./JobMatchCard";
import type { SavedMatches } from "./match-storage";
import { useOneClickApply } from "./useOneClickApply";

interface JobMatchResultsProps {
  outcome: SavedMatches;
  /** "Match another CV": clears the saved results and details, so the form shows again. */
  onStartOver: () => void;
}

const ghostButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-5 py-3 text-sm font-semibold text-ink transition hover:bg-gray-3";

/** The open jobs closest to the visitor's CV, best first, each with one-click "Apply now". */
export default function JobMatchResults({ outcome, onStartOver }: JobMatchResultsProps) {
  const t = useTranslations("pages.job_matching.results");
  const { readable, matches, applied } = outcome;
  const rootRef = useRef<HTMLDivElement>(null);
  const captchaRef = useRef<CaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const resetCaptcha = useCallback(() => captchaRef.current?.reset(), []);
  const { statusOf, apply } = useOneClickApply({ captchaToken, onAttempt: resetCaptcha });
  const hasMatches = matches.length > 0;
  const openToApply = matches.some((job) => !applied.includes(job.id));

  // Results replace the form, which was submitted from its bottom: bring the visitor to the top.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <div ref={rootRef} className="scroll-mt-32 space-y-10 sm:space-y-12">
      <div className="flex flex-col gap-5 rounded-card border border-emerald-600/20 bg-emerald-50 px-6 py-6 sm:flex-row sm:items-center sm:gap-6 sm:px-8 sm:py-7">
        <CheckCircle2 className="size-8 flex-none text-emerald-600" aria-hidden="true" />
        <div className="flex-1">
          <h2 className="text-lg font-bold text-ink sm:text-xl">{t("title")}</h2>
          <p className="mt-1.5 text-sm text-gray-2">{t("saved")}</p>
        </div>
        <button type="button" onClick={onStartOver} className={ghostButtonClass}>
          <RotateCcw className="size-4" aria-hidden="true" />
          {t("start_over")}
        </button>
      </div>

      {hasMatches ? (
        <section aria-labelledby="job-match-list">
          <div className="mb-8 space-y-3 px-1">
            <h2 id="job-match-list" className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t("list_title", { count: matches.length })}
            </h2>
            <div className="space-y-1">
              <p className="text-sm text-gray-2">{t("score_note")}</p>
              <p className="text-sm text-gray-2">{t("kept")}</p>
            </div>
          </div>

          {CAPTCHA_ENABLED && openToApply && (
            <div className="mb-10 flex flex-col gap-4 rounded-card border border-line bg-white px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                <ShieldCheck className="size-5 flex-none text-primary-dark" aria-hidden="true" />
                {t("captcha_hint")}
              </p>
              <CaptchaWidget ref={captchaRef} onToken={setCaptchaToken} />
            </div>
          )}

          <ol className="space-y-8 pt-3">
            {matches.map((job, index) => (
              <li key={job.id}>
                <JobMatchCard
                  job={job}
                  rank={index + 1}
                  applied={applied.includes(job.id)}
                  status={statusOf(job.id)}
                  canApply={!CAPTCHA_ENABLED || captchaToken !== null}
                  onApply={() => void apply(job.id)}
                />
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <EmptyResult readable={readable} />
      )}

      <div className="flex justify-center">
        <Link href="/jobs" className={ghostButtonClass}>
          {t("browse_all")}
        </Link>
      </div>
    </div>
  );
}

/** No list to show: the CV had no readable text, or no open job is close enough to rank. */
function EmptyResult({ readable }: { readable: boolean }) {
  const t = useTranslations("pages.job_matching.results");
  const Icon = readable ? SearchX : FileWarning;

  return (
    <div className="flex items-start gap-4 rounded-card border border-line bg-white px-6 py-6 shadow-sm sm:px-8 sm:py-7">
      <Icon className="mt-0.5 size-6 flex-none text-gray-2" aria-hidden="true" />
      <p className="text-sm text-gray-2 sm:text-base">{readable ? t("none") : t("unreadable")}</p>
    </div>
  );
}
