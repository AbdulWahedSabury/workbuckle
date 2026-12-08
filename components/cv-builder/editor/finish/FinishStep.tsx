"use client";

// Editor step 6: download the CV as a PDF, send it to the recruitment team, or delete it from this
// browser.
// - The PDF is made in the browser and saved with the visitor's name as the file name.
// - Download and send need a first and last name; without one the step says so and links back to
//   Contact.
// - "Delete my CV" asks first, then removes the draft from this browser and returns to the start.
import { useState, type JSX } from "react";
import { DownloadIcon, LockKeyholeIcon, Trash2Icon } from "lucide-react";
import { makeCvPdf, saveFile } from "@/components/cv-builder/document/make-pdf";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { SendCvPanel } from "@/components/cv-builder/editor/finish/SendCvPanel";
import { ActionNotice, Spinner, StatusLine } from "@/components/cv-builder/ui/feedback";
import { mutedTextClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { useRouter } from "@/i18n/navigation";
import { cvFileName, hasName, type CvData } from "@/lib/cv-builder/model";
import { CV_BUILDER_HREFS } from "@/lib/cv-builder/routes";
import { clearCvDraft } from "@/lib/cv-builder/storage";
import { cn } from "@/lib/utils";

type DownloadStatus = "idle" | "preparing" | "done" | "failed";

const DownloadButton = ({ cv }: { cv: CvData }): JSX.Element => {
  const { copy } = useCvEditor();
  const { finish } = copy.editor;
  const [status, setStatus] = useState<DownloadStatus>("idle");

  const download = async (): Promise<void> => {
    setStatus("preparing");
    try {
      saveFile(await makeCvPdf(cv, copy.document), cvFileName(cv.personal));
      setStatus("done");
    } catch {
      setStatus("failed");
    }
  };

  const preparing = status === "preparing";
  return (
    <div>
      <ActionButton
        className="w-full sm:w-auto"
        disabled={preparing}
        chip={preparing ? <Spinner /> : <DownloadIcon />}
        onClick={() => void download()}
      >
        {preparing ? finish.preparing : finish.download}
      </ActionButton>
      <div role="status" className="empty:hidden">
        {status === "done" && <StatusLine tone="success">{finish.done}</StatusLine>}
        {status === "failed" && <StatusLine tone="error">{finish.failed}</StatusLine>}
      </div>
    </div>
  );
};

const PrivacyAndDelete = (): JSX.Element => {
  const { finish } = useCvEditor().copy.editor;
  const router = useRouter();
  const remove = (): void => {
    if (!window.confirm(finish.deleteConfirm)) return;
    clearCvDraft();
    router.push(CV_BUILDER_HREFS.start);
  };
  return (
    <div className="flex flex-col gap-3 border-t border-ink/10 pt-6">
      <p className={cn("flex items-start gap-2", mutedTextClass)}>
        <LockKeyholeIcon aria-hidden="true" className="mt-1 size-4 shrink-0" />
        {finish.privacy}
      </p>
      <ActionButton variant="ghost" className="-ml-3 self-start" onClick={remove}>
        <Trash2Icon aria-hidden="true" />
        {finish.delete}
      </ActionButton>
    </div>
  );
};

export const FinishStep = ({ cv }: { cv: CvData }): JSX.Element => {
  const { copy, goTo } = useCvEditor();
  const { finish } = copy.editor;
  const ready = hasName(cv.personal);

  return (
    <div className="flex flex-col gap-8">
      {ready ? (
        <DownloadButton cv={cv} />
      ) : (
        <ActionNotice message={finish.nameRequired} action={finish.goToContact} onAction={() => goTo("contact")} />
      )}
      {ready && <SendCvPanel cv={cv} />}
      <PrivacyAndDelete />
    </div>
  );
};
