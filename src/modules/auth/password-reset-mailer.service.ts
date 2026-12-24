import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MailConfig } from '../../config/configuration';
import { EmailQueue } from './email.queue';

const RESEND_API_URL = 'https://api.resend.com/emails';

@Injectable()
export class PasswordResetMailer {
  private readonly logger = new Logger(PasswordResetMailer.name);
  private readonly mail: MailConfig;

  constructor(
    config: ConfigService,
    @Optional() private readonly emailQueue?: EmailQueue,
  ) {
    this.mail = config.get<MailConfig>('mail') ?? {
      resendApiKey: '',
      from: 'TravelBag <no-reply@travelbag.app>',
      appBaseUrl: 'http://localhost:5173',
      resetTokenTtlMinutes: 15,
    };
  }

  async sendResetLink(
    toEmail: string,
    resetUrl: string,
    expiresInMinutes: number,
  ): Promise<void> {
    if (this.emailQueue?.enabled) {
      try {
        await this.emailQueue.publish({
          kind: 'password_reset',
          toEmail,
          resetUrl,
          expiresInMinutes,
        });
        return;
      } catch (error) {
        this.logger.warn(
          `Falling back to inline password reset email delivery: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    await this.deliverResetLink(toEmail, resetUrl, expiresInMinutes);
  }

  async deliverResetLink(
    toEmail: string,
    resetUrl: string,
    expiresInMinutes: number,
  ): Promise<void> {
    const apiKey = this.mail.resendApiKey.trim();
    if (!apiKey) {
      this.logger.log(
        `Password reset email queued locally for ${toEmail} (RESEND_API_KEY not configured)`,
      );
      return;
    }

    const response = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.mail.from,
        to: [toEmail],
        subject: 'Reset your TravelBag password',
        text: `Reset your TravelBag password within ${expiresInMinutes} minutes: ${resetUrl}`,
        html: `<p>Click the link below to reset your TravelBag password (valid for ${expiresInMinutes} minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
      }),
    });

    if (!response.ok) {
      const detail = `Failed to dispatch password reset email via Resend: HTTP ${response.status}`;
      if (response.status >= 500 || response.status === 429) {
        throw new Error(detail);
      }
      this.logger.warn(detail);
    }
  }
}
