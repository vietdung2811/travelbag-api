import {
  TRANSPORT_MODE_META,
  type OsrmLegRaw,
  type TransportMode,
} from '../../lib/itinerary-route';

export type OsrmRouteResult = {
  geometry: Array<[number, number]>;
  legs: OsrmLegRaw[];
};

type OsrmApiResponse = {
  code?: string;
  routes?: Array<{
    geometry?: {
      type?: string;
      coordinates?: Array<[number, number]>;
    };
    legs?: Array<{
      distance?: number;
      duration?: number;
    }>;
  }>;
};

const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1';
const OSRM_TIMEOUT_MS = 3500;

export const fetchOsrmDayRoute = async (
  coords: Array<{ latitude: number; longitude: number }>,
  mode: TransportMode,
): Promise<OsrmRouteResult | null> => {
  if (coords.length < 2) {
    return null;
  }

  const profile = TRANSPORT_MODE_META[mode].osrmProfile;
  const serialized = coords
    .map(
      (point) => `${point.longitude.toFixed(6)},${point.latitude.toFixed(6)}`,
    )
    .join(';');
  const url = `${OSRM_BASE_URL}/${profile}/${serialized}?overview=full&geometries=geojson&steps=false`;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    OSRM_TIMEOUT_MS,
  );

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as OsrmApiResponse;
    const route = payload.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    const rawLegs = route?.legs;

    if (
      payload.code !== 'Ok' ||
      !Array.isArray(rawCoords) ||
      rawCoords.length < 2 ||
      !Array.isArray(rawLegs) ||
      rawLegs.length !== coords.length - 1
    ) {
      return null;
    }

    const geometry: Array<[number, number]> = rawCoords
      .filter(
        (pair): pair is [number, number] =>
          Array.isArray(pair) &&
          typeof pair[0] === 'number' &&
          typeof pair[1] === 'number',
      )
      .map(([lng, lat]) => [lat, lng]);

    const legs: OsrmLegRaw[] = rawLegs.map((leg) => ({
      distanceMeters:
        typeof leg.distance === 'number' && Number.isFinite(leg.distance)
          ? leg.distance
          : 0,
      durationSeconds:
        typeof leg.duration === 'number' && Number.isFinite(leg.duration)
          ? leg.duration
          : 0,
    }));

    return { geometry, legs };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
};
