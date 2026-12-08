// What every piece of a CV sheet needs: the building blocks, the template, its sizes, the words,
// and the colours of the surface it sits on. Passed as `ctx` instead of closed over, so the pieces
// stay plain module-level components.
import type { CvPrimitives } from "@/components/cv-builder/document/primitives";
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import { joinParts, type CvData } from "@/lib/cv-builder/model";
import { CV_COLOURS, type CvSurface, type CvTemplateSpec } from "@/lib/cv-builder/templates";

/** Sizes in points, per density. */
export const sizesFor = (compact: boolean) => ({
  page: compact ? 34 : 42,
  name: compact ? 21 : 25,
  headline: compact ? 10.5 : 11.5,
  body: compact ? 8.8 : 9.4,
  small: compact ? 8 : 8.4,
  title: compact ? 10 : 10.5,
  caps: compact ? 7.6 : 8,
  section: compact ? 11 : 15,
  entry: compact ? 6 : 8,
  sidebar: 178,
  photo: 92,
  /** Width of the date column in "gutter" entries. */
  gutter: 76,
});

export type CvSizes = ReturnType<typeof sizesFor>;

export type Ctx = {
  ui: CvPrimitives;
  spec: CvTemplateSpec;
  s: CvSizes;
  copy: CvDocumentCopy;
};

/** Colours for things on one surface: the white page, or a template's sidebar or banner. */
export type Tone = {
  text: string;
  muted: string;
  /** Section titles. */
  accent: string;
  /** Fills: heading bars and underlines. */
  mark: string;
  /** Thin lines: rules and the timeline. */
  line: string;
};

export const pageTone = (spec: CvTemplateSpec): Tone => ({
  text: CV_COLOURS.ink,
  muted: CV_COLOURS.slate,
  accent: spec.accent,
  mark: spec.mark,
  line: CV_COLOURS.line,
});

/** The ink surface, for a sidebar or banner template that forgot to name one. */
const FALLBACK_SURFACE: CvSurface = {
  background: CV_COLOURS.ink,
  text: CV_COLOURS.paper,
  muted: CV_COLOURS.silver,
  accent: CV_COLOURS.orange,
  mark: CV_COLOURS.orange,
};

export const surfaceOf = (spec: CvTemplateSpec): CvSurface => spec.surface ?? FALLBACK_SURFACE;

export const surfaceTone = (spec: CvTemplateSpec): Tone => {
  const { text, muted, accent, mark } = surfaceOf(spec);
  return { text, muted, accent, mark, line: muted };
};

export const initials = (cv: CvData): string =>
  [cv.personal.firstName, cv.personal.lastName]
    .map((part) => part.trim().charAt(0).toUpperCase())
    .join("");

/** Email, phone, "City, Country" and website, without the empty ones. */
export const contactItems = (cv: CvData): string[] => {
  const { email, phone, city, country, website } = cv.personal;
  return [email, phone, joinParts([city, country]), website].map((item) => item.trim()).filter(Boolean);
};
