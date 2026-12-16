import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../errors/api-error';
import { AuthenticatedRequest } from '../types/authenticated-request';
import { TRIP_ROLES_KEY } from '../decorators/trip-roles.decorator';
import { TripsRepository } from '../../modules/trips/trips.repository';
import { TripRole } from '../../shared/enums/trip-role.enum';

@Injectable()
export class TripAccessGuard implements CanActivate {
  constructor(
    private readonly trips: TripsRepository,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const userId = request.user?.id;
    const rawTripId = request.params.tripId;
    const tripId = Array.isArray(rawTripId) ? rawTripId[0] : rawTripId;

    if (!userId) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }

    if (!tripId) {
      throw new ApiError(
        400,
        'TRIP_ID_REQUIRED',
        'A trip id is required in the route.',
      );
    }

    const trip = await this.trips.findVisible(userId, tripId);

    if (!trip) {
      throw new ApiError(404, 'TRIP_NOT_FOUND', 'The trip was not found.');
    }

    request.trip = trip;

    const roles = this.reflector.getAllAndOverride<TripRole[]>(TRIP_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) {
      return true;
    }

    const role = this.trips.roleOf(trip, userId);
    if (!role || !roles.includes(role)) {
      const ownerOnly = roles.length === 1 && roles[0] === TripRole.Owner;
      throw ownerOnly
        ? new ApiError(
            403,
            'TRIP_OWNER_REQUIRED',
            'Only the trip owner can do this.',
          )
        : new ApiError(
            403,
            'TRIP_EDIT_FORBIDDEN',
            'Your trip role does not allow this action.',
          );
    }

    return true;
  }
}
