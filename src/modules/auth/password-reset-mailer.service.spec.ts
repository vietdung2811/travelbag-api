import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { MailConfig } from '../../config/configuration';
import type { EmailQueue } from './email.queue';
import { PasswordResetMailer } from './password-reset-mailer.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

const makeConfig = (mail: Partial<MailConfig>): ConfigService =>
  ({
    get: jest.fn().mockReturnValue({
      resendApiKey: '',
      from: 'TravelBag <onboarding@resend.dev>',
      appBaseUrl: 'https://travelbag-web.vercel.app',
      resetTokenTtlMinutes: 15,
      smtpHost: 'smtp.gmail.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: '',
      smtpPass: '',
      ...mail,
    }),
  }) as unknown as ConfigService;

describe('PasswordResetMailer', () => {
  const createTransportMock = nodemailer.createTransport as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('delivers password reset email via Gmail SMTP and normalizes placeholder sender & spaces in app password', async () => {
    const sendMail = jest.fn<
      Promise<{ messageId: string }>,
      [nodemailer.SendMailOptions]
    >();
    sendMail.mockResolvedValue({ messageId: 'msg-1' });
    const close = jest.fn();
    createTransportMock.mockReturnValue({ sendMail, close });

    const mailer = new PasswordResetMailer(
      makeConfig({
        smtpUser: 'travelbag.sender@gmail.com',
        smtpPass: 'abcd efgh ijkl mnop',
        from: 'TravelBag <onboarding@resend.dev>',
      }),
    );

    await mailer.deliverResetLink(
      'friend@example.com',
      'https://travelbag-web.vercel.app/reset-password?token=abc123',
      15,
    );

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: 'travelbag.sender@gmail.com',
          pass: 'abcdefghijklmnop',
        },
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'TravelBag <travelbag.sender@gmail.com>',
        to: 'friend@example.com',
        subject: 'Đặt lại mật khẩu TravelBag',
      }),
    );
    expect(sendMail.mock.calls[0]?.[0]?.text).toContain(
      'https://travelbag-web.vercel.app/reset-password?token=abc123',
    );

    mailer.onModuleDestroy();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('falls back to Resend API when SMTP credentials are not configured', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
    } as Response);

    const mailer = new PasswordResetMailer(
      makeConfig({
        resendApiKey: 're_test_123',
        from: 'TravelBag <no-reply@my-domain.com>',
      }),
    );

    await mailer.deliverResetLink(
      'user@example.com',
      'https://travelbag-web.vercel.app/reset-password?token=xyz',
      15,
    );

    expect(createTransportMock).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe('https://api.resend.com/emails');
    expect(calledInit?.method).toBe('POST');
    expect(calledInit?.headers).toEqual({
      Authorization: 'Bearer re_test_123',
      'Content-Type': 'application/json',
    });
  });

  it('rethrows transient SMTP errors for queue retry, but swallows permanent EAUTH errors', async () => {
    const sendMail = jest
      .fn()
      .mockRejectedValueOnce(new Error('ETIMEDOUT'))
      .mockRejectedValueOnce(
        Object.assign(new Error('Invalid login'), {
          code: 'EAUTH',
          responseCode: 535,
        }),
      );
    createTransportMock.mockReturnValue({ sendMail, close: jest.fn() });

    const mailer = new PasswordResetMailer(
      makeConfig({
        smtpUser: 'travelbag.sender@gmail.com',
        smtpPass: 'wrongpass',
      }),
    );

    await expect(
      mailer.deliverResetLink('u@example.com', 'https://a/reset?t=1', 15),
    ).rejects.toThrow('ETIMEDOUT');

    await expect(
      mailer.deliverResetLink('u@example.com', 'https://a/reset?t=1', 15),
    ).resolves.toBeUndefined();
  });

  it('publishes to EmailQueue when durable queues are enabled', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const queue = {
      enabled: true,
      publish,
    } as unknown as EmailQueue;

    const mailer = new PasswordResetMailer(
      makeConfig({
        smtpUser: 'travelbag.sender@gmail.com',
        smtpPass: 'abcdefghijklmnop',
      }),
      queue,
    );

    await mailer.sendResetLink('u@example.com', 'https://a/reset?t=1', 15);

    expect(publish).toHaveBeenCalledWith({
      kind: 'password_reset',
      toEmail: 'u@example.com',
      resetUrl: 'https://a/reset?t=1',
      expiresInMinutes: 15,
    });
    expect(createTransportMock).not.toHaveBeenCalled();
  });
});
