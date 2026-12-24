import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SentryService } from '../observability/sentry.service';
import { ApiError } from './api-error';

const isMongoDuplicateKeyError = (exception: unknown): boolean => {
  if (!exception || typeof exception !== 'object') {
    return false;
  }
  const candidate = exception as {
    code?: unknown;
    name?: unknown;
    cause?: { code?: unknown };
  };
  return candidate.code === 11000 || candidate.cause?.code === 11000;
};

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);

  constructor(@Optional() private readonly sentry?: SentryService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request =
      typeof http.getRequest === 'function'
        ? http.getRequest<Request>()
        : undefined;
    const response = http.getResponse<Response>();

    if (exception instanceof ApiError) {
      response.status(exception.status).json(exception.toBody());
      return;
    }

    if (exception instanceof HttpException) {
      response
        .status(exception.getStatus())
        .json(this.fromHttpException(exception));
      return;
    }

    if (isMongoDuplicateKeyError(exception)) {
      response
        .status(HttpStatus.CONFLICT)
        .json(
          new ApiError(
            HttpStatus.CONFLICT,
            'DUPLICATE_KEY',
            'A resource with the same unique key already exists.',
          ).toBody(),
        );
      return;
    }

    const requestIdHeader = response.getHeader?.('X-Request-Id');
    const requestId =
      typeof requestIdHeader === 'string' ? requestIdHeader : undefined;
    this.sentry?.captureException(exception, {
      requestId,
      method: request?.method,
      path: request?.path,
    });
    this.logger.error(
      JSON.stringify({
        level: 'error',
        ts: new Date().toISOString(),
        requestId: requestId ?? null,
        method: request?.method ?? null,
        path: request?.path ?? null,
        error:
          exception instanceof Error
            ? (exception.stack ?? exception.message)
            : String(exception),
      }),
    );
    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json(
        new ApiError(
          HttpStatus.INTERNAL_SERVER_ERROR,
          'INTERNAL_ERROR',
          'The server could not complete the request.',
        ).toBody(),
      );
  }

  private fromHttpException(exception: HttpException) {
    const status = exception.getStatus();
    const payload = exception.getResponse();
    const raw =
      typeof payload === 'string'
        ? payload
        : (payload as { message?: string | string[] }).message;

    if (Array.isArray(raw)) {
      return new ApiError(
        status,
        this.codeFor(status),
        'The request is invalid.',
        { request: raw },
      ).toBody();
    }

    return new ApiError(
      status,
      this.codeFor(status),
      raw ?? exception.message,
    ).toBody();
  }

  private codeFor(status: number): string {
    switch (status) {
      case 400:
        return 'VALIDATION_FAILED';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 429:
        return 'RATE_LIMITED';
      default:
        return status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED';
    }
  }
}
