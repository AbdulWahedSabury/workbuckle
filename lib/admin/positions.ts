import 'server-only';
import type { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { personPositionsSchema } from '@/schemas/AdminSchemas';

type Tx = Prisma.TransactionClient;

/**
 * Gives a person the position of a job they applied for or were assigned to,
 * if the job has one. Inside the caller's transaction; a position they already
 * have is left as it is.
 */
export async function givePositionOfJob(tx: Tx, candidateId: string, jobId: string): Promise<void> {
  const job = await tx.job.findUnique({ where: { id: jobId }, select: { positionId: true } });
  if (!job?.positionId) return;
  await tx.candidatePosition.createMany({
    data: [{ candidateId, positionId: job.positionId }],
    skipDuplicates: true,
  });
}

/**
 * Gives a job's position to everyone who already applied for it: run when an
 * admin sets or changes the position on a job, so existing applicants become
 * filterable in the talent pool. Positions they had before are kept.
 */
export async function givePositionToApplicants(tx: Tx, jobId: string, positionId: string): Promise<void> {
  const applicants = await tx.jobApplication.findMany({ where: { jobId }, select: { candidateId: true } });
  if (!applicants.length) return;
  await tx.candidatePosition.createMany({
    data: applicants.map(({ candidateId }) => ({ candidateId, positionId })),
    skipDuplicates: true,
  });
}

/**
 * The positions chosen in a person form (one `positionId` entry each), or an
 * error when one is malformed or was deleted meanwhile.
 */
export async function readPositionIds(formData: FormData): Promise<{ ids: string[] } | { error: string }> {
  const parsed = personPositionsSchema.safeParse(formData.getAll('positionId'));
  if (!parsed.success) return { error: 'Choose valid positions.' };
  const ids = parsed.data;
  if (!ids.length) return { ids };
  const known = await prisma.position.count({ where: { id: { in: ids } } });
  return known === ids.length ? { ids } : { error: 'A position was deleted meanwhile. Choose again.' };
}

/** Sets exactly which positions a person has, inside the caller's transaction. */
export async function setPositionsOf(tx: Tx, candidateId: string, positionIds: string[]): Promise<void> {
  await tx.candidatePosition.deleteMany({ where: { candidateId, positionId: { notIn: positionIds } } });
  if (!positionIds.length) return;
  await tx.candidatePosition.createMany({
    data: positionIds.map((positionId) => ({ candidateId, positionId })),
    skipDuplicates: true,
  });
}
