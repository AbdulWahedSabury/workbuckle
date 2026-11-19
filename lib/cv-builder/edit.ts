// Pure changes to a CV, used by the editor with updateCvDraft (lib/cv-builder/storage.ts).
// Usage: updateCvDraft((cv) => setPersonal(cv, "email", value)).
// Each returns a new CvData and never changes the one it is given, so React sees every change.
import {
  CV_LIMITS,
  newEntry,
  type CvData,
  type CvEntry,
  type CvListKey,
  type CvPersonal,
} from "@/lib/cv-builder/model";
import { toggleLine } from "@/lib/cv-builder/suggestions";

export type EntryPatch<K extends CvListKey> = Partial<Omit<CvEntry<K>, "id">>;

/** The entries of a list, typed as one array (TypeScript cannot narrow cv[list] on its own). */
const entriesOf = <K extends CvListKey>(cv: CvData, list: K): CvEntry<K>[] =>
  cv[list] as CvEntry<K>[];

export const setPersonal = <F extends keyof CvPersonal>(
  cv: CvData,
  field: F,
  value: CvPersonal[F],
): CvData => ({ ...cv, personal: { ...cv.personal, [field]: value } });

export const setSummary = (cv: CvData, summary: string): CvData => ({ ...cv, summary });

/** Adds an empty entry at the end of a list, up to the limit. Returns the CV and the new id. */
export const addEntry = <K extends CvListKey>(
  cv: CvData,
  list: K,
): { cv: CvData; id: string | null } => {
  if (cv[list].length >= CV_LIMITS.entries) return { cv, id: null };
  const entry = newEntry[list]();
  return { cv: { ...cv, [list]: [...cv[list], entry] }, id: entry.id };
};

export const updateEntry = <K extends CvListKey>(
  cv: CvData,
  list: K,
  id: string,
  patch: EntryPatch<K>,
): CvData => ({
  ...cv,
  [list]: entriesOf(cv, list).map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
});

export const removeEntry = <K extends CvListKey>(cv: CvData, list: K, id: string): CvData => ({
  ...cv,
  [list]: entriesOf(cv, list).filter((entry) => entry.id !== id),
});

/** Moves an entry one place up (-1) or down (1). Does nothing at either end. */
export const moveEntry = <K extends CvListKey>(
  cv: CvData,
  list: K,
  id: string,
  by: -1 | 1,
): CvData => {
  const entries = [...entriesOf(cv, list)];
  const from = entries.findIndex((entry) => entry.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= entries.length) return cv;
  [entries[from], entries[to]] = [entries[to], entries[from]];
  return { ...cv, [list]: entries };
};

/** Where a skill is on the CV (ignoring case and outer spaces), or -1. */
export const skillIndex = (cv: CvData, skill: string): number =>
  cv.skills.findIndex((existing) => existing.toLowerCase() === skill.trim().toLowerCase());

/** Adds a skill, trimmed, unless it is empty, already there (any case) or over the limit. */
export const addSkill = (cv: CvData, skill: string): CvData => {
  const value = skill.trim().slice(0, CV_LIMITS.skill);
  if (!value || skillIndex(cv, value) >= 0 || cv.skills.length >= CV_LIMITS.skills) return cv;
  return { ...cv, skills: [...cv.skills, value] };
};

export const removeSkill = (cv: CvData, index: number): CvData => ({
  ...cv,
  skills: cv.skills.filter((_, at) => at !== index),
});

/** Adds the skill when it is missing, removes it when it is there. */
export const toggleSkill = (cv: CvData, skill: string): CvData => {
  const at = skillIndex(cv, skill);
  return at >= 0 ? removeSkill(cv, at) : addSkill(cv, skill);
};

/** Puts a suggested line into a job's or school's description, or takes it out. */
export const toggleEntryLine = (
  cv: CvData,
  list: "experience" | "education",
  id: string,
  line: string,
): CvData => {
  const entry = cv[list].find((item) => item.id === id);
  if (!entry) return cv;
  return updateEntry(cv, list, id, {
    description: toggleLine(entry.description, line, CV_LIMITS.description),
  });
};
