import "server-only";
import { prisma } from "@/lib/prisma";
import { talentProfileSchema, type TalentProfile } from "@/schemas/TalentProfileSchema";

/**
 * The cached profile for this CV file, or null on a miss: no row, a row made
 * by a different model or prompt version, or a stored profile that no longer
 * passes validation. Only successful extractions are ever stored.
 */
export async function findCachedProfile(fileHash: string, version: string): Promise<TalentProfile | null> {
  const row = await prisma.cvExtraction.findUnique({ where: { fileHash }, select: { version: true, profile: true } });
  if (!row || row.version !== version) return null;
  const parsed = talentProfileSchema.safeParse(row.profile);
  return parsed.success ? parsed.data : null;
}

/** Stores a validated profile for this CV file, replacing an older version's. */
export async function saveCachedProfile(fileHash: string, version: string, profile: TalentProfile): Promise<void> {
  await prisma.cvExtraction.upsert({
    where: { fileHash },
    create: { fileHash, version, profile },
    update: { version, profile },
  });
}

/**
 * Deletes cached extractions whose CV file no candidate has any more, e.g.
 * after a person is deleted or uploads a different CV. Keeps what OpenAI
 * produced from a CV no longer than the CV itself.
 */
export async function removeUnusedCachedProfiles(fileHashes: (string | null | undefined)[]): Promise<void> {
  const hashes = [...new Set(fileHashes.filter((hash): hash is string => Boolean(hash)))];
  if (hashes.length === 0) return;
  const used = await prisma.candidate.findMany({ where: { cvHash: { in: hashes } }, select: { cvHash: true } });
  const usedSet = new Set(used.map((c) => c.cvHash));
  const unused = hashes.filter((hash) => !usedSet.has(hash));
  if (unused.length > 0) await prisma.cvExtraction.deleteMany({ where: { fileHash: { in: unused } } });
}
