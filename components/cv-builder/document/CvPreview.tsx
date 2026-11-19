"use client";

// A CV drawn as HTML (the same CvSheet the PDF uses), scaled down to fit its container.
// Usage:
//   <CvPreview cv={cv} copy={copy.document} />                  live preview, as tall as the CV
//   <CvPreview cv={sample} copy={copy.document} frame="page" />   thumbnail: page 1 only, A4 shape
//
// - The sheet is laid out at full A4 size (595 points wide, drawn as pixels) and scaled with a CSS
//   transform, so the preview has the PDF's proportions and line breaks at any width.
// - The scale follows the container's width (ResizeObserver). Before the first measurement the
//   sheet is hidden, so it never flashes at full size.
import { useEffect, useRef, useState, type JSX } from "react";
import { CvSheet } from "@/components/cv-builder/document/CvSheet";
import { htmlPrimitives } from "@/components/cv-builder/document/html-primitives";
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import type { CvData } from "@/lib/cv-builder/model";
import { A4, CV_COLOURS } from "@/lib/cv-builder/templates";
import { cn } from "@/lib/utils";

type CvPreviewProps = {
  cv: CvData;
  copy: CvDocumentCopy;
  /** "flow": as tall as the CV. "page": page 1 only, cropped to the A4 shape. */
  frame?: "flow" | "page";
  /** Show "Your name" while the name is empty. */
  namePlaceholder?: boolean;
  className?: string;
};

/** The container's width as a scale for the A4 sheet, and the sheet's own height. */
const useSheetScale = () => {
  const outer = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const [height, setHeight] = useState<number>(A4.height);

  useEffect(() => {
    const box = outer.current;
    const page = sheet.current;
    if (!box || !page) return;
    const measure = (): void => {
      setScale(box.clientWidth / A4.width);
      setHeight(Math.max(page.scrollHeight, A4.height));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  return { outer, sheet, scale, height };
};

export const CvPreview = ({
  cv,
  copy,
  frame = "flow",
  namePlaceholder = false,
  className,
}: CvPreviewProps): JSX.Element => {
  const { outer, sheet, scale, height } = useSheetScale();
  const shownHeight = (frame === "page" ? A4.height : height) * scale;

  return (
    <div
      ref={outer}
      className={cn("relative w-full overflow-hidden", className)}
      style={{
        // Paper is white: it is a document, not a page surface.
        backgroundColor: CV_COLOURS.paper,
        height: scale ? shownHeight : undefined,
        aspectRatio: scale ? undefined : `${A4.width} / ${A4.height}`,
      }}
    >
      <div
        ref={sheet}
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: A4.width, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}
      >
        <CvSheet cv={cv} copy={copy} ui={htmlPrimitives} namePlaceholder={namePlaceholder} />
      </div>
    </div>
  );
};
