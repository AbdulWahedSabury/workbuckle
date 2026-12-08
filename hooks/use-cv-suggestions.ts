"use client";

// The suggestions for one panel of the CV editor: the built-in library first, then AI on request.
// Usage: const { library, shown, titles, ai } = useCvSuggestions({ kind: "duties", query, locale });
//
// - library: undefined while the library file loads, null for a language without one.
// - shown: the best library match, else the AI answer for this exact search, else null.
// - titles: every job (or course) in the library, for the search box's list.
// - ai: whether AI can be asked for this search (no library match, search long enough), its
//   status, and ask() to fetch suggestions. One call per click; an answer is kept per search for
//   this visit, so going back to a search does not call again.
import { useCallback, useEffect, useMemo, useState } from "react";
import { suggestCvWithAi } from "@/lib/cv-builder/suggest-action";
import {
  findCvSuggestions,
  libraryTitles,
  loadCvSuggestionLibrary,
  normaliseTitle,
  type CvSuggestionLibrary,
  type CvSuggestionMatch,
} from "@/lib/cv-builder/suggestion-library";
import { CV_MIN_QUERY, type CvWritingKind } from "@/lib/cv-builder/suggestions";
import type { Locale } from "@/types/locale";

export type CvAiStatus = "idle" | "loading" | "empty" | "failed" | "rate_limited";

export type CvAiState = { available: boolean; status: CvAiStatus; ask: () => void };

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

/** AI answers and request status, per search, for one panel. */
const useAiSuggestions = (
  kind: CvWritingKind,
  words: string,
  locale: Locale,
): { answer: CvSuggestionMatch | null; status: CvAiStatus; ask: () => void } => {
  const key = `${locale}|${normaliseTitle(words)}`;
  const [answers, setAnswers] = useState<Record<string, CvSuggestionMatch>>({});
  const [statuses, setStatuses] = useState<Record<string, CvAiStatus>>({});

  const ask = useCallback(() => {
    setStatuses((current) => ({ ...current, [key]: "loading" }));
    void suggestCvWithAi({ kind, query: words, locale })
      .then((result) => {
        if (result.status === "success" && result.items.length === 0) {
          setStatuses((current) => ({ ...current, [key]: "empty" }));
        } else if (result.status === "success") {
          setAnswers((current) => ({ ...current, [key]: { key: `ai:${key}`, title: result.title, items: result.items } }));
          setStatuses((current) => ({ ...current, [key]: "idle" }));
        } else {
          setStatuses((current) => ({ ...current, [key]: result.status === "rate_limited" ? "rate_limited" : "failed" }));
        }
      })
      .catch(() => setStatuses((current) => ({ ...current, [key]: "failed" })));
  }, [key, kind, words, locale]);

  return { answer: answers[key] ?? null, status: statuses[key] ?? "idle", ask };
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
  ai: CvAiState;
} {
  const library = useLibrary(locale);
  const words = query.trim();
  const fromLibrary = useMemo(() => (library ? findCvSuggestions(library, kind, words) : null), [library, kind, words]);
  const titles = useMemo(() => (library ? libraryTitles(library, kind) : []), [library, kind]);
  const { answer, status, ask } = useAiSuggestions(kind, words, locale);

  const available = library !== undefined && !fromLibrary && words.length >= CV_MIN_QUERY;
  return { library, shown: fromLibrary ?? (available ? answer : null), titles, ai: { available, status, ask } };
}
