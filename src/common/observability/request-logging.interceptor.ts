import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import type { ObservabilityConfig } from '../../config/configuration';
import type { AuthenticatedRequest } from '../types/authenticated-request';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly appVersion: string;
  private readonly jsonLogs: boolean;

  constructor(config: ConfigService) {
    const obs = config.get<ObservabilityConfig>('observability');
    this.appVersion = obs?.appVersion ?? '1.0.0';
    this.jsonLogs = obs?.jsonLogs ?? false;
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    const incomingId = request.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0
        ? incomingId.trim().slice(0, 128)
        : randomUUID();

    response.setHeader('X-Request-Id', requestId);
    response.setHeader('X-App-Version', this.appVersion);

    const started = process.hrtime.bigint();
    let logged = false;

    const emitLog = () => {
      if (logged || !this.jsonLogs) {
        return;
      }
      logged = true;
      const routeObj = request.route as { path?: string } | undefined;
      const route =
        routeObj?.path !== undefined
          ? `${request.baseUrl}${routeObj.path}`
          : request.path;
      if (route === '/metrics') {
        return;
      }
      const durationMs =
        Math.round(
          (Number(process.hrtime.bigint() - started) / 1_000_000) * 100,
        ) / 100;

      const record = {
        level:
          response.statusCode >= 500
            ? 'error'
            : response.statusCode >= 400
              ? 'warn'
              : 'info',
        ts: new Date().toISOString(),
        requestId,
        method: request.method,
        route,
        statusCode: response.statusCode,
        durationMs,
        userId: request.user?.id ?? null,
        appVersion: this.appVersion,
      };
      process.stdout.write(`${JSON.stringify(record)}\n`);
    };

    if (typeof response.once === 'function') {
      response.once('finish', emitLog);
      return next.handle();
    }

    return next.handle().pipe(finalize(emitLog));
  }
}
