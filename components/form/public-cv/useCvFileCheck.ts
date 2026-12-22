import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { RESUME_EXTENSIONS, RESUME_MAX_BYTES, RESUME_MAX_MB } from "@/components/jobs/apply/applyConfig";

const extension = (file: File): string => file.name.split(".").pop()?.toLowerCase() ?? "";

/**
 * The browser-side CV check (the server repeats it with cvFileSchema): returns the
 * translated problem with a picked file, or null when it is fine or there is no file.
 */
export function useCvFileCheck(): (file: File | null) => string | null {
  const t = useTranslations("apply.errors");
  return useCallback(
    (file) => {
      if (!file) return null;
      if (!RESUME_EXTENSIONS.includes(extension(file))) return t("resume_type");
      if (file.size > RESUME_MAX_BYTES) return t("resume_size", { size: RESUME_MAX_MB });
      return null;
    },
    [t]
  );
}
