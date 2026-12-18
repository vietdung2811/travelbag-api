import type {
  CreateTripInput,
  TripDay,
  TripRole,
  TripStatus,
  UpdateTripInput,
} from '../types/api';

export const addDaysToIsoDate = (isoDate: string, offset: number): string => {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

export const todayIsoDate = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const buildCreateTripPayload = (input: {
  name: string;
  startDate: string;
  numberOfDays: number;
  note?: string;
}): CreateTripInput => {
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? `trip-${crypto.randomUUID()}`
      : `trip-${Date.now()}`;

  const days = Array.from({ length: input.numberOfDays }, (_, index) => ({
    id: `day-${index + 1}`,
    dayNumber: index + 1,
    date: addDaysToIsoDate(input.startDate, index),
    places: [] as [],
  }));

  const trimmedNote = input.note?.trim();

  return {
    id,
    name: input.name.trim(),
    startDate: input.startDate,
    numberOfDays: input.numberOfDays,
    days,
    ...(trimmedNote ? { note: trimmedNote } : {}),
  };
};

export const buildUpdatedTripDays = (
  existingDays: TripDay[],
  startDate: string,
  numberOfDays: number,
): NonNullable<UpdateTripInput['days']> =>
  Array.from({ length: numberOfDays }, (_, index) => {
    const dayNumber = index + 1;
    const existing = existingDays.find((day) => day.dayNumber === dayNumber);
    return {
      id: existing?.id ?? `day-${dayNumber}`,
      dayNumber,
      date: addDaysToIsoDate(startDate, index),
      places: (existing?.places ?? []).map((place, position) => ({
        id: place.id,
        position,
        provider: place.provider,
        ...(place.name ? { name: place.name } : {}),
        ...(place.note ? { note: place.note } : {}),
        ...(place.providerPlaceId
          ? { providerPlaceId: place.providerPlaceId }
          : {}),
        ...(place.placeId ? { placeId: place.placeId } : {}),
        ...(place.address ? { address: place.address } : {}),
        ...(typeof place.latitude === 'number'
          ? { latitude: place.latitude }
          : {}),
        ...(typeof place.longitude === 'number'
          ? { longitude: place.longitude }
          : {}),
        ...(place.photo ? { photo: place.photo } : {}),
        ...(place.startTime ? { startTime: place.startTime } : {}),
        ...(place.endTime ? { endTime: place.endTime } : {}),
        ...(place.activity ? { activity: place.activity } : {}),
      })),
    };
  });

export const formatDateVi = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-');
  if (!year || !month || !day) {
    return isoDate;
  }
  return `${day}/${month}/${year}`;
};

export const formatDateRangeVi = (
  startDate: string,
  numberOfDays: number,
): string => {
  if (numberOfDays <= 1) {
    return formatDateVi(startDate);
  }
  const endDate = addDaysToIsoDate(startDate, numberOfDays - 1);
  return `${formatDateVi(startDate)} – ${formatDateVi(endDate)}`;
};

export const tripStatusLabel = (status: TripStatus): string => {
  switch (status) {
    case 'draft':
      return 'Lên kế hoạch';
    case 'active':
      return 'Đang diễn ra';
    case 'completed':
      return 'Đã hoàn thành';
  }
};

export const tripRoleLabel = (role: TripRole): string => {
  switch (role) {
    case 'owner':
      return 'Chủ chuyến đi';
    case 'editor':
      return 'Chỉnh sửa';
    case 'member':
      return 'Chỉ xem lịch trình';
  }
};

const vndFormatter = new Intl.NumberFormat('vi-VN');

export const formatVnd = (amountMinor: number): string =>
  `${vndFormatter.format(amountMinor)} ₫`;
