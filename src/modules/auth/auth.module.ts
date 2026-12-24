import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtConfig } from '../../config/configuration';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { EmailQueue } from './email.queue';
import {
  PasswordResetToken,
  PasswordResetTokenSchema,
} from './password-reset-token.schema';
import { PasswordResetMailer } from './password-reset-mailer.service';
import { RefreshSession, RefreshSessionSchema } from './refresh-session.schema';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: RefreshSession.name, schema: RefreshSessionSchema },
      { name: PasswordResetToken.name, schema: PasswordResetTokenSchema },
    ]),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const jwt = config.getOrThrow<JwtConfig>('jwt');
        return {
          secret: jwt.signingKey,
          signOptions: { issuer: jwt.issuer, audience: jwt.audience },
          verifyOptions: { issuer: jwt.issuer, audience: jwt.audience },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PasswordResetMailer, EmailQueue],
  exports: [AuthService, PasswordResetMailer, EmailQueue],
})
export class AuthModule {}
