import 'server-only';

// Emails a CV made in the CV Builder to the recruitment inbox (EMAIL_SENDER, the same inbox as the
// contact form), with the PDF attached and replies going to the candidate.
// Usage: await sendCvEmail({ fields, pdf, fileName }); throws when the mail server refuses.
import type { CvSendFields } from '@/schemas/CvSendSchema';
import { fullName } from '@/lib/cv-builder/model';
import mailer from '@/utils/mailer';

/** Visitor input goes into the email's HTML, so it must not be able to inject markup. */
const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** One header line: no line breaks, so a name can never add a header. */
const headerSafe = (value: string): string => value.replace(/[\r\n\t]+/g, ' ').trim();

type CvEmail = { fields: CvSendFields; pdf: Buffer; fileName: string };

const emailRows = ({ email, phone, headline }: CvSendFields, name: string): [string, string][] => [
  ['Name', name],
  ['Email', email],
  ['Phone', phone || 'Not given'],
  ['Job wanted', headline || 'Not given'],
];

const emailBodies = (fields: CvSendFields, name: string): { text: string; html: string } => {
  const rows = emailRows(fields, name);
  const text = [
    'NEW CV FROM THE CV BUILDER',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    'The CV is attached as a PDF. The candidate agreed to Work Buckle keeping it to match them with jobs.',
  ].join('\n');
  const html = `<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;color:#0e0e0e">
<h2 style="margin:0 0 12px">New CV from the CV Builder</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows
    .map(([label, value]) => `<tr><td><strong>${label}</strong></td><td>${escapeHtml(value)}</td></tr>`)
    .join('')}</table>
<p>The CV is attached as a PDF. The candidate agreed to Work Buckle keeping it to match them with jobs.</p>
</body></html>`;
  return { text, html };
};

export const sendCvEmail = async ({ fields, pdf, fileName }: CvEmail): Promise<void> => {
  const name = headerSafe(fullName(fields));
  const { text, html } = emailBodies(fields, name);
  await mailer.sendMail({
    from: process.env.EMAIL_USER,
    to: process.env.EMAIL_SENDER,
    replyTo: { name, address: fields.email },
    subject: `New CV from ${name}`,
    text,
    html,
    attachments: [{ filename: fileName, content: pdf, contentType: 'application/pdf' }],
  });
};
