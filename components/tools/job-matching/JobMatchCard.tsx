import { AlertCircle, ArrowRight, Banknote, CheckCircle2, GraduationCap, Loader2, MapPin, Star } from "lucide-react";
import { useTranslations } from "next-intl";

import MatchBadge from "@/components/admin/jobs/MatchBadge";
import { Link } from "@/i18n/navigation";
import type { PublicJobMatch } from "@/lib/matching/public-match";
import { cn } from "@/lib/utils";
import { applyFormHref, type ApplyStatus } from "./useOneClickApply";

interface JobMatchCardProps {
  job: PublicJobMatch;
  /** 1 for the closest job. */
  rank: number;
  /** Already applied for from these results. */
  applied: boolean;
  status: ApplyStatus | undefined;
  /** False while a captcha must be solved first. */
  canApply: boolean;
  onApply: () => void;
}

const chipClass = "inline-flex items-center gap-1.5 rounded-full bg-gray-3 px-3 py-1.5 text-ink";

/** One matched job: score ring, full title, key facts and the two next steps. */
export default function JobMatchCard({ job, rank, applied, status, canApply, onApply }: JobMatchCardProps) {
  const t = useTranslations("pages.job_matching.results");
  const best = rank === 1;

  return (
    <article
      className={cn(
        "relative flex flex-col gap-5 rounded-card border bg-white px-6 py-6 shadow-sm transition sm:gap-6 sm:px-8 sm:py-7",
        best ? "border-primary/60 ring-1 ring-primary/30" : "border-line hover:border-ink/20"
      )}
    >
      {best && (
        <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-on-primary sm:left-8">
          <Star className="size-3.5 fill-current" aria-hidden="true" />
          {t("best_match")}
        </span>
      )}

      <header className="flex items-start gap-4 sm:gap-5">
        <MatchBadge match={job.match} size={64} label={t("match", { percent: job.match })} title={t("score_note")} />
        <div className="min-w-0 flex-1 pt-1">
          <p className="text-xs font-semibold tracking-wider text-gray-2 uppercase">
            {t("rank", { rank })} · {job.category}
          </p>
          <h3 className="mt-1 text-lg leading-snug font-bold text-pretty text-ink sm:text-xl">{job.title}</h3>
        </div>
      </header>

      <ul className="flex flex-wrap gap-2 text-sm font-semibold" aria-label={t("details_label")}>
        <li className="rounded-full bg-ink px-3 py-1.5 text-white">{job.jobType}</li>
        <li className={chipClass}>
          <MapPin className="size-4" aria-hidden="true" /> {job.city}
        </li>
        {job.salary && (
          <li className={chipClass}>
            <Banknote className="size-4" aria-hidden="true" /> {job.salary}
          </li>
        )}
        {job.experience && (
          <li className={chipClass}>
            <GraduationCap className="size-4" aria-hidden="true" /> {job.experience}
          </li>
        )}
      </ul>

      <footer className="flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between sm:pt-5">
        <Link
          href={`/jobs/${job.id}`}
          className="group inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-ink hover:text-primary-dark"
        >
          {t("view_job")}
          <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
        <ApplyAction applied={applied} status={status} canApply={canApply} onApply={onApply} />
      </footer>

      {status?.state === "failed" && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 size-4 flex-none" aria-hidden="true" />
          <span>
            {t("apply_failed")} {status.reason}{" "}
            <Link href={applyFormHref(job.id)} className="font-semibold underline underline-offset-2">
              {t("full_form")}
            </Link>
          </span>
        </p>
      )}
    </article>
  );
}

type ApplyActionProps = Pick<JobMatchCardProps, "applied" | "status" | "canApply" | "onApply">;

/** "Apply now", its progress, or "Applied" once sent. */
function ApplyAction({ applied, status, canApply, onApply }: ApplyActionProps) {
  const t = useTranslations("pages.job_matching.results");
  if (applied) {
    return (
      <p className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-50 px-5 py-3 text-sm font-bold text-emerald-800">
        <CheckCircle2 className="size-4" aria-hidden="true" />
        {t("applied")}
      </p>
    );
  }
  const applying = status?.state === "applying";
  return (
    <button
      type="button"
      onClick={onApply}
      disabled={applying || !canApply}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
    >
      {applying && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {applying ? t("applying") : t("apply")}
    </button>
  );
}
