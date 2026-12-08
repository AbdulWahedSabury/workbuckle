import { z } from "zod";

/** Longest "who are you hiring" text the talent pool search accepts. */
export const MAX_TALENT_QUERY_LENGTH = 300;

/**
 * The talent pool's `?q=` search: what an employer is hiring for, e.g.
 * "Experienced bartender, cocktails, English and Greek". Whitespace is collapsed;
 * fewer than 3 characters is treated as no search.
 */
export const talentMatchQuerySchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(3).max(MAX_TALENT_QUERY_LENGTH));
