import 'server-only';
import mailer from '@/utils/mailer';
import type { OutboxMessage } from './worker';

type WebsiteContact = { replyTo: { name: string; address: string }; subject: string; html: string; text: string };
type TalentContact = { name: string; email: string; phone: string; title: string; candidateId: string };

/** Durable email consumer. It never logs message bodies, CVs, recipients, or SMTP errors. */
export async function sendWebsiteContactEmail(message: OutboxMessage): Promise<void> {
  const payload = message.payload as Partial<WebsiteContact>;
  if (!payload.replyTo?.address || !payload.subject || !payload.html || !payload.text || !process.env.EMAIL_USER || !process.env.EMAIL_SENDER) {
    throw new Error('Contact email is not configured or malformed.');
  }
  await mailer.sendMail({
    messageId: `<workbuckle-${message.id}@workbuckle.com>`,
    from: process.env.EMAIL_USER,
    to: process.env.EMAIL_SENDER,
    replyTo: payload.replyTo,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });
}

export async function sendTalentContactEmail(message: OutboxMessage): Promise<void> {
  const payload = message.payload as Partial<TalentContact>;
  if (!payload.name || !payload.email || !payload.title || !payload.candidateId || !process.env.EMAIL_USER || !process.env.EMAIL_SENDER) {
    throw new Error('Talent contact email is not configured or malformed.');
  }
  const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
  const adminLink = `/admin/people/${payload.candidateId}`;
  const lines = [
    `Request: ${payload.title}`,
    `From: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone || 'not given'}`,
    `Candidate: ${adminLink}`,
  ];
  await mailer.sendMail({
    messageId: `<workbuckle-${message.id}@workbuckle.com>`,
    from: process.env.EMAIL_USER,
    to: process.env.EMAIL_SENDER,
    replyTo: { name: payload.name.replace(/[\r\n\t]+/g, ' ').trim(), address: payload.email },
    subject: `Talent pool request: ${payload.title.replace(/[\r\n\t]+/g, ' ').trim()}`,
    text: ['NEW TALENT POOL CONTACT REQUEST', '', ...lines].join('\n'),
    html: `<p><strong>New talent pool contact request</strong></p><p>${lines.map(escape).join('<br>')}</p>`,
  });
}
