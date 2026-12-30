import type { TripPlace } from '../types/api';
import { hasCoordinates, haversineKm } from './itinerary-route';

export type WeatherIconKey =
  | 'sun'
  | 'cloud-sun'
  | 'cloud'
  | 'cloud-fog'
  | 'cloud-drizzle'
  | 'cloud-rain'
  | 'cloud-lightning'
  | 'snowflake';

export type WeatherConditionInfo = {
  label: string;
  icon: WeatherIconKey;
  isRainy: boolean;
  isStormy: boolean;
};

export type WeatherZone = {
  id: string;
  latitude: number;
  longitude: number;
  label: string | null;
  placeIds: string[];
};

export type ZoneWeatherReading = {
  zoneId: string;
  label: string | null;
  placeIds: string[];
  date: string;
  referenceDate: string;
  source: 'forecast' | 'historical';
  weatherCode: number;
  tempMinC: number;
  tempMaxC: number;
  precipitationProbability: number | null;
  precipitationMm: number | null;
  condition: WeatherConditionInfo;
  rainAdvisory: boolean;
};

export type DayWeatherSummary = {
  dayId: string;
  date: string;
  zones: ZoneWeatherReading[];
  minTempC: number;
  maxTempC: number;
  primaryCondition: WeatherConditionInfo;
  hasRainAdvisory: boolean;
  isMultiZone: boolean;
  source: 'forecast' | 'historical';
};

export const WEATHER_CLUSTER_RADIUS_KM = 25;
export const MAX_WEATHER_ZONES_PER_DAY = 4;

const DAY_MS = 86_400_000;

export const describeWmoWeatherCode = (code: number): WeatherConditionInfo => {
  if (code === 0) {
    return {
      label: 'Nắng quang',
      icon: 'sun',
      isRainy: false,
      isStormy: false,
    };
  }
  if (code === 1 || code === 2) {
    return {
      label: 'Ít mây',
      icon: 'cloud-sun',
      isRainy: false,
      isStormy: false,
    };
  }
  if (code === 3) {
    return {
      label: 'Nhiều mây',
      icon: 'cloud',
      isRainy: false,
      isStormy: false,
    };
  }
  if (code === 45 || code === 48) {
    return {
      label: 'Sương mù',
      icon: 'cloud-fog',
      isRainy: false,
      isStormy: false,
    };
  }
  if (code >= 51 && code <= 57) {
    return {
      label: 'Mưa phùn',
      icon: 'cloud-drizzle',
      isRainy: true,
      isStormy: false,
    };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      label: code >= 65 || code === 82 ? 'Mưa to' : 'Mưa rào',
      icon: 'cloud-rain',
      isRainy: true,
      isStormy: false,
    };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return {
      label: 'Có tuyết',
      icon: 'snowflake',
      isRainy: false,
      isStormy: false,
    };
  }
  if (code >= 95 && code <= 99) {
    return {
      label: 'Mưa dông',
      icon: 'cloud-lightning',
      isRainy: true,
      isStormy: true,
    };
  }
  return {
    label: 'Có mây',
    icon: 'cloud',
    isRainy: false,
    isStormy: false,
  };
};

const COUNTRY_SUFFIXES = new Set([
  'việt nam',
  'vietnam',
  'viet nam',
  'vn',
  'thailand',
  'japan',
  'south korea',
  'singapore',
]);

export const extractShortAreaLabel = (place: TripPlace): string | null => {
  const address = place.address?.trim();
  if (address) {
    const parts = address
      .split(',')
      .map((part) => part.trim())
      .filter(
        (part) =>
          part.length > 0 &&
          !/^\d{4,6}$/.test(part) &&
          !COUNTRY_SUFFIXES.has(part.toLowerCase()),
      );
    if (parts.length > 0) {
      const candidate = parts[parts.length - 1]
        .replace(/^(Thành phố|TP\.?\s*|Tỉnh\s+)/i, '')
        .trim();
      if (candidate.length >= 2 && candidate.length <= 28) {
        return candidate;
      }
    }
  }
  const name = place.name?.trim();
  if (name) {
    return name.length > 24 ? `${name.slice(0, 23)}…` : name;
  }
  return null;
};

