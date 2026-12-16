import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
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

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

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

    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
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
