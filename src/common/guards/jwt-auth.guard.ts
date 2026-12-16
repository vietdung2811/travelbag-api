import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { ApiError } from '../errors/api-error';
import { AuthUser } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

type AccessTokenPayload = {
  sub: string;
  email: string;
  type: string;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const token = this.tokenFrom(request);

    if (!token) {
      throw new ApiError(
        401,
        'UNAUTHORIZED',
        'A valid access token is required.',
      );
    }

    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      if (payload.type !== 'access') {
        throw new Error('Unexpected token type');
      }
      request.user = { id: payload.sub, email: payload.email };
      return true;
    } catch {
      throw new ApiError(
        401,
        'UNAUTHORIZED',
        'A valid access token is required.',
      );
    }
  }

  private tokenFrom(request: Request): string | undefined {
    const header = request.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      return header.slice('Bearer '.length).trim();
    }

    const cookies = request.cookies as Record<string, string> | undefined;
    return cookies?.access_token;
  }
}
