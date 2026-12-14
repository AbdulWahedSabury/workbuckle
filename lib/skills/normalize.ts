// Pure helpers shared by the catalog, the resolver and tests. No database access.
import { slugify } from '@/lib/admin/form';

/**
 * The key two spellings of one skill share: Unicode NFKC (full-width and compatibility
 * forms folded), trimmed, inner whitespace collapsed to one space, lower-cased.
 * Punctuation is kept, so "C++", "C#" and "C" stay distinct.
 * Stored in skills.normalized_name, skill_aliases.normalized_alias and
 * skill_translations.normalized_name; the SQL CHECKs require lower(btrim(x)) = x.
 */
export function normalizeSkillName(input: string): string {
  return input.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * A URL slug for a skill name, or null when the name has no Latin letters or digits
 * (e.g. Greek only): the caller must then pass one. Punctuation is dropped ("C++" → "c"),
 * so a clash with an existing slug is reported and the caller picks another ("cpp").
 */
export function skillSlug(name: string): string | null {
  const slug = slugify(name);
  return slug.length > 0 ? slug : null;
}

/** Unique normalized terms, in first-seen order, blanks dropped. */
export function uniqueNormalized(terms: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const term of terms) {
    const key = normalizeSkillName(term);
    if (key && key.length <= 100) seen.add(key);
  }
  return [...seen];
}
