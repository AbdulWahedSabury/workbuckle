"use client";

// The suggestions for one panel of the CV editor, from the built-in library.
// Usage: const { library, shown, titles } = useCvSuggestions({ kind: "duties", query, locale });
//
// - library: undefined while the library file loads, null for a language without one.
// - shown: the best match ({ title, items }), or null when nothing matches.
// - titles: every job (or course) in the library, for the search box's list.
import { useEffect, useMemo, useState } from "react";
import {
  findCvSuggestions,
  libraryTitles,
  loadCvSuggestionLibrary,
  type CvSuggestionLibrary,
  type CvSuggestionMatch,
} from "@/lib/cv-builder/suggestion-library";
import type { CvWritingKind } from "@/lib/cv-builder/suggestions";
import type { Locale } from "@/types/locale";

/** The library for this language: undefined while loading, null when there is none. */
const useLibrary = (locale: Locale): CvSuggestionLibrary | null | undefined => {
  const [library, setLibrary] = useState<{ locale: Locale; value: CvSuggestionLibrary | null }>();
  useEffect(() => {
    let live = true;
    void loadCvSuggestionLibrary(locale).then((value) => {
      if (live) setLibrary({ locale, value });
    });
    return () => {
      live = false;
    };
  }, [locale]);
  return library?.locale === locale ? library.value : undefined;
};

export function useCvSuggestions({
  kind,
  query,
  locale,
}: {
  kind: CvWritingKind;
  query: string;
  locale: Locale;
}): {
  library: CvSuggestionLibrary | null | undefined;
  shown: CvSuggestionMatch | null;
  titles: string[];
} {
  const library = useLibrary(locale);
  const words = query.trim();
  const shown = useMemo(() => (library ? findCvSuggestions(library, kind, words) : null), [library, kind, words]);
  const titles = useMemo(() => (library ? libraryTitles(library, kind) : []), [library, kind]);
  return { library, shown, titles };
}
