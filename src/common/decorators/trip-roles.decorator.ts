import { SetMetadata } from '@nestjs/common';
import { TripRole } from '../../shared/enums/trip-role.enum';

export const TRIP_ROLES_KEY = 'tripRoles';

export const TripRoles = (...roles: TripRole[]) =>
  SetMetadata(TRIP_ROLES_KEY, roles);
