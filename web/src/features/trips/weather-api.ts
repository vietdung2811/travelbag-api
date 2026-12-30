import { hasCoordinates } from '../../lib/itinerary-route';
import {
  WEATHER_ARCHIVE_TTL_MS,
  WEATHER_FORECAST_TTL_MS,
  readTtlCache,
  writeTtlCache,
} from '../../lib/ttl-cache';
import {
  classifyWeatherDate,
  clusterDayWeatherZones,
  describeWmoWeatherCode,
  extractShortAreaLabel,
  summarizeDayWeather,
  type DayWeatherSummary,
  type WeatherZone,
  type ZoneWeatherReading,
} from '../../lib/weather-utils';
import type { TripDay } from '../../types/api';

type OpenMeteoDailyBlock = {
  time?: string[];
  weather_code?: Array<number | null>;
  temperature_2m_max?: Array<number | null>;
  temperature_2m_min?: Array<number | null>;
  precipitation_probability_max?: Array<number | null>;
  precipitation_sum?: Array<number | null>;
};

type OpenMeteoLocationResponse = {
  daily?: OpenMeteoDailyBlock;
};

const FORECAST_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE_BASE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const WEATHER_TIMEOUT_MS = 4500;

const coordBucketKey = (lat: number, lng: number): string =>
  `${lat.toFixed(2)},${lng.toFixed(2)}`;

const fetchOpenMeteoBatch = async (
  url: string,
): Promise<OpenMeteoLocationResponse[] | null> => {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    WEATHER_TIMEOUT_MS,
  );
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as
      OpenMeteoLocationResponse | OpenMeteoLocationResponse[];
    return Array.isArray(payload) ? payload : [payload];
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
};

type DailyPointValue = {
  weatherCode: number;
  tempMinC: number;
  tempMaxC: number;
  precipitationProbability: number | null;
  precipitationMm: number | null;
};

type DailyPointMap = Map<string, DailyPointValue>;

const indexDailyResponse = (
  response: OpenMeteoLocationResponse | undefined,
): DailyPointMap => {
  const map: DailyPointMap = new Map();
  const daily = response?.daily;
  if (!daily?.time || !Array.isArray(daily.time)) {
    return map;
  }
  for (let i = 0; i < daily.time.length; i += 1) {
    const date = daily.time[i];
    const code = daily.weather_code?.[i];
    const min = daily.temperature_2m_min?.[i];
    const max = daily.temperature_2m_max?.[i];
    if (
      typeof date !== 'string' ||
      typeof code !== 'number' ||
      typeof min !== 'number' ||
      typeof max !== 'number'
    ) {
      continue;
    }
    const prob = daily.precipitation_probability_max?.[i];
    const mm = daily.precipitation_sum?.[i];
    map.set(date, {
      weatherCode: code,
      tempMinC: Math.round(min),
      tempMaxC: Math.round(max),
      precipitationProbability:
        typeof prob === 'number' ? Math.round(prob) : null,
      precipitationMm: typeof mm === 'number' ? Number(mm.toFixed(1)) : null,
    });
  }
  return map;
};

