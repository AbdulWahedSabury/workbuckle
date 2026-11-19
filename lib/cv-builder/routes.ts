// The CV Builder's pages. Plain paths: next-intl's Link and useRouter (@/i18n/navigation) add the
// /el prefix for Greek.
export const CV_BUILDER_HREFS = {
  /** Start: create a new CV or continue the saved one. The /tools card links here. */
  start: "/tools/cv-builder",
  /** Choose a template, for a new CV or to change the template while editing. */
  templates: "/tools/cv-builder/templates",
  /** The step-by-step editor with the live preview and the download. */
  edit: "/tools/cv-builder/edit",
} as const;
