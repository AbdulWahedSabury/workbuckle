// The CV Builder's data: what a visitor types, as one plain object kept in their own browser
// (lib/cv-builder/storage.ts) and drawn by components/cv-builder/document/CvSheet.tsx as both the
// live preview and the PDF.
// Usage: const cv = emptyCv("harbour"); parseCv(json) for anything read back from storage.
//
// - CV_LIMITS caps every field. The editor uses the same numbers as maxLength, and parseCv drops
//   anything that does not fit, so a damaged or hand-edited draft can never break the page.
// - Bump CV_VERSION when the shape changes in a way old drafts cannot follow: parseCv then starts
//   the visitor on a new, empty CV instead of loading the old one wrongly.
import { z } from "zod";

const CV_VERSION = 1;

/** Longest text per field, in characters. Shared by the schema and the inputs. */
export const CV_LIMITS = {
  short: 120,
  date: 20,
  url: 300,
  paragraph: 1500,
  description: 3000,
  skill: 60,
  /** Entries per list (jobs, schools, certificates, languages). */
  entries: 20,
  skills: 40,
  /** A photo as a data URL, after the editor shrinks it (about 30 to 80 KB). */
  photo: 400_000,
} as const;

export const CV_LANGUAGE_LEVELS = ["native", "c2", "c1", "b2", "b1", "a2", "a1"] as const;

export type CvLanguageLevel = (typeof CV_LANGUAGE_LEVELS)[number];

/** A field that falls back to empty text when it is missing, not text, or too long. */
const text = (max: number) => z.string().max(max).catch("");
const id = z.string().min(1).max(40);
const list = <T extends z.ZodTypeAny>(item: T) =>
  z.array(item).max(CV_LIMITS.entries).catch([]);

const experienceSchema = z.object({
  id,
  role: text(CV_LIMITS.short),
  employer: text(CV_LIMITS.short),
  city: text(CV_LIMITS.short),
  start: text(CV_LIMITS.date),
  end: text(CV_LIMITS.date),
  current: z.boolean().catch(false),
  description: text(CV_LIMITS.description),
});

const educationSchema = z.object({
  id,
  qualification: text(CV_LIMITS.short),
  school: text(CV_LIMITS.short),
  city: text(CV_LIMITS.short),
  start: text(CV_LIMITS.date),
  end: text(CV_LIMITS.date),
  description: text(CV_LIMITS.description),
});

const certificateSchema = z.object({
  id,
  name: text(CV_LIMITS.short),
  issuer: text(CV_LIMITS.short),
  year: text(CV_LIMITS.date),
});

const languageSchema = z.object({
  id,
  name: text(CV_LIMITS.short),
  level: z.enum(CV_LANGUAGE_LEVELS).catch("b1"),
});

const personalSchema = z.object({
  firstName: text(CV_LIMITS.short),
  lastName: text(CV_LIMITS.short),
  headline: text(CV_LIMITS.short),
  email: text(CV_LIMITS.short),
  phone: text(CV_LIMITS.short),
  city: text(CV_LIMITS.short),
  country: text(CV_LIMITS.short),
  website: text(CV_LIMITS.url),
  /** A JPEG data URL, or null. Shown only by templates with a photo. */
  photo: z.string().startsWith("data:image/").max(CV_LIMITS.photo).nullable().catch(null),
});

export const cvSchema = z.object({
  version: z.literal(CV_VERSION),
  /** A key of CV_TEMPLATES (lib/cv-builder/templates.ts). Unknown keys fall back to the default. */
  template: text(40),
  personal: personalSchema,
  summary: text(CV_LIMITS.paragraph),
  experience: list(experienceSchema),
  education: list(educationSchema),
  certificates: list(certificateSchema),
  skills: z.array(z.string().max(CV_LIMITS.skill)).max(CV_LIMITS.skills).catch([]),
  languages: list(languageSchema),
});

export type CvData = z.infer<typeof cvSchema>;
export type CvPersonal = CvData["personal"];
export type CvExperience = CvData["experience"][number];
export type CvEducation = CvData["education"][number];
export type CvCertificate = CvData["certificates"][number];
export type CvLanguage = CvData["languages"][number];

/** The lists a visitor can add entries to. */
export type CvListKey = "experience" | "education" | "certificates" | "languages";

/** One entry of a list, e.g. CvEntry<"experience"> is a job. */
export type CvEntry<K extends CvListKey> = CvData[K][number];

/** A short random id for list entries (React keys and edits). */
const newId = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** An empty entry for each list. */
export const newEntry = {
  experience: (): CvExperience => ({
    id: newId(),
    role: "",
    employer: "",
    city: "",
    start: "",
    end: "",
    current: false,
    description: "",
  }),
  education: (): CvEducation => ({
    id: newId(),
    qualification: "",
    school: "",
    city: "",
    start: "",
    end: "",
    description: "",
  }),
  certificates: (): CvCertificate => ({ id: newId(), name: "", issuer: "", year: "" }),
  languages: (): CvLanguage => ({ id: newId(), name: "", level: "b1" }),
} satisfies { [K in CvListKey]: () => CvEntry<K> };

export const emptyCv = (template: string): CvData => ({
  version: CV_VERSION,
  template,
  personal: {
    firstName: "",
    lastName: "",
    headline: "",
    email: "",
    phone: "",
    city: "",
    country: "",
    website: "",
    photo: null,
  },
  summary: "",
  experience: [],
  education: [],
  certificates: [],
  skills: [],
  languages: [],
});

/** A saved draft, checked field by field. null when it is missing, unreadable or from an old version. */
export const parseCv = (value: unknown): CvData | null => {
  const result = cvSchema.safeParse(value);
  return result.success ? result.data : null;
};

// ------------------------------------------------------------------ text helpers

type NameParts = Pick<CvPersonal, "firstName" | "lastName">;

export const fullName = ({ firstName, lastName }: NameParts): string =>
  [firstName, lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");

/** One bullet per line, without any bullet character the visitor typed at the start of the line. */
export const toBullets = (description: string): string[] =>
  description
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*–·]\s*/, "").trim())
    .filter(Boolean);

/** "03/2021 – Present", "2019 – 2021", "2019", or "" when there are no dates. */
export const dateRange = (start: string, end: string, current: boolean, present: string): string => {
  const to = current ? present : end.trim();
  return [start.trim(), to].filter(Boolean).join(" – ");
};

/** Parts joined with a separator, skipping empty ones: joinParts(["Larnaca", "", "Cyprus"]). */
export const joinParts = (parts: string[], separator = ", "): string =>
  parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(separator);

/** The PDF's file name: "Anna-Petrou-CV.pdf". Letters from any alphabet are kept. */
export const cvFileName = (personal: NameParts): string => {
  const name = fullName(personal)
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${name || "CV"}-CV.pdf`;
};

/** Whether the CV has the one thing a download needs: a first and last name. */
export const hasName = (personal: CvPersonal): boolean =>
  Boolean(personal.firstName.trim() && personal.lastName.trim());
