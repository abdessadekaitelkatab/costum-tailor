import 'server-only';
import nodemailer from 'nodemailer';

/** Outgoing email over SMTP (e.g. a Hostinger or Gmail mailbox). Off until SMTP_HOST, SMTP_USER and SMTP_PASS are set
 *  in the server environment (never in the repository). SMTP_FROM defaults to SMTP_USER. */
export const emailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

export async function sendEmail(to: string, subject: string, text: string, attachments: { filename: string; content: Uint8Array; contentType: string }[] = []): Promise<{ sent: boolean; error?: string }> {
  if (!emailConfigured()) return { sent: false, error: 'not_configured' };
  const port = Number(process.env.SMTP_PORT || 465);
  try {
    const tr = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
    await tr.sendMail({ from: process.env.SMTP_FROM || `COSTUM TAILOR <${process.env.SMTP_USER}>`, to, subject, text, attachments: attachments.map((a) => ({ ...a, content: Buffer.from(a.content) })) });
    return { sent: true };
  } catch (e) { return { sent: false, error: (e as Error).message.slice(0, 200) }; }
}
