import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { MetricsService } from '../../modules/health/metrics.service';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const started = process.hrtime.bigint();

    return next.handle().pipe(
      finalize(() => {
        const elapsedSeconds =
          Number(process.hrtime.bigint() - started) / 1_000_000_000;
        const routeObj = request.route as { path?: string } | undefined;
        const route =
          routeObj?.path !== undefined
            ? `${request.baseUrl}${routeObj.path}`
            : request.path;
        if (route === '/metrics') {
          return;
        }
        this.metrics.observeHttp(
          request.method,
          route,
          response.statusCode,
          elapsedSeconds,
        );
      }),
    );
  }
}
