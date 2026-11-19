// Types for the CV Builder's words, from "cvBuilder" in lang/en.json, and helpers that read them.
// Safe in client components: the JSON is imported for its type only. The words themselves are
// loaded on the server by getCvBuilderCopy (lib/cv-builder/get-copy.ts) and passed down as props.
//
// The English file defines the shape, so a renamed or missing line fails the build in every
// language (get-copy.ts checks each language against it).
import type en from "@/lang/en.json";
import { CV_LANGUAGE_LEVELS, emptyCv, type CvData, type CvLanguageLevel } from "@/lib/cv-builder/model";
import { DEFAULT_CV_TEMPLATE } from "@/lib/cv-builder/templates";

export type CvBuilderCopy = typeof en.cvBuilder;
export type CvStartCopy = CvBuilderCopy["start"];
export type CvEditorCopy = CvBuilderCopy["editor"];
export type CvDocumentCopy = CvBuilderCopy["document"];
export type CvSendCopy = CvBuilderCopy["send"];
export type CvDatePickerCopy = CvBuilderCopy["datePicker"];
export type CvAssistCopy = CvEditorCopy["assist"];

/** The editor's steps, in order. Their words are cvBuilder.editor.steps, under the same keys. */
export const CV_STEPS = ["contact", "profile", "experience", "education", "skills", "finish"] as const;

export type CvStepKey = (typeof CV_STEPS)[number];

export const isCvStepKey = (key: string): key is CvStepKey =>
  (CV_STEPS as readonly string[]).includes(key);

/** The label for a language level, e.g. "C1 Advanced". */
export const levelLabel = (copy: CvDocumentCopy, level: CvLanguageLevel): string => copy.levels[level];

const isLanguageLevel = (level: string): level is CvLanguageLevel =>
  (CV_LANGUAGE_LEVELS as readonly string[]).includes(level);

/** The sample CV the template picker draws each template with, until the visitor has a name. */
export const sampleCv = (copy: CvBuilderCopy, template: string): CvData => {
  const { sample } = copy;
  const base = emptyCv(template || DEFAULT_CV_TEMPLATE);

  return {
    ...base,
    personal: { ...base.personal, ...sample.personal },
    summary: sample.summary,
    // Fixed ids, so the sample renders the same on the server and in the browser.
    experience: sample.experience.map((job, index) => ({ end: "", ...job, id: `sample-job-${index}` })),
    education: sample.education.map((school, index) => ({
      description: "",
      ...school,
      id: `sample-school-${index}`,
    })),
    certificates: sample.certificates.map((item, index) => ({ ...item, id: `sample-certificate-${index}` })),
    skills: sample.skills,
    languages: sample.languages.map((language, index) => ({
      name: language.name,
      level: isLanguageLevel(language.level) ? language.level : "b1",
      id: `sample-language-${index}`,
    })),
  };
};
