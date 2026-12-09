import 'server-only';
import { createAdminNotification } from '@/lib/admin/actions/notifications';
import { prisma } from '@/lib/prisma';
import { listedTalentWhere } from '@/lib/talent-pool/public-talent';
import type { TalentContactRequest } from '@/schemas/TalentContactRequestSchema';
import mailer from '@/utils/mailer';

/** Visitor input goes into the email's HTML, so it must not be able to inject markup. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const oneLine = (value: string): string => value.replace(/[\r\n\t]+/g, ' ').trim();

/** True when the candidate is still listed in the public talent pool. */
export async function isListedTalent(candidateId: string): Promise<boolean> {
  const count = await prisma.candidate.count({ where: { ...listedTalentWhere, id: candidateId } });
  return count > 0;
}

function requestLines(request: TalentContactRequest, adminLink: string): string[] {
  return [
    `Request: ${request.title}`,
    `From: ${request.name}`,
    `Email: ${request.email}`,
    `Phone: ${request.phone || 'not given'}`,
    `Candidate: ${adminLink}`,
  ];
}

async function emailTeam(request: TalentContactRequest, lines: string[]): Promise<boolean> {
  const to = process.env.EMAIL_SENDER;
  if (!to) return false;
  const html = `<p><strong>New talent pool contact request</strong></p><p>${lines
    .map(escapeHtml)
    .join('<br>')}</p>`;
  try {
    await mailer.sendMail({
      from: process.env.EMAIL_USER,
      to,
      replyTo: { name: oneLine(request.name), address: request.email },
      subject: `Talent pool request: ${oneLine(request.title)}`,
      text: ['NEW TALENT POOL CONTACT REQUEST', '', ...lines].join('\n'),
      html,
    });
    return true;
  } catch (error) {
    // Logged without visitor data; SMTP errors can include account details.
    console.error('Talent contact email failed:', error instanceof Error ? error.message : 'Unknown error');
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
  const lines = requestLines(request, adminLink);
  const [notification, emailed] = await Promise.all([
    createAdminNotification({
      title: oneLine(`Contact request: ${request.title}`).slice(0, 200),
      message: lines.slice(0, 4).join('\n'),
      link: adminLink,
    }),
    emailTeam(request, lines),
  ]);
  return notification !== null || emailed;
}
