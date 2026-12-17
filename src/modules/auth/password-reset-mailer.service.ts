import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MailConfig } from '../../config/configuration';

const RESEND_API_URL = 'https://api.resend.com/emails';

@Injectable()
export class PasswordResetMailer {
  private readonly logger = new Logger(PasswordResetMailer.name);
  private readonly mail: MailConfig;

  constructor(config: ConfigService) {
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
      this.logger.warn(
        `Failed to dispatch password reset email via Resend: HTTP ${response.status}`,
      );
    }
  }
}
