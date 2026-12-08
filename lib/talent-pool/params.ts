import { talentMatchQuerySchema } from "@/schemas/TalentMatchSchema";

/** A `?page=` search param as a positive integer; 1 when missing or invalid. */
export function parsePageParam(value: string | string[] | undefined): number {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/** The `?q=` talent search, tidied; null when missing, too short or too long. */
export function parseQueryParam(value: string | string[] | undefined): string | null {
  const parsed = talentMatchQuerySchema.safeParse(Array.isArray(value) ? value[0] : value);
  return parsed.success ? parsed.data : null;
}
