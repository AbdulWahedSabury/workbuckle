import { useTranslations } from "next-intl";

import ResumeDropzone from "@/components/jobs/apply/ResumeDropzone";
import { RESUME_ACCEPT, RESUME_MAX_MB } from "@/components/jobs/apply/applyConfig";

interface CvUploadFieldProps {
  resume: File | null;
  /** Called with the picked file, or null when cleared. */
  onChange: (file: File | null) => void;
}

/** The required CV dropzone with the shared label, accepted types and size hint. */
export default function CvUploadField({ resume, onChange }: CvUploadFieldProps) {
  const t = useTranslations("apply.fields.resume");
  return (
    <ResumeDropzone
      label={t("label")}
      resume={resume}
      accept={RESUME_ACCEPT}
      hint={t("hint", { size: RESUME_MAX_MB })}
      required
      onFileSelect={onChange}
      onClear={() => onChange(null)}
    />
  );
}
