import 'server-only';
import { prisma } from '@/lib/prisma';
import type { OutboxMessage } from './worker';

/** Durable, idempotent application notification consumer. The event UUID is its stable row id. */
export async function applicationNotification(message: OutboxMessage): Promise<void> {
  const application = await prisma.jobApplication.findUnique({
    where: { id: message.aggregateId },
    select: {
      id: true,
      candidate: { select: { firstName: true, lastName: true } },
      job: { select: { title: true } },
      events: { where: { note: { not: null } }, orderBy: { createdAt: 'asc' }, take: 1, select: { note: true } },
    },
  });
  if (!application) return;
  const warning = Boolean(application.events[0]?.note);
  const data = {
    title: warning ? 'New application: check the details' : 'New job application',
    message: warning
      ? `An application for ${application.job.title} needs a details check before it is submitted to the employer.`
      : `${application.candidate.firstName} ${application.candidate.lastName} applied for ${application.job.title}.`,
    type: warning ? 'WARNING' as const : 'SUCCESS' as const,
    link: `/admin/candidates/${application.id}`,
  };
  await prisma.adminNotification.upsert({
    where: { id: message.id },
    create: { id: message.id, ...data },
    update: {},
  });
}
