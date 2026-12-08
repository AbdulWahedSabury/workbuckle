// Writing help for the CV editor: what each suggestion panel searches for, and how a suggestion
// goes into a field and comes out again, so a panel works like a list of switches.
// Usage:
//   defaultCvSearch(cv, "duties", job.id)
//   isLineIn(job.description, line); toggleLine(job.description, line, CV_LIMITS.description)
//   isTextIn(cv.summary, paragraph); toggleText(cv.summary, paragraph, CV_LIMITS.paragraph)
//
// - Kinds: "summary" (profile paragraphs), "duties" (lines for a job), "education" (lines for a
//   course) and "skills".
// - Lines: a suggestion is one line of the field. Adding appends it on a new line; removing
//   deletes that line. Matching ignores case and spaces at the ends.
// - Text (the profile): a suggestion is a paragraph. Adding puts it after what is there with one
//   space; removing cuts it out and tidies the spaces.
// - Nothing is added past the field's limit: the field stays as it was.
import type { CvData } from "@/lib/cv-builder/model";

export type CvWritingKind = "summary" | "duties" | "education" | "skills";

/** Shortest search worth answering: one letter matches nothing useful. */
export const CV_MIN_QUERY = 2;

/** What a panel searches for at first: the job title, the job wanted, or the course. */
export const defaultCvSearch = (cv: CvData, kind: CvWritingKind, entryId?: string): string => {
  switch (kind) {
    case "duties":
      return cv.experience.find(({ id }) => id === entryId)?.role.trim() ?? "";
    case "education":
      return cv.education.find(({ id }) => id === entryId)?.qualification.trim() ?? "";
    case "summary":
    case "skills": {
      const firstRole = cv.experience.find(({ role }) => role.trim() !== "")?.role ?? "";
      return (cv.personal.headline || firstRole).trim();
    }
  }
};

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

const lines = (text: string): string[] => text.split("\n");

export const isLineIn = (text: string, line: string): boolean => lines(text).some((row) => same(row, line));

export const toggleLine = (text: string, line: string, max: number): string => {
  if (isLineIn(text, line)) {
    return lines(text)
      .filter((row) => !same(row, line))
      .join("\n")
      .replace(/^\n+|\n+$/g, "");
  }
  const next = text.trim() ? `${text.replace(/\n+$/, "")}\n${line.trim()}` : line.trim();
  return next.length <= max ? next : text;
};

const squash = (text: string): string => text.replace(/\s+/g, " ").trim();

export const isTextIn = (text: string, part: string): boolean =>
  squash(text).toLowerCase().includes(squash(part).toLowerCase());

export const toggleText = (text: string, part: string, max: number): string => {
  const whole = squash(text);
  const piece = squash(part);
  if (isTextIn(whole, piece)) {
    const at = whole.toLowerCase().indexOf(piece.toLowerCase());
    return squash(`${whole.slice(0, at)} ${whole.slice(at + piece.length)}`);
  }
  const next = whole ? `${text.trimEnd()} ${piece}` : piece;
  return next.length <= max ? next : text;
};
