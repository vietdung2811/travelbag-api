import type { TripPlace } from '../types/api';

export const validatePlaceTimeRange = (
  startTime: string,
  endTime: string,
): string | null => {
  const start = startTime.trim();
  const end = endTime.trim();

  if (end && !start) {
    return 'Vui lòng chọn giờ bắt đầu trước khi chọn giờ kết thúc.';
  }
  if (start && end && end <= start) {
    return 'Giờ kết thúc phải sau giờ bắt đầu.';
  }
  return null;
};

export const getPlaceTimeWarnings = (
  places: TripPlace[],
): Record<string, string> => {
  const warnings: Record<string, string> = {};
  let prevTimed: { place: TripPlace; displayIndex: number } | null = null;

  places.forEach((place, index) => {
    const displayIndex = index + 1;
    if (!place.startTime) {
      return;
    }

    if (prevTimed && prevTimed.place.startTime) {
      const prevStart = prevTimed.place.startTime;
      const prevEnd = prevTimed.place.endTime;

      if (place.startTime < prevStart) {
        warnings[place.id] =
          `Giờ bắt đầu sớm hơn điểm #${prevTimed.displayIndex} (${prevStart}).`;
      } else if (prevEnd && place.startTime < prevEnd) {
        warnings[place.id] =
          `Trùng khung giờ với điểm #${prevTimed.displayIndex} (${prevStart}–${prevEnd}).`;
      }
    }

    prevTimed = { place, displayIndex };
  });

  return warnings;
};

export const isDayChronological = (places: TripPlace[]): boolean => {
  let lastTimedStart: string | null = null;
  let seenUntimed = false;

  for (const place of places) {
    if (!place.startTime) {
      seenUntimed = true;
      continue;
    }
    if (seenUntimed) {
      return false;
    }
    if (lastTimedStart !== null && place.startTime < lastTimedStart) {
      return false;
    }
    lastTimedStart = place.startTime;
  }

  return true;
};

export const sortPlacesByTime = (places: TripPlace[]): TripPlace[] => {
  const timed: Array<{ place: TripPlace; index: number }> = [];
  const untimed: TripPlace[] = [];

  places.forEach((place, index) => {
    if (place.startTime) {
      timed.push({ place, index });
    } else {
      untimed.push(place);
    }
  });

  timed.sort((left, right) => {
    const startCompare = (left.place.startTime ?? '').localeCompare(
      right.place.startTime ?? '',
    );
    if (startCompare !== 0) {
      return startCompare;
    }
    const endCompare = (left.place.endTime ?? '').localeCompare(
      right.place.endTime ?? '',
    );
    if (endCompare !== 0) {
      return endCompare;
    }
    return left.index - right.index;
  });

  return [...timed.map((entry) => entry.place), ...untimed];
};
