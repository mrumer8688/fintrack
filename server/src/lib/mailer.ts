import { env } from '../config/env';

/**
 * Email stub (Step 3). Real email delivery (e.g. Resend/SMTP) comes in
 * a later step. Until then:
 * - development/test: the message is kept in an in-memory outbox and the
 *   reset link is logged, so the flow can be tried end to end locally.
 * - production: only a token-free log line — the reset token must never
 *   appear in logs or API responses.
 */
export interface OutboxMessage {
  to: string;
  subject: string;
  resetToken: string;
}

export const mailOutbox: OutboxMessage[] = [];

export function sendPasswordResetEmail(to: string, resetToken: string): void {
  if (env.nodeEnv === 'production') {
    console.log('[mail] Password reset email queued (delivery not configured yet).');
    return;
  }
  mailOutbox.push({ to, subject: 'Reset your FinTrack password', resetToken });
  console.log(
    `[mail] (dev stub) Password reset link for ${to}: ` +
      `${env.clientUrl}/reset-password?token=${resetToken}`,
  );
}
