import 'server-only';
import { randomUUID } from 'node:crypto';
import { createAdminNotification } from '@/lib/admin/actions/notifications';
import { prisma } from '@/lib/prisma';
import { listedTalentWhere } from '@/lib/talent-pool/public-talent';
import type { TalentContactRequest } from '@/schemas/TalentContactRequestSchema';
import { enqueueOutboxEvent } from '@/lib/outbox/worker';

const oneLine = (value: string): string => value.replace(/[\r\n\t]+/g, ' ').trim();

/** True when the candidate is still listed in the public talent pool. */
export async function isListedTalent(candidateId: string): Promise<boolean> {
  const count = await prisma.candidate.count({ where: { ...listedTalentWhere, id: candidateId } });
  return count > 0;
}

async function queueTeamEmail(request: TalentContactRequest): Promise<boolean> {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_SENDER) return false;
  try {
    const eventId = randomUUID();
    await prisma.$transaction((tx) => enqueueOutboxEvent(tx, 'talent.contact.email', eventId, {
      name: oneLine(request.name), email: request.email, phone: oneLine(request.phone || ''),
      title: oneLine(request.title), candidateId: request.candidateId,
    }));
    return true;
  } catch {
    console.error('Talent contact email could not be queued.');
    return false;
  }
}

/**
 * Tells the admins someone wants a candidate's personal details: a panel alert linked to the
 * candidate, plus an email to the team. True when at least one of the two got through.
 */
export async function notifyTalentContactRequest(request: TalentContactRequest): Promise<boolean> {
  // The person's page; /admin/candidates/[id] takes an application id, not a person id.
  const adminLink = `/admin/people/${request.candidateId}`;
  const lines = [
    `Request: ${request.title}`,
    `From: ${request.name}`,
    `Email: ${request.email}`,
    `Phone: ${request.phone || 'not given'}`,
  ];
  const [notification, emailed] = await Promise.all([
    createAdminNotification({
      title: oneLine(`Contact request: ${request.title}`).slice(0, 200),
      message: lines.slice(0, 4).join('\n'),
      link: adminLink,
    }),
    queueTeamEmail(request),
  ]);
  return notification !== null || emailed;
}
