"use client";

// The CV Builder's two ways in, side by side in one card: start a new CV, or continue the one
// saved in this browser.
// Usage: <CvStartOptions copy={copy.start} /> on /tools/cv-builder.
//
// - "Start fresh" goes to the template picker. If a CV is already saved it asks first, since
//   starting again deletes it (there is one draft per browser).
// - "Continue" opens the editor; while no CV is saved it is disabled and the note says why.
// - Until the browser has been read, "Continue" is disabled and the note invisible, so the server
//   HTML and the first render match.
import { useId, type JSX } from "react";
import { cardClass, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { Link, useRouter } from "@/i18n/navigation";
import type { CvStartCopy } from "@/lib/cv-builder/copy";
import { CV_BUILDER_HREFS } from "@/lib/cv-builder/routes";
import { clearCvDraft, useCvDraft } from "@/lib/cv-builder/storage";
import { cn } from "@/lib/utils";

export const CvStartOptions = ({ copy }: { copy: CvStartCopy }): JSX.Element => {
  const router = useRouter();
  const draft = useCvDraft();
  const noteId = useId();

  const startFresh = (): void => {
    if (draft && !window.confirm(copy.new.confirm)) return;
    clearCvDraft();
    router.push(CV_BUILDER_HREFS.templates);
  };

  return (
    <div className={cn(cardClass, "flex flex-col gap-6 p-6 md:p-8 lg:flex-row lg:items-center lg:justify-between lg:gap-10")}>
      <div className="flex max-w-[68ch] flex-col gap-2">
        <p className="font-body text-lg text-ink">{copy.new.text}</p>
        <p id={noteId} className={cn(mutedTextClass, draft === undefined && "invisible")}>
          {draft ? copy.resume.text : copy.resume.empty}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-3">
        <ActionButton arrow onClick={startFresh}>{copy.new.action}</ActionButton>
        {draft ? (
          <ActionButton asChild variant="outline" arrow>
            <Link href={CV_BUILDER_HREFS.edit} aria-describedby={noteId}>{copy.resume.action}</Link>
          </ActionButton>
        ) : (
          <ActionButton variant="outline" arrow disabled aria-describedby={noteId}>
            {copy.resume.action}
          </ActionButton>
        )}
      </div>
    </div>
  );
};
