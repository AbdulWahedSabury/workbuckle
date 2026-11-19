// Makes the CV's PDF in the browser, loading the PDF renderer (large) only on first use.
// Usage: const blob = await makeCvPdf(cv, copy.document); saveFile(blob, cvFileName(cv.personal));
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import type { CvData } from "@/lib/cv-builder/model";

export const makeCvPdf = async (cv: CvData, copy: CvDocumentCopy): Promise<Blob> => {
  const { renderCvPdf } = await import("@/components/cv-builder/document/render-pdf");
  return renderCvPdf(cv, copy);
};

/** Saves a file through a temporary link, then frees the memory. */
export const saveFile = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
