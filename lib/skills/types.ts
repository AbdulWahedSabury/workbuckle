import type { Prisma } from '@/lib/generated/prisma/client';

/** The Prisma client or an open transaction, so callers can compose skill writes into theirs. */
export type Db = Prisma.TransactionClient;

export type SkillErrorCode =
  | 'invalid'
  | 'duplicate_name'
  | 'slug_required'
  | 'slug_taken'
  | 'alias_taken'
  | 'not_found'
  | 'in_use';

/** Expected failures come back as values; anything else (database down, bugs) throws. */
export type SkillResult<T> = { ok: true; value: T } | { ok: false; error: SkillErrorCode; message: string };

export const ok = <T>(value: T): SkillResult<T> => ({ ok: true, value });
export const fail = <T = never>(error: SkillErrorCode, message: string): SkillResult<T> => ({
  ok: false,
  error,
  message,
});

export const skillSummarySelect = {
  id: true,
  name: true,
  slug: true,
  category: true,
} as const satisfies Prisma.SkillSelect;

export type SkillSummary = Prisma.SkillGetPayload<{ select: typeof skillSummarySelect }>;

/** A skill with its name in the requested locale (the English name when there is none). */
export type SkillLabel = SkillSummary & { label: string };
