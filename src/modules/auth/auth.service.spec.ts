import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { PasswordResetMailer } from './password-reset-mailer.service';
import { PasswordResetTokenDocument } from './password-reset-token.schema';
import { RefreshSessionDocument } from './refresh-session.schema';
import { NewUser, UsersRepository } from '../users/users.repository';

type StoredUser = {
  _id: { toString(): string };
  email: string;
  passwordHash: string;
};

type Mocks = {
  users: {
    exists: jest.Mock<Promise<boolean>, [string]>;
    create: jest.Mock<
      Promise<{ _id: { toString(): string }; email: string }>,
      [NewUser]
    >;
    findById: jest.Mock<Promise<StoredUser | null>, [string]>;
    findWithPassword: jest.Mock<Promise<StoredUser | null>, [string]>;
    findByNormalizedEmail: jest.Mock<Promise<StoredUser | null>, [string]>;
    updatePasswordHash: jest.Mock<Promise<boolean>, [string, string]>;
  };
  sessions: {
    create: jest.Mock;
    findOne: jest.Mock;
    updateOne: jest.Mock;
    updateMany: jest.Mock;
  };
  resetTokens: {
    create: jest.Mock;
    updateMany: jest.Mock;
    findOneAndUpdate: jest.Mock;
  };
  mailer: {
    sendResetLink: jest.Mock;
  };
  jwt: {
    signAsync: jest.Mock;
    verifyAsync: jest.Mock;
  };
};

const build = (): { service: AuthService; mocks: Mocks } => {
  const users = {
    exists: jest.fn<Promise<boolean>, [string]>(),
    create: jest.fn<
      Promise<{ _id: { toString(): string }; email: string }>,
      [NewUser]
    >(),
    findById: jest.fn<Promise<StoredUser | null>, [string]>(),
    findWithPassword: jest.fn<Promise<StoredUser | null>, [string]>(),
    findByNormalizedEmail: jest.fn<Promise<StoredUser | null>, [string]>(),
    updatePasswordHash: jest.fn<Promise<boolean>, [string, string]>(),
  };
  const sessions = {
    create: jest.fn(),
    findOne: jest.fn(),
    updateOne: jest.fn(),
    updateMany: jest.fn(),
  };
  const resetTokens = {
    create: jest.fn(),
    updateMany: jest.fn(),
    findOneAndUpdate: jest.fn(),
  };
  const mailer = {
    sendResetLink: jest.fn().mockResolvedValue(undefined),
  };
  const jwt = {
    signAsync: jest.fn().mockResolvedValue('signed-token'),
    verifyAsync: jest.fn(),
  };
  const config = {
    get: jest.fn().mockReturnValue({
      resendApiKey: '',
      from: 'TravelBag <no-reply@travelbag.app>',
      appBaseUrl: 'https://travelbag.app',
      resetTokenTtlMinutes: 15,
    }),
    getOrThrow: jest
      .fn()
      .mockReturnValue({ accessTokenMinutes: 15, refreshTokenDays: 7 }),
  };

  const service = new AuthService(
    config as unknown as ConfigService,
    jwt as unknown as JwtService,
    users as unknown as UsersRepository,
    sessions as unknown as Model<RefreshSessionDocument>,
    resetTokens as unknown as Model<PasswordResetTokenDocument>,
    mailer as unknown as PasswordResetMailer,
  );

  return { service, mocks: { users, sessions, resetTokens, mailer, jwt } };
};

