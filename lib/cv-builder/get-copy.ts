import "server-only";

// The CV Builder's words and language for its pages (Server Components), which pass them to the
// client components as props.
// Usage: const { copy, locale } = await loadCvBuilder();
//
// Both languages are checked against the English shape at build time (`satisfies`), so a missing
// or renamed line in Greek fails the typecheck instead of showing an empty label.
import { getLocale } from "next-intl/server";
import el from "@/lang/el.json";
import en from "@/lang/en.json";
import type { CvBuilderCopy } from "@/lib/cv-builder/copy";
import { defaultLocale, locales, type Locale } from "@/types/locale";

const COPY = {
  en: en.cvBuilder,
  el: el.cvBuilder,
} satisfies Record<Locale, CvBuilderCopy>;

const isLocale = (value: string): value is Locale => (locales as readonly string[]).includes(value);

export async function loadCvBuilder(): Promise<{ copy: CvBuilderCopy; locale: Locale }> {
  const value = await getLocale();
  const locale = isLocale(value) ? value : defaultLocale;
  return { copy: COPY[locale], locale };
}
