"use client";

// The CV Builder's two ways in: start a new CV, or continue the one saved in this browser.
// Usage: <CvStartOptions copy={copy.start} /> on /tools/cv-builder.
//
// - "Start fresh" goes to the template picker. If a CV is already saved it asks first, since
//   starting again deletes it (there is one draft per browser).
// - "Continue" opens the editor; while no CV is saved a short note stands in for it.
// - Until the browser has been read, the note is invisible, so the server HTML and the first
//   render match.
import type { JSX, ReactNode } from "react";
import { FilePenLineIcon, FilePlus2Icon, type LucideIcon } from "lucide-react";
import { cardClass, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { Link, useRouter } from "@/i18n/navigation";
import type { CvStartCopy } from "@/lib/cv-builder/copy";
import { CV_BUILDER_HREFS } from "@/lib/cv-builder/routes";
import { clearCvDraft, useCvDraft } from "@/lib/cv-builder/storage";
import { cn } from "@/lib/utils";

type OptionCardProps = { icon: LucideIcon; title: string; text: string; children: ReactNode };

const OptionCard = ({ icon: Icon, title, text, children }: OptionCardProps): JSX.Element => (
  <li className={cn(cardClass, "flex flex-col p-6 md:p-8")}>
    <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary-dark">
      <Icon className="size-5" />
    </span>
    <h3 className="mt-5 font-heading text-2xl font-semibold text-ink">{title}</h3>
    <p className={cn("mt-2 max-w-[68ch] flex-1", mutedTextClass)}>{text}</p>
    <div className="mt-6">{children}</div>
  </li>
);

export const CvStartOptions = ({ copy }: { copy: CvStartCopy }): JSX.Element => {
  const router = useRouter();
  const draft = useCvDraft();

  const startFresh = (): void => {
    if (draft && !window.confirm(copy.new.confirm)) return;
    clearCvDraft();
    router.push(CV_BUILDER_HREFS.templates);
  };

  return (
    <ul className="grid gap-4 md:grid-cols-2">
      <OptionCard icon={FilePlus2Icon} title={copy.new.title} text={copy.new.text}>
        <ActionButton arrow onClick={startFresh}>{copy.new.action}</ActionButton>
      </OptionCard>
      <OptionCard icon={FilePenLineIcon} title={copy.resume.title} text={copy.resume.text}>
        {draft ? (
          <ActionButton asChild variant="outline" arrow>
            <Link href={CV_BUILDER_HREFS.edit}>{copy.resume.action}</Link>
          </ActionButton>
        ) : (
          <p className={cn("flex min-h-11 items-center", mutedTextClass, draft === undefined && "invisible")}>
            {copy.resume.empty}
          </p>
        )}
      </OptionCard>
    </ul>
  );
};