describe('AuthService', () => {
  it('registers a new account with a hashed password', async () => {
    const { service, mocks } = build();
    mocks.users.exists.mockResolvedValue(false);
    mocks.users.create.mockImplementation((input) =>
      Promise.resolve({
        _id: { toString: () => 'user-1' },
        email: input.email,
      }),
    );

    const result = await service.register({
      email: ' Traveler@TravelBag.app ',
      password: 'matkhau123',
    });

    expect(mocks.users.create).toHaveBeenCalledTimes(1);
    const created = mocks.users.create.mock.calls[0][0];
    expect(created.email).toBe('traveler@travelbag.app');
    expect(created.passwordHash).not.toBe('matkhau123');
    expect(await bcrypt.compare('matkhau123', created.passwordHash)).toBe(true);
    expect(result.accessToken).toBe('signed-token');
    expect(mocks.sessions.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a duplicate email with 409', async () => {
    const { service, mocks } = build();
    mocks.users.exists.mockResolvedValue(true);

    await expect(
      service.register({
        email: 'traveler@travelbag.app',
        password: 'matkhau123',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'EMAIL_ALREADY_EXISTS',
    });
    expect(mocks.users.create).not.toHaveBeenCalled();
  });

  it('rejects a wrong password with 401', async () => {
    const { service, mocks } = build();
    mocks.users.findWithPassword.mockResolvedValue({
      _id: { toString: () => 'user-1' },
      email: 'traveler@travelbag.app',
      passwordHash: await bcrypt.hash('matkhau123', 10),
    });

    await expect(
      service.login({
        email: 'traveler@travelbag.app',
        password: 'sai-mat-khau',
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    expect(mocks.sessions.create).not.toHaveBeenCalled();
  });

  it('issues a session for the right password', async () => {
    const { service, mocks } = build();
    mocks.users.findWithPassword.mockResolvedValue({
      _id: { toString: () => 'user-1' },
      email: 'traveler@travelbag.app',
      passwordHash: await bcrypt.hash('matkhau123', 10),
    });

    const result = await service.login({
      email: 'Traveler@TravelBag.app',
      password: 'matkhau123',
    });

    expect(result.user).toEqual({
      id: 'user-1',
      email: 'traveler@travelbag.app',
    });
    expect(mocks.jwt.signAsync).toHaveBeenCalledTimes(2);
    expect(mocks.sessions.create).toHaveBeenCalledTimes(1);
  });

  it('rejects refresh without a cookie', async () => {
    const { service } = build();

    await expect(service.refresh(undefined)).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    });
  });

  it('returns accepted for unknown emails without creating reset tokens', async () => {
    const { service, mocks } = build();
    mocks.users.findByNormalizedEmail.mockResolvedValue(null);

    await expect(
      service.forgotPassword({ email: 'missing@travelbag.app' }),
    ).resolves.toEqual({ accepted: true });
    expect(mocks.resetTokens.create).not.toHaveBeenCalled();
    expect(mocks.mailer.sendResetLink).not.toHaveBeenCalled();
  });

  it('stores a hashed reset token and sends a reset link for registered users', async () => {
    const { service, mocks } = build();
    mocks.users.findByNormalizedEmail.mockResolvedValue({
      _id: { toString: () => 'user-1' },
      email: 'traveler@travelbag.app',
      passwordHash: 'hash',
    });

    const result = await service.forgotPassword({
      email: ' Traveler@TravelBag.app ',
    });

    expect(result).toEqual({ accepted: true });
    expect(mocks.resetTokens.updateMany).toHaveBeenCalledTimes(1);
    expect(mocks.resetTokens.create).toHaveBeenCalledTimes(1);
    const createdCalls = mocks.resetTokens.create.mock.calls as Array<
      [{ userId: string; tokenHash: string }]
    >;
    const created = createdCalls[0][0];
    expect(created.userId).toBe('user-1');
    expect(created.tokenHash).toHaveLength(64);
    expect(mocks.mailer.sendResetLink).toHaveBeenCalledTimes(1);
    const [email, url] = mocks.mailer.sendResetLink.mock.calls[0] as [
      string,
      string,
    ];
    expect(email).toBe('traveler@travelbag.app');
    expect(url).toContain('https://travelbag.app/reset-password?token=');
    expect(url).not.toContain(created.tokenHash);
  });

  it('rejects an invalid or expired reset token with 400', async () => {
    const { service, mocks } = build();
    mocks.resetTokens.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.resetPassword({
        token: 'a'.repeat(64),
        newPassword: 'new-password-123',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_RESET_TOKEN',
    });
    expect(mocks.users.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('updates password hash and revokes all active sessions on valid reset token', async () => {
    const { service, mocks } = build();
    mocks.resetTokens.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ userId: 'user-1' }),
    });
    mocks.users.updatePasswordHash.mockResolvedValue(true);

    await expect(
      service.resetPassword({
        token: 'b'.repeat(64),
        newPassword: 'new-password-123',
      }),
    ).resolves.toEqual({ updated: true });

    expect(mocks.users.updatePasswordHash).toHaveBeenCalledTimes(1);
    const [userId, nextHash] = mocks.users.updatePasswordHash.mock.calls[0];
    expect(userId).toBe('user-1');
    expect(await bcrypt.compare('new-password-123', nextHash)).toBe(true);
    expect(mocks.sessions.updateMany).toHaveBeenCalledTimes(1);
    const revokeCalls = mocks.sessions.updateMany.mock.calls as Array<
      [Record<string, unknown>, { $set: { revokedAt: Date } }]
    >;
    expect(revokeCalls[0][0]).toEqual({ userId: 'user-1', revokedAt: null });
    expect(revokeCalls[0][1].$set.revokedAt).toBeInstanceOf(Date);
  });
});
