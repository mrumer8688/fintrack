import nodemailer from 'nodemailer';
import { env } from '../config/env';

/**
 * Password-reset email delivery.
 *
 * Provider-ready and free-tier friendly, configured purely by env:
 * - RESEND_API_KEY (+ optional EMAIL_FROM): sends via Resend's REST
 *   API. Free plan is enough; the default sender
 *   onboarding@resend.dev works without a custom domain for testing,
 *   a verified domain is needed to email arbitrary recipients.
 * - SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS (+ SMTP_FROM):
 *   any SMTP provider (e.g. a Gmail app password) via nodemailer.
 * - Neither configured: production logs one honest token-free line
 *   ("not configured") and sends nothing — the UI still shows the
 *   same generic message, and no fake success is claimed anywhere.
 * - Development/test without a provider: in-memory outbox + logged
 *   link so the flow can be tried end to end locally.
 *
 * The reset token itself is never logged in production.
 */
export interface OutboxMessage {
  to: string;
  subject: string;
  resetToken: string;
}

export const mailOutbox: OutboxMessage[] = [];

export type MailResult = 'sent' | 'not-configured' | 'failed' | 'dev-outbox';

interface MailTransport {
  sendMail: (msg: { from: string; to: string; subject: string; text: string; html: string }) => Promise<unknown>;
}

let testTransport: MailTransport | null = null;
/** Test hook: inject a fake SMTP transport (never used in production). */
export function __setMailTransportForTests(transport: MailTransport | null): void {
  testTransport = transport;
}

/** Public app origin for reset links (never localhost in production). */
export function appBaseUrl(): string {
  const configured = (process.env.APP_URL ?? '').trim().replace(/\/$/, '');
  if (configured) return configured;
  const client = env.clientOrigins.find((o) => /^https:\/\//.test(o));
  if (client) return client.replace(/\/$/, '');
  if (env.nodeEnv === 'production') return 'https://fintrack-omega-livid.vercel.app';
  return env.clientUrl.replace(/\/$/, '');
}

export function resetLink(token: string): string {
  return `${appBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
}

function emailContent(to: string, token: string) {
  const link = resetLink(token);
  const subject = 'Reset your FinTrack password';
  const text =
    `Hello,\n\nWe received a request to reset your FinTrack password.\n\n` +
    `Open this link within 1 hour to choose a new password:\n${link}\n\n` +
    `If you did not ask for this, you can ignore this email — your password will not change.\n\nFinTrack`;
  const html =
    `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#26262b">` +
    `<h2 style="margin:0 0 6px">Fin<span style="color:#e85d04">Track</span></h2>` +
    `<p>Hello,</p><p>We received a request to reset your FinTrack password.</p>` +
    `<p><a href="${link}" style="display:inline-block;background:linear-gradient(92deg,#e85d04,#faa307);` +
    `color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:12px">Reset password</a></p>` +
    `<p style="color:#666">This link works for 1 hour and can be used once. ` +
    `If you did not ask for this, ignore this email — your password will not change.</p></div>`;
  return { to, subject, text, html };
}

async function sendViaResend(apiKey: string, from: string, msg: ReturnType<typeof emailContent>): Promise<boolean> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error(`[mail] Resend rejected the reset email (HTTP ${res.status}).`);
    return false;
  }
  return true;
}

async function sendViaSmtp(msg: ReturnType<typeof emailContent>): Promise<boolean> {
  const from = process.env.SMTP_FROM ?? process.env.EMAIL_FROM ?? process.env.SMTP_USER ?? '';
  const transport: MailTransport =
    testTransport ??
    nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: Number(process.env.SMTP_PORT ?? 587) === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' }
        : undefined,
    });
  await transport.sendMail({ from, ...msg });
  return true;
}

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST || testTransport);
}

export async function sendPasswordResetEmail(to: string, resetToken: string): Promise<MailResult> {
  const msg = emailContent(to, resetToken);
  try {
    if (process.env.RESEND_API_KEY) {
      const from = process.env.EMAIL_FROM ?? 'FinTrack <onboarding@resend.dev>';
      return (await sendViaResend(process.env.RESEND_API_KEY, from, msg)) ? 'sent' : 'failed';
    }
    if (process.env.SMTP_HOST || testTransport) {
      return (await sendViaSmtp(msg)) ? 'sent' : 'failed';
    }
  } catch (err) {
    console.error('[mail] Password reset email failed:', (err as Error).message);
    return 'failed';
  }

  if (env.nodeEnv === 'production') {
    console.log('[mail] Password reset requested but email delivery is not configured (set RESEND_API_KEY or SMTP_*). No email was sent.');
    return 'not-configured';
  }
  mailOutbox.push({ to, subject: msg.subject, resetToken });
  console.log(`[mail] (dev outbox) Password reset link for ${to}: ${resetLink(resetToken)}`);
  return 'dev-outbox';
}
