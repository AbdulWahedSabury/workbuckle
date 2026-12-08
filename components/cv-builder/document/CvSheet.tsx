// A CV drawn in one template, from the visitor's data. The same code makes the live preview, the
// template thumbnails (ui={htmlPrimitives}) and the PDF (the @react-pdf primitives in
// render-pdf.tsx), so what the visitor sees is what they download.
// Usage: <CvSheet cv={cv} copy={copy.document} ui={htmlPrimitives} />
//
// - The look comes from the template spec (lib/cv-builder/templates.ts). Add a template there,
//   not here.
// - ATS-friendly by construction: real text in reading order, standard section titles, skills as
//   words, not bars or icons.
import type { JSX } from "react";
import { cvContent } from "@/components/cv-builder/document/content";
import {
  BannerLayout,
  SidebarLayout,
  SingleLayout,
  SplitLayout,
  type LayoutProps,
} from "@/components/cv-builder/document/layouts";
import type { CvPrimitives } from "@/components/cv-builder/document/primitives";
import { sizesFor, type Ctx } from "@/components/cv-builder/document/sheet-context";
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import type { CvData } from "@/lib/cv-builder/model";
import { getCvTemplate, type CvTemplateSpec } from "@/lib/cv-builder/templates";

type CvSheetProps = {
  cv: CvData;
  copy: CvDocumentCopy;
  ui: CvPrimitives;
  /** Show "Your name" while the name is empty (the preview); the PDF needs a real name. */
  namePlaceholder?: boolean;
};

type LayoutKey = "sidebar" | "banner" | "split" | "single";

const LAYOUTS: Record<LayoutKey, (props: LayoutProps) => JSX.Element> = {
  sidebar: SidebarLayout,
  banner: BannerLayout,
  split: SplitLayout,
  single: SingleLayout,
};

const layoutKey = (spec: CvTemplateSpec): LayoutKey => {
  if (spec.layout !== "single") return spec.layout;
  return spec.header === "split" ? "split" : "single";
};

export const CvSheet = ({ cv, copy, ui, namePlaceholder = false }: CvSheetProps): JSX.Element => {
  const spec = getCvTemplate(cv.template);
  const ctx: Ctx = { ui, spec, s: sizesFor(spec.compact), copy };
  const Layout = LAYOUTS[layoutKey(spec)];
  return (
    <Layout
      ctx={ctx}
      cv={cv}
      content={cvContent(cv)}
      placeholder={namePlaceholder ? copy.namePlaceholder : ""}
    />
  );
};
