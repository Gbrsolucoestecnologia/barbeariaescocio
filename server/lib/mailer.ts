import nodemailer from 'nodemailer';
import { config, smtpConfigured } from '../config.ts';

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

/** Envia e-mail pelo SMTP configurado. Retorna false (sem simular envio) quando não há SMTP. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!smtpConfigured()) return false;
  transport ??= nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  });
  try {
    await transport.sendMail({ from: config.smtp.from, to, subject, text });
    return true;
  } catch (e) {
    console.error('[email] falha no envio:', (e as Error).message);
    return false;
  }
}
