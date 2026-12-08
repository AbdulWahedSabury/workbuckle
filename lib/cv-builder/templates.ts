// CV templates as data. Each template is a small spec (layout, colours, heading style, photo)
// that components/cv-builder/document/CvSheet.tsx reads to draw both the live preview and the
// PDF, so a template is one entry here, never two components to keep in step.
// Usage: const template = getCvTemplate(cv.template).
//
// To add a template: add a spec under a new key here, and its name and line under
// cvBuilder.templates.items in lang/en.json and lang/el.json with the same key.
// tests/unit/cv-builder.test.ts fails while the lists differ.
//
// Colours: the Work Buckle palette on white paper (a CV is printed, so the page is always white).
// Brand orange fails contrast as small text on white, so on the paper it is only a fill (`mark`:
// bars, underlines, bands); headings on paper use ink or slate (`accent`). On the dark ink
// surface orange is readable, so sidebar and banner headings may use it.

/** Work Buckle colours as the CV uses them. Hex, because the PDF needs plain values. */
export const CV_COLOURS = {
  paper: "#FFFFFF",
  ink: "#0E0E0E",
  slate: "#505050",
  line: "#D4D4D4",
  mist: "#F6F6F6",
  silver: "#BDBDBD",
  orange: "#FC701C",
} as const;

export type CvLayout =
  /** One column: name, then every section. */
  | "single"
  /** A coloured column on one side (photo, contact, skills, languages, certificates). */
  | "sidebar"
  /** A coloured band across the top holding the name, then one column. */
  | "banner";

/** A sidebar or banner background with the colours of the text on it. */
export type CvSurface = {
  background: string;
  text: string;
  muted: string;
  /** Section titles on the surface. */
  accent: string;
  /** Fills (heading bars, underlines) on the surface. */
  mark: string;
  /** A thin line where a light sidebar meets the page. */
  edge?: string;
};

export type CvTemplateSpec = {
  layout: CvLayout;
  /** Where the name block sits. Used by "single". */
  align: "start" | "center";
  /**
   * How section titles look:
   * - "rule": title, then a thin line under it
   * - "caps": small upper-case, widely spaced label
   * - "underline": title with a short bar in the mark colour under it
   * - "bar": a short upright bar in the mark colour before the title
   */
  heading: "rule" | "caps" | "underline" | "bar";
  /** Colour of section titles on the white page. Must be readable as small text. */
  accent: string;
  /** Colour of fills on the white page (heading bars and underlines). */
  mark: string;
  /** The sidebar or banner. Required by "sidebar" and "banner". */
  surface?: CvSurface;
  /** Which side the sidebar sits on. Used by "sidebar"; left when not set. */
  side?: "left" | "right";
  /**
   * Where the dates of a job or school go:
   * - "inline" (default): on the title line, at the right
   * - "gutter": in a narrow column on the left, with a timeline line beside the entry
   */
  dates?: "inline" | "gutter";
  /** A larger name, for a more modern header. */
  largeName?: boolean;
  /**
   * The header of a "single" layout:
   * - "stacked" (default): name, then the contact line under it
   * - "split": name on the left, contact details stacked on the right
   */
  header?: "stacked" | "split";
  /** Shows the visitor's photo, when they added one. */
  photo: boolean;
  /** Tighter spacing, to fit more on a page. */
  compact: boolean;
};

const INK_SURFACE: CvSurface = {
  background: CV_COLOURS.ink,
  text: CV_COLOURS.paper,
  muted: CV_COLOURS.silver,
  accent: CV_COLOURS.orange,
  mark: CV_COLOURS.orange,
};

const ORANGE_SURFACE: CvSurface = {
  background: CV_COLOURS.orange,
  text: CV_COLOURS.ink,
  muted: CV_COLOURS.ink,
  accent: CV_COLOURS.ink,
  mark: CV_COLOURS.ink,
};

const MIST_SURFACE: CvSurface = {
  background: CV_COLOURS.mist,
  text: CV_COLOURS.ink,
  muted: CV_COLOURS.slate,
  accent: CV_COLOURS.ink,
  mark: CV_COLOURS.orange,
  edge: CV_COLOURS.line,
};

/** Shared by most templates: ink headings, orange fills. */
const ON_PAPER = { accent: CV_COLOURS.ink, mark: CV_COLOURS.orange } as const;

/** Every template, by key. The order here is the order of the template picker. */
export const CV_TEMPLATES = {
  harbour: { layout: "single", align: "start", heading: "rule", ...ON_PAPER, photo: false, compact: false },
  meridian: {
    layout: "sidebar",
    align: "start",
    heading: "caps",
    ...ON_PAPER,
    surface: INK_SURFACE,
    photo: true,
    compact: false,
  },
  summit: {
    layout: "banner",
    align: "start",
    heading: "caps",
    ...ON_PAPER,
    surface: INK_SURFACE,
    photo: true,
    compact: false,
  },
  ledger: { layout: "single", align: "center", heading: "underline", ...ON_PAPER, photo: false, compact: false },
  atlas: {
    layout: "sidebar",
    align: "start",
    heading: "underline",
    ...ON_PAPER,
    surface: ORANGE_SURFACE,
    photo: true,
    compact: false,
  },
  compass: {
    layout: "single",
    align: "start",
    heading: "caps",
    accent: CV_COLOURS.slate,
    mark: CV_COLOURS.orange,
    photo: false,
    compact: true,
  },
  horizon: {
    layout: "banner",
    align: "start",
    heading: "bar",
    ...ON_PAPER,
    surface: ORANGE_SURFACE,
    photo: true,
    compact: false,
    dates: "gutter",
    largeName: true,
  },
  beacon: {
    layout: "sidebar",
    align: "start",
    heading: "caps",
    ...ON_PAPER,
    surface: INK_SURFACE,
    side: "right",
    photo: false,
    compact: false,
    largeName: true,
  },
  tide: {
    layout: "sidebar",
    align: "start",
    heading: "bar",
    ...ON_PAPER,
    surface: MIST_SURFACE,
    photo: true,
    compact: false,
  },
  vector: {
    layout: "single",
    align: "start",
    heading: "caps",
    ...ON_PAPER,
    photo: false,
    compact: false,
    dates: "gutter",
    largeName: true,
  },
  keel: {
    layout: "single",
    align: "start",
    heading: "rule",
    ...ON_PAPER,
    photo: false,
    compact: false,
    header: "split",
    largeName: true,
  },
} satisfies Record<string, CvTemplateSpec>;

export type CvTemplateKey = keyof typeof CV_TEMPLATES;

export const CV_TEMPLATE_KEYS = Object.keys(CV_TEMPLATES) as CvTemplateKey[];

export const DEFAULT_CV_TEMPLATE: CvTemplateKey = "harbour";

export const isCvTemplateKey = (key: string): key is CvTemplateKey => Object.hasOwn(CV_TEMPLATES, key);

/** A template's spec by key, or the default template for an unknown key. */
export const getCvTemplate = (key: string): CvTemplateSpec =>
  CV_TEMPLATES[isCvTemplateKey(key) ? key : DEFAULT_CV_TEMPLATE];

/** A4 in PDF points (1/72 inch). The preview draws the page at the same size in CSS pixels. */
export const A4 = { width: 595.28, height: 841.89 } as const;
