// The CV Builder's built-in suggestion library: ready-made duty lines, profiles and skills for
// common jobs, and lines for common courses. Free, instant and private: it ships with the site,
// so nothing the visitor searches for is sent anywhere.
// Usage:
//   hasCvSuggestions(locale)                                  // whether panels show at all
//   const library = await loadCvSuggestionLibrary(locale);    // null for a language without one
//   findCvSuggestions(library, "duties", "Head chef")         // { key, title, items } or null
//   libraryTitles(library, "duties")                          // titles, for the search list
//
// - The words live in lang/cv-suggestions/<locale>.json. Each job has a title, other names people
//   use for it (aliases), duties, profiles and skills; each course has a title, aliases and lines.
// - Loaded on demand (a separate chunk the browser fetches when a panel opens), so the rest of the
//   site never downloads it.
// - Matching ignores case, accents and punctuation. The best match wins: the exact name, then a
//   name inside the search ("Senior software engineer"), then a name that starts with the search
//   ("recep"), then shared words.
import type en from "@/lang/cv-suggestions/en.json";
import type { CvWritingKind } from "@/lib/cv-builder/suggestions";
import type { Locale } from "@/types/locale";

export type CvSuggestionLibrary = typeof en;

export type CvSuggestionMatch = { key: string; title: string; items: string[] };

/** Each language's library, loaded on first use. Greek has none until approved copy exists. */
const LOADERS: Record<Locale, (() => Promise<CvSuggestionLibrary>) | null> = {
  en: () => import("@/lang/cv-suggestions/en.json").then((module) => module.default),
  el: null,
};

const loaded = new Map<Locale, Promise<CvSuggestionLibrary | null>>();

/** Whether this language has a library. Without one the editor shows no suggestion panels. */
export const hasCvSuggestions = (locale: Locale): boolean => LOADERS[locale] !== null;

/** The library for this language (fetched once per visit), or null when there is none. */
export const loadCvSuggestionLibrary = (locale: Locale): Promise<CvSuggestionLibrary | null> => {
  let library = loaded.get(locale);
  if (!library) {
    library = LOADERS[locale]?.() ?? Promise.resolve(null);
    loaded.set(locale, library);
  }
  return library;
};

/** Lower case, no accents, letters and digits only, single spaces: "Café-bar " → "cafe bar". */
export const normaliseTitle = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

type Entry = CvSuggestionMatch & { names: string[] };

const jobItems = (job: CvSuggestionLibrary["jobs"][number], kind: CvWritingKind): string[] => {
  if (kind === "duties") return job.duties;
  if (kind === "summary") return job.profiles;
  return job.skills;
};

const entries = (library: CvSuggestionLibrary, kind: CvWritingKind): Entry[] =>
  kind === "education"
    ? library.courses.map(({ key, title, aliases, lines }) => ({
        key,
        title,
        names: [title, ...aliases].map(normaliseTitle),
        items: lines,
      }))
    : library.jobs.map((job) => ({
        key: job.key,
        title: job.title,
        names: [job.title, ...job.aliases].map(normaliseTitle),
        items: jobItems(job, kind),
      }));

/** How well a search matches one name. 0 is no match; higher is better. */
const score = (search: string, name: string): number => {
  if (!search || !name) return 0;
  if (search === name) return 1000;
  if (` ${search} `.includes(` ${name} `)) return 500 + name.length;
  if (search.length < 3) return 0;
  if (name.startsWith(search)) return 300 + search.length;
  if (name.includes(search)) return 200 + search.length;
  const words = new Set(name.split(" "));
  return search.split(" ").filter((word) => word.length >= 3 && words.has(word)).length * 50;
};

/** The best match for a search, with its suggestions, or null when nothing matches. */
export const findCvSuggestions = (
  library: CvSuggestionLibrary,
  kind: CvWritingKind,
  query: string,
): CvSuggestionMatch | null => {
  const search = normaliseTitle(query);
  let best: { entry: Entry; points: number } | null = null;
  for (const entry of entries(library, kind)) {
    const points = Math.max(...entry.names.map((name) => score(search, name)));
    if (points > 0 && (!best || points > best.points)) best = { entry, points };
  }
  if (!best) return null;
  const { key, title, items } = best.entry;
  return { key, title, items };
};

/** Every job title (or course title for "education"), for the search box's list. */
export const libraryTitles = (library: CvSuggestionLibrary, kind: CvWritingKind): string[] =>
  (kind === "education" ? library.courses : library.jobs).map(({ title }) => title);
