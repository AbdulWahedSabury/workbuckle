import "server-only";
import { embedText } from "@/lib/matching/embed";
import { matchPercent, toVectorLiteral } from "@/lib/matching/vector";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { BUSY_APPLICATION_STATUSES } from "./in-pool";
import {
  TALENT_PAGE_SIZE,
  pageBounds,
  publicTalentSelect,
  toPublicTalent,
  type PublicTalent,
  type PublicTalentPage,
} from "./public-talent";

// Talent pool search: an employer types what they're hiring for, and the open
// pool is ranked by how close each anonymised CV is to that text. The text is
// embedded once (one OpenAI call, about 50 tokens); paging through the results
// or repeating a search reuses the cached vector, so it costs nothing more.

export type TalentMatchResult =
  | { status: "ok"; result: PublicTalentPage }
  | { status: "rate_limited" }
  | { status: "failed" };

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

/** New searches (not cached ones) per network per hour; each costs an OpenAI call. */
const allowSearch = createRateLimiter("talent-matching", 30, 60 * 60 * 1000);

/** In memory, per server instance, keyed by the lower-cased search. Oldest entry first. */
const cache = new Map<string, { vector: number[]; expires: number }>();

function remember(key: string, vector: number[]): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { vector, expires: Date.now() + CACHE_TTL_MS });
}

/** The search's vector from the cache, else from OpenAI if this network is under its limit. */
async function queryVector(query: string, requestHeaders: Headers): Promise<number[] | "rate_limited" | null> {
  const key = query.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.vector;

  if (!(await allowSearch(clientIp(requestHeaders)))) return "rate_limited";
  try {
    const vector = await embedText(query);
    if (vector) remember(key, vector);
    return vector;
  } catch (error) {
    console.error("Talent pool search: could not embed the search.", error);
    return null;
  }
}

/** The public talent pool rule (see `listedTalentWhere`) as SQL, for indexed candidates only. */
function listedTalentSql(): Prisma.Sql {
  return Prisma.sql`status = 'open' AND talent_profile IS NOT NULL AND embedding IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "job_applications" a
      WHERE a.candidate_id = "candidates".id AND a.status = ANY(${BUSY_APPLICATION_STATUSES}::text[])
    )`;
}

/** One page of open, anonymised, indexed candidates, closest to `vector` first. */
async function rankTalent(vector: number[], page: number): Promise<PublicTalentPage> {
  const literal = toVectorLiteral(vector);
  const listed = listedTalentSql();
  const [{ total }] = await prisma.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS total FROM "candidates"
    WHERE ${listed}`;
  const { current, totalPages } = pageBounds(page, total);

  const ranked = await prisma.$queryRaw<{ id: string; similarity: number }[]>`
    SELECT id, (1 - (embedding <=> ${literal}::vector))::float8 AS similarity
    FROM "candidates"
    WHERE ${listed}
    ORDER BY embedding <=> ${literal}::vector
    LIMIT ${TALENT_PAGE_SIZE} OFFSET ${(current - 1) * TALENT_PAGE_SIZE}`;

  const rows = await prisma.candidate.findMany({
    where: { id: { in: ranked.map((r) => r.id) } },
    select: publicTalentSelect,
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items = ranked.flatMap((r): PublicTalent[] => {
    const row = byId.get(r.id);
    const talent = row ? toPublicTalent(row) : null;
    return talent ? [{ ...talent, match: matchPercent(r.similarity) }] : [];
  });
  return { items, page: current, totalPages };
}

/** The talent pool ranked against an employer's search (see the top of this file). */
export async function matchTalent(query: string, page: number, requestHeaders: Headers): Promise<TalentMatchResult> {
  const vector = await queryVector(query, requestHeaders);
  if (vector === "rate_limited") return { status: "rate_limited" };
  if (!vector) return { status: "failed" };
  return { status: "ok", result: await rankTalent(vector, page) };
}
