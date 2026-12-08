/**
 * Defence in depth after OpenAI anonymises a CV: anything that still looks like
 * an email, URL or phone number is blanked out. Year ranges ("2016 - 2020")
 * look like phone numbers to the pattern, so they are kept.
 */
const CONTACT_PATTERNS: RegExp[] = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/g, // email
  /(?:https?:\/\/|www\.)\S+/gi, // URL
];
const PHONE_LIKE = /\+?\(?\d[\d\s().-]{6,}\d/g;
const YEAR_RANGE = /^(?:19|20)\d{2}\s*[-–]\s*(?:19|20)\d{2}$/;

export const REMOVED = "[removed]";

export function scrubContacts(value: string): string {
  const withoutContacts = CONTACT_PATTERNS.reduce((out, pattern) => out.replace(pattern, REMOVED), value);
  return withoutContacts.replace(PHONE_LIKE, (match) => (YEAR_RANGE.test(match.trim()) ? match : REMOVED));
}

/** scrubContacts applied to every string inside a JSON value. */
export function scrubContactsDeep(value: unknown): unknown {
  if (typeof value === "string") return scrubContacts(value);
  if (Array.isArray(value)) return value.map(scrubContactsDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, scrubContactsDeep(inner)]));
  }
  return value;
}