export const fetchTripWeatherApi = async (
  days: TripDay[],
  todayIso = new Date().toISOString().slice(0, 10),
): Promise<Record<string, DayWeatherSummary>> => {
  if (days.length === 0) {
    return {};
  }

  const firstTripLocated = days
    .flatMap((day) => day.places)
    .find(hasCoordinates);
  const tripFallback = firstTripLocated
    ? {
        latitude: firstTripLocated.latitude,
        longitude: firstTripLocated.longitude,
        label: extractShortAreaLabel(firstTripLocated),
      }
    : undefined;

  if (!tripFallback) {
    return {};
  }

  type DayPlan = {
    day: TripDay;
    source: 'forecast' | 'historical';
    queryDate: string;
    zones: WeatherZone[];
  };

  const plans: DayPlan[] = [];
  const forecastBuckets = new Map<
    string,
    { latitude: number; longitude: number }
  >();
  const historicalBuckets = new Map<
    string,
    { latitude: number; longitude: number; dates: Set<string> }
  >();

  const forecastDataByBucket = new Map<string, DailyPointMap>();
  const historicalDataByBucket = new Map<string, DailyPointMap>();

  for (const day of days) {
    const classified = classifyWeatherDate(day.date, todayIso);
    if (!classified) {
      continue;
    }
    const zones = clusterDayWeatherZones(day.places, tripFallback);
    if (zones.length === 0) {
      continue;
    }
    plans.push({
      day,
      source: classified.source,
      queryDate: classified.queryDate,
      zones,
    });

    for (const zone of zones) {
      const key = coordBucketKey(zone.latitude, zone.longitude);
      if (classified.source === 'forecast') {
        const cachedForecast = readTtlCache<Record<string, DailyPointValue>>(
          `weather:forecast:${key}`,
        );
        if (cachedForecast && cachedForecast[classified.queryDate]) {
          const existing = forecastDataByBucket.get(key) ?? new Map();
          for (const [dateKey, val] of Object.entries(cachedForecast)) {
            existing.set(dateKey, val);
          }
          forecastDataByBucket.set(key, existing);
        } else if (!forecastBuckets.has(key)) {
          forecastBuckets.set(key, {
            latitude: zone.latitude,
            longitude: zone.longitude,
          });
        }
      } else {
        const cachedArchive = readTtlCache<DailyPointValue>(
          `weather:archive:${key}:${classified.queryDate}`,
        );
        if (cachedArchive) {
          const existing = historicalDataByBucket.get(key) ?? new Map();
          existing.set(classified.queryDate, cachedArchive);
          historicalDataByBucket.set(key, existing);
        } else {
          const entry = historicalBuckets.get(key) ?? {
            latitude: zone.latitude,
            longitude: zone.longitude,
            dates: new Set<string>(),
          };
          entry.dates.add(classified.queryDate);
          historicalBuckets.set(key, entry);
        }
      }
    }
  }

  const requests: Array<Promise<void>> = [];

  if (forecastBuckets.size > 0) {
    const entries = Array.from(forecastBuckets.entries());
    const lats = entries.map(([, c]) => c.latitude.toFixed(4)).join(',');
    const lngs = entries.map(([, c]) => c.longitude.toFixed(4)).join(',');
    const url = `${FORECAST_BASE_URL}?latitude=${lats}&longitude=${lngs}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`;

    requests.push(
      fetchOpenMeteoBatch(url).then((responses) => {
        if (!responses) {
          return;
        }
        entries.forEach(([key], idx) => {
          const parsed = indexDailyResponse(responses[idx]);
          forecastDataByBucket.set(key, parsed);
          if (parsed.size > 0) {
            writeTtlCache(
              `weather:forecast:${key}`,
              Object.fromEntries(parsed.entries()),
              WEATHER_FORECAST_TTL_MS,
            );
          }
        });
      }),
    );
  }

  const persistArchiveMap = (key: string, parsed: DailyPointMap) => {
    const existing = historicalDataByBucket.get(key) ?? new Map();
    parsed.forEach((value, dateKey) => {
      existing.set(dateKey, value);
      writeTtlCache(
        `weather:archive:${key}:${dateKey}`,
        value,
        WEATHER_ARCHIVE_TTL_MS,
      );
    });
    historicalDataByBucket.set(key, existing);
  };

  if (historicalBuckets.size > 0) {
    const entries = Array.from(historicalBuckets.entries());
    const allDates = entries
      .flatMap(([, entry]) => Array.from(entry.dates))
      .sort();
    const minDate = allDates[0];
    const maxDate = allDates[allDates.length - 1];

    // Guard against huge archive date spans (e.g., trip spanning Dec 30 -> Jan 2 shifted to different years)
    const spanMs =
      new Date(`${maxDate}T00:00:00Z`).getTime() -
      new Date(`${minDate}T00:00:00Z`).getTime();
    const maxArchiveSpanMs = 45 * 86_400_000;

    if (spanMs <= maxArchiveSpanMs) {
      const lats = entries.map(([, c]) => c.latitude.toFixed(4)).join(',');
      const lngs = entries.map(([, c]) => c.longitude.toFixed(4)).join(',');
      const url = `${ARCHIVE_BASE_URL}?latitude=${lats}&longitude=${lngs}&start_date=${minDate}&end_date=${maxDate}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;

      requests.push(
        fetchOpenMeteoBatch(url).then((responses) => {
          if (!responses) {
            return;
          }
          entries.forEach(([key], idx) => {
            persistArchiveMap(key, indexDailyResponse(responses[idx]));
          });
        }),
      );
    } else {
      // Split by unique year so Dec 30 & Jan 2 don't pull 365 days of archive
      const byYear = new Map<string, typeof entries>();
      for (const entry of entries) {
        for (const d of entry[1].dates) {
          const yr = d.slice(0, 4);
          const list = byYear.get(yr) ?? [];
          if (!list.some(([k]) => k === entry[0])) {
            list.push(entry);
          }
          byYear.set(yr, list);
        }
      }
      for (const [yr, yrEntries] of byYear.entries()) {
        const yrDates = yrEntries
          .flatMap(([, e]) =>
            Array.from(e.dates).filter((d) => d.startsWith(yr)),
          )
          .sort();
        if (yrDates.length === 0) {
          continue;
        }
        const lats = yrEntries.map(([, c]) => c.latitude.toFixed(4)).join(',');
        const lngs = yrEntries.map(([, c]) => c.longitude.toFixed(4)).join(',');
        const url = `${ARCHIVE_BASE_URL}?latitude=${lats}&longitude=${lngs}&start_date=${yrDates[0]}&end_date=${yrDates[yrDates.length - 1]}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;

        requests.push(
          fetchOpenMeteoBatch(url).then((responses) => {
            if (!responses) {
              return;
            }
            yrEntries.forEach(([key], idx) => {
              persistArchiveMap(key, indexDailyResponse(responses[idx]));
            });
          }),
        );
      }
    }
  }

  await Promise.all(requests);

  const result: Record<string, DayWeatherSummary> = {};

  for (const plan of plans) {
    const readings: ZoneWeatherReading[] = [];
    for (const zone of plan.zones) {
      const key = coordBucketKey(zone.latitude, zone.longitude);
      const pointMap =
        plan.source === 'forecast'
          ? forecastDataByBucket.get(key)
          : historicalDataByBucket.get(key);
      const point = pointMap?.get(plan.queryDate);
      if (!point) {
        continue;
      }
      const condition = describeWmoWeatherCode(point.weatherCode);
      const rainAdvisory =
        condition.isStormy ||
        (point.precipitationProbability !== null &&
          point.precipitationProbability >= 60) ||
        (point.precipitationMm !== null && point.precipitationMm >= 5);

      readings.push({
        zoneId: zone.id,
        label: zone.label,
        placeIds: zone.placeIds,
        date: plan.day.date,
        referenceDate: plan.queryDate,
        source: plan.source,
        weatherCode: point.weatherCode,
        tempMinC: point.tempMinC,
        tempMaxC: point.tempMaxC,
        precipitationProbability: point.precipitationProbability,
        precipitationMm: point.precipitationMm,
        condition,
        rainAdvisory,
      });
    }

    const summary = summarizeDayWeather(plan.day.id, plan.day.date, readings);
    if (summary) {
      result[plan.day.id] = summary;
    }
  }

  return result;
};
