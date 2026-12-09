import type { Prisma } from '@/lib/generated/prisma/client';
import { ACTIVE_APPLICATION_STATUSES } from '@/schemas/AdminSchemas';

/** Application statuses that take a person out of the talent pool: a job in progress, or hired. */
export const BUSY_APPLICATION_STATUSES: string[] = [...ACTIVE_APPLICATION_STATUSES, 'hired'];

/**
 * The talent pool: people free to put forward. Not hired, and no job in progress:
 * never assigned, or every application ended (rejected). Anyone with a pending,
 * in-review, submitted or interview application is under Candidates instead.
 * Shared by the admin People page and the public talent pool so they always agree.
 */
export const IN_POOL = {
  status: { not: 'hired' },
  applications: { none: { status: { in: BUSY_APPLICATION_STATUSES } } },
} satisfies Prisma.CandidateWhereInput;
