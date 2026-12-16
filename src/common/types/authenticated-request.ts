import type { Request } from 'express';
import type { AuthUser } from '../decorators/current-user.decorator';
import type { Trip } from '../../modules/trips/trip.schema';

export type AuthenticatedRequest = Request & {
  user?: AuthUser;
  trip?: Trip;
};
