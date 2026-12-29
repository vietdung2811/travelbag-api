import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import type { Response } from 'express';
import { Observable, tap } from 'rxjs';

const extractDayVersions = (body: unknown): number[] | null => {
  if (!body || typeof body !== 'object' || !('days' in body)) {
    return null;
  }
  const days = (body as { days?: unknown }).days;
  if (!Array.isArray(days) || days.length === 0) {
    return null;
  }
  const versions: number[] = [];
  for (const day of days) {
    const version = (day as { version?: unknown } | null)?.version;
    if (
      typeof version !== 'number' ||
      !Number.isInteger(version) ||
      version < 1
    ) {
      return null;
    }
    versions.push(version);
  }
  return versions;
};

@Injectable()
export class EtagInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }
    const response = context.switchToHttp().getResponse<Response>();

    return next.handle().pipe(
      tap((body: unknown) => {
        if (response.headersSent) {
          return;
        }
        if (
          typeof response.getHeader === 'function' &&
          !response.getHeader('Cache-Control')
        ) {
          response.setHeader('Cache-Control', 'no-store');
        }
        const version = (body as { version?: unknown } | null)?.version;
        if (typeof version === 'number' && version > 0) {
          const dayVersions = extractDayVersions(body);
          const etag = dayVersions
            ? `"${version}-d${dayVersions.join('.')}"`
            : `"${version}"`;
          response.setHeader('ETag', etag);
        }
      }),
    );
  }
}
