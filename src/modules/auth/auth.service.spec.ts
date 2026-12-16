import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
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
  };
  sessions: {
    create: jest.Mock;
    findOne: jest.Mock;
    updateOne: jest.Mock;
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
  };
  const sessions = {
    create: jest.fn(),
    findOne: jest.fn(),
    updateOne: jest.fn(),
  };
  const jwt = {
    signAsync: jest.fn().mockResolvedValue('signed-token'),
    verifyAsync: jest.fn(),
  };
  const config = {
    getOrThrow: jest
      .fn()
      .mockReturnValue({ accessTokenMinutes: 15, refreshTokenDays: 7 }),
  };

  const service = new AuthService(
    config as unknown as ConfigService,
    jwt as unknown as JwtService,
    users as unknown as UsersRepository,
    sessions as unknown as Model<RefreshSessionDocument>,
  );

  return { service, mocks: { users, sessions, jwt } };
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
});
