import "server-only";
import { prisma } from "@/lib/prisma";
import type { CvAiAnswer } from "@/schemas/CvSuggestSchema";
import { cvAiAnswerSchema } from "@/schemas/CvSuggestSchema";

// Shared cache of CV Builder AI suggestions (CvSuggestion), so every visitor and every server
// instance reuses one answer per search instead of each paying for its own OpenAI call.
// Usage: await findCachedSuggestion(key, version); await saveCachedSuggestion(key, version, answer, ttlMs);
//
// - A row from another model or prompt version is a miss, so changing either refreshes answers.
// - Expired rows are a miss too and are overwritten on the next call; deleteExpiredSuggestions
//   removes the rest now and then.

/** The stored answer for this search, or null when there is none, it expired or is from another version. */
export async function findCachedSuggestion(key: string, version: string): Promise<CvAiAnswer | null> {
  const row = await prisma.cvSuggestion.findUnique({
    where: { key },
    select: { version: true, title: true, items: true, expiresAt: true },
  });
  if (!row || row.version !== version || row.expiresAt <= new Date()) return null;
  const parsed = cvAiAnswerSchema.safeParse({ title: row.title, items: row.items });
  return parsed.success ? parsed.data : null;
}

/** Stores an answer for `ttlMs`, replacing an older or expired one. */
export async function saveCachedSuggestion(key: string, version: string, answer: CvAiAnswer, ttlMs: number): Promise<void> {
  const data = { version, title: answer.title, items: answer.items, expiresAt: new Date(Date.now() + ttlMs) };
  await prisma.cvSuggestion.upsert({ where: { key }, create: { key, ...data }, update: data });
}

/** Removes expired answers; returns how many. */
export async function deleteExpiredSuggestions(): Promise<number> {
  const { count } = await prisma.cvSuggestion.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  return count;
}
