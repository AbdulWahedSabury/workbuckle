import 'server-only';
import { isForeignKeyViolation, isUniqueViolation } from '@/lib/admin/form';
import type { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';

/** What a user's own profile lookup returns. Leaves out the CV text, vector and talent profile. */
const userCandidateSelect = {
  id: true,
  userId: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  status: true,
} satisfies Prisma.CandidateSelect;

export type UserCandidate = Prisma.CandidateGetPayload<{ select: typeof userCandidateSelect }>;

/** The candidate profile this user owns, or null when they have none. */
export async function findCandidateByUserId(userId: string): Promise<UserCandidate | null> {
  return prisma.candidate.findUnique({ where: { userId }, select: userCandidateSelect });
}

export type LinkCandidateResult =
  | 'linked'
  | 'candidate_not_found'
  | 'candidate_already_claimed'
  | 'user_already_has_candidate'
  | 'user_not_found';

/**
 * Gives a guest candidate to a user. Never moves a candidate from one user to
 * another; linking the same pair again is a no-op. One conditional UPDATE plus the
 * unique index decide, so of two simultaneous claims exactly one wins.
 *
 * Does NOT check that the user is this person: callers must prove that first
 * (a matching email is not enough unless it is verified).
 *
 * Inside a transaction, pass `db` and roll back on any result but 'linked':
 * after a constraint violation Postgres refuses further statements in it.
 */
export async function linkCandidateToUser(
  candidateId: string,
  userId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<LinkCandidateResult> {
  try {
    const { count } = await db.candidate.updateMany({
      where: { id: candidateId, OR: [{ userId: null }, { userId }] },
      data: { userId },
    });
    if (count === 1) return 'linked';
  } catch (error) {
    if (isUniqueViolation(error)) return 'user_already_has_candidate';
    if (isForeignKeyViolation(error)) return 'user_not_found';
    throw error;
  }
  const exists = await db.candidate.count({ where: { id: candidateId } });
  return exists ? 'candidate_already_claimed' : 'candidate_not_found';
}
