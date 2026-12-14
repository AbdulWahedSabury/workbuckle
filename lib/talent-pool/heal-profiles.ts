import "server-only";
import { after } from "next/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { generateTalentProfile } from "@/lib/talent-pool/anonymize";
import { IN_POOL } from "@/lib/talent-pool/in-pool";

/** At most this many profiles are built per page view, so one visit never fans out into many OpenAI calls. */
const BATCH_SIZE = 3;
/** A person whose build failed is tried again after this long, not on every page view. */
const RETRY_AFTER_MS = 15 * 60_000;

/** When each person was last tried by this server process. */
const lastTried = new Map<string, number>();

/**
 * People who belong on the public talent pool but have no profile because its
 * build never finished (OpenAI failed, or the server stopped mid-way): open,
 * nothing in progress, CV text read, and no profile attempt recorded.
 */
const missingProfileWhere = {
  ...IN_POOL,
  status: "open",
  cvText: { not: null },
  talentProfileAt: null,
} satisfies Prisma.CandidateWhereInput;

/** Ids of up to BATCH_SIZE people missing a profile who weren't tried in the last RETRY_AFTER_MS. */
async function idsToHeal(now: number): Promise<string[]> {
  const recent = [...lastTried].filter(([, at]) => now - at < RETRY_AFTER_MS).map(([id]) => id);
  const rows = await prisma.candidate.findMany({
    where: { ...missingProfileWhere, id: { notIn: recent } },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE,
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

async function healMissingProfiles(): Promise<void> {
  const now = Date.now();
  const ids = await idsToHeal(now);
  // Marked before building, so a page view arriving meanwhile doesn't build the same profiles.
  ids.forEach((id) => lastTried.set(id, now));
  for (const id of ids) {
    await generateTalentProfile(id).catch((error: unknown) =>
      console.error(`Talent pool: could not build the profile of ${id}.`, error)
    );
  }
}

/**
 * After the response is sent, builds the missing profiles of people who should
 * be on the public talent pool, so a failed background build heals itself the
 * next time the talent pool is viewed instead of needing npm run talent:backfill.
 */
export function scheduleMissingTalentProfiles(): void {
  after(() =>
    healMissingProfiles().catch((error: unknown) => console.error("Talent pool: could not look for missing profiles.", error))
  );
}
