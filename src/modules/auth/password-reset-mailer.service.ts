import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { MailConfig } from '../../config/configuration';
import { EmailQueue } from './email.queue';

const RESEND_API_URL = 'https://api.resend.com/emails';
const PLACEHOLDER_SENDERS = ['onboarding@resend.dev', 'no-reply@travelbag.app'];

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

@Injectable()
export class PasswordResetMailer implements OnModuleDestroy {
  private readonly logger = new Logger(PasswordResetMailer.name);
  private readonly mail: MailConfig;
  private smtpTransporter: Transporter | null = null;

  constructor(
    config: ConfigService,
    @Optional() private readonly emailQueue?: EmailQueue,
  ) {
    this.mail = config.get<MailConfig>('mail') ?? {
      resendApiKey: '',
      from: 'TravelBag <no-reply@travelbag.app>',
      appBaseUrl: 'http://localhost:5173',
      resetTokenTtlMinutes: 15,
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: '',
      smtpPass: '',
    };
  }

  onModuleDestroy(): void {
    this.smtpTransporter?.close();
    this.smtpTransporter = null;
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
    const smtpUser = (this.mail.smtpUser ?? '').trim();
    const smtpPass = (this.mail.smtpPass ?? '').replace(/\s+/g, '');

    if (smtpUser && smtpPass) {
      await this.deliverViaSmtp(
        smtpUser,
        smtpPass,
        toEmail,
        resetUrl,
        expiresInMinutes,
      );
      return;
    }

    const apiKey = this.mail.resendApiKey.trim();
    if (apiKey) {
      await this.deliverViaResend(apiKey, toEmail, resetUrl, expiresInMinutes);
      return;
    }

    this.logger.log(
      `Password reset email queued locally for ${toEmail} (neither SMTP_USER/SMTP_PASS nor RESEND_API_KEY configured)`,
    );
  }

  private resolveSmtpFrom(smtpUser: string): string {
    const configured = this.mail.from.trim();
    const lower = configured.toLowerCase();
    if (
      !configured ||
      PLACEHOLDER_SENDERS.some((placeholder) => lower.includes(placeholder))
    ) {
      return `TravelBag <${smtpUser}>`;
    }
    return configured;
  }

  private getSmtpTransporter(smtpUser: string, smtpPass: string): Transporter {
    if (!this.smtpTransporter) {
      const host = (this.mail.smtpHost ?? 'smtp.gmail.com').trim();
      const port = this.mail.smtpPort ?? 465;
      const secure = this.mail.smtpSecure ?? port === 465;

      this.smtpTransporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    }
    return this.smtpTransporter;
  }

  private buildResetMessage(resetUrl: string, expiresInMinutes: number) {
    const safeUrl = escapeHtml(resetUrl);
    return {
      subject: 'Đặt lại mật khẩu TravelBag',
      text: `Nhấn vào liên kết sau để đặt lại mật khẩu TravelBag (có hiệu lực trong ${expiresInMinutes} phút): ${resetUrl}\n\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.`,
      html: [
        '<div style="font-family: -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif; color: #1A1917; line-height: 1.6; max-width: 520px;">',
        '<h2 style="margin: 0 0 12px; font-size: 18px;">Đặt lại mật khẩu TravelBag</h2>',
        `<p style="margin: 0 0 16px;">Nhấn vào nút bên dưới để tạo mật khẩu mới. Liên kết này có hiệu lực trong <strong>${expiresInMinutes} phút</strong>:</p>`,
        `<p style="margin: 0 0 16px;"><a href="${safeUrl}" style="display: inline-block; background: #C2410C; color: #FFFFFF; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600;">Đặt lại mật khẩu</a></p>`,
        `<p style="margin: 0 0 12px; font-size: 13px; color: #57534E;">Hoặc sao chép liên kết sau vào trình duyệt:<br /><a href="${safeUrl}" style="color: #C2410C; word-break: break-all;">${safeUrl}</a></p>`,
        '<p style="margin: 0; font-size: 12px; color: #78716C;">Nếu bạn không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua email này.</p>',
        '</div>',
      ].join(''),
    };
  }

  private async deliverViaSmtp(
    smtpUser: string,
    smtpPass: string,
    toEmail: string,
    resetUrl: string,
    expiresInMinutes: number,
  ): Promise<void> {
    const transporter = this.getSmtpTransporter(smtpUser, smtpPass);
    const message = this.buildResetMessage(resetUrl, expiresInMinutes);
    const from = this.resolveSmtpFrom(smtpUser);

    try {
      await transporter.sendMail({
        from,
        to: toEmail,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      this.logger.log(`Password reset email sent via SMTP to ${toEmail}`);
    } catch (error) {
      const smtpError = error as {
        code?: string;
        responseCode?: number;
        message?: string;
      };
      const detail = `Failed to dispatch password reset email via SMTP: ${smtpError?.message ?? String(error)}`;
      if (smtpError?.code === 'EAUTH' || smtpError?.responseCode === 535) {
        this.logger.warn(
          `${detail} (check SMTP_USER and Gmail App Password in SMTP_PASS)`,
        );
        return;
      }
      throw new Error(detail);
    }
  }

  private async deliverViaResend(
    apiKey: string,
    toEmail: string,
    resetUrl: string,
    expiresInMinutes: number,
  ): Promise<void> {
    const message = this.buildResetMessage(resetUrl, expiresInMinutes);

    const response = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.mail.from,
        to: [toEmail],
        subject: message.subject,
        text: message.text,
        html: message.html,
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
