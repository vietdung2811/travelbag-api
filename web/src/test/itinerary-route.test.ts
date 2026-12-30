import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodePolyline6,
  fetchDayRoadRoute,
} from '../features/trips/route-api';
import { clearTtlCache } from '../lib/ttl-cache';
import {
  buildGoogleMapsDirectionsUrl,
  computeDayRouteSummary,
  formatDistanceKmVi,
  formatDurationMinVi,
  haversineKm,
  optimizeDayRoute,
} from '../lib/itinerary-route';
import type { TripPlace } from '../types/api';

const makePlace = (
  id: string,
  name: string,
  latitude: number | null,
  longitude: number | null,
  extras: Partial<TripPlace> = {},
): TripPlace => ({
  id,
  dayId: 'day-1',
  position: 0,
  name,
  note: null,
  provider: 'manual',
  providerPlaceId: null,
  placeId: null,
  address: null,
  latitude,
  longitude,
  photo: null,
  startTime: null,
  endTime: null,
  activity: null,
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
  ...extras,
});

describe('itinerary-route math and optimization', () => {
  it('calculates haversine distance, formatting, and Google Maps directions URL', () => {
    const hanoi = { latitude: 21.0285, longitude: 105.8542 };
    const hoTay = { latitude: 21.0583, longitude: 105.8235 };
    const km = haversineKm(hanoi, hoTay);

    expect(km).toBeGreaterThan(4);
    expect(km).toBeLessThan(5.5);
    expect(formatDistanceKmVi(0.65)).toBe('650 m');
    expect(formatDistanceKmVi(3.46)).toBe('3,5 km');
    expect(formatDurationMinVi(0)).toBe('< 1 phút');
    expect(formatDurationMinVi(25)).toBe('25 phút');
    expect(formatDurationMinVi(75)).toBe('1g 15p');
    expect(buildGoogleMapsDirectionsUrl(hanoi, hoTay, 'walking')).toContain(
      'travelmode=walking',
    );
  });

  it('detects impossible transit gap between endTime and next startTime', () => {
    const stopA = makePlace('a', 'Hồ Xuân Hương', 11.9404, 108.4583, {
      startTime: '08:00',
      endTime: '09:00',
    });
    const stopB = makePlace('b', 'Đồi chè Cầu Đất', 11.8256, 108.5625, {
      startTime: '09:05',
      endTime: '11:00',
    });

    const summary = computeDayRouteSummary([stopA, stopB], 'motorbike');
    const leg = summary.legsByFromId.a;

    expect(leg).toBeDefined();
    expect(leg.distanceKm).toBeGreaterThan(15);
    expect(leg.availableGapMin).toBe(5);
    expect(leg.transitWarning).toContain('chỉ trống 5 phút');
  });

  it('uses OSRM road legs when supplied and keeps motorbike realistic duration', () => {
    const stopA = makePlace('a', 'Điểm A', 11.94, 108.45);
    const stopB = makePlace('b', 'Điểm B', 11.95, 108.46);

    const summary = computeDayRouteSummary([stopA, stopB], 'car', [
      { distanceMeters: 4200, durationSeconds: 600 },
    ]);

    expect(summary.source).toBe('osrm');
    expect(summary.totalDistanceKm).toBeCloseTo(4.2, 2);
    expect(summary.totalDurationMin).toBe(10);
    expect(summary.legsByFromId.a.source).toBe('osrm');
  });

  it('optimizes a zigzag route with exact Held-Karp DP and preserves unlocated stops', () => {
    const p1 = makePlace('p1', 'Điểm 1', 11.9, 108.4);
    const p4 = makePlace('p4', 'Điểm 4 (xa)', 11.99, 108.49);
    const p2 = makePlace('p2', 'Điểm 2', 11.92, 108.42);
    const unlocated = makePlace('unloc', 'Ghi chú chưa có tọa độ', null, null);
    const p3 = makePlace('p3', 'Điểm 3', 11.95, 108.45);

    const result = optimizeDayRoute([p1, p4, p2, unlocated, p3], {
      mode: 'motorbike',
      startPlaceId: 'p1',
      preserveTimedOrder: false,
    });

    expect(result.algorithm).toBe('exact-dp');
    expect(result.alreadyOptimal).toBe(false);
    expect(result.savedDistanceKm).toBeGreaterThan(5);
    expect(result.orderedPlaces.map((item) => item.id)).toEqual([
      'p1',
      'p2',
      'unloc',
      'p3',
      'p4',
    ]);
  });

  it('reports alreadyOptimal when the route is already shortest', () => {
    const p1 = makePlace('p1', 'Điểm 1', 11.9, 108.4);
    const p2 = makePlace('p2', 'Điểm 2', 11.92, 108.42);
    const p3 = makePlace('p3', 'Điểm 3', 11.95, 108.45);

    const result = optimizeDayRoute([p1, p2, p3], {
      mode: 'car',
      startPlaceId: 'p1',
    });

    expect(result.alreadyOptimal).toBe(true);
    expect(result.savedDistanceKm).toBe(0);
  });

  it('keeps timed stops in chronological order when preserveTimedOrder is enabled', () => {
    const breakfast = makePlace('breakfast', 'Ăn sáng', 11.9, 108.4, {
      startTime: '08:00',
    });
    const farDinner = makePlace('dinner', 'Ăn tối', 11.99, 108.49, {
      startTime: '19:00',
    });
    const lunch = makePlace('lunch', 'Ăn trưa', 11.94, 108.44, {
      startTime: '12:00',
    });
    const freeCafeNearBreakfast = makePlace(
      'cafe',
      'Cà phê sáng',
      11.91,
      108.41,
    );

    const result = optimizeDayRoute(
      [breakfast, lunch, farDinner, freeCafeNearBreakfast],
      {
        mode: 'motorbike',
        startPlaceId: 'breakfast',
        preserveTimedOrder: true,
      },
    );

    expect(result.algorithm).toBe('timed-anchored');
    expect(result.timedOrderChanged).toBe(false);
    expect(result.orderedPlaces.map((item) => item.id)).toEqual([
      'breakfast',
      'cafe',
      'lunch',
      'dinner',
    ]);
  });

  it('uses 2-Opt local search cleanly for days with more than 12 located stops', () => {
    const sorted = Array.from({ length: 14 }, (_, idx) =>
      makePlace(
        `s${idx}`,
        `Stop ${idx}`,
        11.9 + idx * 0.01,
        108.4 + idx * 0.01,
      ),
    );
    // Scramble middle stops to create a deliberately suboptimal zigzag
    const scrambled = [
      sorted[0],
      sorted[12],
      sorted[2],
      sorted[11],
      sorted[4],
      sorted[10],
      sorted[6],
      sorted[9],
      sorted[8],
      sorted[7],
      sorted[5],
      sorted[3],
      sorted[1],
      sorted[13],
    ];

    const result = optimizeDayRoute(scrambled, {
      mode: 'car',
      startPlaceId: 's0',
      endPlaceId: 's13',
    });

    expect(result.algorithm).toBe('two-opt');
    expect(result.alreadyOptimal).toBe(false);
    expect(result.optimizedDistanceKm).toBeLessThan(result.currentDistanceKm);
    expect(result.orderedPlaces[0].id).toBe('s0');
    expect(result.orderedPlaces[result.orderedPlaces.length - 1].id).toBe(
      's13',
    );
  });

  describe('Valhalla domestic routing & Polyline6', () => {
    afterEach(() => {
      clearTtlCache();
      vi.restoreAllMocks();
    });

    it('decodes Valhalla precision-6 polyline coordinates accurately', () => {
      // Encoded representation of [[21.0369, 105.8347], [21.04, 105.84]]
      // Manually verify round-trip precision with standard known polyline6 string:
      // [0, 0] -> '??'
      expect(decodePolyline6('??')).toEqual([[0, 0]]);
      const decoded = decodePolyline6('_izlhA_izlhA');
      expect(decoded).toHaveLength(1);
      expect(decoded[0][0]).toBeCloseTo(38.5, 4);
      expect(decoded[0][1]).toBeCloseTo(38.5, 4);
    });

    it('requests Valhalla with high country_crossing_penalty and skips OSRM fallback on long domestic legs', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            trip: {
              status: 0,
              legs: [
                {
                  shape: '????',
                  summary: { length: 1624.3, time: 80412 },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      const route = await fetchDayRoadRoute(
        [
          { latitude: 21.0369, longitude: 105.8347 },
          { latitude: 10.7769, longitude: 106.7009 },
        ],
        'car',
      );

      expect(route?.provider).toBe('valhalla');
      expect(route?.legs[0].distanceMeters).toBeCloseTo(1_624_300, 0);
      const calledUrl = String(fetchMock.mock.calls[0]?.[0] ?? '');
      expect(calledUrl).toContain('valhalla1.openstreetmap.de/route');
      expect(decodeURIComponent(calledUrl)).toContain(
        '"country_crossing_penalty":86400',
      );

      // Second call for the same coordinates hits persistent 24h TTL cache (0 extra fetch)
      const second = await fetchDayRoadRoute(
        [
          { latitude: 21.0369, longitude: 105.8347 },
          { latitude: 10.7769, longitude: 106.7009 },
        ],
        'car',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(second?.provider).toBe('valhalla');
    });
  });
});
