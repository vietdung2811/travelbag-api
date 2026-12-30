import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTripWeatherApi } from '../features/trips/weather-api';
import { clearTtlCache } from '../lib/ttl-cache';
import {
  classifyWeatherDate,
  clusterDayWeatherZones,
  describeWmoWeatherCode,
} from '../lib/weather-utils';
import type { TripDay, TripPlace } from '../types/api';

const makePlace = (
  id: string,
  name: string,
  latitude: number | null,
  longitude: number | null,
  address: string | null = null,
): TripPlace => ({
  id,
  dayId: 'day-1',
  position: 0,
  name,
  note: null,
  provider: 'manual',
  providerPlaceId: null,
  placeId: null,
  address,
  latitude,
  longitude,
  photo: null,
  startTime: null,
  endTime: null,
  activity: null,
  createdAt: '2026-12-30T00:00:00.000Z',
  updatedAt: '2026-12-30T00:00:00.000Z',
});

describe('weather-utils & Open-Meteo multi-zone client', () => {
  afterEach(() => {
    clearTtlCache();
    vi.restoreAllMocks();
  });

  it('clusters same-city stops into 1 zone and separates cross-region stops (>25 km) into distinct zones', () => {
    const sameCity = [
      makePlace('p1', 'Hồ Xuân Hương', 11.9404, 108.4583, 'Phường 1, Đà Lạt'),
      makePlace('p2', 'Chợ Đà Lạt', 11.9426, 108.4369, 'Phường 1, Đà Lạt'),
    ];
    const single = clusterDayWeatherZones(sameCity);
    expect(single).toHaveLength(1);
    expect(single[0].placeIds).toEqual(['p1', 'p2']);

    const crossRegion = [
      makePlace(
        'hn',
        'Lăng Bác',
        21.0369,
        105.8347,
        '1 Hùng Vương, Ba Đình, Hà Nội',
      ),
      makePlace(
        'hcm',
        'Dinh Độc Lập',
        10.7769,
        106.7009,
        'Quận 1, Thành phố Hồ Chí Minh',
      ),
      makePlace(
        'dl',
        'Hồ Xuân Hương',
        11.9404,
        108.4583,
        'Trung tâm, Đà Lạt, Việt Nam',
      ),
    ];
    const multi = clusterDayWeatherZones(crossRegion);
    expect(multi).toHaveLength(3);
    expect(multi.map((zone) => zone.label)).toEqual([
      'Hà Nội',
      'Hồ Chí Minh',
      'Đà Lạt',
    ]);
  });

  it('classifies dates within 15 days as forecast and far-future dates as historical same MM-DD', () => {
    expect(classifyWeatherDate('2026-12-31', '2026-12-30')).toEqual({
      source: 'forecast',
      queryDate: '2026-12-31',
    });

    // Future date beyond 15 days uses most recent past occurrence of the same MM-DD
    expect(classifyWeatherDate('2027-04-15', '2026-12-30')).toEqual({
      source: 'historical',
      queryDate: '2026-04-15',
    });

    // Handles leap day safely
    expect(classifyWeatherDate('2028-02-29', '2026-12-30')).toEqual({
      source: 'historical',
      queryDate: '2026-02-28',
    });

    expect(describeWmoWeatherCode(95)).toMatchObject({
      label: 'Mưa dông',
      isRainy: true,
      isStormy: true,
    });
  });

  it('fetches multi-zone weather in one batch Open-Meteo request and raises rain advisory', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            daily: {
              time: ['2027-01-02'],
              weather_code: [1],
              temperature_2m_min: [15.2],
              temperature_2m_max: [22.8],
              precipitation_probability_max: [15],
            },
          },
          {
            daily: {
              time: ['2027-01-02'],
              weather_code: [63],
              temperature_2m_min: [25.4],
              temperature_2m_max: [32.1],
              precipitation_probability_max: [80],
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const days: TripDay[] = [
      {
        id: 'day-1',
        tripId: 'trip-1',
        dayNumber: 1,
        date: '2027-01-02',
        version: 1,
        places: [
          makePlace('hn', 'Hà Nội', 21.0369, 105.8347, 'Ba Đình, Hà Nội'),
          makePlace(
            'hcm',
            'TP.HCM',
            10.7769,
            106.7009,
            'Quận 1, Thành phố Hồ Chí Minh',
          ),
        ],
      },
    ];

    const weather = await fetchTripWeatherApi(days, '2026-12-30');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] ?? '');
    expect(calledUrl).toContain('api.open-meteo.com/v1/forecast');
    expect(calledUrl).toContain('21.0369,10.7769');

    const day1 = weather['day-1'];
    expect(day1).toBeDefined();
    expect(day1.isMultiZone).toBe(true);
    expect(day1.zones).toHaveLength(2);
    expect(day1.minTempC).toBe(15);
    expect(day1.maxTempC).toBe(32);
    expect(day1.hasRainAdvisory).toBe(true);
    expect(day1.source).toBe('forecast');
  });

  it('uses Open-Meteo archive API for trips farther than 15 days ahead', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          daily: {
            time: ['2026-06-15'],
            weather_code: [0],
            temperature_2m_min: [20],
            temperature_2m_max: [29],
            precipitation_sum: [0],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const days: TripDay[] = [
      {
        id: 'day-1',
        tripId: 'trip-1',
        dayNumber: 1,
        date: '2027-06-15',
        version: 1,
        places: [makePlace('dl', 'Đà Lạt', 11.9404, 108.4583, 'Đà Lạt')],
      },
    ];

    const weather = await fetchTripWeatherApi(days, '2026-12-30');
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] ?? '');

    expect(calledUrl).toContain('archive-api.open-meteo.com/v1/archive');
    expect(calledUrl).toContain('start_date=2026-06-15');
    expect(weather['day-1'].source).toBe('historical');
    expect(weather['day-1'].primaryCondition.label).toBe('Nắng quang');

    // Second call for the same bucket & date hits persistent TTL cache with 0 extra fetch calls
    const cached = await fetchTripWeatherApi(days, '2026-12-30');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cached['day-1'].primaryCondition.label).toBe('Nắng quang');
  });
});
