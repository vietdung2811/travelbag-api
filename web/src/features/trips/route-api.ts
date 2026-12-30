import {
  TRANSPORT_MODE_META,
  haversineKm,
  type OsrmLegRaw,
  type TransportMode,
} from '../../lib/itinerary-route';
import {
  ROAD_ROUTE_TTL_MS,
  readTtlCache,
  writeTtlCache,
} from '../../lib/ttl-cache';

export type RoadRouteResult = {
  geometry: Array<[number, number]>;
  legs: OsrmLegRaw[];
  provider: 'valhalla' | 'osrm';
};

type ValhallaApiResponse = {
  trip?: {
    status?: number;
    legs?: Array<{
      shape?: string;
      summary?: {
        length?: number;
        time?: number;
      };
    }>;
  };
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

const VALHALLA_ROUTE_URL = 'https://valhalla1.openstreetmap.de/route';
const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1';
const VALHALLA_TIMEOUT_MS = 5000;
const OSRM_TIMEOUT_MS = 3500;
const MAX_WALKING_SPAN_KM = 150;
const MAX_OSRM_FALLBACK_LEG_KM = 250;

/**
 * Decodes a Valhalla precision-6 encoded polyline string into Leaflet [lat, lng] pairs.
 */
export const decodePolyline6 = (encoded: string): Array<[number, number]> => {
  const coordinates: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) {
        return coordinates;
      }
      byte = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) {
        return coordinates;
      }
      byte = encoded.charCodeAt(index) - 63;
      index += 1;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    coordinates.push([lat / 1e6, lng / 1e6]);
  }

  return coordinates;
};

const fetchValhallaRoute = async (
  coords: Array<{ latitude: number; longitude: number }>,
  mode: TransportMode,
): Promise<RoadRouteResult | null> => {
  const costing = mode === 'walking' ? 'pedestrian' : 'auto';
  if (costing === 'pedestrian') {
    for (let i = 0; i < coords.length - 1; i += 1) {
      if (haversineKm(coords[i], coords[i + 1]) > MAX_WALKING_SPAN_KM) {
        return null;
      }
    }
  }

  const body = {
    locations: coords.map((point) => ({
      lat: Number(point.latitude.toFixed(6)),
      lon: Number(point.longitude.toFixed(6)),
    })),
    costing,
    costing_options: {
      [costing]: {
        country_crossing_penalty: 86400,
        country_crossing_cost: 2000,
      },
    },
    units: 'kilometers',
  };

  const url = `${VALHALLA_ROUTE_URL}?json=${encodeURIComponent(JSON.stringify(body))}`;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    VALHALLA_TIMEOUT_MS,
  );

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as ValhallaApiResponse;
    const rawLegs = payload.trip?.legs;
    if (
      payload.trip?.status !== 0 ||
      !Array.isArray(rawLegs) ||
      rawLegs.length !== coords.length - 1
    ) {
      return null;
    }

    const geometry: Array<[number, number]> = [];
    const legs: OsrmLegRaw[] = [];

    for (const rawLeg of rawLegs) {
      const shape = rawLeg.shape ? decodePolyline6(rawLeg.shape) : [];
      if (shape.length < 2) {
        return null;
      }
      if (geometry.length > 0) {
        geometry.push(...shape.slice(1));
      } else {
        geometry.push(...shape);
      }

      const km =
        typeof rawLeg.summary?.length === 'number' &&
        Number.isFinite(rawLeg.summary.length)
          ? rawLeg.summary.length
          : 0;
      const seconds =
        typeof rawLeg.summary?.time === 'number' &&
        Number.isFinite(rawLeg.summary.time)
          ? rawLeg.summary.time
          : 0;

      legs.push({
        distanceMeters: km * 1000,
        durationSeconds: seconds,
      });
    }

    return { geometry, legs, provider: 'valhalla' };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
};

const fetchOsrmFallbackRoute = async (
  coords: Array<{ latitude: number; longitude: number }>,
  mode: TransportMode,
): Promise<RoadRouteResult | null> => {
  // Avoid OSRM on long inter-city legs where OSRM has no border-avoidance
  // and may cut across neighboring countries (e.g., Vietnam -> Laos -> Cambodia).
  for (let i = 0; i < coords.length - 1; i += 1) {
    if (haversineKm(coords[i], coords[i + 1]) >= MAX_OSRM_FALLBACK_LEG_KM) {
      return null;
    }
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

    return { geometry, legs, provider: 'osrm' };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
};

export const fetchDayRoadRoute = async (
  coords: Array<{ latitude: number; longitude: number }>,
  mode: TransportMode,
): Promise<RoadRouteResult | null> => {
  if (coords.length < 2) {
    return null;
  }

  const profileKey = mode === 'walking' ? 'pedestrian' : 'auto';
  const coordsKey = coords
    .map(
      (point) => `${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`,
    )
    .join(';');
  const cacheKey = `route:${profileKey}:${coordsKey}`;

  const cached = readTtlCache<RoadRouteResult>(cacheKey);
  if (cached) {
    return cached;
  }

  const valhalla = await fetchValhallaRoute(coords, mode);
  if (valhalla) {
    writeTtlCache(cacheKey, valhalla, ROAD_ROUTE_TTL_MS);
    return valhalla;
  }

  const osrm = await fetchOsrmFallbackRoute(coords, mode);
  if (osrm) {
    writeTtlCache(cacheKey, osrm, ROAD_ROUTE_TTL_MS);
  }
  return osrm;
};
