import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiError } from '../errors/api-error';
import type { AuthenticatedRequest } from '../types/authenticated-request';

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, unknown>): Promise<string> {
    const request = req as unknown as AuthenticatedRequest;
    const key = request.user?.id ?? request.ip ?? 'anonymous';
    return Promise.resolve(key);
  }

  protected throwThrottlingException(context: ExecutionContext): Promise<void> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const path = request.path ?? request.originalUrl ?? '';

    if (path.startsWith('/v1/media/uploads') || path.startsWith('/v1/photos')) {
      return Promise.reject(
        new ApiError(
          429,
          'PHOTO_UPLOAD_RATE_LIMITED',
          'Too many photo uploads. Please try again later.',
        ),
      );
    }

    if (path.startsWith('/v1/places')) {
      return Promise.reject(
        new ApiError(
          429,
          'PLACE_SEARCH_RATE_LIMITED',
          'Too many place requests. Please try again later.',
        ),
      );
    }

    if (path.startsWith('/v1/auth')) {
      return Promise.reject(
        new ApiError(
          429,
          'AUTH_RATE_LIMITED',
          'Too many authentication attempts. Please try again later.',
        ),
      );
    }

    return Promise.reject(
      new ApiError(
        429,
        'RATE_LIMITED',
        'Too many requests. Please try again later.',
      ),
    );
  }
}
