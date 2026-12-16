import { ApiError } from '../../common/errors/api-error';
import { TripDayDto } from './dto/trip-day.dto';
import { TripPlaceFieldsDto } from './dto/trip-place-fields.dto';

export const addDays = (date: string, offset: number): string => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};

const minutes = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

const addError = (
  errors: Record<string, string[]>,
  field: string,
  message: string,
): void => {
  errors[field] = [...(errors[field] ?? []), message];
};

const checkTimes = (
  place: TripPlaceFieldsDto,
  path: string,
  errors: Record<string, string[]>,
): void => {
  const start = place.startTime;
  const end = place.endTime;

  if (end && !start) {
    addError(errors, `${path}.endTime`, 'End time requires a start time.');
  }

  if (start && end && minutes(end) <= minutes(start)) {
    addError(
      errors,
      `${path}.endTime`,
      'End time must be after the start time.',
    );
  }
};

export const assertPlaceTimes = (
  place: TripPlaceFieldsDto,
  path = 'place',
): void => {
  const errors: Record<string, string[]> = {};
  checkTimes(place, path, errors);
  if (Object.keys(errors).length > 0) {
    throw new ApiError(
      400,
      'VALIDATION_FAILED',
      'The request is invalid.',
      errors,
    );
  }
};

export const validateTripDays = (input: {
  id: string;
  startDate: string;
  numberOfDays: number;
  days: TripDayDto[];
}): void => {
  const errors: Record<string, string[]> = {};
  const dayIds = new Set<string>();
  const dayNumbers = new Set<number>();
  const placeIds = new Set<string>();

  if (input.days.length !== input.numberOfDays) {
    addError(errors, 'days', 'Days count must equal numberOfDays.');
  }

  input.days.forEach((day, dayIndex) => {
    const dayPath = `days[${dayIndex}]`;

    if (dayIds.has(day.id)) {
      addError(
        errors,
        `${dayPath}.id`,
        'Day ID must be unique inside the trip.',
      );
    }
    dayIds.add(day.id);

    if (
      day.dayNumber < 1 ||
      day.dayNumber > input.numberOfDays ||
      dayNumbers.has(day.dayNumber)
    ) {
      addError(
        errors,
        `${dayPath}.dayNumber`,
        'Day number must be unique and between 1 and numberOfDays.',
      );
    }
    dayNumbers.add(day.dayNumber);

    if (day.date !== addDays(input.startDate, day.dayNumber - 1)) {
      addError(
        errors,
        `${dayPath}.date`,
        `Date must be ${addDays(input.startDate, day.dayNumber - 1)}.`,
      );
    }

    const positions = new Set<number>();
    day.places.forEach((place, placeIndex) => {
      const placePath = `${dayPath}.places[${placeIndex}]`;

      if (placeIds.has(place.id)) {
        addError(
          errors,
          `${placePath}.id`,
          'Place ID must be unique inside the trip.',
        );
      }
      placeIds.add(place.id);

      if (place.position < 0 || positions.has(place.position)) {
        addError(
          errors,
          `${placePath}.position`,
          'Position must be unique and non-negative.',
        );
      }
      positions.add(place.position);

      checkTimes(place, placePath, errors);
    });

    if (
      positions.size > 0 &&
      !Array.from({ length: positions.size }, (_, index) => index).every(
        (index) => positions.has(index),
      )
    ) {
      addError(
        errors,
        `${dayPath}.places`,
        'Positions must be contiguous from 0.',
      );
    }
  });

  if (
    input.numberOfDays > 0 &&
    !Array.from({ length: input.numberOfDays }, (_, index) => index + 1).every(
      (value) => dayNumbers.has(value),
    )
  ) {
    addError(errors, 'days', 'Day numbers must be contiguous from 1.');
  }

  if (Object.keys(errors).length > 0) {
    throw new ApiError(
      400,
      'VALIDATION_FAILED',
      'The request is invalid.',
      errors,
    );
  }
};
