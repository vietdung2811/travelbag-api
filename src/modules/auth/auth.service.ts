import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { ApiError } from '../../common/errors/api-error';
import { JwtConfig, MailConfig } from '../../config/configuration';
import { UsersRepository } from '../users/users.repository';
import {
  PasswordResetToken,
  PasswordResetTokenDocument,
} from './password-reset-token.schema';
import { PasswordResetMailer } from './password-reset-mailer.service';
import {
  RefreshSession,
  RefreshSessionDocument,
} from './refresh-session.schema';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

export type AuthResult = {
  user: { id: string; email: string };
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
};

type RefreshPayload = {
  sub: string;
  type: string;
};

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
    private readonly users: UsersRepository,
    @InjectModel(RefreshSession.name)
    private readonly sessions: Model<RefreshSessionDocument>,
    @InjectModel(PasswordResetToken.name)
    private readonly resetTokens: Model<PasswordResetTokenDocument>,
    private readonly mailer: PasswordResetMailer,
  ) {}

  async register(input: RegisterDto): Promise<AuthResult> {
    const normalizedEmail = input.email.trim().toLowerCase();

    if (await this.users.exists(normalizedEmail)) {
      throw new ApiError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email already exists.',
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.users.create({
      email: normalizedEmail,
      normalizedEmail,
      passwordHash,
    });
    return this.issue(user._id.toString(), user.email);
  }

  async login(input: LoginDto): Promise<AuthResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.users.findWithPassword(normalizedEmail);

    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new ApiError(
        401,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect.',
      );
    }

    return this.issue(user._id.toString(), user.email);
  }

  async refresh(refreshToken: string | undefined): Promise<AuthResult> {
    if (!refreshToken) {
      throw new ApiError(
        401,
        'INVALID_REFRESH_TOKEN',
        'The refresh token is missing or invalid.',
      );
    }

    const payload = await this.verifyRefreshToken(refreshToken);
    const session = await this.sessions
      .findOne({ tokenHash: hashToken(refreshToken) })
      .exec();

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new ApiError(
        401,
        'INVALID_REFRESH_TOKEN',
        'The refresh token is expired or has already been used.',
      );
    }

    const user = await this.users.findById(payload.sub);
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'The user was not found.');
    }

    await this.sessions.updateOne(
      { _id: session._id },
      { revokedAt: new Date() },
    );
    return this.issue(user._id.toString(), user.email);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }
    await this.sessions.updateOne(
      { tokenHash: hashToken(refreshToken), revokedAt: null },
      { revokedAt: new Date() },
    );
  }

  async forgotPassword(input: ForgotPasswordDto): Promise<{ accepted: true }> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.users.findByNormalizedEmail(normalizedEmail);
    if (!user) {
      return { accepted: true };
    }

    const mail = this.config.get<MailConfig>('mail') ?? {
      resendApiKey: '',
      from: 'TravelBag <no-reply@travelbag.app>',
      appBaseUrl: 'http://localhost:5173',
      resetTokenTtlMinutes: 15,
    };
    const now = new Date();
    const userId = user._id.toString();
    const rawToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(
      now.getTime() + mail.resetTokenTtlMinutes * 60_000,
    );

    await this.resetTokens.updateMany(
      { userId, usedAt: null },
      { $set: { usedAt: now } },
    );
    await this.resetTokens.create({
      userId,
      tokenHash: hashToken(rawToken),
      expiresAt,
      usedAt: null,
    });

    const baseUrl = mail.appBaseUrl.replace(/\/+$/, '');
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    await this.mailer.sendResetLink(
      user.email,
      resetUrl,
      mail.resetTokenTtlMinutes,
    );

    return { accepted: true };
  }

  async resetPassword(input: ResetPasswordDto): Promise<{ updated: true }> {
    const now = new Date();
    const record = await this.resetTokens
      .findOneAndUpdate(
        {
          tokenHash: hashToken(input.token.trim()),
          usedAt: null,
          expiresAt: { $gt: now },
        },
        { $set: { usedAt: now } },
        { new: true },
      )
      .exec();

    if (!record) {
      throw new ApiError(
        400,
        'INVALID_RESET_TOKEN',
        'The password reset link is invalid or has expired.',
      );
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 10);
    const updated = await this.users.updatePasswordHash(
      record.userId,
      passwordHash,
    );
    if (!updated) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'The user was not found.');
    }

    await this.sessions.updateMany(
      { userId: record.userId, revokedAt: null },
      { $set: { revokedAt: now } },
    );

    return { updated: true };
  }

  private async issue(userId: string, email: string): Promise<AuthResult> {
    const { accessTokenMinutes, refreshTokenDays } =
      this.config.getOrThrow<JwtConfig>('jwt');
    const accessTokenExpiresAt = new Date(
      Date.now() + accessTokenMinutes * 60_000,
    );
    const refreshTokenExpiresAt = new Date(
      Date.now() + refreshTokenDays * 86_400_000,
    );

    const accessToken = await this.jwt.signAsync(
      { sub: userId, email, type: 'access', jti: randomUUID() },
      { expiresIn: accessTokenMinutes * 60 },
    );
    const refreshToken = await this.jwt.signAsync(
      { sub: userId, type: 'refresh', jti: randomUUID() },
      { expiresIn: refreshTokenDays * 86_400 },
    );

    await this.sessions.create({
      userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshTokenExpiresAt,
    });

    return {
      user: { id: userId, email },
      accessToken,
      accessTokenExpiresAt,
      refreshToken,
      refreshTokenExpiresAt,
    };
  }

  private async verifyRefreshToken(token: string): Promise<RefreshPayload> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshPayload>(token);
      if (payload.type !== 'refresh') {
        throw new Error('Unexpected token type');
      }
      return payload;
    } catch {
      throw new ApiError(
        401,
        'INVALID_REFRESH_TOKEN',
        'The refresh token is invalid.',
      );
    }
  }
}
