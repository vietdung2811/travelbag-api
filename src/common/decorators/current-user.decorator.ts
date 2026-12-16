import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { ApiError } from '../errors/api-error';

export type AuthUser = {
  id: string;
  email: string;
};

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!request.user) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    return request.user;
  },
);