export const clusterDayWeatherZones = (
  places: TripPlace[],
  fallbackCoord?: {
    latitude: number;
    longitude: number;
    label?: string | null;
  },
  radiusKm = WEATHER_CLUSTER_RADIUS_KM,
  maxZones = MAX_WEATHER_ZONES_PER_DAY,
): WeatherZone[] => {
  const located = places.filter(hasCoordinates);
  if (located.length === 0) {
    if (!fallbackCoord) {
      return [];
    }
    return [
      {
        id: `fallback:${fallbackCoord.latitude.toFixed(2)},${fallbackCoord.longitude.toFixed(2)}`,
        latitude: fallbackCoord.latitude,
        longitude: fallbackCoord.longitude,
        label: fallbackCoord.label ?? null,
        placeIds: [],
      },
    ];
  }

  const zones: WeatherZone[] = [];

  for (const place of located) {
    let matched: WeatherZone | null = null;
    let nearestZone: WeatherZone | null = null;
    let nearestDist = Number.POSITIVE_INFINITY;

    for (const zone of zones) {
      const dist = haversineKm(zone, place);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestZone = zone;
      }
      if (dist <= radiusKm) {
        matched = zone;
        break;
      }
    }

    if (matched) {
      matched.placeIds.push(place.id);
    } else if (zones.length < maxZones) {
      zones.push({
        id: `zone:${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`,
        latitude: place.latitude,
        longitude: place.longitude,
        label: extractShortAreaLabel(place),
        placeIds: [place.id],
      });
    } else if (nearestZone) {
      nearestZone.placeIds.push(place.id);
    }
  }

  return zones;
};

const parseIsoUtc = (isoDate: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
};

const formatUtcIso = (date: Date): string => date.toISOString().slice(0, 10);

export const classifyWeatherDate = (
  isoDate: string,
  todayIso: string,
): { source: 'forecast' | 'historical'; queryDate: string } | null => {
  const target = parseIsoUtc(isoDate);
  const today = parseIsoUtc(todayIso);
  if (!target || !today) {
    return null;
  }

  const diffDays = Math.round((target.getTime() - today.getTime()) / DAY_MS);
  if (diffDays >= 0 && diffDays <= 15) {
    return { source: 'forecast', queryDate: isoDate };
  }

  if (diffDays < 0) {
    // Open-Meteo archive has a ~5 day lag for recent past dates; clamp safely
    const safeArchiveLatest = new Date(today.getTime() - 5 * DAY_MS);
    if (target <= safeArchiveLatest && target.getUTCFullYear() >= 1950) {
      return { source: 'historical', queryDate: isoDate };
    }
    return null;
  }

  // Future date beyond 15-day forecast: use the most recent past same MM-DD
  const targetMonth = target.getUTCMonth();
  const targetDay = target.getUTCDate();
  const safeDay = targetMonth === 1 && targetDay === 29 ? 28 : targetDay;
  const safeArchiveLatest = new Date(today.getTime() - 5 * DAY_MS);

  let refYear = safeArchiveLatest.getUTCFullYear();
  let candidate = new Date(Date.UTC(refYear, targetMonth, safeDay));
  if (candidate > safeArchiveLatest) {
    refYear -= 1;
    candidate = new Date(Date.UTC(refYear, targetMonth, safeDay));
  }

  return {
    source: 'historical',
    queryDate: formatUtcIso(candidate),
  };
};

export const summarizeDayWeather = (
  dayId: string,
  date: string,
  zones: ZoneWeatherReading[],
): DayWeatherSummary | null => {
  if (zones.length === 0) {
    return null;
  }

  const minTempC = Math.min(...zones.map((zone) => zone.tempMinC));
  const maxTempC = Math.max(...zones.map((zone) => zone.tempMaxC));

  // Prioritize the most impactful weather condition across zones (storm > rain > first zone)
  const primaryZone =
    zones.find((zone) => zone.condition.isStormy) ??
    zones.find((zone) => zone.rainAdvisory) ??
    zones.find((zone) => zone.condition.isRainy) ??
    zones[0];

  return {
    dayId,
    date,
    zones,
    minTempC,
    maxTempC,
    primaryCondition: primaryZone.condition,
    hasRainAdvisory: zones.some((zone) => zone.rainAdvisory),
    isMultiZone: zones.length > 1,
    source: zones.every((zone) => zone.source === 'forecast')
      ? 'forecast'
      : 'historical',
  };
};
