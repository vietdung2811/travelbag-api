import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { ApiError } from '../errors/api-error';

export const IfMatch = createParamDecorator(
  (_: unknown, context: ExecutionContext): number => {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined> }>();
    const header = request.headers['if-match'];

    if (!header) {
      throw new ApiError(
        428,
        'IF_MATCH_REQUIRED',
        'If-Match with the current trip version is required.',
      );
    }

    const candidate = header.replace(/^W\//i, '').replace(/"/g, '').trim();
    const match = /^([1-9]\d*)(?:-d\d+(?:\.\d+)*)?$/.exec(candidate);
    const version = match ? Number(match[1]) : Number.NaN;

    if (!Number.isInteger(version) || version < 1) {
      throw new ApiError(
        400,
        'INVALID_IF_MATCH',
        'If-Match must contain a positive trip version.',
      );
    }

    return version;
  },
);
